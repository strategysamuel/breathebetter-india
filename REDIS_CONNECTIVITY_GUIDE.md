# BreatheBetter India — Redis Setup & Cloud Run Connectivity Guide

This guide documents Redis provisioning, VPC connectivity, TLS/authentication compatibility with `server/securityStore.ts`, and distributed rate-limit verification for Google Cloud Run.

---

## 1. Exact Redis Client Requirements Verified in Code

From `server/config.ts` and `server/securityStore.ts`:

- **Client Library**: `ioredis` (`^6.1.0`).
- **Accepted URL Schemes**: `REDIS_URL` MUST start with `redis://` or `rediss://` (any other scheme or `MY_REDIS_URL` evaluates to `null`, causing `UnavailableSecurityStore` in `NODE_ENV=production` and failing closed with HTTP `503` on `/api/session`, `/api/ai/*`, and `/api/ready`).
- **Connection Settings**:
  - `lazyConnect: false` (connects on startup)
  - `maxRetriesPerRequest: 1`
  - `enableOfflineQueue: false` (fails closed immediately during outages rather than queueing unbounded requests in RAM)
  - `connectTimeout: 3000` ms, `commandTimeout: 2500` ms
- **Redis Commands & Scripting Required**:
  - Standard commands: `PING`, `SET ... PX ... NX`, `MGET`, `QUIT`
  - Atomic Lua `EVAL` scripts: `INCR`, `PEXPIRE`, `PTTL`, `ZREMRANGEBYSCORE`, `ZCARD`, `ZADD`, `ZREM`, `GET`, `INCRBY`, `EXPIRE`, `EXISTS`, `TTL`, `SET ... EX`
  - **Key-Hash Compatibility**: All budget keys (`bb:budget:daily:...`, `bb:budget:monthly:...`) are accessed together in a single `EVAL` (`KEYS[1]`, `KEYS[2]`). On **standalone / HA Sentinel / Memorystore for Redis (non-cluster)** this works directly. If deploying on **Redis Cluster** mode, note that multi-key Lua scripts without hash tags (`{budget}`) would raise `CROSSSLOT` — **use standalone/HA Memorystore for Redis (not Cluster mode)** without modifying code!
- **Eviction Policy Requirement**: Configure `maxmemory-policy=noeviction` or `volatile-ttl` (NEVER `allkeys-lru` or `allkeys-random`, which could evict active rate-limit or monthly budget keys under memory pressure).

---

## 2. Recommended Managed Redis Options

### Option A (Recommended on GCP): Google Cloud Memorystore for Redis (Standard HA Tier)

- **Tier**: `STANDARD_HA` (automatic primary/replica failover across zones) in the **exact same GCP region** as your Cloud Run service (e.g., `asia-southeast1`).
- **Redis Version**: `redis_7_2` (or latest 7.x supported in region).
- **Size**: `1 GB` minimum for Standard HA (far exceeds BreatheBetter India's hashed rate-limit, cooldown, concurrency, and daily/monthly budget footprint).
- **Security**: Enable **AUTH** (`--enable-auth`) and **In-Transit Encryption** (`--transit-encryption-mode=SERVER_AUTHENTICATION`).
- **Maxmemory Policy**: `--redis-config=maxmemory-policy=volatile-ttl`.

#### Provisioning Example (Replace Placeholders — Do Not Invent IPs)

```bash
gcloud services enable redis.googleapis.com compute.googleapis.com \
  --project="<PROJECT_ID>"

gcloud redis instances create breathebetter-redis \
  --region="<REGION>" \
  --tier="standard" \
  --size="1" \
  --redis-version="redis_7_2" \
  --network="projects/<PROJECT_ID>/global/networks/<VPC_NETWORK>" \
  --connect-mode="DIRECT_PEERING" \
  --enable-auth \
  --transit-encryption-mode="SERVER_AUTHENTICATION" \
  --redis-config="maxmemory-policy=volatile-ttl" \
  --project="<PROJECT_ID>"
```

Retrieve the provisioned host, port, AUTH string (never log or commit), and extract the server CA PEM cleanly:
```bash
gcloud redis instances describe breathebetter-redis \
  --region="<REGION>" \
  --project="<PROJECT_ID>" \
  --format="yaml(host,port,transitEncryptionMode,persistenceConfig)"

# Pipe Memorystore server CA PEM directly to Secret Manager (never leave on disk):
gcloud redis instances describe breathebetter-redis \
  --region="<REGION>" \
  --project="<PROJECT_ID>" \
  --format="value(serverCaCerts[0].cert)" | gcloud secrets versions add memorystore-ca-pem \
  --data-file=- \
  --project="<PROJECT_ID>"

# Retrieve AUTH string only in-session to construct rediss://:<AUTH>@<HOST>:6378/0 for Secret Manager (never commit or echo to logs):
gcloud redis instances get-auth-string breathebetter-redis \
  --region="<REGION>" \
  --project="<PROJECT_ID>"
```

#### Direct VPC Egress Connectivity (Cloud Run → Memorystore)

Memorystore for Redis exposes a private RFC 1918 IP inside your VPC (not reachable from the public internet). Attach Cloud Run to the same VPC subnet using **Direct VPC egress** (lower latency and cost than legacy Serverless VPC Access connectors):

```bash
gcloud run services update "<SERVICE_NAME>" \
  --region="<REGION>" \
  --project="<PROJECT_ID>" \
  --network="<VPC_NETWORK>" \
  --subnet="<VPC_SUBNET>" \
  --vpc-egress="private-ranges-only"
```

- Ensure your VPC firewall permits TCP egress from the Cloud Run subnet to the Memorystore instance IP on port `6378` (TLS) or `6379`.
- Keep `--vpc-egress="private-ranges-only"` so public HTTPS calls to Open-Meteo (`https://air-quality-api.open-meteo.com`) and Gemini API exit directly without requiring Cloud NAT.

#### CRITICAL TLS CA Verification for `ioredis` (`server/securityStore.ts`)

Because `server/securityStore.ts` constructs `new Redis(redisUrl, {...})` without a custom `tls.ca` field:
- **Memorystore with `SERVER_AUTHENTICATION` (`rediss://`)** uses a **Google-managed private CA certificate** that is NOT in the default Alpine/Node system CA bundle. Without trusting that CA, Node TLS handshakes will fail (`UNABLE_TO_VERIFY_LEAF_SIGNATURE` / `SELF_SIGNED_CERT_IN_CHAIN`) and `/api/ready` will report `503`.
- **Zero-Code-Change Fix**: Store the Memorystore server CA PEM certificate in Secret Manager (`memorystore-ca-pem`), grant `roles/secretmanager.secretAccessor` to `breathebetter-run-sa`, mount it read-only at `/etc/redis/ca.pem` via additive `--update-secrets` (preserving `GEMINI_API_KEY`), and set Node's standard built-in environment variable:
  ```bash
  gcloud run services update "<SERVICE_NAME>" \
    --region="<REGION>" \
    --project="<PROJECT_ID>" \
    --update-secrets="/etc/redis/ca.pem=memorystore-ca-pem:latest" \
    --update-env-vars="NODE_EXTRA_CA_CERTS=/etc/redis/ca.pem"
  ```
  Node.js automatically adds `NODE_EXTRA_CA_CERTS=/etc/redis/ca.pem` to its TLS trust store for `ioredis` (`rediss://:<AUTH_STRING>@<MEMORYSTORE_IP>:6378/0`). *(Note: Verify IP-SAN / TLS handshake in Cloud Run staging via `GET /api/ready` returning `200` with `"securityStore":"ok"`.)*
- **Alternative (Private VPC AUTH without Private CA)**: Only if private-CA mounting is not used inside your private VPC, `redis://:<AUTH_STRING>@<MEMORYSTORE_IP>:6379/0` connects over VPC-private transport without TLS CA setup (note: application-layer TLS with `NODE_EXTRA_CA_CERTS` is strongly preferred).

### Option B: Public-CA Managed Redis (e.g., Redis Cloud / Upstash Redis — Non-Cluster Standalone Endpoint)

- If you do not wish to configure VPC peering / Direct VPC egress, a standalone TLS Redis instance whose certificate chains to a standard public CA works over `rediss://default:<PASSWORD>@<HOST>:<PORT>/0` without `NODE_EXTRA_CA_CERTS`.
- Verify before selecting that the provider supports **multi-key Lua `EVAL` scripts** (`LUA_RESERVE_BUDGET`, `LUA_RECONCILE_BUDGET`), persistent TCP connections (`ioredis`), and `noeviction` / `volatile-ttl` policy, and deploy in the same geographic region as Cloud Run to stay well within `commandTimeout: 2500ms`.

---

## 3. Verifying Distributed Rate Limiting & Fail-Closed Behavior

1. **Readiness Check**: Confirm `GET https://<CLOUD_RUN_URL>/api/ready` returns `HTTP 200` with `"securityStore":"ok"`.
2. **Multi-Instance Shared Quota Test**:
   - Temporarily set `--min-instances=2` on staging so at least 2 Cloud Run container instances serve traffic concurrently.
   - Issue `RATE_LIMIT_AIR_QUALITY_PER_IP_MIN + 1` requests to `/api/air-quality?lat=28.6139&lon=77.2090&city=Delhi` from a single client IP.
   - Verify `X-RateLimit-Remaining` decrements monotonically across responses even when requests land on different instances, and request `N + 1` returns `HTTP 429 RATE_LIMIT_EXCEEDED` with `Retry-After`.
3. **Key Hygiene Inspection** (in Redis CLI):
   - Confirm keys exist under `bb:rl:*`, `bb:budget:daily:*`, `bb:budget:monthly:*`, `bb:dup:*`, `bb:conc:*`.
   - Confirm all IP/session key segments are 32-char HMAC-SHA256 hex hashes (no raw client IP addresses stored) and every rate-limit/cooldown/budget key has a positive `TTL`/`PTTL`.
4. **Fail-Closed Outage Drill (Staging Only)**:
   - Temporarily block egress to Redis (or point staging `redis-url` to an unreachable address on a staging revision).
   - Verify `GET /api/ready` immediately returns `503` (`"securityStore":"unavailable"`).
   - Verify `POST /api/ai/briefing` and `POST /api/session` return `503 SECURITY_STORE_UNAVAILABLE` with **zero** Gemini API calls.
   - Verify `GET /api/air-quality` obeys `NON_BILLABLE_OUTAGE_POLICY` (`200` + `X-RateLimit-Degraded: true` if `allow_degraded`; `503` if `fail_closed`).
   - Restore Redis connectivity and confirm `/api/ready` returns `200` and `/api/ai/briefing` recovers cleanly.
