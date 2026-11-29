# BreatheBetter India — Final Cloud Run Configuration Consistency Audit Report

**Release Verdict**: **`NOT PRODUCTION READY — CRITICAL & HIGH FINDINGS + LIVE RUNTIME GATES PENDING`**  
**Application Version**: `breathebetter-india@1.0.0-rc.1`  
**Authoritative Workspace**: `/app/applet`  
**Audit Execution Timestamp (UTC)**: `2026-11-26T10:11:16Z`  
**Source Code Modification Policy**: **Strict Read-Only on Application Code** (zero source files modified; only the three requested audit reports were created).

---

## 1. Scope & Audited Artifacts

### Application Source Files Audited
- `server/config.ts` (configuration parser, bounds, defaults, placeholder checks)
- `server/securityStore.ts` (`ioredis` client, 5 Lua scripts, `UnavailableSecurityStore`, `LocalAtomicSecurityStore`)
- `server/proxyTrust.ts` (CIDR parser, right-to-left proxy walker, HTTPS detection, IP hashing)
- `server/session.ts` (HMAC-SHA256 anonymous token issuance & verification)
- `server/geminiSchemas.ts` (structured JSON schemas, HTML sanitization, `extractActualUsageUnits`)
- `server/openMeteoCache.ts` (LRU/TTL single-flight cache)
- `server/aiContext.ts` (untrusted client payload rejection, authoritative context reconstruction)
- `server.ts` (Express routing, CSP, Origin check, Gemini failover, probes, HTTP timeouts, `SIGTERM` shutdown)
- `src/lib/apiClient.ts` (client fetch timeouts, in-memory Bearer token refresh, Open-Meteo fallback)
- `index.html`, `dist/index.html`, `dist/assets/*`, `vite.config.ts`, `package.json`, `Dockerfile`

### Deployment Documents Audited
1. `CLOUD_RUN_ENVIRONMENT_CONFIGURATION.md` (primary guide)
2. `.env.example` (supporting doc 1)
3. `PRODUCTION_ENV_CHECKLIST.md` (supporting doc 2)
4. `SECRET_MANAGER_SETUP_GUIDE.md` (supporting doc 3)
5. `REDIS_CONNECTIVITY_GUIDE.md` (supporting doc 4)
6. `POST_DEPLOYMENT_VERIFICATION_CHECKLIST.md` (supporting doc 5)
7. Cross-checked against earlier RC1 runbook `DEPLOYMENT_SECURITY_CONFIGURATION.md` and `Dockerfile` for cross-document conflicts.

### Protected Scientific Core Integrity (Unchanged)
- `src/lib/aqi.ts` SHA-256: `4e36460f9394932983b5f35b246811948a49f1de8726fe2f7c6fe96d31ae2639`
- `src/lib/impactCalculator.ts` SHA-256: `c1ae0d2c36dddf05ad6eba9a78daa84f07be53b691d0751196043c70daa7c360`

---

## 2. Executive Summary of Audit Classifications

| Check # | Audit Verification Area | Overall Classification | Highest Open Severity | Summary |
| --- | --- | --- | --- | --- |
| 1 | All 36 environment variables exist in `server/config.ts` | **PASS** *(1 Low doc arithmetic FAIL)* | Low | All 36 vars verified in `loadServerConfig()`; Group 1 heading in §5 says `(27 Variables)` while listing 25. |
| 2 | Every recommended value is within accepted range | **PASS** *(1 Medium quoting FAIL, 1 Low path FAIL)* | Medium | All 36 recommended values verified programmatically via `loadServerConfig()`; `CSP_FRAME_ANCESTORS="'none'"` quoting hazard for Cloud Run UI; `NODE_EXTRA_CA_CERTS` path mismatch across 2 docs. |
| 3 | Every required environment variable is documented | **FAIL** *(1 Critical `Dockerfile` build blocker, 1 Medium checklist omission)* | **Critical** | All `process.env` readers are documented, **but** `PRODUCTION_ENV_CHECKLIST.md` omits `NODE_EXTRA_CA_CERTS` / CA mount, and `Dockerfile` runs `npm ci` without `package-lock.json` (workspace has `bun.lock` only). |
| 4 | Secret Manager names match application variable names | **FAIL** *(High `--set-secrets` overwrite hazard; Medium missing CA secret guide)* | **High** | Env-var-to-secret names match code, **but** `CLOUD_RUN_ENVIRONMENT_CONFIGURATION.md` & `PRODUCTION_ENV_CHECKLIST.md` say `--set-secrets` (which wipes AI Studio's `GEMINI_API_KEY`!) whereas `SECRET_MANAGER_SETUP_GUIDE.md` says `--update-secrets`; `memorystore-ca-pem` setup is missing from `SECRET_MANAGER_SETUP_GUIDE.md`. |
| 5 | Redis URL, TLS, auth & connection settings match client | **NOT VERIFIED** *(Code-to-doc alignment: PASS; Live TLS/auth: NOT VERIFIED)* | **High** | Static `ioredis` options match docs exactly; live Memorystore `rediss://` + `NODE_EXTRA_CA_CERTS` TLS handshake & Direct VPC egress not verified against a live Redis server (`NO_LOCAL_REDIS`). |
| 6 | Redis Lua scripts & multi-key ops work on non-cluster Redis | **NOT VERIFIED** *(Static Lua audit: PASS; Live Redis 7.2 execution: NOT VERIFIED)* | **High** | All 5 Lua scripts + `MGET` are syntactically and semantically valid for non-cluster Redis 7.2; however, automated tests only exercise `LocalAtomicSecurityStore`, not a live Redis server. |
| 7 | Cloud Run proxy trust settings are not guessed / arbitrary | **FAIL / NOT VERIFIED** *(Cloud Run docs: PASS; earlier RC1 doc: FAIL; live topology: NOT VERIFIED)* | **High** | Code and Cloud Run docs refuse guessing CIDRs and forbid `0.0.0.0/0`; **but** earlier `DEPLOYMENT_SECURITY_CONFIGURATION.md:19` still gives a broad `10.0.0.0/8,172.16.0.0/12` example, `server.ts` has no diagnostic socket-IP log to aid staging discovery, and real Cloud Run GFE peer CIDRs are not yet observed. |
| 8 | AI token-equivalent budgets reconciled with `usageMetadata` | **PASS** *(Automated tests: PASS; live Gemini SDK telemetry: NOT VERIFIED)* | **High** | `extractActualUsageUnits()` + `reconcileBudget()` verified in unit/integration tests; edge case noted when Attempt 1 times out server-side before Attempt 2; live `gemini-4-hydrogen` / `gemini-3.1-flash-lite` telemetry not yet observed on Cloud Run. |
| 9 | Daily/monthly budget enforcement is atomic across instances | **NOT VERIFIED** *(Design & local concurrency test: PASS; live multi-instance Redis: NOT VERIFIED)* | **High** | `LUA_RESERVE_BUDGET` checks and increments daily+monthly keys atomically in one `EVAL`; verified in-process, not yet verified across `--min-instances=2` against live Memorystore. |
| 10 | Gemini deadlines, HTTP timeouts & shutdown grace compatible | **FAIL** *(Core hierarchy & 7.5s Cloud Run drain: PASS; serial MISS+Gemini path vs 28s client timeout & External LB keep-alive: FAIL)* | **Medium** | On `/api/ai/*` Open-Meteo cache MISS (`8.5s`) + Gemini deadline (`25s`) = `33.5s` serial worst case (> `28s` browser `AI_CLIENT_TIMEOUT_MS` and tight vs `35s` `HTTP_REQUEST_TIMEOUT_MS`); External HTTPS LB `600s` keep-alive exceeds `65s`; earlier `DEPLOYMENT_SECURITY_CONFIGURATION.md:70` still cites `30000ms` shutdown grace. |
| 11 | CSP settings do not break the deployed React application | **PASS / NOT VERIFIED** *(Static bundle audit: PASS; live browser console on Cloud Run: NOT VERIFIED)* | **Medium** | Zero inline scripts in `dist/index.html`; zero `eval()`/`new Function()` in `dist/assets/*.js`; Google Fonts and Open-Meteo match CSP; live Cloud Run DevTools check pending (`CSP_REPORT_ONLY=true` → `false`). |
| 12 | Health, readiness & graceful shutdown correctly documented | **PASS** *(1 Low Cloud Run probe terminology FAIL; live `SIGTERM` drain: NOT VERIFIED)* | **Medium** | `/api/health`, `/api/ready`, and `SIGTERM` shutdown sequence match `server.ts` accurately; docs should distinguish Cloud Run's **Startup Probe** (`/api/ready`) vs **Liveness Probe** (`/api/health`) since single-container Cloud Run has no separate continuous Kubernetes `readinessProbe`. |

---

## 3. Detailed Findings Register (Every Finding Classified)

### Check 1 — Existence of All 36 Environment Variables in `server/config.ts`

- **F-01.1 — All 36 Environment Variables Present in `loadServerConfig()`**  
  - **Classification**: **`PASS`**  
  - **Severity**: Info  
  - **Evidence**: Verified line-by-line in `server/config.ts:125–264` and via programmatic execution of `loadServerConfig()`. All 36 variables from the AI Studio Publish list are read directly: `SESSION_SIGNING_SECRET` (`L145`), `SESSION_TTL_SECONDS` (`L159`), `ALLOWED_ORIGINS` (`L160`), `REDIS_URL` (`L131`), `NON_BILLABLE_OUTAGE_POLICY` (`L139`), `DEV_MAX_TRACKED_KEYS` (`L190`), `PROXY_TRUST_MODE` (`L125`), `TRUSTED_PROXY_IPS` (`L128`), `TRUSTED_PROXY_MAX_HOPS` (`L129`), `RATE_LIMIT_SESSION_PER_IP_HOUR` (`L198`), `RATE_LIMIT_AIR_QUALITY_PER_IP_MIN` (`L202`), `RATE_LIMIT_AI_PER_IP_MIN` (`L206`), `RATE_LIMIT_AI_BRIEFING_PER_SESSION_MIN` (`L210`), `RATE_LIMIT_AI_ASK_PER_SESSION_MIN` (`L214`), `RATE_LIMIT_AI_GLOBAL_MIN` (`L218`), `AI_DAILY_BUDGET_UNITS` (`L222`), `AI_MONTHLY_BUDGET_UNITS` (`L224`), `AI_BRIEFING_RESERVATION_UNITS` (`L230`), `AI_ASK_RESERVATION_UNITS` (`L235`), `AI_MAX_GLOBAL_CONCURRENCY` (`L236`), `AI_MAX_SESSION_CONCURRENCY` (`L237`), `AI_MAX_INPUT_CHARS` (`L238`), `AI_CONCURRENCY_LEASE_MS` (`L239`), `AI_DUPLICATE_COOLDOWN_MS` (`L241`), `CSP_REPORT_ONLY` (`L162`), `CSP_FRAME_ANCESTORS` (`L166`), `OPEN_METEO_CACHE_TTL_MS` (`L249`), `OPEN_METEO_CACHE_MAX_ENTRIES` (`L250`), `OPEN_METEO_TIMEOUT_MS` (`L251`), `GEMINI_DEADLINE_MS` (`L252`), `GEMINI_FIRST_ATTEMPT_TIMEOUT_MS` (`L254`), `GEMINI_RETRY_DELAY_MS` (`L259`), `HTTP_KEEP_ALIVE_TIMEOUT_MS` (`L169`), `HTTP_HEADERS_TIMEOUT_MS` (`L176`), `HTTP_REQUEST_TIMEOUT_MS` (`L178`), `SHUTDOWN_GRACE_MS` (`L179`).

- **F-01.2 — Group 1 Variable Count Mismatch in `CLOUD_RUN_ENVIRONMENT_CONFIGURATION.md` §5**  
  - **Classification**: **`FAIL`**  
  - **Severity**: Low  
  - **Evidence**: `CLOUD_RUN_ENVIRONMENT_CONFIGURATION.md:173` states `### Group 1 — Ready to Configure Immediately (27 Variables)`, but lists **25** variables (`24` config vars + `SESSION_SIGNING_SECRET`), whereas `25 + 2 + 1 + 3 + 5 = 36`. Line 202 adds a footnote referencing 2 Group 5 reservation variables to explain 25 vs 27, which creates double-counting confusion (`27 + 2 + 1 + 3 + 5 = 38`). Corrected cleanly in `FINAL_CLOUD_RUN_ENVIRONMENT_MATRIX.md`.

---

### Check 2 — Recommended Values Within Accepted Ranges

- **F-02.1 — All 36 Recommended Production Values Parse Cleanly Within Code Bounds**  
  - **Classification**: **`PASS`**  
  - **Severity**: Info  
  - **Evidence**: Executed `loadServerConfig(recommended)` under Node 22 (`NODE_ENV="production"`, `PORT="8080"`, all 36 recommended values). Every integer parsed identically to its input without reverting to fallback (including `SHUTDOWN_GRACE_MS=7500` inside `[5000, 120000]`), and both enums (`NON_BILLABLE_OUTAGE_POLICY=allow_degraded`, `PROXY_TRUST_MODE=direct`) matched accepted literals.

- **F-02.2 — `CSP_FRAME_ANCESTORS` Outer-Quote Copy-Paste Hazard in Cloud Run / AI Studio UI**  
  - **Classification**: **`FAIL`**  
  - **Severity**: Medium  
  - **Evidence**: `.env.example:93` uses `CSP_FRAME_ANCESTORS="'none'"` (valid for `dotenv` shell-style parsing) and `POST_DEPLOYMENT_VERIFICATION_CHECKLIST.md:27` writes `CSP_FRAME_ANCESTORS="'none'"`. However, Google Cloud Run Console and AI Studio Publish UI store raw environment variable values **without stripping outer double quotes**. If an operator pastes `"'none'"` literally, `server.ts:127` emits invalid CSP `frame-ancestors "'none'"` and `server.ts:569` (`config.cspFrameAncestors === "'none'"`) evaluates to `false`, silently disabling `X-Frame-Options: DENY`. The exact raw value in Cloud Run UI must be `'none'` (single quotes only).

- **F-02.3 — Inconsistent Example File Path for `NODE_EXTRA_CA_CERTS` Across Supporting Docs**  
  - **Classification**: **`FAIL`**  
  - **Severity**: Low  
  - **Evidence**: `.env.example:22` specifies `/etc/ssl/certs/memorystore-ca.pem`, whereas `REDIS_CONNECTIVITY_GUIDE.md:86–88` specifies `/etc/redis/ca.pem`. Standardized to `/etc/redis/ca.pem` in `FINAL_CLOUD_RUN_ENVIRONMENT_MATRIX.md`.

---

### Check 3 — Completeness of Required Environment Variable Documentation & Container Build Consistency

- **F-03.1 — Complete Coverage of Every `process.env` / `import.meta.env` Reader in Source Code**  
  - **Classification**: **`PASS`**  
  - **Severity**: Info  
  - **Evidence**: `grep -rnE 'process\.env|import\.meta\.env' server.ts server src vite.config.ts` returned only 4 code locations: `server.ts:76` (`GEMINI_API_KEY`), `server/config.ts:118` (all 36 vars + `NODE_ENV` + `PORT`), `server/securityStore.ts:469` (`NODE_ENV`), and `vite.config.ts:59,61` (`DISABLE_HMR`). Every single variable is documented in `CLOUD_RUN_ENVIRONMENT_CONFIGURATION.md` §2 (36-variable table + companion platform table).

- **F-03.2 — `Dockerfile` Runs `npm ci` Without a `package-lock.json` in Workspace**  
  - **Classification**: **`FAIL`**  
  - **Severity**: **Critical**  
  - **Evidence**: `CLOUD_RUN_ENVIRONMENT_CONFIGURATION.md:80,157` and `PRODUCTION_ENV_CHECKLIST.md:15` rely on `Dockerfile` (`ENV NODE_ENV=production`, `EXPOSE 3000`). However, `Dockerfile:5–6` and `Dockerfile:18–19` execute `COPY package.json package-lock.json* ./` followed by `RUN npm ci` and `RUN npm ci --omit=dev`. Direct inspection (`ls -la package-lock.json npm-shrinkwrap.json bun.lock`) confirms **neither `package-lock.json` nor `npm-shrinkwrap.json` exists** — only `bun.lock` (`70,756` bytes) is present. Any Docker / Cloud Build build invoking `Dockerfile` fails immediately with `npm ci` exit code 1. *(Note: Not modified in this read-only audit; must be resolved before container builds.)*

- **F-03.3 — `PRODUCTION_ENV_CHECKLIST.md` Omits `NODE_EXTRA_CA_CERTS` & Memorystore CA Mount Check**  
  - **Classification**: **`FAIL`**  
  - **Severity**: Medium  
  - **Evidence**: `REDIS_CONNECTIVITY_GUIDE.md:82–90` identifies `NODE_EXTRA_CA_CERTS=/etc/redis/ca.pem` + mounted `memorystore-ca-pem` secret volume as mandatory for Memorystore `SERVER_AUTHENTICATION` (`rediss://`) without app code changes, yet `PRODUCTION_ENV_CHECKLIST.md` has no sign-off item for either `NODE_EXTRA_CA_CERTS` or the mounted CA file.

---

### Check 4 — Secret Manager Names & Cloud Run Secret Binding Consistency

- **F-04.1 — Secret-to-Environment-Variable Name Mapping Matches Source Code**  
  - **Classification**: **`PASS`**  
  - **Severity**: Info  
  - **Evidence**: `SESSION_SIGNING_SECRET` (`server/config.ts:145`) maps to `session-signing-secret`; `REDIS_URL` (`server/config.ts:131`) maps to `redis-url`; `GEMINI_API_KEY` (`server.ts:76`) maps to AI Studio auto-binding or `gemini-api-key`. Zero `VITE_*` secrets exist anywhere in `src/` or `.env.example`.

- **F-04.2 — `--set-secrets` vs `--update-secrets` Flag Conflict Can Delete AI Studio's `GEMINI_API_KEY` Binding**  
  - **Classification**: **`FAIL`**  
  - **Severity**: **High**  
  - **Evidence**: `CLOUD_RUN_ENVIRONMENT_CONFIGURATION.md:146` and `PRODUCTION_ENV_CHECKLIST.md:10–11` specify `--set-secrets="SESSION_SIGNING_SECRET=session-signing-secret:latest,REDIS_URL=redis-url:latest"`, whereas `SECRET_MANAGER_SETUP_GUIDE.md:113` specifies `--update-secrets="SESSION_SIGNING_SECRET=session-signing-secret:latest,REDIS_URL=redis-url:latest"`. In `gcloud run services update`, `--set-secrets` **replaces the entire secret list** and removes any pre-existing secret mounts — including AI Studio's automatically bound `GEMINI_API_KEY` secret — breaking live Gemini AI silently until restored. Operators MUST use `--update-secrets` (or include `GEMINI_API_KEY` explicitly when using `--set-secrets`).

- **F-04.3 — `SECRET_MANAGER_SETUP_GUIDE.md` Omits `memorystore-ca-pem` Secret Creation, IAM Binding & Volume Mount**  
  - **Classification**: **`FAIL`**  
  - **Severity**: Medium  
  - **Evidence**: `REDIS_CONNECTIVITY_GUIDE.md:86` references a third Secret Manager secret (`memorystore-ca-pem`) mounted at `/etc/redis/ca.pem`, and line 57 uses raw `gcloud redis instances describe` without showing PEM extraction (`--format='value(serverCaCerts[0].cert)'`). `SECRET_MANAGER_SETUP_GUIDE.md` does not include `memorystore-ca-pem` in secret creation (§3), the `roles/secretmanager.secretAccessor` IAM loop (§4), or the Cloud Run `--update-secrets` volume mount command (§5).

---

### Check 5 — Redis URL, TLS, Authentication & Connection Settings vs `server/securityStore.ts`

- **F-05.1 — Static `ioredis` Configuration & URL Validation Match Documentation**  
  - **Classification**: **`PASS`**  
  - **Severity**: Info  
  - **Evidence**: `server/config.ts:131–137` accepts only `redis://` or `rediss://` and rejects `MY_REDIS_URL`. `server/securityStore.ts:174–181` instantiates `new Redis(redisUrl, { lazyConnect: false, maxRetriesPerRequest: 1, enableOfflineQueue: false, connectTimeout: 3_000, commandTimeout: 2_500, retryStrategy: (times) => Math.min(times * 250, 3_000) })`. `server/securityStore.ts:691–698` uses `UnavailableSecurityStore` whenever `isProduction && !redisUrl`, and `LocalAtomicSecurityStore` throws in `NODE_ENV=production` without `allowInTest: true`. All documented accurately in `CLOUD_RUN_ENVIRONMENT_CONFIGURATION.md` and `REDIS_CONNECTIVITY_GUIDE.md`.

- **F-05.2 — Live Memorystore `rediss://` + `NODE_EXTRA_CA_CERTS` TLS Handshake, IP-SAN & Direct VPC Egress**  
  - **Classification**: **`NOT VERIFIED`**  
  - **Severity**: **High**  
  - **Evidence**: `which redis-server` confirmed `NO_LOCAL_REDIS` in this sandbox, and no live GCP Memorystore instance or Direct VPC Egress subnet is reachable from here. Specifically unverified at runtime: (a) Node 22 + `ioredis@^6.1.0` trusting Memorystore's private CA via `NODE_EXTRA_CA_CERTS` over `rediss://:<AUTH>@<PRIVATE_IP>:6378/0` (including TLS IP-SAN / SNI behavior for raw RFC 1918 IPv4 addresses), (b) AUTH handshake, and (c) Direct VPC Egress firewall rules to port `6378`/`6379`.

---

### Check 6 — Redis Lua Scripts & Multi-Key Operations on Non-Cluster Redis

- **F-06.1 — Static Audit of All 5 Lua Scripts & Multi-Key Commands for Non-Cluster Redis**  
  - **Classification**: **`PASS`**  
  - **Severity**: Info  
  - **Evidence**: Audited `LUA_RATE_LIMIT` (`L74–88`, 1 key), `LUA_ACQUIRE_CONCURRENCY` (`L90–105`, 1 key), `LUA_RELEASE_CONCURRENCY` (`L107–112`, 1 key), `LUA_RESERVE_BUDGET` (`L114–142`, 2 keys: `bb:budget:daily:YYYY-MM-DD`, `bb:budget:monthly:YYYY-MM`), `LUA_RECONCILE_BUDGET` (`L144–166`, 2 keys), plus `SET ... PX ... NX` (`L238`) and `MGET` (`L347`). All commands are standard Redis 7.2 commands that operate across arbitrary keys without hash-slot restrictions on non-cluster standalone / Standard HA Memorystore for Redis. `REDIS_CONNECTIVITY_GUIDE.md:21` correctly forbids Redis Cluster mode (no `{budget}` hash tags) and `allkeys-lru` eviction (`L22`).

- **F-06.2 — Live Execution of `RedisSecurityStore` Lua Scripts Against a Real Redis 7.2 Engine**  
  - **Classification**: **`NOT VERIFIED`**  
  - **Severity**: **High**  
  - **Evidence**: `server/__tests__/security.test.ts` imports `LocalAtomicSecurityStore` and `UnavailableSecurityStore` (`L12–17`) but never executes `RedisSecurityStore` Lua scripts against a live Redis 7.2 server because no Redis daemon exists in the sandbox. Live staging execution is required to confirm `ioredis@^6.1.0` return-type coercions (`[number, number]`, `[number, number, number, number]`) and Lua script behavior on Memorystore `redis_7_2`.

---

### Check 7 — Cloud Run Proxy Trust Settings (No Guessing / No Arbitrary Header Trust)

- **F-07.1 — Code & Cloud Run Docs Enforce Fail-Safe Direct Default and Forbid Guessed CIDRs**  
  - **Classification**: **`PASS`**  
  - **Severity**: Info  
  - **Evidence**: `server.ts:544` sets `app.set('trust proxy', false)`. `server/proxyTrust.ts:222–235` ignores `X-Forwarded-For`, `Forwarded`, and `X-Forwarded-Proto` whenever `PROXY_TRUST_MODE !== 'trusted_proxies'`, `compiledCidrs.length === 0`, or `req.socket.remoteAddress` is not in `TRUSTED_PROXY_IPS`. Right-to-left walking (`L270–287`) halts at the first untrusted IP or malformed token. `CLOUD_RUN_ENVIRONMENT_CONFIGURATION.md` §3.2, `.env.example:46–51`, and `PRODUCTION_ENV_CHECKLIST.md:22–27` explicitly forbid guessing CIDRs or using `0.0.0.0/0`.

- **F-07.2 — Stale Broad-CIDR Example in Earlier `DEPLOYMENT_SECURITY_CONFIGURATION.md`**  
  - **Classification**: **`FAIL`**  
  - **Severity**: Medium  
  - **Evidence**: Earlier RC1 runbook `DEPLOYMENT_SECURITY_CONFIGURATION.md:19` lists `e.g., 10.0.0.0/8,172.16.0.0/12` as an example for `TRUSTED_PROXY_IPS` without Cloud Run's mandatory peer-observation caveat. Operators consulting that older file instead of `CLOUD_RUN_ENVIRONMENT_CONFIGURATION.md` could configure overly broad RFC 1918 ranges.

- **F-07.3 — Actual Cloud Run Socket Peer IP, Hop Count & Operational Discovery Gap**  
  - **Classification**: **`NOT VERIFIED`**  
  - **Severity**: **High**  
  - **Evidence**: Real Cloud Run GFE / External LB `req.socket.remoteAddress` and `X-Forwarded-For` format have not been observed on a deployed revision. Additionally, `server.ts` does not currently emit a debug/diagnostic log of `req.socket.remoteAddress`, making live observation harder unless inspected via a temporary staging probe or Cloud Run network/proxy telemetry. Until observed and configured cleanly: leaving `PROXY_TRUST_MODE=direct` behind GFE shares one rate-limit bucket per GFE peer IP and suppresses `Strict-Transport-Security` (because TLS terminates at GFE, leaving `req.socket.encrypted === false`).

---

### Check 8 — AI Token-Equivalent Budget Reconciliation with Gemini `usageMetadata`

- **F-08.1 — Pre-Call Reservation, `usageMetadata` Extraction & Post-Call Reconciliation Logic**  
  - **Classification**: **`PASS`**  
  - **Severity**: Info  
  - **Evidence**: Verified in `server/geminiSchemas.ts:186–223` (`extractActualUsageUnits`), `server.ts:1018–1145`, and automated test Suite 4 of `server/__tests__/security.test.ts`:
    - Uses `Math.ceil(usageMetadata.totalTokenCount)` when finite and `> 0`;
    - Falls back to `Math.ceil(promptTokenCount + candidatesTokenCount + thoughtsTokenCount)` if `totalTokenCount` is absent;
    - Retains full `reservedUnits` (`2500` briefing / `1800` ask) if `usageMetadata` is missing or non-positive;
    - Reconciles **before** response schema parsing (`server.ts:1077–1084`), so malformed LLM responses still count spent tokens;
    - Releases unused reservation (`actualUnits: 0`) if Gemini throws before returning a response (`server.ts:1137–1145`);
    - Docs (`CLOUD_RUN_ENVIRONMENT_CONFIGURATION.md` §3.1) accurately state units are token-equivalent counts (never currency) and require independent GCP Billing caps.
    - *Documented Edge Case (Info)*: If Attempt 1 (`gemini-4-hydrogen`) times out server-side after partially consuming tokens and fails over to Attempt 2 (`gemini-3.1-flash-lite`), reconciliation only reflects Attempt 2's `usageMetadata` (or `0` if Attempt 2 also throws), because thrown SDK errors do not carry `usageMetadata`. This further reinforces mandatory GCP Billing caps.

- **F-08.2 — Live Gemini API `usageMetadata` Population on Deployed Cloud Run**  
  - **Classification**: **`NOT VERIFIED`**  
  - **Severity**: **High**  
  - **Evidence**: Automated tests mock `GeminiTextClient`. Actual `@google/genai@^3.6.1` `usageMetadata.totalTokenCount` values returned by live `gemini-4-hydrogen` (with `ThinkingLevel.LOW`) and `gemini-3.1-flash-lite` under real prompts must be observed in Cloud Run staging to calibrate `AI_BRIEFING_RESERVATION_UNITS`, `AI_ASK_RESERVATION_UNITS`, `AI_DAILY_BUDGET_UNITS`, and `AI_MONTHLY_BUDGET_UNITS`.

---

### Check 9 — Atomic Daily & Monthly Budget Enforcement Across Instances

- **F-09.1 — Single-Script Atomic Reservation & Reconciliation Architecture**  
  - **Classification**: **`PASS`**  
  - **Severity**: Info  
  - **Evidence**: `LUA_RESERVE_BUDGET` (`server/securityStore.ts:114–142`) evaluates both `(dailyUsed + units) > dailyLimit` and `(monthlyUsed + units) > monthlyLimit` before mutating either key, then increments both via `INCRBY` and sets TTLs in a single atomic Redis Lua execution. `LUA_RECONCILE_BUDGET` (`L144–166`) updates both keys atomically while preserving existing `TTL` (`EX ttl`) and clamping floor at `0`. Automated test Suite 4 in `security.test.ts` verified 5 concurrent requests against a `5000`-unit cap with `2500`-unit reservations -> strictly 2 allowed, 3 rejected (`503 DAILY_BUDGET_EXHAUSTED`).

- **F-09.2 — Live Multi-Instance (`--min-instances=2`) Redis Concurrency Enforcement**  
  - **Classification**: **`NOT VERIFIED`**  
  - **Severity**: **High**  
  - **Evidence**: Multi-instance enforcement across >=2 separate Cloud Run container instances hitting a real Memorystore instance has not been executed yet. Also note: Memorystore Standard HA uses asynchronous primary-to-replica replication, so an unplanned failover can drop sub-second acknowledged increments (acceptable for token circuit-breaking only because independent GCP Billing caps provide the hard financial ceiling).

---

### Check 10 — Compatibility of Gemini Deadlines, HTTP Timeouts & Shutdown Grace Periods

- **F-10.1 — Core Server Timeout & Cloud Run Shutdown Grace Alignment**  
  - **Classification**: **`PASS`**  
  - **Severity**: Info  
  - **Evidence**:
    - `GEMINI_FIRST_ATTEMPT_TIMEOUT_MS` (`12,000`ms) + `GEMINI_RETRY_DELAY_MS` (`800`ms + up to `250`ms jitter = `1,050`ms) + Attempt 2 (`<= 12,000`ms) <= `GEMINI_DEADLINE_MS` (`25,000`ms).
    - `AI_CONCURRENCY_LEASE_MS` (`30,000`ms) > `GEMINI_DEADLINE_MS` (`25,000`ms) (acquired after Open-Meteo fetch).
    - `HTTP_HEADERS_TIMEOUT_MS` (`66,000`ms) >= `HTTP_KEEP_ALIVE_TIMEOUT_MS` (`65,000`ms) + `1,000`ms (enforced in `server/config.ts:174–177`).
    - `SHUTDOWN_GRACE_MS` (`7,500`ms recommended for Cloud Run) + `securityStore.close()` Redis `QUIT` race (`2,000`ms, `server/securityStore.ts:363`) = `9,500`ms < Cloud Run's fixed `10,000`ms `SIGTERM → SIGKILL` cutoff.
    - Cloud Run `--timeout=60` (`60,000`ms) > `HTTP_REQUEST_TIMEOUT_MS` (`35,000`ms) > `GEMINI_DEADLINE_MS` (`25,000`ms).

- **F-10.2 — Worst-Case Serial Open-Meteo MISS + Gemini Failover Exceeds Browser Timeout & Tight Against `HTTP_REQUEST_TIMEOUT_MS`**  
  - **Classification**: **`FAIL`**  
  - **Severity**: Medium  
  - **Evidence**: In `server.ts:912–1075`, `POST /api/ai/*` executes `buildAuthoritativeAiContext()` (which calls `openMeteoCache.getOrFetch()` with timeout `OPEN_METEO_TIMEOUT_MS = 8,500`ms on cache MISS) **serially before** `callGeminiWithSingleRetry()` (`GEMINI_DEADLINE_MS = 25,000`ms), plus Redis calls (`commandTimeout = 2,500`ms each).
    - Worst-case serial duration = `8,500 + 25,000 = 33,500`ms before Redis latency, which **exceeds** the frontend hardcoded `AI_CLIENT_TIMEOUT_MS = 28,000`ms (`src/lib/apiClient.ts:103`) and leaves only `1,500`ms margin below `HTTP_REQUEST_TIMEOUT_MS = 35,000`ms.
    - Additionally, `server.ts:405–409` checks `if (!req.complete) deadlineController.abort()` on `req.on('close')`; after a POST JSON body finishes parsing, `req.complete` is `true`, so a browser client abort at `28s` does not cancel an already-running Gemini request.
    - *Mitigation without code edits*: Keep `--min-instances=1` so `OpenMeteoCache` stays warm (most `/api/ai/*` calls hit cache in `<1ms` because the UI fetches `/api/air-quality` on page load first), and consider raising `HTTP_REQUEST_TIMEOUT_MS` to `40000` if slow Open-Meteo MISSes are observed in staging.

- **F-10.3 — External Application Load Balancer Keep-Alive & Older RC1 Doc Shutdown Conflict**  
  - **Classification**: **`FAIL`**  
  - **Severity**: Medium  
  - **Evidence**:
    1. `CLOUD_RUN_ENVIRONMENT_CONFIGURATION.md:71` states `HTTP_KEEP_ALIVE_TIMEOUT_MS=65000` is "compatible with Cloud Run / GFE idle keep-alive." While `65s` is safe for standard 60s proxies, Google Cloud External Application Load Balancer uses a `600s` backend keep-alive timeout; if an External HTTPS LB is placed in front of Cloud Run, `65s` can still trigger occasional idle-close `502` races (and `server/config.ts:172` caps `HTTP_KEEP_ALIVE_TIMEOUT_MS` at `600,000`ms).
    2. Earlier RC1 doc `DEPLOYMENT_SECURITY_CONFIGURATION.md:70` still cites `SHUTDOWN_GRACE_MS=30000` with `35s` termination grace (Kubernetes assumption), which conflicts with Cloud Run's fixed `10s` `SIGTERM` limit (`7500ms` in `CLOUD_RUN_ENVIRONMENT_CONFIGURATION.md`).

---

### Check 11 — CSP Compatibility with the Deployed React Application

- **F-11.1 — Static Production Build & CSP Header Compatibility Audit**  
  - **Classification**: **`PASS`**  
  - **Severity**: Info  
  - **Evidence**:
    - Inspected `index.html`, built `dist/index.html`, and all files under `dist/assets/`:
      - **Zero** inline `<script>` elements in `index.html` or `dist/index.html` (`<script type="module" crossorigin src="/assets/index-DhxOwuhx.js"></script>` only).
      - **Zero** `eval()` or `new Function()` calls in `dist/assets/*.js`.
      - External URLs in HTML/bundle: `https://fonts.googleapis.com` (permitted by `style-src`), `https://fonts.gstatic.com` (permitted by `font-src`), and `https://air-quality-api.open-meteo.com/v1/air-quality` (permitted by `connect-src`).
      - React / `motion` inline `style` attributes are permitted by `style-src 'self' 'unsafe-inline' https://fonts.googleapis.com`.
    - `security.test.ts` Suite 6 verified production `Content-Security-Policy` emits `script-src 'self'` without `'unsafe-inline'` or `'unsafe-eval'`, and verified `CSP_REPORT_ONLY=true` emits `Content-Security-Policy-Report-Only`.
    - *Reminder*: Subject to **F-02.2** (raw Cloud Run value `'none'`, not `"'none'"`), and note `'none'` intentionally prevents framing inside AI Studio iframes unless `https://aistudio.google.com` is explicitly added.

- **F-11.2 — Live Browser DevTools CSP Verification on Deployed Cloud Run Service**  
  - **Classification**: **`NOT VERIFIED`**  
  - **Severity**: Medium  
  - **Evidence**: Browser execution against the live Cloud Run URL (initially with `CSP_REPORT_ONLY=true`, then enforcing `CSP_REPORT_ONLY=false`) has not been run yet.

---

### Check 12 — Health, Readiness & Graceful Shutdown Documentation Accuracy

- **F-12.1 — Exact Behavioral Match Between `server.ts` and Deployment Documentation**  
  - **Classification**: **`PASS`**  
  - **Severity**: Info  
  - **Evidence**:
    - `GET /api/health` (`server.ts:602–604`): returns `200 {"status":"ok","service":"breathebetter-india"}` even during Redis outages and shutdown draining (`L579`). Matches docs.
    - `GET /api/ready` (`server.ts:607–635`): checks `lifecycle`, `securityStore`, `sessionSigning`, and `buildAssets` (`dist/index.html` startup cache `L1276`), returning `200` or `503`. Matches docs.
    - `SIGTERM`/`SIGINT` (`server.ts:1345–1391`): flips `shuttingDown = true`, rejects non-probe traffic with `503 SERVER_SHUTTING_DOWN` + `Connection: close`, calls `server.close()` + `server.closeIdleConnections?.()`, schedules `server.closeAllConnections?.()` at `SHUTDOWN_GRACE_MS`, clears `openMeteoCache`, closes `securityStore` (2s `QUIT` race), and exits. Verified in `security.test.ts` Suite 9.

- **F-12.2 — Cloud Run Probe Terminology Precision (`Startup Probe` vs Kubernetes `Readiness Probe`)**  
  - **Classification**: **`FAIL`**  
  - **Severity**: Low  
  - **Evidence**: `CLOUD_RUN_ENVIRONMENT_CONFIGURATION.md:160` and `PRODUCTION_ENV_CHECKLIST.md:20` state "Startup / Readiness Probe: HTTP `GET /api/ready`". Standard single-container Google Cloud Run exposes **Startup Probes** and **Liveness Probes** (not a separate continuous Kubernetes `readinessProbe` resource). Operators must map `GET /api/ready` to Cloud Run's **Startup Probe** (gating new revision traffic) and `GET /api/health` to Cloud Run's **Liveness Probe** (and optionally wire `GET /api/ready` into Cloud Monitoring uptime checks / External LB health checks).

- **F-12.3 — Live Cloud Run `SIGTERM` Revision Drain Log Verification**  
  - **Classification**: **`NOT VERIFIED`**  
  - **Severity**: Medium  
  - **Evidence**: Confirming `[server] Received SIGTERM; draining in-flight requests cleanly...` followed by `[server] Graceful shutdown complete.` in Cloud Logging before Cloud Run's 10s `SIGKILL` cutoff requires a live revision rollout on Cloud Run.

---

## 4. Automated Test Execution Evidence

All tests were executed against the unmodified authoritative workspace `/app/applet` on `2026-11-26T10:06Z–10:11Z`:

| Command | Exit Code | Suites | Tests | Pass | Fail | Skipped | Notes |
| --- | --- | --- | --- | --- | --- | --- | --- |
| `npm run lint` (`tsc --noEmit`) | `0` | — | — | — | `0` | — | Zero TypeScript errors. |
| `npm run test:security` (`tsx --test server/__tests__/security.test.ts`) | `0` | `9` | `21` | `21` | `0` | `0` | Covers P0-A, P0-B, P0-C, P1-A, P1-B, P1-C, P1-D, P2 probes/shutdown (`8262ms`). |
| `npx tsx --test server.test.ts src/lib/__tests__/apiClient.test.ts` | `0` | `6` | `18` | `18` | `0` | `0` | Covers server routing, headers, Gemini failover, rate-limit headers, and client session/timeout behavior (`1784ms`). |
| `npm test` (full workspace suite) | `0` | `31` | `92` | `92` | `0` | `0` | Includes all CPCB AQI, CO2 emissions, risk/plan engine, accessibility, API client, server, and security tests (`12965ms`). |
| `node -e 'import("./server/config.ts")...'` | `0` | — | — | — | `0` | — | Confirmed all 36 recommended values parse cleanly in `NODE_ENV=production` and empty prod env fails closed (`redisUrl: null`, `sessionSigningSecret: null`). |

---

## 5. Finding Count Tally & Release Gate Decision

- **`PASS`**: `11` verified controls / static checks
- **`FAIL`**: `10` findings (`1 Critical`, `1 High`, `5 Medium`, `3 Low`)
- **`NOT VERIFIED`**: `7` live Cloud Run / Redis / Gemini / Browser staging gates (`5 High`, `2 Medium`)

### Final Audit Gate Decision
**`NO-GO FOR PRODUCTION`** — Application source code security controls pass all `92/92` automated unit/integration tests, but **1 Critical** finding (`Dockerfile` `npm ci` without `package-lock.json`), **1 High** documentation hazard (`--set-secrets` vs `--update-secrets`), and **5 High** unverified live Cloud Run/Redis/Gemini/proxy gates remain open. See [`BLOCKERS_BEFORE_PRODUCTION.md`](./BLOCKERS_BEFORE_PRODUCTION.md) for the exact resolution plan and [`FINAL_CLOUD_RUN_ENVIRONMENT_MATRIX.md`](./FINAL_CLOUD_RUN_ENVIRONMENT_MATRIX.md) for the reconciled, error-corrected environment matrix.
