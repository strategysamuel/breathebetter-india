# BreatheBetter India — Security Test & Verification Evidence (RC1)

**Verification Date**: 2026-11-26  
**Workspace**: `/app/applet`  
**Node.js Runtime**: `v22.23.5` (native TypeScript execution verified)  
**Acceptance Gate Classification**: **`IMPLEMENTATION COMPLETE — DEPLOYMENT CONFIGURATION PENDING`**

---

## 1. Executed Command Matrix

| # | Command | Exit Code | Result Summary |
| --- | --- | --- | --- |
| 1 | `npm run lint` (`tsc --noEmit`) | `0` | Clean TypeScript check, 0 errors |
| 2 | `npm run build` (`NODE_ENV=production vite build`) | `0` | Clean production build, 0 warnings |
| 3 | `npm run test:security` (`tsx --test server/__tests__/security.test.ts`) | `0` | **21 tests, 9 suites, 21 passed, 0 failed** (`7.62s`) |
| 4 | `npm test` | `0` | **92 tests, 31 suites, 92 passed, 0 failed, 0 skipped** (`11.76s`) |
| 5 | `npx tsx --test --experimental-test-coverage --test-coverage-exclude="src/lib/__tests__/**" --test-coverage-exclude="src/components/__tests__/**" --test-coverage-exclude="server.test.ts" --test-coverage-exclude="server/__tests__/**" ...` | `0` | **92/92 passed**; Aggregate production coverage: **84.85% lines, 79.82% branches, 76.12% functions** |
| 6 | `node -e 'import("./server.ts").then((m) => console.log("NODE22_NATIVE_TS_OK", typeof m.createApp, typeof m.startServer))'` | `0` | `NODE22_NATIVE_TS_OK function function` |
| 7 | `bun audit` | `0` | `No vulnerabilities found (checked 265 packages)` |
| 8 | `sha256sum src/lib/aqi.ts src/lib/impactCalculator.ts ...` | `0` | 5/5 protected scientific & test files 100% unchanged vs baseline |

---

## 2. Security Test Suite Breakdown (`server/__tests__/security.test.ts` — 21/21 Passed)

1. **P0-B: Reverse-Proxy Trust & Client Identity Resolution (5 tests)**
   - Direct mode ignores `X-Forwarded-For`, `Forwarded`, and `X-Forwarded-Proto` completely.
   - Single trusted proxy extracts real client IP right-to-left and defeats attacker-prepended spoofed IPs.
   - Multi-proxy chain strips trusted hops right-to-left and stops at first untrusted client IP.
   - Untrusted peers sending forwarding headers ignored; missing headers fallback to peer IP; malformed IPs stop walking safely; RFC 7239 `Forwarded` & IPv6 CIDR verified.
   - Live HTTP test in direct mode confirms rotating `X-Forwarded-For` cannot bypass rate limits and untrusted `X-Forwarded-Proto: https` does NOT emit HSTS.
2. **P0-A: Signed Anonymous Sessions & Origin Controls (2 tests)**
   - Enforces valid, missing (`SESSION_MISSING`), tampered (`SESSION_INVALID`), expired (`SESSION_EXPIRED`), and IP-mismatched (`SESSION_IP_MISMATCH`) HMAC-SHA256 tokens.
   - Rejects unauthenticated `/api/ai/briefing` (`401`) and disallowed cross-origin `Origin` (`403 ORIGIN_NOT_ALLOWED`) without invoking Gemini.
3. **P0-C: Distributed Rate Limiting, Fail-Closed Outage & Anti-FIFO Eviction (4 tests)**
   - Two separate Express `createApp()` instances sharing one `SecurityStore` enforce shared quota accurately across alternating requests.
   - Storage outage fails closed (`503 SECURITY_STORE_UNAVAILABLE`) on billable `/api/ai/*` and `/api/session` (0 Gemini calls), enforces configurable `allow_degraded` (`200` + `X-RateLimit-Degraded: true`) vs `fail_closed` (`503`) on non-billable `/api/air-quality`, and recovers immediately once store returns.
   - Anti-FIFO eviction bypass test proves active rate-limited keys are NEVER evicted when capacity is reached (overflow fails closed with `SecurityStoreUnavailableError`; blocked IP stays blocked until window expiry).
   - `LocalAtomicSecurityStore` throws if constructed under `NODE_ENV=production` without `allowInTest: true`; `UnavailableSecurityStore` fails closed on every check.
4. **P0-A: Atomic AI Spending Ceilings, Concurrency & Cooldown (2 tests)**
   - 5 concurrent requests against a 5,000-unit daily ceiling (2,500-unit reservation) allow exactly 2 Gemini calls and block 3 atomically with `503 DAILY_BUDGET_EXHAUSTED`; `usageMetadata.totalTokenCount=400` reconciles final usage to `800`.
   - Enforces monthly budget exhaustion (`503 MONTHLY_BUDGET_EXHAUSTED`), duplicate-request cooldown (`429 DUPLICATE_REQUEST_COOLDOWN` including demo-mode fingerprint stability), per-session concurrency (`429 AI_CONCURRENCY_LIMIT`), and conservative full-reservation retention when `usageMetadata` is absent.
5. **P1-A: Server-Authoritative AI Context & Prompt-Injection Defense (2 tests)**
   - Rejects client-supplied forged `air` (AQI 9999, fake timestamp, negative PM2.5) and forged `risk` (score 0 / Low) with `400 UNTRUSTED_CLIENT_CONTEXT` and 0 Gemini calls.
   - Reconstructs authoritative Open-Meteo data + server-computed `calculatePersonalRisk()` (`Severe`) and passes explicit `NOT official CPCB` provenance to Gemini.
6. **P1-B: Content Security Policy & Security Headers (1 test)**
   - Production HTML emits strict `script-src 'self'` (no `'unsafe-inline'`, no `'unsafe-eval'`), `object-src 'none'`, `frame-ancestors 'none'`, and `X-Frame-Options: DENY`; `cspReportOnly: true` switches cleanly to `Content-Security-Policy-Report-Only`.
7. **P1-C: Server-Side Open-Meteo LRU/TTL Single-Flight Cache (1 test)**
   - Never caches upstream HTTP 503 errors; coalesces 8 concurrent identical requests into 1 upstream fetch (single-flight); serves `X-Cache: HIT` preserving `fetchedAtIso`; expires after TTL; enforces LRU `maxEntries` bound.
8. **P1-D: Structured Gemini Output Validation & HTML Sanitization (2 tests)**
   - Rejects malformed non-JSON / empty outputs; strips `<script>`, `<img>`, `<a>`, and `javascript:` from valid JSON fields; pins `citedTimestampIst` to authoritative server timestamp.
   - Classifies upstream `429 RESOURCE_EXHAUSTED` as `429 GEMINI_RATE_LIMITED` (`retryable: true`).
9. **P2: Health vs Readiness Probes, HTTP Timeouts & Graceful Shutdown (2 tests)**
   - Separates `GET /api/health` (`200`) from `GET /api/ready` (`503` when production Redis/secret/build assets are absent).
   - Verifies `keepAliveTimeout=65000`, `headersTimeout=66000`, `requestTimeout=35000`, graceful `SIGTERM` draining of in-flight request to HTTP `200`, idle connection closing, and `securityStore.close()`.

---

## 3. Production-Only V8 Coverage Table (Test Files Excluded)

| Module | Line % | Branch % | Function % |
| --- | ---: | ---: | ---: |
| `server.ts` | 82.63% | 74.89% | 83.93% |
| `server/openMeteoCache.ts` | 99.15% | 90.91% | 93.75% |
| `server/proxyTrust.ts` | 97.38% | 71.03% | 100.00% |
| `server/config.ts` | 97.36% | 40.00% | 75.00% |
| `server/geminiSchemas.ts` | 94.62% | 66.67% | 100.00% |
| `server/aiContext.ts` | 85.42% | 74.29% | 100.00% |
| `server/session.ts` | 78.79% | 68.97% | 100.00% |
| `server/securityStore.ts` | 68.15% | 89.71% | 55.81% |
| `src/lib/aqi.ts` | 92.06% | 84.03% | 100.00% |
| `src/lib/impactCalculator.ts` | 93.36% | 90.98% | 92.31% |
| `src/lib/riskEngine.ts` | 96.61% | 98.18% | 100.00% |
| `src/lib/planEngine.ts` | 97.87% | 98.98% | 100.00% |
| `src/lib/apiClient.ts` | 93.89% | 78.05% | 66.67% |
| `src/lib/localFallback.ts` | 91.61% | 78.57% | 100.00% |
| `src/data/cities.ts` | 99.13% | 100.00% | 100.00% |
| `src/App.tsx` + 9 UI components | 47.27%–100.00% | 27.78%–100.00% | 33.33%–100.00% |
| **Aggregate (25 production modules)** | **84.85%** | **79.82%** | **76.12%** |

---

## 4. Live Dev Server Smoke Verification (`http://127.0.0.1:3000`)

Executed against the restarted dev server on `2026-11-26T08:05:06Z` – `08:06:24Z`:
- `GET /api/health` -> `200 {"status":"ok","service":"breathebetter-india"}`
- `GET /api/ready` -> `200 {"status":"ready",...}`
- `GET /` -> `200`, `Content-Security-Policy` present, inline `<script>` absent (`INLINE_SCRIPT: false`)
- `POST /api/ai/briefing` (no token) -> `401 {"error":"SESSION_MISSING",...}`
- `POST /api/session` -> `201` (signed token issued, `ttlSeconds: 1800`)
- `POST /api/ai/briefing` (with forged `air`) -> `400 {"error":"UNTRUSTED_CLIENT_CONTEXT",...}`
- `GET /api/air-quality?lat=28.6139&lon=77.2090&city=Delhi` -> Request 1: `200 X-Cache: MISS`, Request 2: `200 X-Cache: HIT`

---

## 5. Honest Scope Limits

- External Redis (`RedisSecurityStore`) Lua script execution against a live Redis server was **not** executed in this sandbox because no Redis daemon is installed/provisioned here; multi-instance, concurrency, atomic budget reservation, outage fail-closed, and recovery semantics were verified against `LocalAtomicSecurityStore` and `UnavailableSecurityStore`, and `RedisSecurityStore` must be smoke-tested in staging against live TLS Redis before production cutover.
