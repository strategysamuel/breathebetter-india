# BreatheBetter India — Production Readiness Checklist (Release Candidate 1)

**Release Candidate**: `breathebetter-india@1.0.0-rc.1`  
**Date**: 2026-11-26  
**Current Gate Status**: **`IMPLEMENTATION COMPLETE — DEPLOYMENT CONFIGURATION PENDING`**

---

## A. Application Implementation & Verification (Completed in Workspace)

- [x] **Protected Scientific Core Intact**: Verified byte-identical SHA-256 checksums for `src/lib/aqi.ts`, `src/lib/impactCalculator.ts`, and all 3 scientific test suites.
- [x] **P0-A Signed Anonymous Sessions & Spending Controls**: `POST /api/session` HMAC-SHA256 tokens bound to hashed client IP, strictly in-memory client token storage, `Origin` verification, duplicate cooldown, leased concurrency caps, and atomic daily/monthly budget reservation + `usageMetadata` reconciliation.
- [x] **P0-B Explicit Proxy Trust**: Express `trust proxy` disabled; CIDR-verified right-to-left chain resolver (`direct` | `trusted_proxies`) defeating spoofed `X-Forwarded-For`, `Forwarded`, and `X-Forwarded-Proto`.
- [x] **P0-C Distributed Fail-Closed Rate Limiting**: Redis Lua-script `RedisSecurityStore` (`ioredis`), fail-closed `UnavailableSecurityStore` in production without `REDIS_URL`, configurable `NON_BILLABLE_OUTAGE_POLICY`, and zero FIFO eviction of active rate-limited keys.
- [x] **P1-A Server-Authoritative AI Context**: Explicit rejection (`400 UNTRUSTED_CLIENT_CONTEXT`) of client-supplied `air`/`risk`, server-side Open-Meteo/demo reconstruction, server-computed `calculatePersonalRisk()`, non-CPCB provenance preservation, and question sanitization.
- [x] **P1-B Strict Production CSP**: Redundant inline `<script>` removed from `index.html`; strict `script-src 'self'` (no `'unsafe-inline'`/`'unsafe-eval'`) in production; `CSP_REPORT_ONLY` toggle; `frame-ancestors 'none'` + `X-Frame-Options: DENY` production defaults.
- [x] **P1-C Open-Meteo Caching**: Bounded LRU + TTL + single-flight stampede-preventing cache (`server/openMeteoCache.ts`) that never caches errors and emits `X-Cache` / `X-Cache-Age`.
- [x] **P1-D Gemini Structured Validation**: `responseMimeType: 'application/json'` + `responseSchema`, strict runtime parser, HTML/script stripping, authoritative timestamp pinning, and single-retry model failover.
- [x] **P2 Server Lifecycle & Container**: Explicit HTTP timeouts (`65s`/`66s`/`35s`), startup-cached `dist/index.html` check, separated `/api/health` & `/api/ready`, graceful `SIGTERM`/`SIGINT` draining, Node 22 engine pin, and non-root `Dockerfile`.
- [x] **Automated Tests & Audit**: `92/92` tests passing (`31` suites including `21` security tests), `tsc --noEmit` (`0` errors), `npm run build` (`0` warnings), `bun audit` (`0` vulnerabilities), `node -e 'import("./server.ts")'` verified.

---

## B. Operator Deployment & Infrastructure Actions (Pending External Provisioning)

Production traffic MUST NOT be enabled until every item below is completed and signed off in the target environment:

- [ ] **Provision Managed Redis (TLS)**: Provision dedicated Redis (`rediss://`) with persistence/eviction configured safely (`noeviction` or `volatile-ttl`) and inject `REDIS_URL` via secret manager.
- [ ] **Provision Production Secrets**: Generate and inject `SESSION_SIGNING_SECRET` (`>= 32` random bytes, identical across all replicas) and `GEMINI_API_KEY` via secret manager.
- [ ] **Configure Exact Proxy Topology**: Set `PROXY_TRUST_MODE` (`direct` or `trusted_proxies`), exact `TRUSTED_PROXY_IPS` CIDRs matching your load balancer, `TRUSTED_PROXY_MAX_HOPS`, and `ALLOWED_ORIGINS`.
- [ ] **Configure Provider-Side Billing Caps**: Set hard GCP/Gemini API project billing caps, daily quotas, and budget alerts alongside `AI_DAILY_BUDGET_UNITS` / `AI_MONTHLY_BUDGET_UNITS`.
- [ ] **Verify Live Redis Failover & Multi-Replica Behavior in Staging**: Run multi-instance rate-limit, atomic budget exhaustion, and Redis outage fail-closed/recovery smoke tests against live staging Redis.
- [ ] **Verify CSP in Staging Browser**: Confirm zero CSP violations across all app flows (starting with `CSP_REPORT_ONLY=true` if desired, then switching to enforcing `CSP_REPORT_ONLY=false`).
- [ ] **Configure Orchestrator Probes & Timeouts**: Point liveness probe to `GET /api/health`, readiness probe to `GET /api/ready`, set LB idle timeout `< 65s`, and set termination grace period `>= 35s`.
- [ ] **Operational Monitoring & Alerting**: Set alerts on `503 SECURITY_STORE_UNAVAILABLE`, `503 DAILY_BUDGET_EXHAUSTED`, `503 MONTHLY_BUDGET_EXHAUSTED`, `429` surge anomalies, and `/api/ready` failures.
