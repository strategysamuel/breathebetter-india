# BreatheBetter India — Final Reconciled Cloud Run Environment Matrix

**Target Platform**: `Google AI Studio Build → Publish → Google Cloud Run`  
**Authoritative Application Version**: `breathebetter-india@1.0.0-rc.1`  
**Reconciled Against Source**: `server/config.ts`, `server/securityStore.ts`, `server/proxyTrust.ts`, `server.ts`, `src/lib/apiClient.ts`, `vite.config.ts`  
**Audit / Remediation Date (UTC)**: `2026-11-26`  
**Status**: **Authoritative Reconciled Matrix (Post-Remediation RC1)** — all companion docs (`.env.example`, `CLOUD_RUN_ENVIRONMENT_CONFIGURATION.md`, `PRODUCTION_ENV_CHECKLIST.md`, `SECRET_MANAGER_SETUP_GUIDE.md`, `REDIS_CONNECTIVITY_GUIDE.md`, `POST_DEPLOYMENT_VERIFICATION_CHECKLIST.md`, `DEPLOYMENT_SECURITY_CONFIGURATION.md`) have been reconciled to match this matrix. Live Cloud Run staging verification remains pending.

> **Critical Cloud Run UI Formatting Rules**:
> 1. **No Shell Quotes in Cloud Run / AI Studio UI**: Enter raw values without outer double quotes. In particular, enter `'none'` (single quotes only — **NOT** `"'none'"`) for `CSP_FRAME_ANCESTORS`.
> 2. **Use `--update-secrets`, NEVER bare `--set-secrets`**: On AI Studio–published Cloud Run services, `--update-secrets` preserves AI Studio's managed `GEMINI_API_KEY` secret binding; bare `--set-secrets` wipes existing secret mounts.
> 3. **New Revision Required for All Changes**: `loadServerConfig()` reads `process.env` once at process startup; every variable or secret version update requires a new Cloud Run revision.

---

## 1. All 36 Application Environment Variables (Verified Against `server/config.ts`)

| # | Variable Name | Code Location | Type | Prod Req / Opt | Code Default | Accepted Values / Bounds | Units | Exact Cloud Run Value (Raw UI / `--update-env-vars`) | Secret or Config | Audit Status |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 1 | `SESSION_SIGNING_SECRET` | `server/config.ts:145` | string | **Required** | `null` in prod *(ephemeral in dev only)* | `>= 32` chars; rejects `CHANGE_ME`, `MY_SESSION_SIGNING_SECRET`, `REPLACE_WITH_32_BYTE_RANDOM_HEX`, `secret`, `dev-secret` | chars (64 hex = 32 random bytes) | `--update-secrets="SESSION_SIGNING_SECRET=session-signing-secret:latest"` *(or pinned version `:1`)* | **Secret** | **PASS** *(code)* / **NOT VERIFIED** *(Secret Manager provisioning)* |
| 2 | `SESSION_TTL_SECONDS` | `server/config.ts:159` | integer | Optional | `1800` | `60` – `7200` | seconds | `1800` | Config | **PASS** |
| 3 | `ALLOWED_ORIGINS` | `server/config.ts:160` | CSV string | Optional *(recommended)* | `""` (`[]`) | Exact comma-separated `https://host[:port]` origins; **no `*`**, no trailing `/` | origin URLs | `https://<DEPLOYED_SERVICE>.run.app` *(plus custom HTTPS domain if mapped)* | Config | **PASS** *(code)* / **NOT VERIFIED** *(deployed URL)* |
| 4 | `REDIS_URL` | `server/config.ts:131` | URI string | **Required** | `null` in prod *(dev memory in non-prod only)* | Must start with `rediss://` or `redis://`; rejects `MY_REDIS_URL` | Redis URI | `--update-secrets="REDIS_URL=redis-url:latest"` *(non-cluster HA Memorystore `rediss://:<AUTH>@<IP>:6378/0`)* | **Secret** | **PASS** *(code)* / **NOT VERIFIED** *(live Redis TLS/auth)* |
| 5 | `NON_BILLABLE_OUTAGE_POLICY` | `server/config.ts:139` | enum string | Optional | `allow_degraded` | `allow_degraded` \| `fail_closed` *(case-insensitive)* | enum | `allow_degraded` *(affects `/api/air-quality` only; `/api/ai/*` ALWAYS fails closed)* | Config | **PASS** |
| 6 | `DEV_MAX_TRACKED_KEYS` | `server/config.ts:190` | integer | Optional *(unused in prod)* | `5000` | `100` – `50000` | keys | `5000` *(ignored when `REDIS_URL` is active)* | Config | **PASS** |
| 7 | `PROXY_TRUST_MODE` | `server/config.ts:125` | enum string | **Required review** | `direct` | `direct` \| `trusted_proxies` *(case-insensitive)* | enum | Start as `direct`; switch to `trusted_proxies` **only after observing real Cloud Run peer IP** | Config | **PASS** *(code)* / **NOT VERIFIED** *(live Cloud Run topology)* |
| 8 | `TRUSTED_PROXY_IPS` | `server/config.ts:128` | CSV IP/CIDR | **Required if `trusted_proxies`** | `""` (`[]`) | Valid IPv4/IPv6 addresses or CIDRs; **NEVER `0.0.0.0/0`** | IP / CIDR list | Empty while `direct`; exact verified Cloud Run GFE / LB CIDR(s) only once observed | Config | **PASS** *(code)* / **NOT VERIFIED** *(live Cloud Run topology)* |
| 9 | `TRUSTED_PROXY_MAX_HOPS` | `server/config.ts:129` | integer | Optional *(pair with #7–8)* | `2` | `1` – `10` | proxy hops | `1` (Cloud Run GFE only) or `2` (External HTTPS LB + Cloud Run GFE) — verify in staging | Config | **PASS** *(code)* / **NOT VERIFIED** *(live Cloud Run topology)* |
| 10 | `RATE_LIMIT_SESSION_PER_IP_HOUR` | `server/config.ts:198` | integer | Optional | `30` | `1` – `500` | req / IP / hour | `30` | Config | **PASS** |
| 11 | `RATE_LIMIT_AIR_QUALITY_PER_IP_MIN` | `server/config.ts:202` | integer | Optional | `60` | `1` – `1000` | req / IP / min | `60` | Config | **PASS** |
| 12 | `RATE_LIMIT_AI_PER_IP_MIN` | `server/config.ts:206` | integer | Optional | `12` | `1` – `200` | req / IP / min | `12` *(or `8` for conservative initial rollout)* | Config | **PASS** |
| 13 | `RATE_LIMIT_AI_BRIEFING_PER_SESSION_MIN` | `server/config.ts:210` | integer | Optional | `6` | `1` – `60` | req / session / min | `6` | Config | **PASS** |
| 14 | `RATE_LIMIT_AI_ASK_PER_SESSION_MIN` | `server/config.ts:214` | integer | Optional | `8` | `1` – `60` | req / session / min | `8` | Config | **PASS** |
| 15 | `RATE_LIMIT_AI_GLOBAL_MIN` | `server/config.ts:218` | integer | Optional *(spend/RPM decision)* | `120` | `1` – `10000` | req / min (all instances) | `120` *(align with Gemini API tier RPM & spend decision)* | Config | **PASS** *(code)* / **NOT VERIFIED** *(live multi-instance)* |
| 16 | `AI_DAILY_BUDGET_UNITS` | `server/config.ts:222` | integer | **Required operator decision** | `100000` | `1000` – `100000000` | token-equivalent units / UTC day *(NOT currency)* | Operator decision *(pilot default: `100000`; pair with GCP Billing caps)* | Config | **PASS** *(code)* / **NOT VERIFIED** *(live Gemini calibration)* |
| 17 | `AI_MONTHLY_BUDGET_UNITS` | `server/config.ts:224` | integer | **Required operator decision** | `2000000` | `1000` – `1000000000` | token-equivalent units / UTC month *(NOT currency)* | Operator decision *(must be `>= AI_DAILY_BUDGET_UNITS`; pilot default: `2000000`)* | Config | **PASS** *(code)* / **NOT VERIFIED** *(live Gemini calibration)* |
| 18 | `AI_BRIEFING_RESERVATION_UNITS` | `server/config.ts:230` | integer | Optional *(review with #16–17)* | `2500` | `100` – `100000` | token-equivalent units / call | `2500` *(must be `<= AI_DAILY_BUDGET_UNITS`)* | Config | **PASS** *(code)* / **NOT VERIFIED** *(live Gemini calibration)* |
| 19 | `AI_ASK_RESERVATION_UNITS` | `server/config.ts:235` | integer | Optional *(review with #16–17)* | `1800` | `100` – `100000` | token-equivalent units / call | `1800` *(must be `<= AI_DAILY_BUDGET_UNITS`)* | Config | **PASS** *(code)* / **NOT VERIFIED** *(live Gemini calibration)* |
| 20 | `AI_MAX_GLOBAL_CONCURRENCY` | `server/config.ts:236` | integer | Optional | `10` | `1` – `500` | simultaneous Gemini calls (fleet-wide) | `10` | Config | **PASS** |
| 21 | `AI_MAX_SESSION_CONCURRENCY` | `server/config.ts:237` | integer | Optional | `2` | `1` – `20` | simultaneous Gemini calls / session | `2` | Config | **PASS** |
| 22 | `AI_MAX_INPUT_CHARS` | `server/config.ts:238` | integer | Optional | `4000` | `500` – `20000` | chars (context JSON + question) | `4000` | Config | **PASS** |
| 23 | `AI_CONCURRENCY_LEASE_MS` | `server/config.ts:239` | integer | Optional | `30000` | `5000` – `120000` | milliseconds | `30000` *(keep `>= GEMINI_DEADLINE_MS`)* | Config | **PASS** |
| 24 | `AI_DUPLICATE_COOLDOWN_MS` | `server/config.ts:241` | integer | Optional | `5000` | `0` – `60000` | milliseconds (`0` disables) | `5000` | Config | **PASS** |
| 25 | `CSP_REPORT_ONLY` | `server/config.ts:162` | boolean string | Optional | `false` | `true` \| `false` *(exact lowercase `true` enables report-only)* | boolean | `true` during initial staging check → **`false`** for production | Config | **PASS** *(code)* / **NOT VERIFIED** *(live browser check)* |
| 26 | `CSP_FRAME_ANCESTORS` | `server/config.ts:166` | CSP directive string | Optional *(review embedding)* | `'none'` in prod | Valid CSP `frame-ancestors` source list; **never `*`** | CSP directive | **`'none'`** *(exact raw value: single quotes ONLY, NO outer double quotes! Add `https://aistudio.google.com` only if AI Studio iframe embedding is intentionally required)* | Config | **PASS** *(reconciled across all docs)* / **NOT VERIFIED** *(live browser check)* |
| 27 | `OPEN_METEO_CACHE_TTL_MS` | `server/config.ts:249` | integer | Optional | `300000` | `10000` – `1800000` | milliseconds | `300000` | Config | **PASS** |
| 28 | `OPEN_METEO_CACHE_MAX_ENTRIES` | `server/config.ts:250` | integer | Optional | `200` | `10` – `5000` | LRU entries / instance | `200` | Config | **PASS** |
| 29 | `OPEN_METEO_TIMEOUT_MS` | `server/config.ts:251` | integer | Optional | `8500` | `1000` – `30000` | milliseconds | `8500` | Config | **PASS** |
| 30 | `GEMINI_DEADLINE_MS` | `server/config.ts:252` | integer | Optional | `25000` | `2000` – `60000` | milliseconds | `25000` | Config | **PASS** *(see §3 serial MISS caveat)* |
| 31 | `GEMINI_FIRST_ATTEMPT_TIMEOUT_MS` | `server/config.ts:254` | integer | Optional | `12000` | `1000` – `30000` | milliseconds | `12000` *(must remain `<= 50%` of `GEMINI_DEADLINE_MS`)* | Config | **PASS** |
| 32 | `GEMINI_RETRY_DELAY_MS` | `server/config.ts:259` | integer | Optional | `800` | `0` – `5000` | milliseconds | `800` | Config | **PASS** |
| 33 | `HTTP_KEEP_ALIVE_TIMEOUT_MS` | `server/config.ts:169` | integer | Optional | `65000` | `5000` – `600000` | milliseconds | `65000` *(direct Cloud Run)*; if behind External HTTPS LB (`600s` keep-alive), tune up to `600000` | Config | **PASS** *(direct)* / **Caveat behind External LB** |
| 34 | `HTTP_HEADERS_TIMEOUT_MS` | `server/config.ts:176` | integer | Optional | `66000` | `6000` – `610000` *(clamped `>= keepAlive + 1000`)* | milliseconds | `66000` *(or `keepAlive + 1000` if #33 raised)* | Config | **PASS** |
| 35 | `HTTP_REQUEST_TIMEOUT_MS` | `server/config.ts:178` | integer | Optional | `35000` | `10000` – `120000` | milliseconds | `35000` *(or `40000` to add margin if Open-Meteo cache MISS `8.5s` + Gemini `25s` run serially)* | Config | **PASS** *(see §3 caveat)* |
| 36 | `SHUTDOWN_GRACE_MS` | `server/config.ts:179` | integer | Optional *(Cloud Run–critical)* | `30000` | `5000` – `120000` | milliseconds | **`7500`** *(mandatory override on Cloud Run so `7500ms + 2000ms Redis QUIT <= 10000ms` Cloud Run `SIGTERM` cutoff)* | Config | **PASS** *(code)* / **NOT VERIFIED** *(live `SIGTERM` logs)* |

---

## 2. Companion Platform & Runtime Variables (6 Variables Outside the 36-Variable List)

| Variable Name | Code / Runtime Reader | Prod Requirement | Secret or Config | Cloud Run Setting | Notes |
| --- | --- | --- | --- | --- | --- |
| `NODE_ENV` | `server/config.ts:120`, `server/securityStore.ts:469` | **Required (`production`)** | Config | `production` | Activates fail-closed Redis/secret checks, production static serving, and strict `script-src 'self'` CSP. |
| `PORT` | `server/config.ts:123` | **Cloud Run Reserved** | Platform-managed | **Do NOT set manually** | Cloud Run injects `PORT` automatically (default `8080`, or `3000` if container port set to `3000`). |
| `GEMINI_API_KEY` | `server.ts:76` | Required for live Gemini AI | **Secret** | AI Studio auto-managed or `--update-secrets="GEMINI_API_KEY=gemini-api-key:latest"` | Never expose in `VITE_*`; never overwrite with bare `--set-secrets`. |
| `NODE_EXTRA_CA_CERTS` | Node.js TLS runtime (`ioredis`) | **Required only for Memorystore `SERVER_AUTHENTICATION` (`rediss://`)** | Config *(points to Secret Manager mounted PEM)* | `/etc/redis/ca.pem` *(standardized path; mount secret `memorystore-ca-pem` at `/etc/redis/ca.pem` via `--update-secrets="/etc/redis/ca.pem=memorystore-ca-pem:latest"`)* | Standardizes conflicting paths (`/etc/ssl/certs/memorystore-ca.pem` in `.env.example` vs `/etc/redis/ca.pem` in `REDIS_CONNECTIVITY_GUIDE.md`). |
| `APP_URL` | None *(metadata only)* | Optional | Config | Leave unset / platform default | Not read by `server/config.ts`. |
| `DISABLE_HMR` | `vite.config.ts:59,61` | Dev-only | Config | Unused in production | Ignored when `NODE_ENV=production`. |

---

## 3. Timeout & Lifecycle Compatibility Matrix (Code-Verified)

| Layer / Mechanism | Source Citation | Default / Recommended | Compatibility Check |
| --- | --- | --- | --- |
| Browser `/api/air-quality` client timeout | `src/lib/apiClient.ts:16` | `9,500 ms` | **PASS**: `> OPEN_METEO_TIMEOUT_MS` (`8,500 ms`). |
| Browser `/api/session` client timeout | `src/lib/apiClient.ts:104` | `8,000 ms` | **PASS**: `> Redis commandTimeout` (`2,500 ms`). |
| Gemini attempt 1 + retry delay + attempt 2 | `server.ts:391–479` | `12,000 + <=1,050 + <=12,000 <= 25,000 ms` | **PASS**: Fits inside `GEMINI_DEADLINE_MS` (`25,000 ms`). |
| Concurrency slot self-healing lease | `server/config.ts:239` | `30,000 ms` | **PASS**: `> GEMINI_DEADLINE_MS` (`25,000 ms`); acquired after Open-Meteo step. |
| Browser `/api/ai/*` client timeout vs Serial MISS + Gemini | `src/lib/apiClient.ts:103`, `server.ts:912–1075` | Client `28,000 ms` vs Server `8,500 + 25,000 = 33,500 ms` | **FAIL (Medium)**: On warm `OpenMeteoCache` HIT (`<1 ms`), `25s < 28s < 35s` passes cleanly; on simultaneous Open-Meteo slow MISS (`8.5s`) + full Gemini failover (`25s`), total `33.5s` exceeds `28s` browser timeout and approaches `35s` `HTTP_REQUEST_TIMEOUT_MS`. Mitigate via `--min-instances=1` (warm cache) and optional `HTTP_REQUEST_TIMEOUT_MS=40000`. |
| Node HTTP headers vs keep-alive | `server/config.ts:168–177` | `66,000 ms >= 65,000 + 1,000 ms` | **PASS** for direct Cloud Run; behind External HTTPS LB (`600s` keep-alive), consider raising `HTTP_KEEP_ALIVE_TIMEOUT_MS` up to `600000` (code max). |
| Cloud Run request timeout | Cloud Run `--timeout` | `60,000 ms` (`60s`) | **PASS**: Strictly `> HTTP_REQUEST_TIMEOUT_MS` (`35,000`–`40,000 ms`). |
| Cloud Run `SIGTERM → SIGKILL` shutdown drain | `server.ts:1351–1378`, `server/securityStore.ts:363` | `7,500 ms` grace + `<= 2,000 ms` Redis `QUIT` = `9,500 ms` | **PASS**: Fits inside Cloud Run's fixed `10,000 ms` `SIGTERM` window (unlike code default `30,000 ms`). |
| Cloud Run Probes | `server.ts:602–635` | **Startup Probe**: `GET /api/ready` \| **Liveness Probe**: `GET /api/health` | **PASS**: Standard single-container Cloud Run uses Startup Probe (not Kubernetes `readinessProbe`) to gate revision traffic. |

---

## 4. Corrected Operational Dependency Grouping (Exact 36-Variable Partition)

`25 + 2 + 1 + 3 + 5 = 36` (reconciles the `(27 Variables)` heading typo in `CLOUD_RUN_ENVIRONMENT_CONFIGURATION.md` §5):

- **Group 1 — Immediately Configurable (25 Variables)**: `SESSION_SIGNING_SECRET` *(Secret Manager)*, `SESSION_TTL_SECONDS`, `NON_BILLABLE_OUTAGE_POLICY`, `DEV_MAX_TRACKED_KEYS`, `RATE_LIMIT_SESSION_PER_IP_HOUR`, `RATE_LIMIT_AIR_QUALITY_PER_IP_MIN`, `RATE_LIMIT_AI_PER_IP_MIN`, `RATE_LIMIT_AI_BRIEFING_PER_SESSION_MIN`, `RATE_LIMIT_AI_ASK_PER_SESSION_MIN`, `AI_MAX_GLOBAL_CONCURRENCY`, `AI_MAX_SESSION_CONCURRENCY`, `AI_MAX_INPUT_CHARS`, `AI_CONCURRENCY_LEASE_MS`, `AI_DUPLICATE_COOLDOWN_MS`, `CSP_REPORT_ONLY`, `OPEN_METEO_CACHE_TTL_MS`, `OPEN_METEO_CACHE_MAX_ENTRIES`, `OPEN_METEO_TIMEOUT_MS`, `GEMINI_DEADLINE_MS`, `GEMINI_FIRST_ATTEMPT_TIMEOUT_MS`, `GEMINI_RETRY_DELAY_MS`, `HTTP_KEEP_ALIVE_TIMEOUT_MS`, `HTTP_HEADERS_TIMEOUT_MS`, `HTTP_REQUEST_TIMEOUT_MS`, `SHUTDOWN_GRACE_MS`.
- **Group 2 — Dependent on Deployed Cloud Run URL / Embedding Model (2 Variables)**: `ALLOWED_ORIGINS`, `CSP_FRAME_ANCESTORS`.
- **Group 3 — Dependent on Redis Provisioning (1 Variable + optional `NODE_EXTRA_CA_CERTS`)**: `REDIS_URL` *(Secret Manager)*.
- **Group 4 — Dependent on Observed Cloud Run Proxy Topology (3 Variables)**: `PROXY_TRUST_MODE`, `TRUSTED_PROXY_IPS`, `TRUSTED_PROXY_MAX_HOPS`.
- **Group 5 — Dependent on Operator Expenditure & Gemini Quota Decision (5 Variables)**: `AI_DAILY_BUDGET_UNITS`, `AI_MONTHLY_BUDGET_UNITS`, `AI_BRIEFING_RESERVATION_UNITS`, `AI_ASK_RESERVATION_UNITS`, `RATE_LIMIT_AI_GLOBAL_MIN`.
