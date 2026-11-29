# BreatheBetter India — Secret Binding Preservation Report (Cloud Run RC1)

**Application Version**: `breathebetter-india@1.0.0-rc.1`  
**Audit & Remediation Date (UTC)**: `2026-11-26`  
**Status**: **REMEDIATED ACROSS ALL DEPLOYMENT DOCUMENTATION — LIVE CLOUD RUN REVISION INSPECTION PENDING STAGING DEPLOY**

---

## 1. Problem Remediated (`BLOCKER-H1`)

When an application is deployed via **Google AI Studio Build → Publish → Google Cloud Run**, AI Studio binds `GEMINI_API_KEY` automatically on the Cloud Run service (typically via a managed Secret Manager reference).

Earlier drafts of `CLOUD_RUN_ENVIRONMENT_CONFIGURATION.md` (lines 138, 146) and `PRODUCTION_ENV_CHECKLIST.md` (lines 10–11) instructed operators to attach `SESSION_SIGNING_SECRET` and `REDIS_URL` using `--set-secrets="..."`. In `gcloud run services update`, **`--set-secrets` replaces ALL existing secret mounts on the service**, which would silently **delete AI Studio's `GEMINI_API_KEY` binding** and break live Gemini AI features.

---

## 2. Repository-Wide Audit & Remediation Results

Scanned every deployment guide, checklist, template, and container config (`*.md`, `.env.example`, `Dockerfile`) for `--set-secrets`, `--set-env-vars`, and secret-replacement commands:

| File | Previous Unsafe Pattern | Remediated Pattern | Status |
| --- | --- | --- | --- |
| `CLOUD_RUN_ENVIRONMENT_CONFIGURATION.md` | `--set-secrets="SESSION_SIGNING_SECRET=...,REDIS_URL=..."` (`L146`), `--set-secrets="GEMINI_API_KEY=..."` (`L138`), `--set-env-vars` (`L157`) | Replaced with additive `--update-secrets` and `--update-env-vars`; added explicit warning NEVER to run bare `--set-secrets` on AI Studio–published services. | **PASS** |
| `PRODUCTION_ENV_CHECKLIST.md` | `mounted via --set-secrets` (`L10–11`), `--set-env-vars` (`L16`) | Replaced with additive `--update-secrets`, explicit `GEMINI_API_KEY` preservation check, and `memorystore-ca-pem` / `NODE_EXTRA_CA_CERTS` check. | **PASS** |
| `SECRET_MANAGER_SETUP_GUIDE.md` | Already used `--update-secrets` (`L113`), but omitted `memorystore-ca-pem` and lacked metadata-only revision inspection steps | Added explicit `--set-secrets` prohibition, `memorystore-ca-pem` creation/IAM/volume mount, and metadata-only `gcloud run services describe` inspection (§5.1). | **PASS** |
| `REDIS_CONNECTIVITY_GUIDE.md` | Referenced `/etc/redis/ca.pem` without Cloud Run `--update-secrets` command | Added exact additive `--update-secrets="/etc/redis/ca.pem=memorystore-ca-pem:latest"` and `--update-env-vars="NODE_EXTRA_CA_CERTS=/etc/redis/ca.pem"`. | **PASS** |
| `POST_DEPLOYMENT_VERIFICATION_CHECKLIST.md` | No explicit post-update secret-binding preservation check | Added metadata-only `gcloud run services describe` check verifying `GEMINI_API_KEY`, `SESSION_SIGNING_SECRET`, `REDIS_URL`, and optional `/etc/redis/ca.pem`. | **PASS** |
| `FINAL_CLOUD_RUN_ENVIRONMENT_MATRIX.md` & `UPDATED_DEPLOYMENT_RUNBOOK.md` | Reconciled authoritative references | All commands strictly use `--update-secrets` and `--update-env-vars`. | **PASS** |

Post-remediation verification grep confirmed **zero** remaining instructional uses of bare `--set-secrets` or `--set-env-vars` across all active deployment files (remaining occurrences are solely explicit "NEVER use bare `--set-secrets`" warnings).

---

## 3. Server-Side Secret Isolation & Zero Frontend Leakage Verification

- **Server-side only (`GEMINI_API_KEY`)**: Read exclusively in `server.ts:76` (`process.env.GEMINI_API_KEY?.trim()`). Rejects empty string and literal `'MY_GEMINI_API_KEY'`.
- **Zero `VITE_*` secrets**: Verified via `grep -rnE 'process\.env|import\.meta\.env' src vite.config.ts` — zero secret variables exist in client source code or built `dist/assets/*` bundles. No second frontend Gemini API key was created.
- **Fail-Closed Secret Validation (Verified Programmatically Without Printing Secrets)**:
  - Placeholder `SESSION_SIGNING_SECRET="REPLACE_WITH_32_BYTE_RANDOM_HEX"` and `REDIS_URL="MY_REDIS_URL"` → both rejected as `null` in `NODE_ENV=production`.
  - Short secret (`<32` chars) and non-Redis scheme (`http://...`) → both rejected as `null` in `NODE_ENV=production`.
  - Valid 64-char hex secret + `rediss://...` URI → accepted cleanly with `sessionSecretEphemeral: false`.
- **No Credentials Committed**: Verified `.env` is excluded by `.gitignore` and `.dockerignore`; `.env.example` contains safe placeholders only.

---

## 4. Safe Inspection of Deployed Cloud Run Secret References (Zero Value Exposure)

Operators MUST verify secret preservation after every Cloud Run update using metadata-only `gcloud run services describe` (never call `gcloud secrets versions access` in CI logs or reports):

```bash
gcloud run services describe "<SERVICE_NAME>" \
  --region="<REGION>" \
  --project="<PROJECT_ID>" \
  --format="yaml(spec.template.spec.serviceAccountName,spec.template.spec.containers[0].env,spec.template.spec.containers[0].volumeMounts,spec.template.spec.volumes)"
```

Expected safe metadata verification criteria:
1. `GEMINI_API_KEY` remains bound via Secret Manager `valueFrom.secretKeyRef` (AI Studio–managed or `gemini-api-key`).
2. `SESSION_SIGNING_SECRET` references `session-signing-secret` via `valueFrom.secretKeyRef`.
3. `REDIS_URL` references `redis-url` via `valueFrom.secretKeyRef`.
4. When Memorystore `SERVER_AUTHENTICATION` TLS is enabled, `memorystore-ca-pem` is mounted read-only at `/etc/redis/ca.pem` and `NODE_EXTRA_CA_CERTS` equals `/etc/redis/ca.pem`.
5. Zero plaintext secret values appear under `env[].value`.
