# BreatheBetter India — Deployment Security Configuration Guide (RC1)

This runbook specifies the mandatory environment variables, infrastructure controls, reverse-proxy topology settings, and verification steps required before deploying `breathebetter-india@1.0.0-rc.1` to staging or production.

---

## 1. Mandatory Production Environment Variables

In `NODE_ENV=production`, the server **fails closed** on `/api/session`, `/api/ai/*`, and `/api/ready` unless the following are provisioned via your platform's secret manager (never baked into container images or `.env` files in source control):

| Variable | Requirement | Example / Guidance |
| --- | --- | --- |
| `NODE_ENV` | **Mandatory** | `production` |
| `PORT` | Recommended | `3000` (or platform-injected port) |
| `REDIS_URL` | **Mandatory in production** | `rediss://:<strong-password>@<managed-redis-host>:6379/0` (TLS strongly recommended; enable `noeviction` or `volatile-ttl` policy — never `allkeys-lru` on rate-limit/budget keys) |
| `SESSION_SIGNING_SECRET` | **Mandatory in production** (`>= 32` chars, non-placeholder) | Generated via `openssl rand -hex 32`. Rotate on schedule; share identically across all app replicas |
| `GEMINI_API_KEY` | Required for live Gemini AI | Server-side secret only (NEVER prefix with `VITE_`). If omitted, `/api/ai/*` returns `503` and the frontend cleanly uses deterministic local fallback |
| `PROXY_TRUST_MODE` | **Mandatory review** | `direct` (if exposed directly with no L7 reverse proxy) OR `trusted_proxies` (when behind Cloud Run, ALB, Nginx, Envoy, or Cloudflare) |
| `TRUSTED_PROXY_IPS` | **Mandatory when `PROXY_TRUST_MODE=trusted_proxies`** | Comma-separated exact CIDR/IP list of verified reverse proxy/LB peers observed in staging (never guess CIDRs; never use `0.0.0.0/0`; see `CLOUD_RUN_ENVIRONMENT_CONFIGURATION.md`) |
| `TRUSTED_PROXY_MAX_HOPS` | Recommended | Exact number of trusted proxy hops in front of Node (default `2`) |
| `ALLOWED_ORIGINS` | Recommended | Comma-separated production browser origins if behind a separate domain/CDN (e.g. `https://breathebetter.example.in`) |

---

## 2. AI Spending Ceilings, Rate Limits & Outage Policies

Tune these to match your operator budget before enabling live traffic:

| Variable | Default | Purpose |
| --- | --- | --- |
| `AI_DAILY_BUDGET_UNITS` | `100000` | Hard atomic UTC-daily token-equivalent ceiling across all replicas |
| `AI_MONTHLY_BUDGET_UNITS` | `2000000` | Hard atomic UTC-monthly token-equivalent ceiling across all replicas |
| `AI_BRIEFING_RESERVATION_UNITS` | `2500` | Pre-call conservative reservation for `/api/ai/briefing` (reconciled to `usageMetadata.totalTokenCount` after response) |
| `AI_ASK_RESERVATION_UNITS` | `1800` | Pre-call conservative reservation for `/api/ai/ask` |
| `AI_MAX_GLOBAL_CONCURRENCY` | `10` | Max simultaneous in-flight Gemini requests across all replicas |
| `AI_MAX_SESSION_CONCURRENCY` | `2` | Max simultaneous in-flight Gemini requests per anonymous session |
| `AI_DUPLICATE_COOLDOWN_MS` | `5000` | Blocks rapid identical repeat AI requests per session |
| `RATE_LIMIT_SESSION_PER_IP_HOUR` | `30` | Max anonymous session tokens issued per IP per hour |
| `RATE_LIMIT_AI_PER_IP_MIN` | `12` | Max AI calls per client IP per minute |
| `RATE_LIMIT_AI_BRIEFING_PER_SESSION_MIN` | `6` | Max `/api/ai/briefing` calls per session per minute |
| `RATE_LIMIT_AI_ASK_PER_SESSION_MIN` | `8` | Max `/api/ai/ask` calls per session per minute |
| `RATE_LIMIT_AI_GLOBAL_MIN` | `120` | Global AI request ceiling across all instances per minute |
| `NON_BILLABLE_OUTAGE_POLICY` | `allow_degraded` | Redis outage policy for non-billable `/api/air-quality` ONLY (`allow_degraded` \| `fail_closed`). Billable `/api/ai/*` ALWAYS fails closed (`503`) |

> **Defense-in-Depth Requirement**: Also configure hard GCP/Gemini API project billing budgets, daily quota caps, and anomaly alerts in Google Cloud Console independently of application Redis limits.

---

## 3. Content Security Policy (CSP) Rollout

- Production HTML automatically serves:
  ```text
  default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src 'self' https://fonts.gstatic.com data:; img-src 'self' data: blob:; connect-src 'self' https://air-quality-api.open-meteo.com; object-src 'none'; base-uri 'self'; form-action 'self'; frame-ancestors 'none'
  ```
- During initial staging rollout, operators may set `CSP_REPORT_ONLY="true"` to verify zero browser console CSP violations before switching to enforcing mode (`CSP_REPORT_ONLY="false"`).
- Production defaults `CSP_FRAME_ANCESTORS="'none'"` and emits `X-Frame-Options: DENY`. Only relax `CSP_FRAME_ANCESTORS` if an explicit, trusted parent origin requires embedding.

---

## 4. Load Balancer, Probes & Graceful Shutdown Alignment

1. **Liveness Probe**: `GET /api/health` -> expects HTTP `200` (remains `200` even if Redis is temporarily unavailable so orchestrators do not crash-loop healthy processes during Redis failover).
2. **Readiness Probe**: `GET /api/ready` -> expects HTTP `200`. Fails closed with HTTP `503` if:
   - Process has received `SIGTERM`/`SIGINT` (shutdown draining),
   - Redis is unreachable or not configured in production,
   - `SESSION_SIGNING_SECRET` is missing/ephemeral in production, or
   - `dist/index.html` build artifact is missing.
3. **Timeout Alignment**:
   - Configure upstream LB idle keep-alive timeout `< HTTP_KEEP_ALIVE_TIMEOUT_MS` (default `65000ms` -> set LB idle timeout to `60s`) to prevent race-condition `502` resets.
   - Configure orchestrator `terminationGracePeriodSeconds` `> SHUTDOWN_GRACE_MS` (on Kubernetes/VM hosts with `>= 35s` termination grace, default `30000ms` applies; **on Google Cloud Run**, which enforces a fixed `10s` `SIGTERM → SIGKILL` cutoff, set `SHUTDOWN_GRACE_MS=7500` so `closeAllConnections()` and `Redis.quit()` complete before `SIGKILL`).
   - Keep `HTTP_REQUEST_TIMEOUT_MS` (`35000ms`) `> GEMINI_DEADLINE_MS` (`25000ms`).

---

## 5. Staging Cutover Smoke Checklist

Run after deploying the container (`Dockerfile`) with staging Redis and secrets:

1. `GET /api/health` returns `200`.
2. `GET /api/ready` returns `200` with `securityStore: "ok"`, `sessionSigning: "ok"`, `buildAssets: "ok"`.
3. `POST /api/ai/briefing` without `Authorization` returns `401 SESSION_MISSING`.
4. `POST /api/session` returns `201` with signed token; replaying token from a different IP returns `401 SESSION_IP_MISMATCH`.
5. `POST /api/ai/briefing` with forged `air` returns `400 UNTRUSTED_CLIENT_CONTEXT`.
6. Stop/block staging Redis -> verify `/api/ready` flips to `503` and `/api/ai/briefing` returns `503 SECURITY_STORE_UNAVAILABLE` (0 Gemini calls); restore Redis -> verify recovery.
7. Verify `X-Forwarded-For` spoofing from an external client cannot bypass rate limits behind your real load balancer.
8. Inspect browser DevTools on `/` to confirm zero CSP violations and `X-Cache: MISS` -> `X-Cache: HIT` on `/api/air-quality`.
