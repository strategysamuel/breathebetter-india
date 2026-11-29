# BreatheBetter India — Blockers Before Production (Post-Remediation Status)

**Current Release Gate Verdict**: **`REMEDIATION COMPLETE — STAGING VERIFICATION REQUIRED`** *(Still **NOT PRODUCTION READY** until all live Cloud Run / Redis / Gemini / proxy / browser staging gates below pass)*  
**Remediation Date (UTC)**: `2026-11-26`  
**Authoritative Application Version**: `breathebetter-india@1.0.0-rc.1`

> See also [`UPDATED_BLOCKERS_BEFORE_PRODUCTION.md`](./UPDATED_BLOCKERS_BEFORE_PRODUCTION.md) for the complete post-remediation release gate tracker.

---

## 1. Remediated Local Repository & Documentation Blockers (Resolved in RC1 Remediation)

| Blocker ID | Original Severity | Status After Remediation | Evidence |
| --- | --- | --- | --- |
| **BLOCKER-C1** (`Dockerfile` `npm ci` mismatch) | **Critical** | **REMEDIATED IN REPO — DOCKER DAEMON BUILD PENDING IN CLOUD BUILD/CI** | `Dockerfile` rewritten to single-package-manager 3-stage `oven/bun:1-alpine` (`bun install --frozen-lockfile`, `bun run build`, `bun install --frozen-lockfile --production`) → `node:22-alpine` runtime (`USER node`, `CMD ["node", "server.ts"]`). Isolated 3-stage simulation verified build, zero dev-only packages, `/api/health` (`200`), fail-closed `/api/ready` (`503`), strict CSP, and `SIGTERM` exit `0`. Real `docker build` / `gcloud builds submit` must still execute in Cloud Build/CI (`docker` CLI absent in sandbox). |
| **BLOCKER-H1** (`--set-secrets` overwrite hazard) | **High** | **RESOLVED** | All deployment docs (`CLOUD_RUN_ENVIRONMENT_CONFIGURATION.md`, `PRODUCTION_ENV_CHECKLIST.md`, `SECRET_MANAGER_SETUP_GUIDE.md`, `REDIS_CONNECTIVITY_GUIDE.md`, `POST_DEPLOYMENT_VERIFICATION_CHECKLIST.md`, `UPDATED_DEPLOYMENT_RUNBOOK.md`) switched to additive `--update-secrets` with zero-exposure metadata inspection commands preserving AI Studio's `GEMINI_API_KEY`. |
| **BLOCKER-M1** (`CSP_FRAME_ANCESTORS` quoting hazard) | Medium | **RESOLVED** | Clarified across `.env.example`, `CLOUD_RUN_ENVIRONMENT_CONFIGURATION.md`, `PRODUCTION_ENV_CHECKLIST.md`, `POST_DEPLOYMENT_VERIFICATION_CHECKLIST.md`, and `FINAL_CLOUD_RUN_ENVIRONMENT_MATRIX.md`: raw Cloud Run UI value is `'none'` (single quotes only, NO outer double quotes). |
| **BLOCKER-M2** (Missing `memorystore-ca-pem` / `NODE_EXTRA_CA_CERTS` steps) | Medium | **RESOLVED** | Standardized path to `/etc/redis/ca.pem` across all docs; added PEM extraction (`--format="value(serverCaCerts[0].cert)"`), Secret Manager creation, per-secret IAM binding, `--update-secrets` mount, and checklist verification. |
| **BLOCKER-M4** (Stale CIDR / 30s shutdown in `DEPLOYMENT_SECURITY_CONFIGURATION.md`) | Medium | **RESOLVED** | Removed broad `10.0.0.0/8,172.16.0.0/12` example and documented Cloud Run's `SHUTDOWN_GRACE_MS=7500` requirement and External LB 600s keep-alive note. |
| **L-1, L-2, L-3** (Group 1 count, CA path, Cloud Run Startup vs Liveness probe naming) | Low | **RESOLVED** | Fixed Group 1 count (`25 + 2 + 1 + 3 + 5 = 36`), standardized `/etc/redis/ca.pem`, and clarified Cloud Run **Startup Probe** (`/api/ready`) vs **Liveness Probe** (`/api/health`). |

---

## 2. Remaining Mandatory Staging & Infrastructure Blockers (Must Pass Before Production)

1. **GATE-1 (High — NOT VERIFIED): Real Docker / Cloud Build Image Verification** — Execute `docker build` or `gcloud builds submit` against `Dockerfile` (cannot be run inside this containerless sandbox where `docker`/`podman` are unavailable) and confirm clean container startup and `GET /api/health` on the built image.
2. **GATE-2 (High — NOT VERIFIED): Provision Managed Non-Cluster Redis & Verify Live TLS/Auth/VPC Egress** — Provision Memorystore Standard HA (`redis_7_2`, `volatile-ttl`/`noeviction`), bind `REDIS_URL` & `/etc/redis/ca.pem` (`memorystore-ca-pem`) + `NODE_EXTRA_CA_CERTS=/etc/redis/ca.pem`, and verify `GET /api/ready` returns `200` (`"securityStore":"ok"`).
3. **GATE-3 (High — NOT VERIFIED): Live Redis 7.2 Lua Scripts & Multi-Instance (`--min-instances=2`) Atomicity Drill** — Verify distributed rate limiting (`429`), atomic daily/monthly budget enforcement (`503 DAILY_BUDGET_EXHAUSTED`), and fail-closed Redis outage/recovery (`503 SECURITY_STORE_UNAVAILABLE`, 0 Gemini calls) across >=2 Cloud Run instances.
4. **GATE-4 (High — NOT VERIFIED): Live Cloud Run Proxy Peer Topology Observation** — Observe real `req.socket.remoteAddress` and `X-Forwarded-For` hops on Cloud Run staging before setting `PROXY_TRUST_MODE=trusted_proxies` and exact verified `TRUSTED_PROXY_IPS` (never `0.0.0.0/0`), then prove spoofed `X-Forwarded-For` cannot bypass rate limits and HSTS is emitted.
5. **GATE-5 (High — NOT VERIFIED): Secret Manager Provisioning, Live Gemini `usageMetadata` Calibration & GCP Billing Caps** — Provision `session-signing-secret` and `redis-url` in Secret Manager with per-secret IAM on `breathebetter-run-sa`, confirm AI Studio's `GEMINI_API_KEY` remains intact on the active revision, measure live `gemini-4-hydrogen` / `gemini-3.1-flash-lite` token counts in Redis, and activate hard GCP Billing budgets & Gemini API quota caps.
6. **GATE-6 (Medium — NOT VERIFIED): Live Browser DevTools CSP Rollout (`CSP_REPORT_ONLY=true` → `false`) & Serial Timeout Monitoring** — Verify zero browser CSP violations on the deployed Cloud Run URL and keep `--min-instances=1` (with optional `HTTP_REQUEST_TIMEOUT_MS=40000`) to prevent serial Open-Meteo MISS + Gemini failover timeout stacking.
7. **GATE-7 (Medium — NOT VERIFIED): Live Cloud Run `SIGTERM` Drain Log Verification** — Trigger a staging revision rollout and verify `[server] Graceful shutdown complete.` logs within Cloud Run's 10-second `SIGTERM` window (`SHUTDOWN_GRACE_MS=7500`).
