# BreatheBetter India — Google Cloud Secret Manager Setup Guide

This guide configures Google Cloud Secret Manager and least-privilege IAM permissions for `SESSION_SIGNING_SECRET`, `REDIS_URL`, and (optionally) `GEMINI_API_KEY` on Google Cloud Run.

> **Security Rules**:
> - Never commit secret values to Git, `.env.example`, `Dockerfile`, or Cloud Build YAML.
> - Never pass secret values via plaintext `--update-env-vars` or `--set-env-vars`.
> - **NEVER use bare `--set-secrets` on an AI Studio–published Cloud Run service**: `--set-secrets` replaces ALL mounted secrets and can delete AI Studio's automatically bound `GEMINI_API_KEY`. Always use additive `--update-secrets`.
> - Never print secret values into terminal logs, CI logs, or audit reports.
> - Never use the overly broad Compute Engine default service account for Cloud Run.

---

## 1. Prerequisites & Placeholders

Replace placeholders before running commands:
- `<PROJECT_ID>` — Your Google Cloud project ID.
- `<REGION>` — Cloud Run region (e.g., `asia-southeast1` or `asia-south1`; match your Redis region).
- `<SERVICE_NAME>` — Your Cloud Run service name (e.g., `breathebetter-india`).

Enable required APIs:
```bash
gcloud services enable \
  secretmanager.googleapis.com \
  run.googleapis.com \
  --project="<PROJECT_ID>"
```

---

## 2. Create Dedicated Cloud Run Runtime Service Account

```bash
gcloud iam service-accounts create breathebetter-run-sa \
  --display-name="BreatheBetter India Cloud Run Runtime SA" \
  --project="<PROJECT_ID>"
```

Service account email:
`breathebetter-run-sa@<PROJECT_ID>.iam.gserviceaccount.com`

---

## 3. Create & Populate Secret Manager Secrets

### 3.1 `session-signing-secret` (Mandatory — Maps to `SESSION_SIGNING_SECRET`)

Generate 32 cryptographically random bytes (64 hex characters; satisfies `server/config.ts` `>= 32` chars requirement) and pipe directly to Secret Manager without writing to disk or shell history:

```bash
gcloud secrets create session-signing-secret \
  --replication-policy="automatic" \
  --project="<PROJECT_ID>"

openssl rand -hex 32 | tr -d '\n' | gcloud secrets versions add session-signing-secret \
  --data-file=- \
  --project="<PROJECT_ID>"
```

### 3.2 `redis-url` (Mandatory — Maps to `REDIS_URL`)

After provisioning Redis (see [`REDIS_CONNECTIVITY_GUIDE.md`](./REDIS_CONNECTIVITY_GUIDE.md)), store the full authenticated URI (`rediss://...` or `redis://...` with **no trailing newline**) from a temporary file with `0600` permissions or stdin:

```bash
gcloud secrets create redis-url \
  --replication-policy="automatic" \
  --project="<PROJECT_ID>"

# Paste the exact provisioned URI without trailing newline, then press Ctrl-D (avoid putting secrets in command history):
gcloud secrets versions add redis-url \
  --data-file=- \
  --project="<PROJECT_ID>"
```

### 3.3 `gemini-api-key` (If Managing `GEMINI_API_KEY` Outside AI Studio Auto-Injection)

When deploying via **Google AI Studio Build → Publish → Cloud Run**, AI Studio configures `GEMINI_API_KEY` automatically. If you later manage the service directly via `gcloud`, store `GEMINI_API_KEY` in Secret Manager identically:

```bash
gcloud secrets create gemini-api-key \
  --replication-policy="automatic" \
  --project="<PROJECT_ID>"

gcloud secrets versions add gemini-api-key \
  --data-file=- \
  --project="<PROJECT_ID>"
```

### 3.4 `memorystore-ca-pem` (Required Only When Using Memorystore `SERVER_AUTHENTICATION` `rediss://`)

Extract the Google-managed Memorystore server CA PEM directly into Secret Manager without leaving plaintext files behind:

```bash
gcloud secrets create memorystore-ca-pem \
  --replication-policy="automatic" \
  --project="<PROJECT_ID>"

gcloud redis instances describe breathebetter-redis \
  --region="<REGION>" \
  --project="<PROJECT_ID>" \
  --format="value(serverCaCerts[0].cert)" | gcloud secrets versions add memorystore-ca-pem \
  --data-file=- \
  --project="<PROJECT_ID>"
```

---

## 4. Grant Least-Privilege Per-Secret IAM Permissions

Grant `roles/secretmanager.secretAccessor` **only** on the specific secrets required by the service (never project-wide):

```bash
# Include memorystore-ca-pem if using Memorystore SERVER_AUTHENTICATION TLS;
# include gemini-api-key only if managing GEMINI_API_KEY outside AI Studio auto-binding.
for SECRET in session-signing-secret redis-url memorystore-ca-pem; do
  gcloud secrets add-iam-policy-binding "${SECRET}" \
    --member="serviceAccount:breathebetter-run-sa@<PROJECT_ID>.iam.gserviceaccount.com" \
    --role="roles/secretmanager.secretAccessor" \
    --project="<PROJECT_ID>"
done
```

---

## 5. Attach Secrets & Service Account Additively to Cloud Run (Preserving `GEMINI_API_KEY`)

Use **`--update-secrets`** (additive merge) — NEVER bare `--set-secrets` — so AI Studio's managed `GEMINI_API_KEY` secret binding remains untouched:

```bash
# Standard attachment (with Memorystore SERVER_AUTHENTICATION TLS CA mounted at /etc/redis/ca.pem):
gcloud run services update "<SERVICE_NAME>" \
  --region="<REGION>" \
  --project="<PROJECT_ID>" \
  --service-account="breathebetter-run-sa@<PROJECT_ID>.iam.gserviceaccount.com" \
  --update-secrets="SESSION_SIGNING_SECRET=session-signing-secret:latest,REDIS_URL=redis-url:latest,/etc/redis/ca.pem=memorystore-ca-pem:latest" \
  --update-env-vars="NODE_EXTRA_CA_CERTS=/etc/redis/ca.pem"
```

*(If using a public-CA standalone Redis that does not require a custom CA file, omit `,/etc/redis/ca.pem=memorystore-ca-pem:latest` and `NODE_EXTRA_CA_CERTS`.)*

> **Pinned Versions vs `:latest`**: For strict change control in production, pin explicit numeric versions (e.g., `session-signing-secret:1`, `redis-url:1`) and roll out a new Cloud Run revision when rotating secrets.

---

## 5.1 Inspect Deployed Cloud Run Secret References Safely (Zero Secret Exposure)

Verify that `GEMINI_API_KEY`, `SESSION_SIGNING_SECRET`, `REDIS_URL`, and (if enabled) `/etc/redis/ca.pem` are all present on the active Cloud Run revision using metadata-only queries (these commands inspect secret names/versions and NEVER print secret payloads):

```bash
gcloud run services describe "<SERVICE_NAME>" \
  --region="<REGION>" \
  --project="<PROJECT_ID>" \
  --format="yaml(spec.template.spec.serviceAccountName,spec.template.spec.containers[0].env,spec.template.spec.containers[0].volumeMounts,spec.template.spec.volumes)"
```

Confirm in the YAML output:
1. `GEMINI_API_KEY` still appears with its Secret Manager `valueFrom.secretKeyRef` (or AI Studio–managed binding) and is NOT missing.
2. `SESSION_SIGNING_SECRET` references `session-signing-secret` via `valueFrom.secretKeyRef` (not plaintext `value`).
3. `REDIS_URL` references `redis-url` via `valueFrom.secretKeyRef` (not plaintext `value`).
4. When Memorystore TLS is enabled, `NODE_EXTRA_CA_CERTS` equals `/etc/redis/ca.pem` and a read-only secret volume mounts `memorystore-ca-pem` at `/etc/redis/ca.pem`.

---

## 6. Secret Rotation Guidance

- **`SESSION_SIGNING_SECRET`**: Rotating invalidates all active anonymous tokens (max TTL `SESSION_TTL_SECONDS=1800`s). The frontend (`src/lib/apiClient.ts`) automatically recovers from `401 SESSION_INVALID` by silently requesting one fresh token from `POST /api/session` and retrying the AI request once.
- **`REDIS_URL`**: Rotate Redis AUTH credentials during a low-traffic window, update Secret Manager version, deploy a new Cloud Run revision, and verify `GET /api/ready` returns `200` before retiring the old credential.
