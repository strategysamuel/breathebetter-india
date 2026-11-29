# BreatheBetter India — Post-Deployment Verification Checklist (Cloud Run)

Execute every check against the deployed Cloud Run URL (`<SERVICE_URL>`) in staging BEFORE enabling production AI billing or routing public traffic.

---

## 1. Probes, Startup & Fail-Closed Configuration

- [ ] **Liveness (`GET <SERVICE_URL>/api/health`)**: Returns `HTTP 200` with `{"status":"ok","service":"breathebetter-india"}`, `Cache-Control: no-store`, `X-Content-Type-Options: nosniff`, and no `X-Powered-By` header.
- [ ] **Readiness (`GET <SERVICE_URL>/api/ready`)**: Returns `HTTP 200` with:
  ```json
  {"status":"ready","service":"breathebetter-india","checks":{"lifecycle":"ok","securityStore":"ok","sessionSigning":"ok","buildAssets":"ok"}}
  ```
- [ ] **Secret Reference Preservation (Metadata Only — Never Print Secret Values)**: Run `gcloud run services describe "<SERVICE_NAME>" --region="<REGION>" --format="yaml(spec.template.spec.serviceAccountName,spec.template.spec.containers[0].env,spec.template.spec.volumes)"` and confirm `GEMINI_API_KEY`, `SESSION_SIGNING_SECRET`, `REDIS_URL`, and (if Memorystore TLS is enabled) `/etc/redis/ca.pem` (`memorystore-ca-pem`) + `NODE_EXTRA_CA_CERTS=/etc/redis/ca.pem` are all bound on the active revision.
- [ ] **Cloud Run Logs**: Zero startup warnings for missing `REDIS_URL` or missing/ephemeral `SESSION_SIGNING_SECRET`, and zero unhandled `ioredis` TLS or auth errors.

## 2. Proxy Trust & Header Hardening

- [ ] **HSTS Emission**: `GET <SERVICE_URL>/api/health` over HTTPS includes `Strict-Transport-Security: max-age=31536000; includeSubDomains` (confirms trusted proxy HTTPS detection is working).
- [ ] **Anti-Spoofing Verification**: Sending rotating spoofed `X-Forwarded-For: 198.51.100.1`, `198.51.100.2`, ... from a single external client does **NOT** reset `X-RateLimit-Remaining` on `/api/air-quality` or `/api/session`.
- [ ] **Distinct Client Isolation**: A second request from a genuinely different external IP receives its own independent `X-RateLimit-Remaining` counter.

## 3. Content Security Policy (CSP) & Frontend Verification

- [ ] **HTML CSP Header (`GET <SERVICE_URL>/`)**:
  - Contains `script-src 'self'` with **NO** `'unsafe-inline'` and **NO** `'unsafe-eval'`.
  - Contains `object-src 'none'`, `base-uri 'self'`, `form-action 'self'`, and configured `frame-ancestors`.
  - Contains `X-Frame-Options: DENY` when `CSP_FRAME_ANCESTORS` is set to exact raw value `'none'` (single quotes only, no outer double quotes).
- [ ] **Browser Console Check**: Open `<SERVICE_URL>/` in Chrome/Firefox DevTools — confirm **zero CSP violations**, live city air-quality loads cleanly, and no API key or secret appears in network responses, page HTML, JS bundles, `localStorage`, or `sessionStorage`.
- [ ] **CSP Enforcement Switch**: After staging validation with `CSP_REPORT_ONLY=true` shows zero violations, switch `CSP_REPORT_ONLY=false`, deploy a new revision, and re-verify.

## 4. Anonymous Session, Origin & Server-Authoritative AI Context

- [ ] **Unauthenticated AI Blocked**: `POST <SERVICE_URL>/api/ai/briefing` without `Authorization` returns `401 SESSION_MISSING` (zero Gemini calls).
- [ ] **Cross-Origin Blocked**: `POST <SERVICE_URL>/api/session` with `Origin: https://evil.example` returns `403 ORIGIN_NOT_ALLOWED`.
- [ ] **Session Issuance**: `POST <SERVICE_URL>/api/session` returns `201` with `token`, `expiresAt`, and `ttlSeconds`.
- [ ] **Forged Context Rejected**: `POST <SERVICE_URL>/api/ai/briefing` with valid Bearer token and client-supplied `air` or `risk` JSON returns `400 UNTRUSTED_CLIENT_CONTEXT` (zero Gemini calls).
- [ ] **Valid AI Flow**: Clicking **Generate Gemini Briefing** and submitting a Q&A question in the UI succeeds with structured Gemini output citing exact IST timestamp, and the token stays strictly in JS memory (`localStorage` / `sessionStorage` empty).

## 5. Distributed Rate Limiting, Open-Meteo Caching & Budget Enforcement

- [ ] **Open-Meteo Cache**: Two consecutive `GET <SERVICE_URL>/api/air-quality?lat=28.6139&lon=77.2090&city=Delhi` calls to the same instance return `X-Cache: MISS` then `X-Cache: HIT` with non-negative `X-Cache-Age`.
- [ ] **Multi-Instance Rate Limit**: With `--min-instances=2`, bursting past `RATE_LIMIT_AI_PER_IP_MIN` returns `429 RATE_LIMIT_EXCEEDED` with `Retry-After`.
- [ ] **Budget Exhaustion Test (Staging)**: Temporarily set `AI_DAILY_BUDGET_UNITS=2500` on staging, run 1 briefing (succeeds and reconciles actual `usageMetadata` tokens in Redis), then set ceiling below reservation (or exhaust via calls) and confirm `503 DAILY_BUDGET_EXHAUSTED` with zero additional Gemini calls and automatic UI local fallback.
- [ ] **Redis Outage Drill (Staging)**: Interrupt Redis connectivity -> confirm `/api/ready` returns `503`, `/api/ai/*` returns `503 SECURITY_STORE_UNAVAILABLE` (zero Gemini calls), `/api/air-quality` obeys `NON_BILLABLE_OUTAGE_POLICY`, and service recovers immediately when Redis returns.

## 6. Graceful Shutdown & Billing Guardrails

- [ ] **Clean Revision Drain**: Deploying a new Cloud Run revision produces `[server] Received SIGTERM; draining in-flight requests cleanly...` followed by `[server] Graceful shutdown complete.` in Cloud Logging **before** Cloud Run's 10-second `SIGKILL` cutoff.
- [ ] **GCP Billing Budgets & Alerts**: Google Cloud Billing budget alerts and Gemini API quota caps are active and tested before enabling public production traffic.
