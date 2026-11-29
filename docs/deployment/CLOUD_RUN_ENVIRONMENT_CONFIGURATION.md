# BreatheBetter India — Google AI Studio / Cloud Run Environment Configuration

**Target Deployment Path**: `Google AI Studio Build → Publish → Google Cloud Run`  
**Authoritative Application Version**: `breathebetter-india@1.0.0-rc.1`  
**Audit Timestamp**: `2026-11-26`  
**Deployment Configuration Status**: **`CONFIGURATION GUIDE READY — MANDATORY EXTERNAL DEPENDENCIES PENDING OPERATOR PROVISIONING`**

> **Important Honesty & Safety Notice**: Deployment configuration is **not** complete until an operator provisions and verifies (1) a reachable managed Redis instance (`REDIS_URL`), (2) a Secret Manager–backed `SESSION_SIGNING_SECRET`, (3) the actual observed Cloud Run / load-balancer proxy topology (`PROXY_TRUST_MODE`, `TRUSTED_PROXY_IPS`, `TRUSTED_PROXY_MAX_HOPS`), (4) explicit AI budget limits paired with Google Cloud Billing caps, and (5) all post-deployment verification checks in [`POST_DEPLOYMENT_VERIFICATION_CHECKLIST.md`](./POST_DEPLOYMENT_VERIFICATION_CHECKLIST.md).

---

## 1. Authoritative Codebase Inspection Summary

All configuration behavior below is verified directly against the current workspace source files (zero source files were modified for this configuration task):

| Subsystem | Authoritative Source File(s) | Exact Behavior Verified in Code |
| --- | --- | --- |
| **Env Reader & Schema Validation** | `server/config.ts` (`loadServerConfig`, `parseBoundedInt`, `parseCsvList`, `PLACEHOLDER_SECRETS`) | Reads all 36 app variables plus `NODE_ENV` and `PORT`. Invalid/out-of-range integers silently revert to code defaults via `parseBoundedInt()`; unrecognized enums revert to safe defaults (`PROXY_TRUST_MODE='direct'`, `NON_BILLABLE_OUTAGE_POLICY='allow_degraded'`). |
| **Gemini Client** | `server.ts` (`getGeminiClient`, `callGeminiWithSingleRetry`, `buildGeminiModelConfig`), `server/geminiSchemas.ts` | Reads `process.env.GEMINI_API_KEY?.trim()`. Rejects empty string or literal `'MY_GEMINI_API_KEY'`. Calls `gemini-4-hydrogen` (`ThinkingLevel.LOW`, structured JSON) with single failover to `gemini-3.1-flash-lite`. If unconfigured, `/api/ai/*` returns `503 GEMINI_UNAVAILABLE` and the UI falls back to local rule-based guidance. |
| **Redis Client & Security Store** | `server/securityStore.ts` (`RedisSecurityStore`, `UnavailableSecurityStore`, `LocalAtomicSecurityStore`, `createSecurityStore`) | Accepts `REDIS_URL` only when starting with `redis://` or `rediss://` and not `'MY_REDIS_URL'`. Initializes `new Redis(redisUrl, { lazyConnect: false, maxRetriesPerRequest: 1, enableOfflineQueue: false, connectTimeout: 3000, commandTimeout: 2500 })`. In `NODE_ENV=production` without valid `REDIS_URL`, instantiates `UnavailableSecurityStore` (strict fail-closed; **never** falls back to in-memory). `LocalAtomicSecurityStore` throws if instantiated in `NODE_ENV=production` without `allowInTest: true`. |
| **Anonymous Session Signing** | `server/session.ts`, `server/config.ts`, `server.ts` (`POST /api/session`) | HMAC-SHA256 signed token bound to truncated HMAC of resolved client IP (`iph`). In `NODE_ENV=production`, requires `SESSION_SIGNING_SECRET.length >= 32` and rejects placeholders (`CHANGE_ME`, `MY_SESSION_SIGNING_SECRET`, `REPLACE_WITH_32_BYTE_RANDOM_HEX`, `secret`, `dev-secret`); otherwise fails closed (`503`) on `/api/session`, `/api/ai/*`, and `/api/ready`. |
| **Reverse-Proxy Trust** | `server/proxyTrust.ts` (`createClientIdentityResolver`, `parseTrustedProxyCidrs`), `server.ts` | Express `trust proxy` is disabled (`app.set('trust proxy', false)`). Walks `X-Forwarded-For` (or RFC 7239 `Forwarded`) right-to-left ONLY when `PROXY_TRUST_MODE === 'trusted_proxies'`, `TRUSTED_PROXY_IPS` parses to >=1 CIDR, and `req.socket.remoteAddress` matches `TRUSTED_PROXY_IPS`. Also derives `isHttps` (which gates `Strict-Transport-Security`) from rightmost `X-Forwarded-Proto` ONLY when the socket peer is trusted. |
| **Rate Limiting & Outage Policy** | `server/securityStore.ts` (`LUA_RATE_LIMIT`), `server.ts` | Atomic Redis fixed-window Lua script (`INCR` + `PEXPIRE`). Billable routes (`/api/ai/*`, `/api/session`) ALWAYS fail closed (`503 SECURITY_STORE_UNAVAILABLE`) on store outage. Non-billable `/api/air-quality` obeys `NON_BILLABLE_OUTAGE_POLICY` (`allow_degraded` sets `X-RateLimit-Degraded: true`; `fail_closed` returns `503`). |
| **AI Budget, Concurrency & Cooldown** | `server/securityStore.ts` (`LUA_RESERVE_BUDGET`, `LUA_RECONCILE_BUDGET`, `LUA_ACQUIRE_CONCURRENCY`), `server/geminiSchemas.ts` (`extractActualUsageUnits`), `server.ts` | Atomically reserves conservative integer units against UTC-day (`bb:budget:daily:YYYY-MM-DD`) and UTC-month (`bb:budget:monthly:YYYY-MM`) keys before calling Gemini, then reconciles against `response.usageMetadata.totalTokenCount` (or summed prompt+candidate+thought tokens; falls back to reserved units if telemetry is absent; reconciles to `0` if upstream fails before response). Enforces per-session & global leased concurrency slots (`ZSET`) and per-session duplicate cooldown (`SET PX NX`). |
| **CSP & Security Headers** | `server.ts` (`buildHtmlCsp`), `index.html` | `index.html` has zero inline scripts. In `NODE_ENV=production`, HTML routes emit `script-src 'self'` (no `'unsafe-inline'`, no `'unsafe-eval'`), `object-src 'none'`, `base-uri 'self'`, `form-action 'self'`, and `frame-ancestors ${CSP_FRAME_ANCESTORS}` (emitting `X-Frame-Options: DENY` when `CSP_FRAME_ANCESTORS === "'none'"`). `CSP_REPORT_ONLY=true` switches header to `Content-Security-Policy-Report-Only`. |
| **Open-Meteo Cache** | `server/openMeteoCache.ts` | Per-instance bounded LRU + TTL cache keyed on 2-decimal coordinate grid (`~1.1 km`) with single-flight promise coalescing. Never caches upstream errors/timeouts/malformed responses. |
| **HTTP Server & Lifecycle** | `server.ts` (`startServer`, `GET /api/health`, `GET /api/ready`), `Dockerfile` | Sets `server.keepAliveTimeout`, `server.headersTimeout` (clamped `>= keepAliveTimeout + 1000`), `server.requestTimeout`. Checks `dist/index.html` once at startup. On `SIGTERM`/`SIGINT`, flips `/api/ready` to `503`, rejects new API requests with `503`, closes idle keep-alive sockets (`closeIdleConnections()`), drains in-flight requests up to `SHUTDOWN_GRACE_MS`, then runs `securityStore.close()` (2s `QUIT` race). |

> **AI Studio Publish UI Classification Note**: Google AI Studio's Publish dialog displays a generic `Secret value` input placeholder for custom environment variables. Only **2** of the 36 variables (`SESSION_SIGNING_SECRET` and `REDIS_URL`) are true secrets that **must** be managed via Google Cloud Secret Manager. The remaining **34** variables are ordinary non-secret configuration values (plus `GEMINI_API_KEY`, which is a secret managed via AI Studio / Secret Manager). Never place any secret in a `VITE_*` frontend variable.

---

## 2. Complete 36-Variable Environment Matrix

> **Restart / Revision Rule**: Because `loadServerConfig()` reads `process.env` once during `createAppBundle()` at server startup, **every** environment variable or secret version change requires deploying a **new Cloud Run revision** (or container restart) to take effect.

| # | Variable Name | Type | Req / Opt (Prod) | Source Default | Accepted Values / Bounds | Units | Recommended Cloud Run Prod Value | Secret or Config | New Revision Required | Consequences of Missing or Invalid Value |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 1 | `SESSION_SIGNING_SECRET` | string | **Required** | `null` in prod *(ephemeral in dev only)* | `>= 32` chars; must not equal `CHANGE_ME`, `MY_SESSION_SIGNING_SECRET`, `REPLACE_WITH_32_BYTE_RANDOM_HEX`, `secret`, or `dev-secret` | characters (recommend 32 random bytes = 64 hex chars) | **Secret Manager ref** (`projects/<PROJECT>/secrets/session-signing-secret:latest`) | **Secret** | Yes | Missing/short/placeholder in prod: `/api/session`, `/api/ai/*`, and `/api/ready` **fail closed with HTTP `503`**. |
| 2 | `SESSION_TTL_SECONDS` | integer | Optional | `1800` | `60` – `7200` | seconds | `1800` | Config | Yes | Missing/out-of-range silently reverts to `1800` (30 min). Very low values increase `/api/session` churn; higher values extend stolen-token lifetime. |
| 3 | `ALLOWED_ORIGINS` | CSV string | Optional *(recommended if custom domain / separate frontend origin)* | `""` (`[]`) | Comma-separated exact `http(s)://host[:port]` origins; **no wildcards (`*`)**, no trailing slash | origin URLs | **Depends on deployed URL**: `https://<deployed-service>.run.app` (plus custom HTTPS domain if mapped) | Config | Yes | Missing: same-host requests still pass via `Host` comparison, but requests where proxy rewrites `Host` or from a secondary domain fail with `403 ORIGIN_NOT_ALLOWED`. Malformed entries never match. |
| 4 | `REDIS_URL` | URI string | **Required** | `null` in prod *(dev memory in non-prod only)* | Must start with `redis://` or `rediss://` and not equal `MY_REDIS_URL` | Redis connection URI | **Secret Manager ref** (`projects/<PROJECT>/secrets/redis-url:latest`) — depends on Redis provisioning | **Secret** *(contains password/auth token)* | Yes | Missing/invalid scheme in prod: instantiates `UnavailableSecurityStore` (never falls back to memory). `/api/session`, `/api/ai/*`, and `/api/ready` **fail closed with HTTP `503`**. |
| 5 | `NON_BILLABLE_OUTAGE_POLICY` | enum string | Optional | `'allow_degraded'` | `'allow_degraded'` \| `'fail_closed'` *(case-insensitive)* | enum | `'allow_degraded'` *(or `'fail_closed'` if strict abuse blocking on `/api/air-quality` is preferred over weather availability)* | Config | Yes | Missing/unrecognized value silently reverts to `'allow_degraded'`. Affects `/api/air-quality` **only** during Redis outage; billable `/api/ai/*` ALWAYS fails closed (`503`). |
| 6 | `DEV_MAX_TRACKED_KEYS` | integer | Optional *(unused in prod with Redis)* | `5000` | `100` – `50000` | keys | `5000` *(ignored by `RedisSecurityStore` in production)* | Config | Yes | Missing/out-of-range reverts to `5000`. Has **no effect** when `REDIS_URL` is configured. |
| 7 | `PROXY_TRUST_MODE` | enum string | **Required review** | `'direct'` | `'direct'` \| `'trusted_proxies'` *(case-insensitive)* | enum | **Depends on verified proxy topology** (see §3.D & §4 — do NOT guess!) | Config | Yes | Missing/unrecognized reverts to `'direct'`. Under Cloud Run GFE, `'direct'` ignores `X-Forwarded-For`/`X-Forwarded-Proto` (causing all users behind one GFE peer to share one IP rate-limit bucket and disabling HSTS). Setting `'trusted_proxies'` with wrong CIDRs either ignores headers (if peer doesn't match) or enables IP spoofing (if overly broad). |
| 8 | `TRUSTED_PROXY_IPS` | CSV IP/CIDR string | **Required if `PROXY_TRUST_MODE=trusted_proxies`** | `""` (`[]`) | Comma-separated valid IPv4/IPv6 addresses or CIDR blocks (e.g. `a.b.c.d/n`); invalid items skipped; **never `0.0.0.0/0`** | IP/CIDR list | **Depends on verified proxy topology** — exact observed Cloud Run socket peer / LB CIDRs only | Config | Yes | Empty/all-invalid entries cause `compiledCidrs.length === 0`, which safely degrades to ignoring forwarding headers. Overly broad CIDRs allow external clients to spoof `X-Forwarded-For` and bypass IP rate limits / session IP binding. |
| 9 | `TRUSTED_PROXY_MAX_HOPS` | integer | Optional *(review with proxy topology)* | `2` | `1` – `10` | proxy hops | **Depends on verified proxy topology**: `1` (Cloud Run GFE only) or `2` (External HTTPS LB + Cloud Run GFE) | Config | Yes | Missing/out-of-range reverts to `2`. Too small stops walking at an internal proxy IP instead of the client IP; too large is safe only if trusted CIDRs are tightly scoped (walk stops at first non-trusted IP). |
| 10 | `RATE_LIMIT_SESSION_PER_IP_HOUR` | integer | Optional | `30` | `1` – `500` | requests / IP / hour | `30` | Config | Yes | Missing/out-of-range reverts to `30`. Too low blocks legitimate shared-NAT Indian urban/office users; too high eases automated session minting. |
| 11 | `RATE_LIMIT_AIR_QUALITY_PER_IP_MIN` | integer | Optional | `60` | `1` – `1000` | requests / IP / minute | `60` | Config | Yes | Missing/out-of-range reverts to `60`. Controls per-IP `/api/air-quality` traffic ahead of `OpenMeteoCache`. |
| 12 | `RATE_LIMIT_AI_PER_IP_MIN` | integer | Optional | `12` | `1` – `200` | requests / IP / minute | `12` *(or lower during initial rollout, e.g. `8`)* | Config | Yes | Missing/out-of-range reverts to `12`. Protects `/api/ai/briefing` + `/api/ai/ask` combined per client IP. |
| 13 | `RATE_LIMIT_AI_BRIEFING_PER_SESSION_MIN` | integer | Optional | `6` | `1` – `60` | requests / session / minute | `6` | Config | Yes | Missing/out-of-range reverts to `6`. Caps briefing generation per anonymous session. |
| 14 | `RATE_LIMIT_AI_ASK_PER_SESSION_MIN` | integer | Optional | `8` | `1` – `60` | requests / session / minute | `8` | Config | Yes | Missing/out-of-range reverts to `8`. Caps Q&A calls per anonymous session. |
| 15 | `RATE_LIMIT_AI_GLOBAL_MIN` | integer | Optional | `120` | `1` – `10000` | requests / minute (all instances) | `120` *(adjust to Gemini API RPM quota & expenditure decision)* | Config | Yes | Missing/out-of-range reverts to `120`. Global fleet-wide throttle across all Cloud Run instances via Redis. |
| 16 | `AI_DAILY_BUDGET_UNITS` | integer | **Required operator decision** | `100000` | `1000` – `100000000` | token-equivalent units / UTC day | **Expenditure decision required** *(pilot recommendation: start conservative e.g. `100000` until real token burn is measured)* | Config | Yes | Missing/out-of-range reverts to `100000` (~40 conservative briefing reservations or ~200–300 reconciled calls). If set too low, `/api/ai/*` returns `503 DAILY_BUDGET_EXHAUSTED` (UI uses local fallback); if set too high without GCP billing caps, risks unintended spend. |
| 17 | `AI_MONTHLY_BUDGET_UNITS` | integer | **Required operator decision** | `2000000` | `1000` – `1000000000` | token-equivalent units / UTC month | **Expenditure decision required** *(must be `>= AI_DAILY_BUDGET_UNITS`; pilot recommendation: `2000000`)* | Config | Yes | Missing/out-of-range reverts to `2000000`. Exhaustion returns `503 MONTHLY_BUDGET_EXHAUSTED` until next UTC month. |
| 18 | `AI_BRIEFING_RESERVATION_UNITS` | integer | Optional *(review with budget)* | `2500` | `100` – `100000` | token-equivalent units / call (pre-reserved) | `2500` | Config | Yes | Missing/out-of-range reverts to `2500`. Must be `<= AI_DAILY_BUDGET_UNITS` and `<= AI_MONTHLY_BUDGET_UNITS` or every briefing call will be blocked immediately. Reconciled to `usageMetadata.totalTokenCount` post-call (retained in full if telemetry missing). |
| 19 | `AI_ASK_RESERVATION_UNITS` | integer | Optional *(review with budget)* | `1800` | `100` – `100000` | token-equivalent units / call (pre-reserved) | `1800` | Config | Yes | Missing/out-of-range reverts to `1800`. Same atomic reservation & reconciliation semantics as briefing. |
| 20 | `AI_MAX_GLOBAL_CONCURRENCY` | integer | Optional | `10` | `1` – `500` | simultaneous in-flight Gemini calls (all instances) | `10` | Config | Yes | Missing/out-of-range reverts to `10`. Prevents burst fan-out to Gemini across autoscaled Cloud Run instances. |
| 21 | `AI_MAX_SESSION_CONCURRENCY` | integer | Optional | `2` | `1` – `20` | simultaneous in-flight Gemini calls / session | `2` | Config | Yes | Missing/out-of-range reverts to `2`. Blocks parallel request flooding from a single session (`429 AI_CONCURRENCY_LIMIT`). |
| 22 | `AI_MAX_INPUT_CHARS` | integer | Optional | `4000` | `500` – `20000` | characters (serialized context JSON + question) | `4000` | Config | Yes | Missing/out-of-range reverts to `4000`. Oversized server-built prompts fail with `400 AI_INPUT_TOO_LARGE`. |
| 23 | `AI_CONCURRENCY_LEASE_MS` | integer | Optional | `30000` | `5000` – `120000` | milliseconds | `30000` *(must remain `>= GEMINI_DEADLINE_MS`)* | Config | Yes | Missing/out-of-range reverts to `30000`. Self-healing ZSET slot TTL if an instance crashes mid-request. Setting `< GEMINI_DEADLINE_MS` could expire active slots prematurely. |
| 24 | `AI_DUPLICATE_COOLDOWN_MS` | integer | Optional | `5000` | `0` – `60000` | milliseconds (`0` disables) | `5000` | Config | Yes | Missing/out-of-range reverts to `5000`. `0` disables duplicate-request suppression; values too high annoy users retrying after transient errors. |
| 25 | `CSP_REPORT_ONLY` | boolean string | Optional | `'false'` | `'true'` \| `'false'` *(exact lowercase `'true'` enables report-only)* | boolean | `'true'` for initial staging rollout, then **`'false'`** (enforcing) for production | Config | Yes | Missing/anything other than `'true'` enforces `Content-Security-Policy`. Leaving `'true'` in production disables browser CSP blocking. |
| 26 | `CSP_FRAME_ANCESTORS` | CSP source-list string | Optional *(review embedding model)* | `'none'` in prod | Valid CSP `frame-ancestors` value (e.g. `'none'`, `'self'`, explicit `https://` origins; **never `*`**) | CSP directive value | **`'none'`** for standalone Cloud Run *(enter raw `'none'` with single quotes ONLY — NO outer double quotes in Cloud Run UI; only add `https://aistudio.google.com` if AI Studio iframe embedding is intentionally required)* | Config | Yes | Missing in prod defaults safely to `'none'` (+ `X-Frame-Options: DENY`). Pasting `"'none'"` with outer double quotes in Cloud Run UI emits an invalid CSP directive and suppresses `X-Frame-Options: DENY`. |
| 27 | `OPEN_METEO_CACHE_TTL_MS` | integer | Optional | `300000` | `10000` – `1800000` | milliseconds | `300000` (5 minutes) | Config | Yes | Missing/out-of-range reverts to `300000`. Lower increases Open-Meteo upstream load; higher increases reading staleness (`X-Cache-Age`). |
| 28 | `OPEN_METEO_CACHE_MAX_ENTRIES` | integer | Optional | `200` | `10` – `5000` | LRU cache entries / instance | `200` | Config | Yes | Missing/out-of-range reverts to `200`. Bounds per-instance RAM for cached coordinate grids. |
| 29 | `OPEN_METEO_TIMEOUT_MS` | integer | Optional | `8500` | `1000` – `30000` | milliseconds | `8500` | Config | Yes | Missing/out-of-range reverts to `8500`. Aborts hung Open-Meteo calls with `504 UPSTREAM_TIMEOUT` (never cached). |
| 30 | `GEMINI_DEADLINE_MS` | integer | Optional | `25000` | `2000` – `60000` | milliseconds | `25000` *(must remain `< HTTP_REQUEST_TIMEOUT_MS` and `< Cloud Run request timeout`)* | Config | Yes | Missing/out-of-range reverts to `25000`. Hard end-to-end ceiling across primary + failover Gemini attempts. |
| 31 | `GEMINI_FIRST_ATTEMPT_TIMEOUT_MS` | integer | Optional | `12000` | `1000` – `30000` | milliseconds | `12000` *(keep `<= 50%` of `GEMINI_DEADLINE_MS` so failover has headroom)* | Config | Yes | Missing/out-of-range reverts to `12000`. If set `>= GEMINI_DEADLINE_MS`, failover to `gemini-3.1-flash-lite` will never have headroom to execute. |
| 32 | `GEMINI_RETRY_DELAY_MS` | integer | Optional | `800` | `0` – `5000` | milliseconds | `800` | Config | Yes | Missing/out-of-range reverts to `800`. Base backoff (+ up to `min(250, delay)` jitter) before failover attempt. |
| 33 | `HTTP_KEEP_ALIVE_TIMEOUT_MS` | integer | Optional | `65000` | `5000` – `600000` | milliseconds | `65000` *(direct Cloud Run; if behind External Application LB with 600s backend keep-alive, raise up to `600000`)* | Config | Yes | Missing/out-of-range reverts to `65000`. Must exceed upstream proxy idle keep-alive timeout to avoid `502` reset races. |
| 34 | `HTTP_HEADERS_TIMEOUT_MS` | integer | Optional | `66000` | `6000` – `610000` *(code enforces `>= HTTP_KEEP_ALIVE_TIMEOUT_MS + 1000`)* | milliseconds | `66000` *(or `keepAlive + 1000` if raised)* | Config | Yes | Missing/out-of-range reverts to `max(keepAlive + 1000, 66000)`. Prevents Node keep-alive/headers timeout race. |
| 35 | `HTTP_REQUEST_TIMEOUT_MS` | integer | Optional | `35000` | `10000` – `120000` | milliseconds | `35000` *(or `40000` to add margin for worst-case serial Open-Meteo MISS `8.5s` + Gemini `25s`; keep `--min-instances=1` for warm cache)* | Config | Yes | Missing/out-of-range reverts to `35000`. If `< GEMINI_DEADLINE_MS`, Node prematurely terminates valid Gemini requests. |
| 36 | `SHUTDOWN_GRACE_MS` | integer | Optional *(Cloud Run–critical)* | `30000` | `5000` – `120000` | milliseconds | **`7500`** on Google Cloud Run *(Cloud Run enforces a hard 10s `SIGTERM → SIGKILL` window; `7500ms` leaves `2500ms` for `securityStore.close()` Redis `QUIT`)* | Config | Yes | Missing/out-of-range reverts to `30000`. Leaving `30000` on Cloud Run causes Cloud Run to `SIGKILL` the container at `10000ms` before `closeAllConnections()` and clean Redis `QUIT` execute. |

### Companion Platform-Managed Variables (Read by Runtime / Build, Outside the 36-Variable List)

| Variable Name | Managed By | Prod Requirement | Notes |
| --- | --- | --- | --- |
| `NODE_ENV` | `Dockerfile` (`ENV NODE_ENV=production`) / Cloud Run | **Required (`production`)** | Activates fail-closed Redis/secret checks, production static serving, and strict `script-src 'self'` CSP. |
| `PORT` | **Cloud Run reserved** (injected automatically) | Do **not** set manually in Cloud Run | Cloud Run injects `PORT` (default `8080` unless container port is set to `3000`). `server/config.ts` binds `0.0.0.0:${PORT}`. |
| `GEMINI_API_KEY` | Google AI Studio / Secret Manager | Required for live Gemini AI (**Secret**) | Read only in `server.ts`. Never expose via `VITE_*`. |
| `NODE_EXTRA_CA_CERTS` | Cloud Run env + mounted CA cert (optional) | Required **only** if using Memorystore with private-CA `rediss://` TLS | Native Node.js TLS env var so `ioredis` trusts Google Memorystore's private server CA without modifying application code. |
| `APP_URL` | AI Studio runtime metadata | Optional | Not read by `server/config.ts`; informational metadata in `.env.example`. |
| `DISABLE_HMR` | AI Studio dev environment | Dev-only (`vite.config.ts`) | Not used when `NODE_ENV=production`. |

---

## 3. Deep-Dive on Critical Variables

### 3.1 AI Budget & Reservation Units (`AI_DAILY_BUDGET_UNITS`, `AI_MONTHLY_BUDGET_UNITS`, `AI_BRIEFING_RESERVATION_UNITS`, `AI_ASK_RESERVATION_UNITS`)

- **What a "unit" actually is in code**: In `server/securityStore.ts` (`LUA_RESERVE_BUDGET` / `LUA_RECONCILE_BUDGET`) and `server/geminiSchemas.ts` (`extractActualUsageUnits`), units are **abstract integer token-equivalent units** — **NOT** INR, USD, or any currency.
- **Exact lifecycle per Gemini request**:
  1. Before invoking Gemini, Redis atomically verifies `(dailyUsed + reservedUnits) <= AI_DAILY_BUDGET_UNITS` and `(monthlyUsed + reservedUnits) <= AI_MONTHLY_BUDGET_UNITS` and increments both counters by `reservedUnits` (`2500` for briefing, `1800` for Q&A).
  2. After Gemini responds, `extractActualUsageUnits()` reads `response.usageMetadata.totalTokenCount` (or `promptTokenCount + candidatesTokenCount + thoughtsTokenCount`).
  3. Redis atomically reconciles the delta (`actualUnits - reservedUnits`).
  4. **Conservative fallback**: If `usageMetadata` is missing or non-positive, the full `reservedUnits` remains charged so missing telemetry never undercounts usage. If the upstream call throws before returning a response, `actualUnits = 0` releases the unused reservation.
- **Relationship to real Gemini billing (No invented currency conversion)**:
  - Gemini billing charges different per-token rates for **input tokens**, **output tokens**, and **thinking tokens**, and rates vary by model (`gemini-4-hydrogen` vs `gemini-3.1-flash-lite`) and pricing tier.
  - Because `totalTokenCount` aggregates all token types into one integer, `AI_DAILY_BUDGET_UNITS` and `AI_MONTHLY_BUDGET_UNITS` function as a **conservative token-volume circuit breaker**, not an exact rupee/dollar meter.
  - **Operator Requirement**: Measure actual token consumption during pilot traffic, consult the current official Google AI / Gemini API pricing schedule for your selected tier/region, choose your target daily/monthly unit ceilings accordingly, and **independently configure hard Google Cloud Billing budgets, alerts, and Gemini API quota caps** before enabling paid production billing.

### 3.2 Reverse-Proxy Trust (`PROXY_TRUST_MODE`, `TRUSTED_PROXY_IPS`, `TRUSTED_PROXY_MAX_HOPS`)

- **Why you must NOT guess Cloud Run proxy settings**:
  - `server/proxyTrust.ts` checks `isIpInTrustedList(req.socket.remoteAddress, compiledCidrs)` before trusting `X-Forwarded-For`, `Forwarded`, or `X-Forwarded-Proto`.
  - On Google Cloud Run, TLS terminates at Google Front End (GFE), which forwards HTTP to the container over an internal Google-managed proxy/sidecar socket address whose exact IP/CIDR depends on your Cloud Run execution environment and whether a Google Cloud External Application Load Balancer / Cloud Armor / Cloudflare sits in front.
  - **Consequences of misconfiguration**:
    - Leaving `PROXY_TRUST_MODE=direct` behind GFE causes all clients arriving through the same GFE peer socket to share a single rate-limit bucket and suppresses `Strict-Transport-Security` (HSTS).
    - Setting `TRUSTED_PROXY_IPS=0.0.0.0/0` allows arbitrary callers to spoof `X-Forwarded-For`, bypassing per-IP rate limits and session IP binding.
- **Mandatory Topology Verification Procedure**:
  1. Deploy the initial Cloud Run revision with `PROXY_TRUST_MODE=direct` (safe default: never trusts spoofed headers) and AI billing paused/low-budget.
  2. Inspect your Cloud Run request logs (or a temporary diagnostic check in staging) to observe the exact `req.socket.remoteAddress` delivered to Node.js and the exact structure of `X-Forwarded-For` (e.g., `clientIp` for direct Cloud Run GFE = `1` hop; `clientIp, lbIp` for External Application Load Balancer + Cloud Run = `2` hops).
  3. Set `PROXY_TRUST_MODE=trusted_proxies`, `TRUSTED_PROXY_IPS` to **only** the verified proxy CIDR(s), and `TRUSTED_PROXY_MAX_HOPS` to `1` (GFE only) or `2` (External LB + GFE).
  4. Verify in staging that sending a spoofed `X-Forwarded-For: 1.2.3.4` header from an external client **cannot** bypass rate limiting (because right-to-left walking stops at the real client IP appended by GFE).

### 3.3 `NON_BILLABLE_OUTAGE_POLICY` & `CSP_FRAME_ANCESTORS`

- **`NON_BILLABLE_OUTAGE_POLICY`**: Controls **only** `GET /api/air-quality` when Redis is unreachable.
  - `'allow_degraded'` (recommended for public weather continuity): serves cached/proxied Open-Meteo data with `X-RateLimit-Degraded: true` during brief Redis failovers while `/api/ai/*` and `/api/session` strictly stay fail-closed (`503`).
  - `'fail_closed'`: returns `503 SECURITY_STORE_UNAVAILABLE` on `/api/air-quality` as well during Redis outages.
- **`CSP_FRAME_ANCESTORS`**:
  - Production default `'none'` emits `frame-ancestors 'none'` AND `X-Frame-Options: DENY` (strongest clickjacking protection for standalone Cloud Run apps).
  - If your deployment intentionally embeds the app in Google AI Studio's preview/shared iframe, set explicitly to `'self' https://aistudio.google.com` (never `*`).

---

## 4. Google Cloud Infrastructure Setup

### A. Google AI Studio Automatic Gemini API Key Configuration

1. When publishing from **Google AI Studio Build → Publish → Google Cloud Run**, AI Studio provisions/binds `GEMINI_API_KEY` automatically on the target Cloud Run service (typically via a managed Secret Manager reference or service runtime secret).
2. **Verify after publish** that `GEMINI_API_KEY`:
   - Exists ONLY on the Cloud Run backend service (never in any `VITE_*` build arg or client bundle),
   - Is **not** the literal placeholder `MY_GEMINI_API_KEY`, and
   - Is backed by a Google Cloud project with **hard billing alerts and Gemini API rate/spend quota limits** configured BEFORE opening public traffic.
3. If migrating the Cloud Run service to standalone `gcloud` / CI/CD management later, store `GEMINI_API_KEY` in Google Cloud Secret Manager (`gemini-api-key`) and reference it additively with `--update-secrets="GEMINI_API_KEY=gemini-api-key:latest"`. **NEVER run bare `--set-secrets` without listing all existing secrets**, because `--set-secrets` replaces and removes existing secret bindings (including AI Studio's managed `GEMINI_API_KEY`).

### B. Google Cloud Secret Manager (`SESSION_SIGNING_SECRET`, `REDIS_URL`, optional `memorystore-ca-pem`)

Full step-by-step `gcloud` commands, least-privilege IAM instructions, and safe revision inspection commands (without printing secret values) are provided in [`SECRET_MANAGER_SETUP_GUIDE.md`](./SECRET_MANAGER_SETUP_GUIDE.md). Summary:
- Create a dedicated Cloud Run runtime service account (e.g., `breathebetter-run-sa@<PROJECT_ID>.iam.gserviceaccount.com`) instead of using the overly broad Compute Engine default service account.
- Create Secret Manager secrets: `session-signing-secret` (`openssl rand -hex 32`), `redis-url` (your provisioned `rediss://` or `redis://` URI), and (if using Memorystore `SERVER_AUTHENTICATION` TLS) `memorystore-ca-pem`.
- Grant `roles/secretmanager.secretAccessor` scoped **per secret** (not project-wide) to the Cloud Run runtime service account.
- Mount secrets additively on Cloud Run via **`--update-secrets`** (preserving AI Studio's `GEMINI_API_KEY` binding):
  `--update-secrets="SESSION_SIGNING_SECRET=session-signing-secret:latest,REDIS_URL=redis-url:latest"` (plus `,/etc/redis/ca.pem=memorystore-ca-pem:latest` and `--update-env-vars="NODE_EXTRA_CA_CERTS=/etc/redis/ca.pem"` when using Memorystore TLS).

### C. Redis Provisioning & Connectivity

Full architecture, Memorystore Direct VPC egress instructions, TLS/CA verification against `server/securityStore.ts`, and distributed rate-limit verification steps are provided in [`REDIS_CONNECTIVITY_GUIDE.md`](./REDIS_CONNECTIVITY_GUIDE.md). Key findings from `server/securityStore.ts`:
- `ioredis` connects with `enableOfflineQueue: false`, `connectTimeout: 3000`, `commandTimeout: 2500`, and supports `redis://` and `rediss://` URIs with embedded password/ACL credentials.
- **Memorystore for Redis (Standard Tier HA)** with **Direct VPC Egress** on Cloud Run is the recommended Google Cloud–native option (same region as Cloud Run, e.g. `asia-southeast1`, eviction policy `noeviction` or `volatile-ttl` — **never** `allkeys-lru`).
- **TLS CA Compatibility Finding**: Because `server/securityStore.ts` constructs `new Redis(redisUrl, ...)` without a custom `tls.ca` field, connecting to Memorystore with In-Transit Encryption (`SERVER_AUTHENTICATION`, which uses a Google-managed private CA) requires mounting the Memorystore server CA PEM secret (`memorystore-ca-pem`) at `/etc/redis/ca.pem` and setting Node's built-in `NODE_EXTRA_CA_CERTS=/etc/redis/ca.pem` (no app code change needed). Alternatively, managed Redis services presenting a publicly trusted CA certificate work out of the box over `rediss://`.

### D. Cloud Run Service & Container Build Configuration

1. **Reproducible Container Build (`Dockerfile`)**: Uses a single package manager (`oven/bun:1-alpine` with `bun install --frozen-lockfile` for build and `bun install --frozen-lockfile --production` for production dependencies against `bun.lock`), copying only production `node_modules`, `dist/`, and required server `.ts` files (no tests) into `node:22-alpine` (`USER node`, `CMD ["node", "server.ts"]`).
2. **Container Port**: Match Cloud Run container port to `3000` (matching `Dockerfile` `EXPOSE 3000`), or leave default `8080` since `server/config.ts` honours injected `PORT`. Never manually set `PORT` in `--update-env-vars`.
3. **Service Identity**: Assign the dedicated least-privilege runtime service account (`--service-account=breathebetter-run-sa@<PROJECT_ID>.iam.gserviceaccount.com`).
4. **Cloud Run Probes**:
   - **Startup Probe** (gates initial traffic routing to a new revision on Cloud Run): HTTP `GET /api/ready` — returns `200` only when Redis is reachable (`PING === PONG`), `SESSION_SIGNING_SECRET` is configured, and `dist/index.html` exists; returns `503` otherwise. *(Note: Standard single-container Cloud Run uses Startup Probes rather than a separate Kubernetes `readinessProbe` resource; `/api/ready` can also back Cloud Monitoring uptime checks or External LB health checks.)*
   - **Liveness Probe**: HTTP `GET /api/health` — returns `200` while the Node event loop is healthy (does **not** fail on transient Redis blips, avoiding restart storms).
5. **Scaling, Concurrency & Timeouts**:
   - `--timeout=60` (strictly `> HTTP_REQUEST_TIMEOUT_MS=35000` and `> GEMINI_DEADLINE_MS=25000`).
   - `--concurrency=80` (Express async I/O handles 80 concurrent requests easily; Redis enforces `AI_MAX_GLOBAL_CONCURRENCY=10` fleet-wide).
   - `--min-instances=1` (recommended for production to avoid cold-start latency and keep per-instance `OpenMeteoCache` warm so `/api/ai/*` avoids serial Open-Meteo MISS + Gemini timeout stacking) and `--max-instances=10` (caps maximum blast radius during traffic spikes).
   - `--cpu=1 --memory=512Mi` (ample for Node 22 + Express + `ioredis` + 200-entry `OpenMeteoCache`).
   - Set `SHUTDOWN_GRACE_MS=7500` so Node drains and runs `Redis.quit()` cleanly inside Cloud Run's fixed 10-second `SIGTERM` window.

---

## 5. Configuration Grouping by Operational Dependency

### Group 1 — Ready to Configure Immediately (25 Variables)

`NODE_ENV=production` (in `Dockerfile`) plus:
- `SESSION_TTL_SECONDS=1800`
- `NON_BILLABLE_OUTAGE_POLICY=allow_degraded`
- `DEV_MAX_TRACKED_KEYS=5000`
- `RATE_LIMIT_SESSION_PER_IP_HOUR=30`
- `RATE_LIMIT_AIR_QUALITY_PER_IP_MIN=60`
- `RATE_LIMIT_AI_PER_IP_MIN=12`
- `RATE_LIMIT_AI_BRIEFING_PER_SESSION_MIN=6`
- `RATE_LIMIT_AI_ASK_PER_SESSION_MIN=8`
- `AI_MAX_GLOBAL_CONCURRENCY=10`
- `AI_MAX_SESSION_CONCURRENCY=2`
- `AI_MAX_INPUT_CHARS=4000`
- `AI_CONCURRENCY_LEASE_MS=30000`
- `AI_DUPLICATE_COOLDOWN_MS=5000`
- `CSP_REPORT_ONLY=true` *(for initial staging rollout; flip to `false` before production launch)*
- `OPEN_METEO_CACHE_TTL_MS=300000`
- `OPEN_METEO_CACHE_MAX_ENTRIES=200`
- `OPEN_METEO_TIMEOUT_MS=8500`
- `GEMINI_DEADLINE_MS=25000`
- `GEMINI_FIRST_ATTEMPT_TIMEOUT_MS=12000`
- `GEMINI_RETRY_DELAY_MS=800`
- `HTTP_KEEP_ALIVE_TIMEOUT_MS=65000`
- `HTTP_HEADERS_TIMEOUT_MS=66000`
- `HTTP_REQUEST_TIMEOUT_MS=35000`
- `SHUTDOWN_GRACE_MS=7500`
- Plus `SESSION_SIGNING_SECRET` (**Secret Manager — operator generates via `openssl rand -hex 32`** — ready to generate immediately, zero external infrastructure dependency).

*(Exact partition across all 36 variables: `25 + 2 + 1 + 3 + 5 = 36`.)*

### Group 2 — Dependent on Deployed Cloud Run URL / Embedding Model (2 Variables)

- `ALLOWED_ORIGINS` — Set to exact deployed Cloud Run HTTPS origin (and custom HTTPS domain if configured), comma-separated, no wildcards.
- `CSP_FRAME_ANCESTORS` — `'none'` for standalone Cloud Run; add explicit `https://aistudio.google.com` ONLY if AI Studio iframe embedding is required.

### Group 3 — Dependent on Redis Provisioning (1 Variable + optional `NODE_EXTRA_CA_CERTS`)

- `REDIS_URL` — Stored in Secret Manager (`redis-url:latest`) once Memorystore for Redis (or compatible managed Redis) is provisioned and VPC egress / TLS CA connectivity is verified.

### Group 4 — Dependent on Actual Observed Proxy Topology (3 Variables)

- `PROXY_TRUST_MODE` — Verify real `req.socket.remoteAddress` behind Cloud Run GFE / External LB before switching from safe default `direct` to `trusted_proxies`.
- `TRUSTED_PROXY_IPS` — Exact verified CIDR(s) of trusted Cloud Run / LB proxy peers only (never guessed, never `0.0.0.0/0`).
- `TRUSTED_PROXY_MAX_HOPS` — Exact verified hop count (`1` for GFE only, `2` for External LB + GFE).

### Group 5 — Requiring an Operator Expenditure Decision (5 Variables)

- `AI_DAILY_BUDGET_UNITS` — Daily UTC token-equivalent ceiling (default `100000`).
- `AI_MONTHLY_BUDGET_UNITS` — Monthly UTC token-equivalent ceiling (default `2000000`).
- `AI_BRIEFING_RESERVATION_UNITS` — Pre-call reservation per briefing (default `2500`).
- `AI_ASK_RESERVATION_UNITS` — Pre-call reservation per Q&A (default `1800`).
- `RATE_LIMIT_AI_GLOBAL_MIN` — Fleet-wide Gemini RPM ceiling (default `120`; align with Gemini API tier RPM and spend tolerance).

---

## 6. Companion Deliverables

1. [`.env.example`](./.env.example) — Complete safe-placeholder environment template covering all 36 variables + runtime variables.
2. [`PRODUCTION_ENV_CHECKLIST.md`](./PRODUCTION_ENV_CHECKLIST.md) — Pre-deployment sign-off checklist for all 36 variables and secret references.
3. [`SECRET_MANAGER_SETUP_GUIDE.md`](./SECRET_MANAGER_SETUP_GUIDE.md) — Step-by-step Google Cloud Secret Manager and IAM service identity setup.
4. [`REDIS_CONNECTIVITY_GUIDE.md`](./REDIS_CONNECTIVITY_GUIDE.md) — Memorystore for Redis / managed Redis, Direct VPC egress, `ioredis` TLS/CA verification, and distributed rate-limit testing.
5. [`POST_DEPLOYMENT_VERIFICATION_CHECKLIST.md`](./POST_DEPLOYMENT_VERIFICATION_CHECKLIST.md) — Live Cloud Run verification battery required before enabling production AI billing or public traffic.
