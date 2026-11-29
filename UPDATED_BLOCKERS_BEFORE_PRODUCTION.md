# BreatheBetter India — Updated Blockers Before Production (Post-Remediation RC1)

**Current Verdict**: **`REMEDIATION COMPLETE — STAGING VERIFICATION REQUIRED`**  
**Production Launch Gate**: **`NO-GO UNTIL ALL LIVE STAGING GATES PASS`**  
**Date (UTC)**: `2026-11-26`  
**Application Version**: `breathebetter-india@1.0.0-rc.1`

---

## 1. Closed / Remediated Repository & Documentation Blockers

| Original Blocker | Severity | Resolution Summary | Current Status |
| --- | --- | --- | --- |
| **BLOCKER-C1**: `Dockerfile` ran `npm ci` without `package-lock.json` | **Critical** | Rewritten to reproducible 3-stage `oven/bun:1-alpine` (`bun install --frozen-lockfile`, `bun run build`, `bun install --frozen-lockfile --production`) → `node:22-alpine` (`USER node`, `CMD ["node", "server.ts"]`); `.dockerignore` hardened; isolated 3-stage simulation verified build, `/api/health`, fail-closed `/api/ready`, strict CSP, and `SIGTERM` exit `0`. | **REMEDIATED IN REPO** *(live Docker/Cloud Build execution tracked as `GATE-1` below)* |
| **BLOCKER-H1**: `--set-secrets` could overwrite AI Studio's `GEMINI_API_KEY` | **High** | Replaced all `--set-secrets` / `--set-env-vars` instructions with additive `--update-secrets` / `--update-env-vars` across every deployment doc; added metadata-only revision inspection steps (zero secret printing). | **CLOSED** |
| **BLOCKER-M1**: `CSP_FRAME_ANCESTORS` outer-quote hazard in Cloud Run UI | Medium | Reconciled across all docs & `.env.example` to exact raw `'none'` (single quotes only, no outer double quotes); verified in runtime test (`frame-ancestors 'none'` + `X-Frame-Options: DENY`). | **CLOSED** |
| **BLOCKER-M2**: Missing `memorystore-ca-pem` Secret Manager & `/etc/redis/ca.pem` alignment | Medium | Standardized `/etc/redis/ca.pem` across all docs and `.env.example`; added exact PEM pipe extraction, Secret Manager creation, per-secret IAM, `--update-secrets` mount, and checklist verification. | **CLOSED** |
| **BLOCKER-M4**: Stale broad-CIDR / 30s shutdown in `DEPLOYMENT_SECURITY_CONFIGURATION.md` & External LB keep-alive note | Medium | Removed `10.0.0.0/8,172.16.0.0/12`, aligned `SHUTDOWN_GRACE_MS=7500` for Cloud Run, and documented External LB `600s` keep-alive consideration. | **CLOSED** |
| **L-1, L-2, L-3**: Group 1 count (`27`→`25`), CA path, Cloud Run Startup vs Liveness probe naming | Low | Fixed across `CLOUD_RUN_ENVIRONMENT_CONFIGURATION.md`, `PRODUCTION_ENV_CHECKLIST.md`, `.env.example`, and `FINAL_CLOUD_RUN_ENVIRONMENT_MATRIX.md`. | **CLOSED** |

---

## 2. Open Mandatory Staging & Infrastructure Blockers (Must Pass Before Production)

Production readiness CANNOT be declared until every open gate below is executed in live GCP / Cloud Run staging and signed off with observed evidence:

| Gate ID | Severity | Classification | Blocker Description | Pass Criteria |
| --- | --- | --- | --- | --- |
| **GATE-1** | **High** | **`NOT VERIFIED`** | **Live Docker / Cloud Build OCI Image Verification** (`docker`/`podman` CLI unavailable in sandbox). | `docker build --no-cache` or `gcloud builds submit` succeeds cleanly from `Dockerfile`; built container starts cleanly on Node 22 and passes `GET /api/health` (`200`). |
| **GATE-2** | **High** | **`NOT VERIFIED`** | **Managed Non-Cluster Redis Provisioning & Live TLS/VPC Egress Handshake**. | Memorystore Standard HA (`redis_7_2`, `volatile-ttl`/`noeviction`) provisioned; Direct VPC egress (`private-ranges-only`) connected; `rediss://` + `memorystore-ca-pem` (`/etc/redis/ca.pem`) + `NODE_EXTRA_CA_CERTS=/etc/redis/ca.pem` verified with `GET /api/ready` returning `200` (`"securityStore":"ok"`) and zero `ioredis` TLS/auth errors. |
| **GATE-3** | **High** | **`NOT VERIFIED`** | **Live Redis 7.2 Lua Scripts & Multi-Instance (`--min-instances=2`) Atomicity Drill**. | With `--min-instances=2`, verified distributed rate-limit `429`, atomic daily/monthly budget exhaustion (`503 DAILY_BUDGET_EXHAUSTED`), and Redis outage/recovery (`503 SECURITY_STORE_UNAVAILABLE` with 0 Gemini calls). |
| **GATE-4** | **High** | **`NOT VERIFIED`** | **Live Cloud Run Reverse-Proxy Topology Observation**. | Real `req.socket.remoteAddress` and `X-Forwarded-For` hops observed in Cloud Run staging; exact `TRUSTED_PROXY_IPS` (never `0.0.0.0/0`) and `TRUSTED_PROXY_MAX_HOPS` configured; spoofed `X-Forwarded-For` proved unable to bypass rate limits; `Strict-Transport-Security` emitted on HTTPS. |
| **GATE-5** | **High** | **`NOT VERIFIED`** | **Secret Manager Provisioning, `GEMINI_API_KEY` Preservation Check, Live Gemini Calibration & GCP Billing Caps**. | Dedicated `breathebetter-run-sa` with per-secret IAM active; `gcloud run services describe` confirms `GEMINI_API_KEY`, `SESSION_SIGNING_SECRET`, and `REDIS_URL` intact; live `gemini-4-hydrogen` / `gemini-3.1-flash-lite` `usageMetadata` reconciliation verified in Redis; hard GCP Billing budgets/alerts & Gemini API quota caps enabled. |
| **GATE-6** | **Medium** | **`NOT VERIFIED`** | **Live Browser DevTools CSP Rollout & Serial Cache-MISS Timeout Monitoring**. | Zero console CSP violations with `CSP_REPORT_ONLY=true` → switched to `CSP_REPORT_ONLY=false`; `--min-instances=1` keeps `OpenMeteoCache` warm (optional `HTTP_REQUEST_TIMEOUT_MS=40000` if slow Open-Meteo MISSes occur). |
| **GATE-7** | **Medium** | **`NOT VERIFIED`** | **Live Cloud Run `SIGTERM` Graceful Drain Verification**. | Staging revision rollout logs `[server] Received SIGTERM; draining in-flight requests cleanly...` and `[server] Graceful shutdown complete.` before Cloud Run's 10-second `SIGKILL` cutoff (`SHUTDOWN_GRACE_MS=7500`). |

---

## 3. Production Go / No-Go Sign-Off Checklist

- [ ] **GATE-1** (`gcloud builds submit` / `docker build` + container health check passed)
- [ ] **GATE-2** (Live Memorystore TLS + Direct VPC Egress + `GET /api/ready` `200` passed)
- [ ] **GATE-3** (Live Redis 7.2 Lua + `--min-instances=2` rate-limit, budget & outage drill passed)
- [ ] **GATE-4** (Observed Cloud Run peer CIDRs configured + anti-spoofing + HSTS passed)
- [ ] **GATE-5** (Metadata-only secret inspection passed + live Gemini token calibration + GCP Billing caps active)
- [ ] **GATE-6** (Live browser CSP check passed under `CSP_REPORT_ONLY=false`)
- [ ] **GATE-7** (Live Cloud Run `<10s` `SIGTERM` graceful drain logs confirmed)
