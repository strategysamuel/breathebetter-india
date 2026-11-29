# BreatheBetter India — Production Security Remediation Report (Release Candidate 1)

**Date**: 2026-11-26  
**Workspace**: `/app/applet`  
**Release Identifier**: `breathebetter-india@1.0.0-rc.1`  
**Audit Baseline Remediated**: `CURRENT_WORKSPACE_INDEPENDENT_AUDIT_REPORT.md`  
**Acceptance Gate Classification**: **`IMPLEMENTATION COMPLETE — DEPLOYMENT CONFIGURATION PENDING`**

> **Governance Statement**: Application-level P0, P1, and P2 security controls are implemented and verified in automated tests and local smoke tests. Because an external managed Redis instance (`REDIS_URL`), production signing secret (`SESSION_SIGNING_SECRET`), environment-specific reverse-proxy CIDRs (`TRUSTED_PROXY_IPS`), and provider-side Gemini billing quotas are not provisioned inside this sandbox, this release is classified strictly as **`IMPLEMENTATION COMPLETE — DEPLOYMENT CONFIGURATION PENDING`** (not yet production-deployed).

---

## 1. Protected Scientific Core Integrity Verification

Zero edits were made to the verified scientific calculation modules or their test suites. Before-and-after SHA-256 checksums match identically:

| File | Baseline SHA-256 (`2026-11-26T07:17:58Z`) | Post-Remediation SHA-256 (`2026-11-26T08:04:33Z`) | Status |
| --- | --- | --- | --- |
| `src/lib/aqi.ts` | `4e36460f9394932983b5f35b246811948a49f1de8726fe2f7c6fe96d31ae2639` | `4e36460f9394932983b5f35b246811948a49f1de8726fe2f7c6fe96d31ae2639` | UNCHANGED |
| `src/lib/impactCalculator.ts` | `c1ae0d2c36dddf05ad6eba9a78daa84f07be53b691d0751196043c70daa7c360` | `c1ae0d2c36dddf05ad6eba9a78daa84f07be53b691d0751196043c70daa7c360` | UNCHANGED |
| `src/lib/__tests__/cpcbAqi.test.ts` | `67ff3176f5ddc76b10533b515633b71231a5aece39d150be9d376a6846455e95` | `67ff3176f5ddc76b10533b515633b71231a5aece39d150be9d376a6846455e95` | UNCHANGED |
| `src/lib/__tests__/emissionsCalculator.test.ts` | `8b2b7402c680a60e1ff00166179c53ce9b0b02a7fdc180681c99900a437e44dd` | `8b2b7402c680a60e1ff00166179c53ce9b0b02a7fdc180681c99900a437e44dd` | UNCHANGED |
| `src/lib/__tests__/airQuality.test.ts` | `d5a00326746659229721ef6cb39fa76611198664bd7b867218d08c69fcabbf46` | `d5a00326746659229721ef6cb39fa76611198664bd7b867218d08c69fcabbf46` | UNCHANGED |

---

## 2. Finding-by-Finding Remediation Matrix

| Priority & ID | Audit Finding | Implemented Remediation | Files Modified / Created | Verification Evidence |
| --- | --- | --- | --- | --- |
| **P0-A** | Public unauthenticated billable `/api/ai/*` endpoints exposed to automated quota/billing exhaustion | Added server-issued short-lived HMAC-SHA256 anonymous sessions (`POST /api/session`) bound to hashed client IP (`crypto.timingSafeEqual`), `Origin` verification, per-IP / per-session / global rate limits, duplicate-request cooldown (`5s`), leased per-session & global concurrency limits, `32kb` JSON body cap + `4000`-char Gemini input cap, and **atomic daily & monthly spending reservation + `usageMetadata` reconciliation** (fail-closed if budget exhausted or store unavailable). Client holds token strictly in JS memory (`src/lib/apiClient.ts`) — never in `localStorage`/`sessionStorage`. | `server/session.ts`, `server/securityStore.ts`, `server/config.ts`, `server.ts`, `src/lib/apiClient.ts` | 9 automated tests in `server/__tests__/security.test.ts` + live `401 SESSION_MISSING` & `201 /api/session` verification |
| **P0-B** | Hardcoded `app.set('trust proxy', 1)` allowed `X-Forwarded-For` / `X-Forwarded-Proto` spoofing when deployed directly or behind variable proxies | Disabled Express `trust proxy` (`app.set('trust proxy', false)`). Implemented explicit CIDR-verified IPv4/IPv6 right-to-left proxy chain resolution (`PROXY_TRUST_MODE=direct\|trusted_proxies`, `TRUSTED_PROXY_IPS`, `TRUSTED_PROXY_MAX_HOPS`) supporting `X-Forwarded-For` and RFC 7239 `Forwarded`. Direct mode and untrusted peers completely ignore all forwarding headers (including `X-Forwarded-Proto` for HSTS). Client IPs are HMAC-SHA256 hashed before storage as security-store keys. | `server/proxyTrust.ts`, `server/config.ts`, `server.ts` | 5 automated tests in `server/__tests__/security.test.ts` covering direct, single-proxy, multi-proxy, untrusted peers, malformed entries, RFC 7239, IPv6 CIDR |
| **P0-C** | Single-instance in-memory rate limiter with FIFO eviction bypass vulnerability | Replaced with distributed Redis Lua-script `RedisSecurityStore` (`ioredis`, `enableOfflineQueue: false`, atomic `INCR`+`PEXPIRE`, atomic sorted-set concurrency leases, atomic dual-key daily/monthly budget reservation & reconciliation). In `NODE_ENV=production` without `REDIS_URL`, server instantiates `UnavailableSecurityStore` (never falls back to memory) and fails closed (`503`) on `/api/session`, `/api/ai/*`, and `/api/ready`. Non-billable `/api/air-quality` enforces configurable `NON_BILLABLE_OUTAGE_POLICY` (`allow_degraded` \| `fail_closed`). Non-production `LocalAtomicSecurityStore` refuses construction in production and never performs FIFO eviction of active rate-limited keys. | `server/securityStore.ts`, `server/config.ts`, `server.ts`, `package.json` | 4 automated tests in `server/__tests__/security.test.ts` (multi-instance shared store, outage fail-closed & recovery, anti-FIFO eviction bypass, prod guard) |
| **P1-A** | Server trusted client-supplied air-quality readings, timestamps, forecast summaries, and risk scores on `/api/ai/*` | `server/aiContext.ts` explicitly rejects any request containing client-supplied `air` or `risk` properties (`400 UNTRUSTED_CLIENT_CONTEXT`). Server validates canonical `cityId` or finite coordinates and strict enum-allowlisted `profile`, reconstructs authoritative `NormalizedAirQuality` from server `OpenMeteoCache` (or `buildExplicitDemoAirQuality` when `isDemoData: true`), recomputes `PersonalRiskAssessment` server-side via `calculatePersonalRisk()`, preserves non-CPCB provenance (`NOT official CPCB`), and strips `<`/`>`/control chars from user questions. | `server/aiContext.ts`, `server.ts`, `src/lib/apiClient.ts` | 2 automated tests in `server/__tests__/security.test.ts` + live `400 UNTRUSTED_CLIENT_CONTEXT` check |
| **P1-B** | Missing HTML Content Security Policy and redundant inline `<script>` in `index.html` | Removed redundant inline `<script>` from `index.html` (already implemented identically in `src/main.tsx`). Added strict HTML CSP header middleware (`script-src 'self'` with NO `'unsafe-inline'` or `'unsafe-eval'` in production, `object-src 'none'`, `base-uri 'self'`, `form-action 'self'`, `frame-ancestors 'none'` + `X-Frame-Options: DENY` default in production, optional `CSP_REPORT_ONLY=true`). API routes retain `default-src 'none'; frame-ancestors 'none'`. | `index.html`, `server.ts`, `server/config.ts` | Automated CSP enforcement & report-only tests in `server/__tests__/security.test.ts` + live `GET /` header check |
| **P1-C** | Uncached per-request Open-Meteo upstream fan-out risk | Implemented bounded LRU + TTL `OpenMeteoCache` (`maxEntries=200`, `ttlMs=300000`, `~1.1 km` 2-decimal coordinate grid) with single-flight `inFlight` promise coalescing to prevent cache stampedes. Never caches upstream errors/timeouts/parse failures. Preserves original `fetchedAtIso`/`measurementTimeIso` and emits `X-Cache: HIT\|MISS` and `X-Cache-Age`. | `server/openMeteoCache.ts`, `server.ts` | Automated single-flight, HIT/MISS, error non-caching, TTL, and LRU tests + live `MISS -> HIT` check |
| **P1-D** | Free-form Gemini text parsing without structured schema validation or output HTML stripping | Migrated both `/api/ai/briefing` and `/api/ai/ask` to `@google/genai` `responseMimeType: 'application/json'` + `responseSchema` (`BRIEFING_RESPONSE_SCHEMA`, `QA_RESPONSE_SCHEMA`). Added strict JSON & schema validation, HTML/`<script>`/`javascript:` output sanitization, authoritative timestamp pinning, and `usageMetadata` token reconciliation (with conservative fallback when telemetry is absent). Preserved `gemini-4-hydrogen` (`ThinkingLevel.LOW`, no `maxOutputTokens`) -> `gemini-3.1-flash-lite` single failover. | `server/geminiSchemas.ts`, `server.ts` | Automated schema, malformed/empty output, XSS/HTML stripping, and 429 tests in `server/__tests__/security.test.ts` & `server.test.ts` |
| **P2** | Missing HTTP server timeouts, per-request sync `fs.existsSync`, combined health/readiness, and incomplete shutdown | Configured explicit Node `http.Server` timeouts (`keepAliveTimeout=65s`, `headersTimeout=66s`, `requestTimeout=35s > 25s` Gemini deadline). Moved `fs.existsSync(dist/index.html)` to startup. Separated `GET /api/health` (liveness) from `GET /api/ready` (fail-closed readiness checking lifecycle, Redis store, production signing secret, and build assets). Implemented graceful `SIGTERM`/`SIGINT` shutdown rejecting new requests with `503`, closing idle keep-alive sockets (`closeIdleConnections()`), draining in-flight requests within `SHUTDOWN_GRACE_MS=30s`, and closing Vite + Redis cleanly. Hardened `package.json` (`engines.node >= 22.18.0`) and added non-root `Dockerfile`. | `server.ts`, `server/config.ts`, `package.json`, `Dockerfile`, `.dockerignore` | Automated readiness, timeout, and graceful draining tests in `server/__tests__/security.test.ts` |

---

## 3. Verification Summary

- `npm run lint` (`tsc --noEmit`): **PASS** (exit code `0`, 0 errors)
- `npm run build` (`NODE_ENV=production vite build`): **PASS** (exit code `0`, 0 warnings)
- `npm run test:security`: **PASS** (exit code `0`, **21/21 tests, 9/9 suites**)
- `npm test`: **PASS** (exit code `0`, **92/92 tests, 31/31 suites, 0 failed, 0 skipped**)
- Production-only V8 coverage (25 covered production modules): **84.85% lines | 79.82% branches | 76.12% functions**
- `node -e 'import("./server.ts")...'` (Node 22 native TS execution): **PASS** (`NODE22_NATIVE_TS_OK`)
- `bun audit`: **PASS** (`0` vulnerabilities across 265 checked packages)

---

## 4. Residual Risks & External Deployment Requirements

1. **Live Redis Provisioning**: `RedisSecurityStore` Lua scripts and failover behavior are implemented and code-reviewed, but could not be executed against a live external Redis daemon in this sandbox. Staging verification against real TLS Redis (`rediss://`) is mandatory before production cutover.
2. **External Provider Billing Caps**: Application-side daily/monthly token-unit ceilings are enforced atomically in Redis, but operators must ALSO configure hard GCP/Gemini API project billing budgets and alerts as a second independent defense layer.
3. **Production Secret & Proxy Configuration**: Operators must inject a cryptographically random >=32-byte `SESSION_SIGNING_SECRET`, production `REDIS_URL`, and exact `PROXY_TRUST_MODE` + `TRUSTED_PROXY_IPS` matching their load balancer topology before `/api/ready` will report `200`.
4. **Browser E2E Coverage**: Interactive browser event handlers remain uncovered by SSR/Node test runners; staging browser smoke testing is recommended during `CSP_REPORT_ONLY=true` rollout.
