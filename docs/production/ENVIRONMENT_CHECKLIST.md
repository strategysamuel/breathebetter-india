# BreatheBetter India — Production Environment-Variable Checklist (Cloud Run)

Complete and sign off every item before promoting a Google Cloud Run revision to production traffic or enabling paid Gemini billing.

---

## 1. Secrets (Google Cloud Secret Manager Only — Never Plaintext Env Vars)

- [ ] `GEMINI_API_KEY`: Verified active via Google AI Studio Publish integration or Secret Manager reference; confirmed **preserved** after any `--update-secrets` operation, **not** `MY_GEMINI_API_KEY`, and **not** exposed in any `VITE_*` variable or client JS bundle.
- [ ] `SESSION_SIGNING_SECRET`: Generated cryptographically (`openssl rand -hex 32`), stored in Secret Manager (`session-signing-secret`), attached additively via **`--update-secrets`** (never bare `--set-secrets`), length `>= 32` chars, not a placeholder string, shared identically across all Cloud Run instances.
- [ ] `REDIS_URL`: Provisioned against target non-cluster managed Redis instance, stored in Secret Manager (`redis-url`), attached additively via **`--update-secrets`**, scheme starts with `rediss://` or `redis://`, not `MY_REDIS_URL`.
- [ ] `NODE_EXTRA_CA_CERTS` & `memorystore-ca-pem` *(required if using Memorystore `SERVER_AUTHENTICATION` `rediss://`)*: Server CA PEM stored in Secret Manager (`memorystore-ca-pem`), mounted read-only at `/etc/redis/ca.pem` via `--update-secrets="/etc/redis/ca.pem=memorystore-ca-pem:latest"`, and `--update-env-vars="NODE_EXTRA_CA_CERTS=/etc/redis/ca.pem"` configured.

## 2. Core Runtime & Cloud Run Platform Settings

- [ ] `NODE_ENV=production` confirmed in runtime container (`Dockerfile` sets `ENV NODE_ENV=production` using Bun `--frozen-lockfile` + Node 22 runtime).
- [ ] `PORT` is **not** manually overridden in Cloud Run `--update-env-vars` (Cloud Run injects `PORT`; container port configured cleanly to `3000` or default `8080`).
- [ ] Dedicated least-privilege runtime service account assigned (not the default Compute Engine service account).
- [ ] Cloud Run request timeout set to `60s` (`> HTTP_REQUEST_TIMEOUT_MS=35000` and `> GEMINI_DEADLINE_MS=25000`); `--min-instances=1` configured to keep `OpenMeteoCache` warm.
- [ ] `SHUTDOWN_GRACE_MS=7500` set for Cloud Run (fits cleanly inside Cloud Run's fixed 10-second `SIGTERM → SIGKILL` window so `Redis.quit()` completes).
- [ ] Cloud Run **Startup Probe** points to `GET /api/ready`; **Liveness Probe** points to `GET /api/health`.

## 3. Proxy Trust Topology (Mandatory Observation Before Enabling)

- [ ] Observed actual `req.socket.remoteAddress` and `X-Forwarded-For` chain on the deployed Cloud Run service (do **not** guess CIDRs).
- [ ] `PROXY_TRUST_MODE` set to verified mode (`trusted_proxies` only once exact peer CIDRs are confirmed; `direct` until confirmed).
- [ ] `TRUSTED_PROXY_IPS` contains **only** the verified proxy/load-balancer CIDR(s) — confirmed **no `0.0.0.0/0`**.
- [ ] `TRUSTED_PROXY_MAX_HOPS` matches verified hop count (`1` for Cloud Run GFE only; `2` for External HTTPS LB + GFE).

## 4. Origin & Content Security Policy Controls

- [ ] `ALLOWED_ORIGINS` set to exact deployed Cloud Run HTTPS URL (and custom HTTPS domain if mapped); confirmed **no wildcard `*`** and no trailing slash.
- [ ] `CSP_FRAME_ANCESTORS` set to exact raw value `'none'` (single quotes ONLY — NO outer double quotes in Cloud Run / AI Studio UI) for standalone Cloud Run (or explicit trusted origin if intentional iframe embedding is required; **never `*`**).
- [ ] `CSP_REPORT_ONLY` validated as `'true'` during initial staging check, then switched to **`'false'`** (enforcing) for production.

## 5. AI Spending Ceilings, Rate Limits & Outage Policy

- [ ] **Expenditure sign-off completed** for `AI_DAILY_BUDGET_UNITS`, `AI_MONTHLY_BUDGET_UNITS`, `AI_BRIEFING_RESERVATION_UNITS`, `AI_ASK_RESERVATION_UNITS`, and `RATE_LIMIT_AI_GLOBAL_MIN`.
- [ ] Confirmed `AI_BRIEFING_RESERVATION_UNITS <= AI_DAILY_BUDGET_UNITS <= AI_MONTHLY_BUDGET_UNITS` and `AI_ASK_RESERVATION_UNITS <= AI_DAILY_BUDGET_UNITS`.
- [ ] **Independent Google Cloud Billing budget alerts and Gemini API quota caps** configured in Google Cloud Console before enabling paid AI billing.
- [ ] Per-IP and per-session rate limits verified: `RATE_LIMIT_SESSION_PER_IP_HOUR=30`, `RATE_LIMIT_AIR_QUALITY_PER_IP_MIN=60`, `RATE_LIMIT_AI_PER_IP_MIN=12`, `RATE_LIMIT_AI_BRIEFING_PER_SESSION_MIN=6`, `RATE_LIMIT_AI_ASK_PER_SESSION_MIN=8`.
- [ ] Concurrency & cooldown verified: `AI_MAX_GLOBAL_CONCURRENCY=10`, `AI_MAX_SESSION_CONCURRENCY=2`, `AI_MAX_INPUT_CHARS=4000`, `AI_CONCURRENCY_LEASE_MS=30000`, `AI_DUPLICATE_COOLDOWN_MS=5000`.
- [ ] `NON_BILLABLE_OUTAGE_POLICY` reviewed and explicitly chosen (`allow_degraded` or `fail_closed`); confirmed billable `/api/ai/*` remains fail-closed regardless.

## 6. Cache, Timeouts & Unused Dev Controls

- [ ] Open-Meteo cache verified: `OPEN_METEO_CACHE_TTL_MS=300000`, `OPEN_METEO_CACHE_MAX_ENTRIES=200`, `OPEN_METEO_TIMEOUT_MS=8500`.
- [ ] Gemini deadlines verified: `GEMINI_DEADLINE_MS=25000`, `GEMINI_FIRST_ATTEMPT_TIMEOUT_MS=12000`, `GEMINI_RETRY_DELAY_MS=800`.
- [ ] HTTP timeouts verified: `HTTP_KEEP_ALIVE_TIMEOUT_MS=65000`, `HTTP_HEADERS_TIMEOUT_MS=66000`, `HTTP_REQUEST_TIMEOUT_MS=35000`.
- [ ] `DEV_MAX_TRACKED_KEYS=5000` acknowledged as non-production only (ignored when `REDIS_URL` is configured).
