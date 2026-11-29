# BreatheBetter India — Cloud Run Deployment Blocker Remediation Report (RC1)

**Final Verdict**: **`REMEDIATION COMPLETE — STAGING VERIFICATION REQUIRED`**  
*(Not production-ready until all mandatory Cloud Build / Docker daemon and live Cloud Run staging gates in [`UPDATED_BLOCKERS_BEFORE_PRODUCTION.md`](./UPDATED_BLOCKERS_BEFORE_PRODUCTION.md) pass.)*

**Application Version**: `breathebetter-india@1.0.0-rc.1`  
**Authoritative Workspace**: `/app/applet`  
**Remediation Date (UTC)**: `2026-11-26`  
**Application Source Code Changes**: **ZERO** (scientific calculations, CPCB AQI engine, emissions calculator, risk/plan engines, server security controls, and configuration parser remain byte-for-byte unchanged).

---

## 1. Executive Summary of Remediated Blockers

All repository-side Critical, High, Medium, and Low deployment-blocker findings from `CLOUD_RUN_CONFIGURATION_AUDIT_REPORT.md` have been remediated:

| Phase | Audit Finding | Original Severity | Remediation Action | Verification Status |
| --- | --- | --- | --- | --- |
| **Phase 1** | `BLOCKER-C1` (`F-03.2`): `Dockerfile` ran `npm ci` with no `package-lock.json` (`bun.lock` only) | **Critical** | Rewrote `Dockerfile` to a reproducible 3-stage single-package-manager build (`oven/bun:1-alpine` `bun install --frozen-lockfile` + `bun run build` + `bun install --frozen-lockfile --production`) copying only production `node_modules`, `dist/`, and runtime server `.ts` files (no tests) into `node:22-alpine` (`USER node`, `CMD ["node", "server.ts"]`). Hardened `.dockerignore`. | **Isolated 3-stage build, Node 22 startup, `/api/health`, fail-closed `/api/ready`, strict CSP & `SIGTERM` verified (`exit 0`)**. Live `docker build` / `gcloud builds submit` still required on a Docker-enabled host / Cloud Build (`docker` CLI absent in sandbox). |
| **Phase 2** | `BLOCKER-H1` (`F-04.2`): `--set-secrets` in deployment docs could overwrite and delete AI Studio's managed `GEMINI_API_KEY` | **High** | Replaced all unsafe `--set-secrets` / `--set-env-vars` commands across every deployment guide with additive `--update-secrets` / `--update-env-vars`, documented metadata-only `gcloud run services describe` inspection (zero secret exposure), and verified zero frontend `VITE_*` secrets exist. | **VERIFIED** via workspace-wide grep across all active docs & `.env.example`. |
| **Phase 3** | `BLOCKER-M1` (`F-02.2`): `CSP_FRAME_ANCESTORS="'none'"` outer-quote hazard in Cloud Run UI | Medium | Clarified across `.env.example`, `CLOUD_RUN_ENVIRONMENT_CONFIGURATION.md`, `PRODUCTION_ENV_CHECKLIST.md`, `POST_DEPLOYMENT_VERIFICATION_CHECKLIST.md`, `FINAL_CLOUD_RUN_ENVIRONMENT_MATRIX.md`, and `UPDATED_DEPLOYMENT_RUNBOOK.md`: enter raw `'none'` (single quotes only, NO outer double quotes) in Cloud Run UI / `--update-env-vars`. | **VERIFIED** programmatically against `loadServerConfig()` and live Node 22 HTTP response (`frame-ancestors 'none'` + `X-Frame-Options: DENY`). |
| **Phase 3** | `BLOCKER-M2` (`F-03.3`, `F-04.3`, `F-02.3`): Missing `memorystore-ca-pem` Secret Manager steps & inconsistent CA path | Medium | Standardized path to `/etc/redis/ca.pem` across all files (including `.env.example`), added PEM extraction (`--format="value(serverCaCerts[0].cert)"`), Secret Manager creation, per-secret IAM binding, `--update-secrets="/etc/redis/ca.pem=memorystore-ca-pem:latest"`, and `NODE_EXTRA_CA_CERTS=/etc/redis/ca.pem`. | **VERIFIED** across all 6 deployment docs + `.env.example`. |
| **Phase 3** | `BLOCKER-M3` & `BLOCKER-M4` (`F-10.2`, `F-10.3`, `F-07.2`): Timeout/keep-alive caveats & stale broad-CIDR / 30s shutdown in `DEPLOYMENT_SECURITY_CONFIGURATION.md` | Medium | Removed broad `10.0.0.0/8,172.16.0.0/12` example; aligned `SHUTDOWN_GRACE_MS=7500` for Cloud Run's fixed 10s `SIGTERM` cutoff; documented `--min-instances=1` (warm `OpenMeteoCache`) + optional `HTTP_REQUEST_TIMEOUT_MS=40000` + External LB 600s keep-alive note. | **VERIFIED** across all docs and `loadServerConfig()`. |
| **Phase 3** | `L-1`, `L-2`, `L-3`: Group 1 variable count (`27` vs `25`), CA path, Cloud Run Startup vs Liveness probe terminology | Low | Corrected Group 1 heading to `(25 Variables)` (`25 + 2 + 1 + 3 + 5 = 36`), standardized `/etc/redis/ca.pem`, and clarified Cloud Run **Startup Probe** (`GET /api/ready`) vs **Liveness Probe** (`GET /api/health`). | **VERIFIED** across all updated docs. |

---

## 2. Exact Files Modified & Created

### Files Modified (Build Configuration & Deployment Documentation Only — Zero App Source Files Changed)
1. `Dockerfile` — Replaced broken `npm ci` with reproducible 3-stage `oven/bun:1-alpine` (`bun install --frozen-lockfile` + `bun run build` + `bun install --frozen-lockfile --production`) → `node:22-alpine` runtime copying only production `server/*.ts` (excluding `server/__tests__`).
2. `.dockerignore` — Added `.aistudio`, `server.test.ts`, `server/__tests__`, and `src/**/__tests__`.
3. `.env.example` — Standardized `NODE_EXTRA_CA_CERTS="/etc/redis/ca.pem"` and clarified `CSP_FRAME_ANCESTORS` dotenv vs Cloud Run UI raw `'none'` quoting.
4. `CLOUD_RUN_ENVIRONMENT_CONFIGURATION.md` — Replaced `--set-secrets` / `--set-env-vars` with `--update-secrets` / `--update-env-vars`, fixed Group 1 count (`25`), added `Dockerfile` Bun frozen-lockfile note, Cloud Run Startup vs Liveness probe precision, raw `'none'` CSP quoting, and External LB / serial timeout notes.
5. `PRODUCTION_ENV_CHECKLIST.md` — Replaced `--set-secrets` / `--set-env-vars` with `--update-secrets` / `--update-env-vars`, added `NODE_EXTRA_CA_CERTS` / `memorystore-ca-pem` mount check, clarified Startup Probe (`/api/ready`) vs Liveness Probe (`/api/health`) and raw `'none'` CSP value.
6. `SECRET_MANAGER_SETUP_GUIDE.md` — Added `memorystore-ca-pem` secret creation (§3.4), updated IAM loop (§4), updated `--update-secrets` command with optional `/etc/redis/ca.pem` volume mount (§5), and added safe metadata-only revision secret-reference inspection (§5.1).
7. `REDIS_CONNECTIVITY_GUIDE.md` — Added exact `--format="value(serverCaCerts[0].cert)"` PEM pipe command and `--update-secrets` CA mount command matching `SECRET_MANAGER_SETUP_GUIDE.md`.
8. `POST_DEPLOYMENT_VERIFICATION_CHECKLIST.md` — Added metadata-only Cloud Run secret-reference verification check and raw `'none'` CSP quoting note.
9. `DEPLOYMENT_SECURITY_CONFIGURATION.md` — Removed broad `10.0.0.0/8,172.16.0.0/12` CIDR example and added explicit Cloud Run `SHUTDOWN_GRACE_MS=7500` requirement.
10. `FINAL_CLOUD_RUN_ENVIRONMENT_MATRIX.md` — Updated remediation status across reconciled companion documents.
11. `BLOCKERS_BEFORE_PRODUCTION.md` — Updated blocker status separating remediated repo items from remaining live staging gates.

### New Remediation Deliverables Created
1. `CLOUD_RUN_DEPLOYMENT_BLOCKER_REMEDIATION_REPORT.md` (this report)
2. `DOCKER_BUILD_VERIFICATION_REPORT.md`
3. `SECRET_BINDING_PRESERVATION_REPORT.md`
4. `UPDATED_DEPLOYMENT_RUNBOOK.md`
5. `UPDATED_BLOCKERS_BEFORE_PRODUCTION.md`

---

## 3. Regression & Integrity Verification Summary

- **`npm run lint` (`tsc --noEmit`)**: Exit `0` (0 errors).
- **`npm run build` (`NODE_ENV=production vite build`)**: Exit `0` (built in `1.03s`, 0 warnings).
- **`npm test`**: Exit `0` (**92/92 tests, 31/31 suites passed, 0 failed, 0 skipped** — covers CPCB AQI, emissions/impact calculator, AI safety/validation, distributed rate limiting, atomic budget reservations, server routing, accessibility, and API client).
- **Secret Configuration Parser Validation (Zero Secret Leakage)**: Confirmed placeholders (`REPLACE_WITH_32_BYTE_RANDOM_HEX`, `MY_REDIS_URL`), short secrets (`<32` chars), and invalid Redis schemes (`http://`) fail closed (`null`) in `NODE_ENV=production`, while valid credentials, raw `'none'` CSP, and `SHUTDOWN_GRACE_MS=7500` parse cleanly.
- **Protected Scientific & Security Core Checksums (100% Unchanged)**:
  - `src/lib/aqi.ts`: `4e36460f9394932983b5f35b246811948a49f1de8726fe2f7c6fe96d31ae2639`
  - `src/lib/impactCalculator.ts`: `c1ae0d2c36dddf05ad6eba9a78daa84f07be53b691d0751196043c70daa7c360`
  - `server/config.ts`: `1e90ae8c19d8937c2f75cf7599191e0c06911c91ae6ca5250a697551f69bc133`
  - `server/securityStore.ts`: `90a7eef524913f0c577edadf18ede67f120567accc5a7fdae63edb55ac4ddca3`
  - `server/proxyTrust.ts`: `868526071783174d611415ca05d116c5e239588228545c61e04ba267c5450a64`
  - `server.ts`: `8ca60520fed7ff7f38bb3bbbe5d9bcb09ae7a16beeca94a187263277779adaae`

---

## 4. Remaining Mandatory Gates Before Production

Live Cloud Build / Docker daemon build (`GATE-1`), Memorystore Standard HA + TLS/VPC connectivity (`GATE-2`), live Redis 7.2 Lua + `--min-instances=2` concurrency drill (`GATE-3`), live Cloud Run proxy peer observation (`GATE-4`), Secret Manager + live Gemini `usageMetadata` calibration + GCP Billing caps (`GATE-5`), live browser CSP validation (`GATE-6`), and live Cloud Run `SIGTERM` drain logs (`GATE-7`) remain **`NOT VERIFIED`** until executed in staging. See [`UPDATED_BLOCKERS_BEFORE_PRODUCTION.md`](./UPDATED_BLOCKERS_BEFORE_PRODUCTION.md) and [`UPDATED_DEPLOYMENT_RUNBOOK.md`](./UPDATED_DEPLOYMENT_RUNBOOK.md).
