# BreatheBetter India — Gate 1: Staging Container Verification

**Status:** `NOT EXECUTED — BLOCKED BY STEP 3 (NO BUILT IMAGE / NO GCLOUD ACCESS IN SANDBOX)`  
**Verification Timestamp (UTC):** `2026-11-26T10:58:21Z`  
**Release Artifact:** `breathebetter-india-rc1-cloudrun-remediated.zip` (`sha256:3747c7d7058e841b09ecaa8aaf9ba13257e603502e0b78bc2ce7c838fe3b640f`)  
**Gate 1 Verdict:** `GATE 1 FAIL — REMEDIATION REQUIRED`

---

## 1. Staging Verification Record

| Verification Item | Expected Behavior | Observed Result | Status |
|---|---|---|---|
| **Cloud Run Staging Service** | Dedicated IAM-protected staging service (`--no-allow-unauthenticated`), isolated from production | `NONE` | **NOT EXECUTED** |
| **Deployed Cloud Run Staging Revision** | Immutable revision pinned to `@sha256:...` digest from Step 3 Cloud Build | `NONE` | **NOT EXECUTED** |
| **Container Startup & Port Binding** | Node 22 (`USER node`) starts `node server.ts` on Cloud Run's injected `PORT` without crash loops | `NOT OBSERVED` | **NOT EXECUTED** |
| **Public Traffic Isolation** | `--no-allow-unauthenticated` enforced; unauthenticated requests receive HTTP `401`/`403` from Cloud Run IAM | `NOT OBSERVED` | **NOT EXECUTED** |
| **Billable AI Isolation** | `GEMINI_API_KEY` omitted; `/api/ai/*` endpoints cannot incur Gemini charges | `NOT OBSERVED` | **NOT EXECUTED** |
| **Liveness Probe (`GET /api/health`)** | Authenticated request returns HTTP `200` with JSON `{"status":"ok",...}` | `NOT OBSERVED` | **NOT EXECUTED** |
| **Fail-Closed Readiness Probe (`GET /api/ready`)** | Authenticated request (with `REDIS_URL` and `SESSION_SIGNING_SECRET` intentionally omitted) returns HTTP `503` (fail-closed) without leaking stack traces or secret names/values | `NOT OBSERVED` | **NOT EXECUTED** |
| **Security Headers Check** | Responses include `X-Content-Type-Options: nosniff`, `Referrer-Policy`, `Permissions-Policy`, and CSP headers | `NOT OBSERVED` | **NOT EXECUTED** |
| **Staging Teardown / Scale-to-Zero** | `min-instances=0`, `max-instances=1` (no idle billing) | `NOT OBSERVED` | **NOT EXECUTED** |

---

## 2. Target Non-Production Staging Deployment Contract

When Step 3 completes on an authenticated operator machine (Cloud Shell / CI runner), deploy **only** to an isolated, IAM-protected staging Cloud Run service that satisfies all Gate 1 safety guardrails:

- **No public traffic:** `--no-allow-unauthenticated`
- **No billable Gemini calls:** Do **not** bind `GEMINI_API_KEY`
- **No weakened fail-closed behavior:** Keep `NODE_ENV=production`, omit `REDIS_URL` and `SESSION_SIGNING_SECRET`, and verify `GET /api/ready` explicitly fails closed with HTTP `503` (do **not** set any development bypass flags)
- **No secrets exposed:** Zero Secret Manager bindings are required for Gate 1 container boot + liveness + fail-closed readiness verification

---

## 3. Exact Operator Commands for Step 4 Execution

Run immediately after Step 3 produces `${IMMUTABLE_IMAGE}`:

```bash
set -euo pipefail

# 1. Deploy immutable Gate 1 image to an isolated, IAM-protected staging service
#    (No GEMINI_API_KEY, no REDIS_URL, no SESSION_SIGNING_SECRET, no public access)
gcloud run deploy "$STAGING_SERVICE" \
  --project="$PROJECT_ID" \
  --region="$REGION" \
  --image="$IMMUTABLE_IMAGE" \
  --no-allow-unauthenticated \
  --port=3000 \
  --cpu=1 \
  --memory=512Mi \
  --min-instances=0 \
  --max-instances=1 \
  --concurrency=10 \
  --timeout=60 \
  --set-env-vars="NODE_ENV=production,PROXY_TRUST_MODE=direct,SHUTDOWN_GRACE_MS=7500,CSP_REPORT_ONLY=true,CSP_FRAME_ANCESTORS='none'"

# 2. Capture revision name and service URL
STAGING_REVISION="$(gcloud run services describe "$STAGING_SERVICE" \
  --project="$PROJECT_ID" \
  --region="$REGION" \
  --format='value(status.latestReadyRevisionName)')"
STAGING_URL="$(gcloud run services describe "$STAGING_SERVICE" \
  --project="$PROJECT_ID" \
  --region="$REGION" \
  --format='value(status.url)')"

echo "STAGING_REVISION=${STAGING_REVISION}"
echo "STAGING_URL=${STAGING_URL}"

# 3. Verify unauthenticated access is blocked (expect 401 or 403)
UNAUTH_CODE="$(curl -s -o /dev/null -w '%{http_code}' "${STAGING_URL}/api/health")"
echo "UNAUTH_HEALTH_HTTP=${UNAUTH_CODE}"

# 4. Obtain short-lived Cloud Run IAM identity token (never log the token value)
ID_TOKEN="$(gcloud auth print-identity-token)"

# 5. Verify liveness endpoint (expect HTTP 200)
echo "=== GET /api/health ==="
curl -sS -D - -H "Authorization: Bearer ${ID_TOKEN}" "${STAGING_URL}/api/health"
echo ""

# 6. Verify fail-closed readiness endpoint (expect HTTP 503 because Redis & session secret are absent)
echo "=== GET /api/ready ==="
curl -sS -D - -H "Authorization: Bearer ${ID_TOKEN}" "${STAGING_URL}/api/ready"
echo ""

# 7. Verify billable AI endpoints fail closed (expect HTTP 401/403/503, never 200)
echo "=== POST /api/ai/briefing (unauthenticated session, no GEMINI_API_KEY) ==="
curl -sS -o /dev/null -w "AI_BRIEFING_HTTP=%{http_code}\n" \
  -X POST \
  -H "Authorization: Bearer ${ID_TOKEN}" \
  -H "Content-Type: application/json" \
  -d '{"cityId":"delhi"}' \
  "${STAGING_URL}/api/ai/briefing"
```

### Pass Criteria for Step 4

Step 4 may be marked **PASS** only when live outputs confirm all of the following:
1. `STAGING_REVISION` is Ready and pinned to `@sha256:...` from the Step 3 Cloud Build.
2. `UNAUTH_HEALTH_HTTP` is `401` or `403` (public traffic rejected).
3. Authenticated `GET /api/health` returns HTTP `200` and expected security headers.
4. Authenticated `GET /api/ready` returns HTTP `503` (fail-closed readiness verified without weakening production checks).
5. `POST /api/ai/briefing` does not succeed (`!= 200`) and Cloud Run logs show zero uncaught exceptions or crash loops.
