# BreatheBetter India — Updated Cloud Run Deployment Runbook (RC1)

**Authoritative Application Version**: `breathebetter-india@1.0.0-rc.1`  
**Target Platform**: `Google AI Studio Build → Publish → Google Cloud Run` (and standalone Artifact Registry / `gcloud run deploy`)  
**Reconciled Against**: `Dockerfile`, `FINAL_CLOUD_RUN_ENVIRONMENT_MATRIX.md`, `SECRET_MANAGER_SETUP_GUIDE.md`, `REDIS_CONNECTIVITY_GUIDE.md`

> **Mandatory Operator Rules**:
> - Always use **`--update-secrets`** and **`--update-env-vars`** (additive merge) on an AI Studio–published Cloud Run service — **NEVER** bare `--set-secrets`, which deletes AI Studio's managed `GEMINI_API_KEY`.
> - Never print, log, or commit secret values.
> - Enter `CSP_FRAME_ANCESTORS` as raw `'none'` (single quotes ONLY, NO outer double quotes in Cloud Run UI).
> - Never guess `TRUSTED_PROXY_IPS` or use `0.0.0.0/0`; start in `PROXY_TRUST_MODE=direct` and observe real Cloud Run peer IPs first.

---

## 1. Prerequisites & Placeholders

Set shell variables (non-secret identifiers only):
```bash
export PROJECT_ID="<YOUR_GCP_PROJECT_ID>"
export REGION="<YOUR_REGION>"                 # e.g. asia-southeast1 (match Memorystore region)
export SERVICE_NAME="<YOUR_CLOUD_RUN_SERVICE>" # e.g. breathebetter-india
export REPO_NAME="<ARTIFACT_REGISTRY_REPO>"
export VPC_NETWORK="<YOUR_VPC_NETWORK>"
export VPC_SUBNET="<YOUR_VPC_SUBNET>"
export SA_EMAIL="breathebetter-run-sa@${PROJECT_ID}.iam.gserviceaccount.com"
export IMAGE_URI="${REGION}-docker.pkg.dev/${PROJECT_ID}/${REPO_NAME}/breathebetter-india:1.0.0-rc.1"
```

---

## 2. Step 1 — Pre-Build Automated Verification & Container Build

### 2.1 Local Verification (Before Building Image)
```bash
bun install --frozen-lockfile
npm run lint
npm test
npm run build
```
Expected: `tsc --noEmit` exits `0`, `92/92` tests across `31` suites pass, and `vite build` succeeds with `0` warnings.

### 2.2 Reproducible Container Build (`Dockerfile` — Bun Frozen-Lockfile + Node 22 Runtime)
```bash
# Option A: Build directly on Google Cloud Build into Artifact Registry (recommended):
gcloud builds submit \
  --tag="${IMAGE_URI}" \
  --project="${PROJECT_ID}"

# Option B: Local Docker verification before pushing:
docker build --no-cache -t "${IMAGE_URI}" .
docker run --rm -d --name bb-local-smoke -p 3000:3000 \
  -e SHUTDOWN_GRACE_MS=7500 \
  -e CSP_FRAME_ANCESTORS="'none'" \
  "${IMAGE_URI}"
curl -fsS http://127.0.0.1:3000/api/health
# Expected: {"status":"ok","service":"breathebetter-india"}
curl -i http://127.0.0.1:3000/api/ready
# Expected: HTTP 503 (fail-closed until REDIS_URL and SESSION_SIGNING_SECRET are mounted)
docker stop bb-local-smoke
```

---

## 3. Step 2 — Provision Infrastructure & Secret Manager (Zero Secret Leakage)

1. **Dedicated Least-Privilege Service Account**:
   ```bash
   gcloud iam service-accounts create breathebetter-run-sa \
     --display-name="BreatheBetter India Cloud Run Runtime SA" \
     --project="${PROJECT_ID}"
   ```
2. **Provision Non-Cluster Memorystore for Redis (Standard HA, `redis_7_2`)**:
   ```bash
   gcloud redis instances create breathebetter-redis \
     --region="${REGION}" \
     --tier="standard" \
     --size="1" \
     --redis-version="redis_7_2" \
     --network="projects/${PROJECT_ID}/global/networks/${VPC_NETWORK}" \
     --connect-mode="DIRECT_PEERING" \
     --enable-auth \
     --transit-encryption-mode="SERVER_AUTHENTICATION" \
     --redis-config="maxmemory-policy=volatile-ttl" \
     --project="${PROJECT_ID}"
   ```
3. **Create & Populate Secret Manager Secrets** (never echo secrets to logs or shell history):
   ```bash
   # 1) SESSION_SIGNING_SECRET (64 hex chars = 32 random bytes)
   gcloud secrets create session-signing-secret --replication-policy="automatic" --project="${PROJECT_ID}"
   openssl rand -hex 32 | tr -d '\n' | gcloud secrets versions add session-signing-secret --data-file=- --project="${PROJECT_ID}"

   # 2) REDIS_URL (paste rediss://:<AUTH>@<MEMORYSTORE_IP>:6378/0 with no trailing newline, then Ctrl-D)
   gcloud secrets create redis-url --replication-policy="automatic" --project="${PROJECT_ID}"
   gcloud secrets versions add redis-url --data-file=- --project="${PROJECT_ID}"

   # 3) Memorystore CA PEM (for NODE_EXTRA_CA_CERTS=/etc/redis/ca.pem)
   gcloud secrets create memorystore-ca-pem --replication-policy="automatic" --project="${PROJECT_ID}"
   gcloud redis instances describe breathebetter-redis \
     --region="${REGION}" \
     --project="${PROJECT_ID}" \
     --format="value(serverCaCerts[0].cert)" | gcloud secrets versions add memorystore-ca-pem --data-file=- --project="${PROJECT_ID}"
   ```
4. **Grant Per-Secret Least-Privilege IAM**:
   ```bash
   for SECRET in session-signing-secret redis-url memorystore-ca-pem; do
     gcloud secrets add-iam-policy-binding "${SECRET}" \
       --member="serviceAccount:${SA_EMAIL}" \
       --role="roles/secretmanager.secretAccessor" \
       --project="${PROJECT_ID}"
   done
   ```
   *(If AI Studio manages `GEMINI_API_KEY` via a Secret Manager secret in your project, ensure `${SA_EMAIL}` also has `roles/secretmanager.secretAccessor` on that specific secret before switching `--service-account`!)*

---

## 4. Step 3 — Safe Cloud Run Deployment & Additive Secret Updates (Preserving `GEMINI_API_KEY`)

### 4.1 Record Current Active Revision (For Instant Rollback)
```bash
export PREV_REVISION=$(gcloud run services describe "${SERVICE_NAME}" \
  --region="${REGION}" \
  --project="${PROJECT_ID}" \
  --format="value(status.latestReadyRevisionName)")
echo "Recorded rollback revision: ${PREV_REVISION}"
```

### 4.2 Inspect Existing Secret Bindings BEFORE Updating
```bash
gcloud run services describe "${SERVICE_NAME}" \
  --region="${REGION}" \
  --project="${PROJECT_ID}" \
  --format="yaml(spec.template.spec.serviceAccountName,spec.template.spec.containers[0].env,spec.template.spec.volumes)"
```
Confirm how `GEMINI_API_KEY` is currently bound so you never break its IAM access or overwrite it.

### 4.3 Update Cloud Run Staging Revision Safely (Additive Flags Only)

Deploy with `PROXY_TRUST_MODE=direct` and `CSP_REPORT_ONLY=true` first (zero-traffic or staging tag recommended), then configure probes, VPC egress, timeouts, and secrets additively:

```bash
gcloud run services update "${SERVICE_NAME}" \
  --region="${REGION}" \
  --project="${PROJECT_ID}" \
  --image="${IMAGE_URI}" \
  --service-account="${SA_EMAIL}" \
  --port=3000 \
  --cpu=1 \
  --memory=512Mi \
  --concurrency=80 \
  --min-instances=1 \
  --max-instances=10 \
  --timeout=60 \
  --network="${VPC_NETWORK}" \
  --subnet="${VPC_SUBNET}" \
  --vpc-egress="private-ranges-only" \
  --update-secrets="SESSION_SIGNING_SECRET=session-signing-secret:latest,REDIS_URL=redis-url:latest,/etc/redis/ca.pem=memorystore-ca-pem:latest" \
  --update-env-vars="^@^NODE_EXTRA_CA_CERTS=/etc/redis/ca.pem@SESSION_TTL_SECONDS=1800@ALLOWED_ORIGINS=https://<DEPLOYED_SERVICE>.run.app@NON_BILLABLE_OUTAGE_POLICY=allow_degraded@DEV_MAX_TRACKED_KEYS=5000@PROXY_TRUST_MODE=direct@TRUSTED_PROXY_IPS=@TRUSTED_PROXY_MAX_HOPS=1@RATE_LIMIT_SESSION_PER_IP_HOUR=30@RATE_LIMIT_AIR_QUALITY_PER_IP_MIN=60@RATE_LIMIT_AI_PER_IP_MIN=12@RATE_LIMIT_AI_BRIEFING_PER_SESSION_MIN=6@RATE_LIMIT_AI_ASK_PER_SESSION_MIN=8@RATE_LIMIT_AI_GLOBAL_MIN=120@AI_DAILY_BUDGET_UNITS=100000@AI_MONTHLY_BUDGET_UNITS=2000000@AI_BRIEFING_RESERVATION_UNITS=2500@AI_ASK_RESERVATION_UNITS=1800@AI_MAX_GLOBAL_CONCURRENCY=10@AI_MAX_SESSION_CONCURRENCY=2@AI_MAX_INPUT_CHARS=4000@AI_CONCURRENCY_LEASE_MS=30000@AI_DUPLICATE_COOLDOWN_MS=5000@CSP_REPORT_ONLY=true@CSP_FRAME_ANCESTORS='none'@OPEN_METEO_CACHE_TTL_MS=300000@OPEN_METEO_CACHE_MAX_ENTRIES=200@OPEN_METEO_TIMEOUT_MS=8500@GEMINI_DEADLINE_MS=25000@GEMINI_FIRST_ATTEMPT_TIMEOUT_MS=12000@GEMINI_RETRY_DELAY_MS=800@HTTP_KEEP_ALIVE_TIMEOUT_MS=65000@HTTP_HEADERS_TIMEOUT_MS=66000@HTTP_REQUEST_TIMEOUT_MS=35000@SHUTDOWN_GRACE_MS=7500"
```

> **Note on Custom Delimiter `^@^`**: Using `^@^` as the `--update-env-vars` delimiter avoids comma-parsing bugs when `ALLOWED_ORIGINS` or `TRUSTED_PROXY_IPS` later contain comma-separated lists, and passes raw `'none'` directly to `CSP_FRAME_ANCESTORS` without outer double quotes.

### 4.4 Configure Cloud Run Probes (Startup Probe & Liveness Probe)
In Cloud Run Console (or YAML service spec):
- **Startup Probe** (HTTP): Path `/api/ready`, Port `3000`, Initial delay `3s`, Period `5s`, Failure threshold `6`, Timeout `4s`.
- **Liveness Probe** (HTTP): Path `/api/health`, Port `3000`, Period `30s`, Failure threshold `3`, Timeout `4s`.

### 4.5 Verify Secret Preservation Immediately After Update (Metadata Only)
```bash
gcloud run services describe "${SERVICE_NAME}" \
  --region="${REGION}" \
  --project="${PROJECT_ID}" \
  --format="yaml(spec.template.spec.serviceAccountName,spec.template.spec.containers[0].env,spec.template.spec.containers[0].volumeMounts,spec.template.spec.volumes)"
```
Confirm `GEMINI_API_KEY`, `SESSION_SIGNING_SECRET`, `REDIS_URL`, `/etc/redis/ca.pem` (`memorystore-ca-pem`), and `NODE_EXTRA_CA_CERTS=/etc/redis/ca.pem` are all present, with zero plaintext secret values.

---

## 5. Step 4 — Mandatory Staging Verification Sequence (Execute in Exact Order)

Do **NOT** route public production traffic or lift low pilot AI budgets until every step passes:

1. **Probes & Redis TLS (`GATE-2`)**:
   - `curl -fsS https://<STAGING_URL>/api/health` → `200 {"status":"ok","service":"breathebetter-india"}`
   - `curl -fsS https://<STAGING_URL>/api/ready` → `200` with `"securityStore":"ok"`, `"sessionSigning":"ok"`, `"buildAssets":"ok"`.
   - Inspect Cloud Logging: zero `ioredis` TLS/auth errors, zero missing-secret warnings.
2. **Proxy Topology Observation & Cutover (`GATE-4`)**:
   - Observe the actual Cloud Run GFE / External LB `req.socket.remoteAddress` and `X-Forwarded-For` chain in staging.
   - Update ONLY proxy variables additively:
     ```bash
     gcloud run services update "${SERVICE_NAME}" \
       --region="${REGION}" --project="${PROJECT_ID}" \
       --update-env-vars="^@^PROXY_TRUST_MODE=trusted_proxies@TRUSTED_PROXY_IPS=<VERIFIED_CIDRS>@TRUSTED_PROXY_MAX_HOPS=<1_OR_2>"
     ```
   - Verify HTTPS responses include `Strict-Transport-Security: max-age=31536000; includeSubDomains`, rotating spoofed `X-Forwarded-For` headers do NOT reset `X-RateLimit-Remaining`, and two genuinely different external IPs get independent counters.
3. **Multi-Instance Redis Lua & Outage Drill (`GATE-3`)**:
   - Temporarily set `--min-instances=2` on staging.
   - Verify distributed rate limiting (`429 RATE_LIMIT_EXCEEDED` monotonically across instances), atomic concurrent budget reservation (`503 DAILY_BUDGET_EXHAUSTED`), and fail-closed Redis outage/recovery (`503 SECURITY_STORE_UNAVAILABLE` with 0 Gemini calls).
4. **Live Gemini `usageMetadata` Calibration & GCP Billing Caps (`GATE-5`)**:
   - Confirm GCP Billing budgets/alerts and Gemini API hard quota caps are active in Cloud Console.
   - Run 1 live briefing + 1 live Q&A via UI; inspect Redis `bb:budget:daily:*` and `bb:budget:monthly:*` increments to confirm `usageMetadata` reconciliation matches observed token counts; verify forged client `air`/`risk` returns `400 UNTRUSTED_CLIENT_CONTEXT` and unauthenticated AI returns `401 SESSION_MISSING`.
5. **Browser CSP Enforcement Switch (`GATE-6`)**:
   - Open `https://<STAGING_URL>/` in browser DevTools while `CSP_REPORT_ONLY=true`; verify zero CSP violations across all tabs/flows and zero secrets in HTML/JS/`localStorage`/`sessionStorage`.
   - Switch to enforcing mode additively:
     ```bash
     gcloud run services update "${SERVICE_NAME}" \
       --region="${REGION}" --project="${PROJECT_ID}" \
       --update-env-vars="CSP_REPORT_ONLY=false"
     ```
   - Re-verify `Content-Security-Policy` header (`script-src 'self'`, `frame-ancestors 'none'`) and `X-Frame-Options: DENY`.
6. **Graceful `SIGTERM` Drain Verification (`GATE-7`)**:
   - Inspect Cloud Logging from the revision transition above and verify `[server] Received SIGTERM; draining in-flight requests cleanly...` followed by `[server] Graceful shutdown complete.` completed well inside Cloud Run's 10-second cutoff.

---

## 6. Instant Rollback Procedure

If any staging or cutover check fails (broken `/api/ready`, TLS failure, CSP error, missing `GEMINI_API_KEY`, or elevated `5xx`):

```bash
# 1. List recent revisions and health status:
gcloud run revisions list \
  --service="${SERVICE_NAME}" \
  --region="${REGION}" \
  --project="${PROJECT_ID}" \
  --limit=5

# 2. Shift 100% traffic immediately back to the last known-good revision (${PREV_REVISION}):
gcloud run services update-traffic "${SERVICE_NAME}" \
  --region="${REGION}" \
  --project="${PROJECT_ID}" \
  --to-revisions="${PREV_REVISION}=100"

# 3. Verify health & readiness on the rolled-back revision:
curl -fsS https://<SERVICE_URL>/api/health
curl -fsS https://<SERVICE_URL>/api/ready
```

For secret-rotation rollbacks, pin the prior numeric secret version explicitly via `--update-secrets="SESSION_SIGNING_SECRET=session-signing-secret:<PRIOR_VERSION>"` and deploy a new revision.
