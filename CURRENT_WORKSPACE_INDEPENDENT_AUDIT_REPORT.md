# BreatheBetter India — Current Workspace Independent Audit Report

- **Audit Role**: Independent Technical & Security Auditor (Read-Only Assessment)
- **Authoritative Workspace**: `/app/applet`
- **Verification Timestamp (UTC)**: `2026-11-26T06:13:23Z` – `2026-11-26T06:15:43Z`
- **Runtime Audited**: Node.js `v22.23.5` / npm `10.9.9` / Bun audit `v1.4.4`
- **Governance Compliance**:
  - Source files modified: **None (`0` application, test, config, or README files modified)**
  - New phases or features started: **None**
  - Reliance on prior Nov 22 Phase 1 & 2 verification report as current evidence: **None** (all commands, file inventories, hashes, tests, coverage, lint, build, and code reviews were freshly executed against `/app/applet` on `2026-11-26`)

---

## Executive Summary & Production Readiness Verdict

| Audit Dimension | Status | Summary |
| :--- | :---: | :--- |
| **Phase 1 & 2 Scientific Core Integrity** | **INTACT** | SHA-256 verification confirms `src/lib/aqi.ts`, `src/lib/impactCalculator.ts`, and all three Phase 1–2 test files are bit-for-bit identical to the verified Phase 1 & 2 snapshot. |
| **Automated Tests, Lint & Build** | **PASS (71/71)** | `npm test` (`71/71` pass across `22` suites, exit `0`), `npm run lint` (`0` errors, exit `0`), `npm run build` (`0` warnings, `390.19 kB` total JS across 4 split chunks, exit `0`), `bun audit` (`0` vulnerabilities across 260 packages). |
| **Phase 3 Backend Security & Rate Limiting** | **PARTIAL / GAPS FOUND** | Strong baseline hygiene (server-only API key, strict JSON/coordinate validation, bounded memory, safe API error responses, zero XSS/SSRF sinks). **However, 3 High-severity production security weaknesses remain**: unauthenticated public access to billable Gemini routes with no global spend cap, unconditional `trust proxy = 1` IP spoofing / proxy-hop mismatch risk, and single-process in-memory rate limiting with FIFO eviction bypass and no multi-instance synchronization. |
| **Production Deployment Readiness** | **NOT READY** | **Not ready for public or multi-instance production deployment.** Suitable only for a **controlled single-instance demo or internal pilot** behind a verified single-hop reverse proxy, pending resolution of the High-severity blockers in Section F. |

---

## A. Current Release Baseline

### 1. Workspace Metadata & Git Status
- **Workspace Path**: `/app/applet`
- **Verification Timestamp (UTC)**: `2026-11-26T06:13:23Z`
- **Git Status**: **Not a Git repository** (`git status --short` exited non-zero: `fatal: not a git repository (or any of the parent directories): .git`).
- **Baseline Reference Method**: Direct SHA-256 comparison of every file in `/app/applet` (excluding `node_modules/`, `dist/`, `.aistudio/`) against the verified Phase 1 & 2 snapshot archive (`breathebetter-india-phase1-2-snapshot.zip`, `33` files).

### 2. Exact Current Workspace File Inventory (`39` files)
Excluding `node_modules/`, `dist/`, and `.aistudio/`:

1. `.env.example`
2. `.gitignore`
3. `PHASE1_PHASE2_FINAL_VERIFICATION_REPORT.md`
4. `README.md`
5. `bun.lock`
6. `index.html`
7. `metadata.json`
8. `package.json`
9. `server.test.ts`
10. `server.ts`
11. `src/App.tsx`
12. `src/components/AboutDataPanel.tsx`
13. `src/components/AiBriefingPanel.tsx`
14. `src/components/CurrentAirCard.tsx`
15. `src/components/DailyPlanTimeline.tsx`
16. `src/components/ErrorBoundary.tsx`
17. `src/components/HouseholdCards.tsx`
18. `src/components/ImpactPanel.tsx`
19. `src/components/IndoorAirSection.tsx`
20. `src/components/PersonalisationPanel.tsx`
21. `src/components/__tests__/accessibility.test.tsx`
22. `src/data/cities.ts`
23. `src/index.css`
24. `src/lib/__tests__/airQuality.test.ts`
25. `src/lib/__tests__/apiClient.test.ts`
26. `src/lib/__tests__/cpcbAqi.test.ts`
27. `src/lib/__tests__/emissionsCalculator.test.ts`
28. `src/lib/__tests__/localFallback.test.ts`
29. `src/lib/__tests__/riskAndPlan.test.ts`
30. `src/lib/apiClient.ts`
31. `src/lib/aqi.ts`
32. `src/lib/impactCalculator.ts`
33. `src/lib/localFallback.ts`
34. `src/lib/planEngine.ts`
35. `src/lib/riskEngine.ts`
36. `src/main.tsx`
37. `src/types/airQuality.ts`
38. `tsconfig.json`
39. `vite.config.ts`

### 3. Exact Changes Since Verified Phase 1 & 2 Snapshot (`33` → `39` files)

- **Added (`6` files)**:
  - `PHASE1_PHASE2_FINAL_VERIFICATION_REPORT.md` (`5abd8f7dc96f`)
  - `server.test.ts` (`1a6dc877a131`) — Backend HTTP integration, validation, security header, Gemini failover, and rate-limiter tests
  - `src/components/__tests__/accessibility.test.tsx` (`e77ad4b0d967`) — Static SSR markup & ARIA structure tests
  - `src/lib/__tests__/apiClient.test.ts` (`1e65eb73ce75`) — Client API proxy, fallback, timeout, and HTTP-200 non-JSON tests
  - `src/lib/__tests__/localFallback.test.ts` (`fa9421d683d2`) — Deterministic local briefing & Q&A fallback tests
  - `src/lib/__tests__/riskAndPlan.test.ts` (`4710ea075134`) — Risk engine, daily plan engine, and nearest-city helper tests
- **Removed (`0` files)**: None.
- **Modified (`18` files)**:
  - Backend & build/config: `server.ts`, `package.json`, `vite.config.ts`, `README.md`
  - Client & domain engines: `src/lib/apiClient.ts`, `src/lib/riskEngine.ts`, `src/lib/planEngine.ts`, `src/data/cities.ts`, `src/index.css`
  - UI components: `src/App.tsx`, `src/components/AiBriefingPanel.tsx`, `src/components/CurrentAirCard.tsx`, `src/components/DailyPlanTimeline.tsx`, `src/components/ErrorBoundary.tsx`, `src/components/HouseholdCards.tsx`, `src/components/ImpactPanel.tsx`, `src/components/IndoorAirSection.tsx`, `src/components/PersonalisationPanel.tsx`
- **Unchanged (`15` files — verified bit-for-bit identical via SHA-256)**:
  - `src/lib/aqi.ts` (`4e36460f9394`), `src/lib/impactCalculator.ts` (`c1ae0d2c36dd`), `src/lib/localFallback.ts` (`69ff05d66e5e`), `src/types/airQuality.ts` (`d2080023009d`)
  - `src/lib/__tests__/airQuality.test.ts` (`d5a003267466`), `src/lib/__tests__/cpcbAqi.test.ts` (`67ff3176f5dd`), `src/lib/__tests__/emissionsCalculator.test.ts` (`8b2b7402c680`)
  - `.env.example`, `.gitignore`, `bun.lock`, `index.html`, `metadata.json`, `src/components/AboutDataPanel.tsx`, `src/main.tsx`, `tsconfig.json`

### 4. Phase-by-Phase Implementation Status

| Phase / Workstream | Status | Evidence & Remaining Gaps |
| :--- | :---: | :--- |
| **Phase 1 — CPCB 8-Pollutant AQI & Timestamp Continuity** | **Completed & Intact** | Unchanged since verified snapshot; all CPCB and timestamp-continuity regression tests pass. |
| **Phase 2 — Baseline-Aware Direct CO2 Emissions** | **Completed & Intact** | Unchanged since verified snapshot; 4-tier provenance and 5-state validation intact (prior non-blocking calibration advisories on 2W `0.06` / bus `0.04` remain logged). |
| **Phase 3 — Server Security, Rate Limiting & AI Input Validation** | **Implemented — Production Gaps Remain** | Security headers, in-memory rate limiter, `64kb` body cap, `415` JSON guard, coordinate & enum validation, and `server.test.ts` exist. **Gaps**: no auth/bot protection or global Gemini spend cap, hardcoded `trust proxy = 1`, single-instance in-memory rate limiter, client-trusted air/risk context on `/api/ai/*`, no HTML CSP. |
| **Phase 4 — API Fallback Correction, Client Tests & Accessibility** | **Implemented — Partial Verification** | `apiClient.ts` respects 400/429/502/504 proxy errors, validates `Content-Type`, compacts AI payloads, and avoids misleading `"HTTP 200"` errors. Component ARIA/contrast/skip-link/stale-Q&A fixes implemented and tested via SSR (`renderToStaticMarkup`), **but zero real-browser DOM/keyboard/axe-core E2E tests exist**. |
| **Phase 5 — Risk Engine, Daily Plan & Geolocation Hardening** | **Implemented** | Vulnerability `+24` cap sum-exactness, `0`-min commute guards, unavailable-AQI copy, and NaN/antipode-safe haversine verified in `riskAndPlan.test.ts`. |
| **Phase 6 — Production Build, Static Asset Caching & Shutdown** | **Implemented — Deployment Gaps Remain** | `vite.config.ts` uses `import.meta.dirname` + Rolldown vendor code-splitting (`0` build warnings); `package.json` enforces `NODE_ENV=production` on build; `server.ts` adds immutable `/assets` caching and `SIGTERM`/`SIGINT` handlers. **Gaps**: sync `fs.existsSync` per SPA request, no HTTP keep-alive/header timeout tuning, 10s shutdown timeout races 25s Gemini deadline, no Dockerfile/CI/compression, `package.json` still named `react-example@0.0.0`. |
| **Phases 7–11 — Distributed Controls, E2E Testing, Docs Sync & Release Sign-Off** | **Incomplete** | No distributed rate-limiting/caching store (Redis), no real browser E2E/axe tests, `README.md` coverage/test counts are stale (`70` vs actual `71`), no container/deployment manifests or observability, and live upstream Gemini verification was blocked by upstream `503` in this environment. |

---

## B. Phase 3 Security Audit

### 1. Per-IP Rate Limiting (`server.ts:181-232`, `757-762`)
- **Implemented**: Fixed-window in-memory `Map<string, { count: number; resetAt: number }>` per route group:
  - `GET /api/air-quality`: `60` requests / `60,000 ms` per IP.
  - `POST /api/ai/briefing` & `POST /api/ai/ask` (shared `aiLimiter`): `15` requests / `60,000 ms` per IP.
  - `GET /api/health`: unthrottled (acceptable for liveness/readiness probes).
  - Emits `X-RateLimit-Limit`, `X-RateLimit-Remaining`, `X-RateLimit-Reset`, and `Retry-After` on `429 RATE_LIMIT_EXCEEDED`.
- **Weaknesses**:
  1. **Fixed-window boundary burst**: Because windows reset at `resetAt = now + windowMs` per first request, a client can send `15` AI requests right before window expiry and `15` immediately after (`30` requests within ~2 seconds).
  2. **Single-instance suitability vs. Multi-instance reality**:
     - **Single-instance deployment**: Tolerable *only* for a single persistent Node.js process handling low traffic where the reverse proxy enforces accurate client IPs and memory eviction pressure stays below `5,000` active IPs/min.
     - **Multi-instance / autoscaling deployment (e.g., Cloud Run, Kubernetes, ECS)**: **Inadequate.** Each replica maintains its own isolated in-memory `Map`, so `N` replicas permit `N × 15` AI requests/min per IP, and container scale-to-zero or rolling restarts wipe all counters instantly.
     - **Required changes for multi-instance deployment**: Externalize counters to an atomic shared store (e.g., **Redis** with sliding-window or token-bucket Lua scripts / `rate-limit-redis`), add edge/WAF rate limiting (Cloud Armor or Cloudflare) ahead of the app tier, and enforce a shared **global Gemini request/token budget** across all instances.

### 2. Rate-Limit Memory Bounds & Cleanup (`server.ts:182-201`)
- **Implemented**: Caps tracked keys at `maxTrackedClients = 5_000`. When `buckets.size >= maxTrackedClients` and a new IP arrives, it sweeps expired entries (`bucket.resetAt <= now`); if still full, it deletes `buckets.keys().next().value` (oldest inserted key).
- **Weaknesses**:
  1. **FIFO eviction bypass**: Under a distributed or spoofed-IP flood (`>5,000` unique client keys within 60 seconds), active rate-limited keys are evicted before `resetAt`, resetting their request count to `0` and allowing rate-limit bypass.
  2. **No periodic background cleanup**: If `4,999` IPs hit the server during a burst and traffic subsides, expired entries remain in memory indefinitely until `5,000` entries are reached.
  3. **O(N) synchronous sweep on the request path**: Sweeping 5,000 entries runs synchronously inside the incoming request handler when full.

### 3. Reverse-Proxy & IP Trust Assumptions (`server.ts:162-168`, `766`)
- **Implemented**: `app.set('trust proxy', 1)` (`server.ts:766`) is hardcoded unconditionally, and `securityHeadersMiddleware` (`server.ts:162-168`) checks `req.headers['x-forwarded-proto'].split(',')[0].trim() === 'https'`.
- **Weaknesses (High Risk)**:
  1. **Direct-origin IP spoofing**: If the Express server is reachable directly (0 reverse proxies) or if origin firewalling is misconfigured, any caller can supply an arbitrary `X-Forwarded-For` header and **completely bypass all rate limits** (confirmed by `server.test.ts:525-566`, where synthetic `X-Forwarded-For` values create distinct rate-limit buckets).
  2. **Multi-hop proxy collapse**: Behind 2+ proxies (e.g., CDN → Load Balancer → Cloud Run), `trust proxy: 1` extracts the upstream proxy's IP instead of the client IP, collapsing all users into a single `15 req/min` bucket.
  3. **Leftmost `X-Forwarded-Proto` trust**: Reading `split(',')[0]` trusts the client-controllable leftmost value rather than relying solely on Express's `req.secure` under a validated `trust proxy` configuration.

### 4. Security Headers & CSP (`server.ts:149-176`, `765`, `index.html:4-41`)
- **Verified Safeguards**:
  - `app.disable('x-powered-by')` (`server.ts:765`).
  - Sets `X-Content-Type-Options: nosniff`, `Referrer-Policy: strict-origin-when-cross-origin`, `X-DNS-Prefetch-Control: off`, `Permissions-Policy: camera=(), microphone=(), payment=(), usb=(), geolocation=(self)`.
  - Sets `Strict-Transport-Security: max-age=31536000; includeSubDomains` on HTTPS requests.
  - Locks down `/api/*` with `Cache-Control: no-store` and `Content-Security-Policy: default-src 'none'; frame-ancestors 'none'`.
- **Weaknesses**:
  - **No CSP on HTML document responses (`/`, SPA routes)**: Intentionally omitted on non-`/api` routes for iframe preview compatibility, leaving the browser UI without `default-src`/`script-src`/`connect-src`/`frame-ancestors` defense-in-depth in standalone production deployments.
  - **Inline `<script>` in `index.html:4-41`**: Suppresses browser extension errors inline; adopting a strict production CSP later will require externalizing or hashing/noncing this script and allowlisting Google Fonts (`fonts.googleapis.com`, `fonts.gstatic.com`) and Open-Meteo (`air-quality-api.open-meteo.com`).

### 5. Request Body Limits & Content-Type Validation (`server.ts:29`, `234-248`, `768`)
- **Verified Safeguards**:
  - `express.json({ limit: '64kb', strict: true })` blocks non-object/non-array JSON primitives and rejects bodies `>64kb` with `413 PAYLOAD_TOO_LARGE`.
  - `requireJsonContentType` enforces `application/json` on `POST /api/ai/briefing` and `POST /api/ai/ask`, rejecting mismatches with `415 UNSUPPORTED_MEDIA_TYPE`.
  - **Minor ordering note**: `aiLimiter` runs *before* `requireJsonContentType` (`server.ts:868, 951`), so malformed/wrong-Content-Type requests still consume rate-limit quota (desirable for flood resistance, though worth noting).

### 6. Error Handling & Stack-Trace Leakage (`server.ts:935-947`, `1017-1029`, `1041-1093`)
- **Verified Safeguards**:
  - All `/api/*` errors return structured JSON (`400`, `404`, `413`, `415`, `429`, `500`, `502`, `503`, `504`) with generic user-safe messages and zero stack traces, internal IPs, or raw SDK secrets.
  - Unknown `/api/*` routes return `404 NOT_FOUND` JSON instead of SPA HTML (`server.ts:1033-1038`).
- **Weaknesses**:
  - **Non-API error fallthrough (`server.ts:1091`)**: Errors thrown outside `/api/*` call `next(err)`, relying on Express's default error handler. If `NODE_ENV` is accidentally unset or `development`, Express emits raw HTML stack traces.
  - **Client ErrorBoundary message display (`src/components/ErrorBoundary.tsx:18-21, 42`)**: Displays raw `error.message` to users on render crashes (React safely HTML-escapes it, so no XSS, but internal runtime messages can surface).

### 7. API Authentication, Abuse Protections & Dependency Scan
- **Authentication / Abuse Protection (High Risk)**:
  - **None.** Both `/api/ai/briefing` and `/api/ai/ask` are completely unauthenticated public `POST` endpoints backed by the server's `GEMINI_API_KEY`. There is no user session, no API token, no Origin allowlist enforcement, no bot/CAPTCHA verification (e.g., Turnstile / App Check), and no global hourly/daily Gemini spend circuit breaker.
- **Code Sink & Secret Scan**:
  - Zero occurrences of `dangerouslySetInnerHTML`, `innerHTML`, `outerHTML`, `document.write`, `eval`, `new Function`, `child_process`, `localStorage`, `sessionStorage`, `window.open`, `window.alert`, wildcard CORS, or hardcoded API keys across `src/`, `server.ts`, and `index.html`.
- **Dependency Audit (`bun audit`)**:
  - Executed `bun audit` (`bun audit v1.4.4`): **`No vulnerabilities found (checked 260 packages)`**.

---

## C. Backend and API Audit

### 1. `server.ts` Audit
- **API Key Protection (`server.ts:99-112`, `.gitignore`, `vite.config.ts`)**:
  - `GEMINI_API_KEY` is read strictly server-side from `process.env.GEMINI_API_KEY`, rejects the `.env.example` placeholder `'MY_GEMINI_API_KEY'`, is never bundled into Vite client assets, and is never logged or serialized into error responses.
- **Open-Meteo Proxy (`server.ts:775-865`)**:
  - Outbound host is hardcoded (`https://air-quality-api.open-meteo.com/v1/air-quality`) with strict numeric coordinate parsing (`parseCoordinateParam`: blocks empty strings, whitespace, duplicate array params, `NaN`, `Infinity`, and out-of-range lat/lon). **No SSRF vector exists.**
  - Enforces an `8.5s` `AbortController` timeout (`504 UPSTREAM_TIMEOUT`) and normalizes responses via `normalizeOpenMeteoResponse()`.
  - **Weakness**: No server-side response caching (`Cache-Control: no-store` on every request). High concurrent traffic for the same city (e.g., Delhi) amplifies outbound calls 1:1 to Open-Meteo, risking upstream rate-limiting of the server's egress IP.
- **Gemini Request Validation & Client/Server Trust Boundary (`server.ts:274-366`, `868-1030`)**:
  - Validates `selectedIndex`, `commuteMode`, `workSchoolTiming`, `budget`, `householdMembers`, `outdoorActivities`, and `indoorResources` against strict `Set` allowlists, caps array lengths (`12`), clamps `commuteDurationMin` (`0..180`) and `riskScore` (`0..100`), and strips control chars / zero-width chars / `<` `>` via `sanitizePlainText()`.
  - **Trust Boundary Weaknesses (Medium Risk)**:
    1. **Server trusts client-supplied `air` and `risk` values**: `/api/ai/briefing` and `/api/ai/ask` do not fetch/verify Open-Meteo readings server-side or recompute `calculatePersonalRisk()` server-side. A direct API caller can fabricate arbitrary AQI readings (e.g., claiming Delhi PM2.5 is `0`) and receive a `"source": "gemini"` response endorsing fabricated data.
    2. **Unallowlisted free-text context fields reach the prompt**: `risk.level` (`server.ts:336`, 20 chars), `dominantPollutant` (`server.ts:349`, 24 chars), `locationName` (60 chars), `measurementTimeIstLabel` (60 chars), `lowestExposureWindow.summary` (140 chars), and `peakPollutionWindow.summary` (140 chars) are only length/character sanitized rather than allowlisted or server-generated. Worse, `ctx.measurementTimeIstLabel` is interpolated directly into the Q&A instruction string (`server.ts:988`), creating a secondary prompt-injection surface for direct API callers.
    3. **Overly permissive numeric range (`server.ts:138`)**: `parseFiniteOrNull` accepts `0..5000` for AQI indices as well as pollutant concentrations, even though CPCB/US/EU AQI scales do not reach `5000`.
- **Gemini Timeout, Failover & Parsing Logic (`server.ts:23-27`, `592-757`)**:
  - Uses `gemini-4-hydrogen` (`ThinkingLevel.LOW`) as primary model with automatic failover to `gemini-3.1-flash-lite` on retryable errors or `404 GEMINI_MODEL_NOT_FOUND`; does **not** retry `401/403` auth errors or `400` invalid-argument errors.
  - Hard server deadline `25_000 ms`, Attempt 1 timeout `12_000 ms`, jittered failover delay `800–1,050 ms`, plus client-abort propagation (`req.on('close')`). Tight `maxOutputTokens` was removed so thinking tokens cannot truncate outputs.
  - **Weaknesses**:
    1. `parsePlainTextBriefing` (`server.ts:716-757`) parses plain-text line prefixes with regex (`SUMMARY:`, `STEP 1-3:`, numbered/bulleted lines) rather than enforcing Gemini structured JSON (`responseMimeType: 'application/json'` + `responseSchema`), leaving minor format drift susceptible to `502 GEMINI_MALFORMED_OUTPUT`.
    2. Live end-to-end verification of `source: 'gemini'` could not be completed during this audit window because upstream Gemini calls from this container returned `503 GEMINI_UPSTREAM_UNAVAILABLE` in prior live checks; automated verification relies on injected mock Gemini clients in `server.test.ts`.

### 2. `src/lib/apiClient.ts` Audit
- **Verified Safeguards**:
  - `fetchLiveAirQuality` (`src/lib/apiClient.ts:32-101`): Respects server `400`/`429`/`502`/`504` responses by throwing `ProxyHttpError` (no silent bypass of server rate limits or validation); falls back to direct Open-Meteo HTTPS only on `404` or transport/parse failure (e.g., static preview).
  - `requestPersonalizedBriefing` & `requestConstrainedAnswer` (`src/lib/apiClient.ts:179-269`): Sends `Accept: application/json`, `credentials: 'same-origin'`, and a compact payload (`buildCompactAiPayload`) stripping 48-hour forecast arrays and verbose CPCB tables; uses `28,000 ms` client timeout (`>25,000 ms` server deadline); validates `Content-Type` (`isJsonContentType`) and payload completeness (`source === 'gemini'`, non-empty `briefing`/`prioritySteps` or `answer`) before accepting; converts non-JSON or incomplete `2xx` responses into clear human-readable diagnostics rather than `"HTTP 200"`.
- **Minor Observation**:
  - In `fetchLiveAirQuality` (`src/lib/apiClient.ts:45-75`), if `/api/air-quality` returns `200 OK` with a malformed JSON payload, the `Error` thrown at line 57 is caught by `catch (proxyErr)` (since its `name` is `'Error'`, not `'ProxyHttpError'`) and silently triggers the direct Open-Meteo fallback rather than surfacing the broken proxy response.

### 3. `src/lib/localFallback.ts` Audit
- Pure deterministic, zero-network fallback grounded in the exact active `NormalizedAirQuality`, `UserProfile`, and `PersonalRiskAssessment` values; always cites `air.measurementTimeIstLabel` and includes the medical disclaimer.
- Safely handles `null` composite AQI and `null` pollutant values (`'unavailable'` / `'N/A'`) without fabricating readings.
- **Minor Observation**: Topic matching in `buildLocalFallbackAnswer` (`src/lib/localFallback.ts:110-132`) uses simple substring checks (`q.includes('plant')`, `q.includes('car')`, etc.), so unrelated questions containing those substrings (e.g., *"cardiac"*, *"care"*) can match `'car'` and receive commute advice instead of the generic fallback.

---

## D. Testing & Production Code Coverage (Actual Fresh Execution)

### 1. Complete Test Suite Execution (`npm test`)
- **Exact Command**: `npm test` (resolves via `package.json` to `tsx --test src/lib/__tests__/*.test.ts src/components/__tests__/*.test.tsx server.test.ts`)
- **Execution Timestamp (UTC)**: `2026-11-26T06:13:54Z` – `2026-11-26T06:14:05Z`
- **Actual Exit Code**: `0`
- **Results**: **`71` tests executed, `22` suites, `71` passed, `0` failed, `0` cancelled, `0` skipped, `0` todo** (`duration_ms: 5419.163017`)
- **Actual Output Summary**:
```text
1..22
# tests 71
# suites 22
# pass 71
# fail 0
# cancelled 0
# skipped 0
# todo 0
# duration_ms 5419.163017
EXIT_CODE_NPM_TEST=0
```

### 2. Full Production Code Coverage Execution (Test Files Excluded)
- **Exact Command**:
```text
npx tsx --test --experimental-test-coverage --test-coverage-exclude="src/lib/__tests__/**" --test-coverage-exclude="src/components/__tests__/**" --test-coverage-exclude="server.test.ts" --test-reporter=spec src/lib/__tests__/*.test.ts src/components/__tests__/*.test.tsx server.test.ts
```
- **Execution Timestamp (UTC)**: `2026-11-26T06:14:12Z` – `2026-11-26T06:14:23Z`
- **Actual Exit Code**: `0` (`71` tests, `22` suites, `71` pass, `0` fail, `duration_ms: 7847.753674`)
- **Actual Full Production Coverage Table (18 Covered Production Modules)**:

| Production File | Line % | Branch % | Funcs % | Key Uncovered Areas |
| :--- | :---: | :---: | :---: | :--- |
| `server.ts` | `83.70%` | `71.22%` | `90.91%` | `getGeminiClient` (99–112), several `classifyGeminiError` branches (437–545), `startServer` / production static serving / graceful shutdown (1098–1166) |
| `src/App.tsx` | `54.10%` | `61.54%` | `38.89%` | Client `useEffect` live fetch, geolocation callbacks, preset/city/action event handlers |
| `src/components/AboutDataPanel.tsx` | `100.00%` | `100.00%` | `100.00%` | None |
| `src/components/AiBriefingPanel.tsx` | `61.36%` | `27.78%` | `33.33%` | Async briefing/Q&A submit handlers, error/retry UI banners, Q&A result rendering |
| `src/components/CurrentAirCard.tsx` | `91.22%` | `68.00%` | `72.73%` | Interactive toggle handlers and secondary warning branches |
| `src/components/DailyPlanTimeline.tsx` | `94.51%` | `83.33%` | `100.00%` | Import/type lines only |
| `src/components/ErrorBoundary.tsx` | `47.27%` | `87.50%` | `66.67%` | `componentDidCatch`, `handleReset`, rendered fallback UI state |
| `src/components/HouseholdCards.tsx` | `85.47%` | `43.75%` | `100.00%` | Conditional profile-specific branches |
| `src/components/ImpactPanel.tsx` | `73.01%` | `67.44%` | `60.00%` | Expanded methodology disclosure and interactive toggle callbacks |
| `src/components/IndoorAirSection.tsx` | `79.91%` | `50.00%` | `60.00%` | Checklist state toggle callbacks |
| `src/components/PersonalisationPanel.tsx` | `73.65%` | `60.53%` | `42.86%` | Form change handlers, mixed-mode leg controls, disclosure toggles |
| `src/data/cities.ts` | `99.13%` | `100.00%` | `100.00%` | Line 1 import |
| `src/lib/apiClient.ts` | `95.12%` | `76.79%` | `63.64%` | Malformed 200 air-quality payload throw (58), nested JSON parse catch (124–125) |
| `src/lib/aqi.ts` | `92.06%` | `84.03%` | `100.00%` | Uncommon fallback/edge branches in forecast/classifier helpers |
| `src/lib/impactCalculator.ts` | `93.36%` | `90.98%` | `92.31%` | Minor edge-case branches |
| `src/lib/localFallback.ts` | `91.61%` | `78.57%` | `100.00%` | Non-private commute fallback step branch (64–67) |
| `src/lib/planEngine.ts` | `97.87%` | `98.98%` | `100.00%` | Import/type lines only |
| `src/lib/riskEngine.ts` | `96.61%` | `98.18%` | `100.00%` | Import/type lines only |
| **Aggregate (`all files` covered)** | **`85.02%`** | **`80.73%`** | **`76.83%`** | — |

- **Explicitly Uncovered (`0%` automated coverage)**:
  - `src/main.tsx` (React DOM mount entrypoint).
  - Real browser interactive DOM state, keyboard navigation, focus management, network flows, and live `axe-core` accessibility audits (all UI tests currently use `react-dom/server` `renderToStaticMarkup`).
  - Production server bootstrap (`startServer()`), static asset caching headers, missing `dist/index.html` `503` handler, and `SIGTERM`/`SIGINT` shutdown paths (`server.ts:1098-1166`).

---

## E. Build and Deployment Audit

### 1. TypeScript Check (`npm run lint`)
- **Exact Command**: `npm run lint` (`tsc --noEmit`)
- **Execution Timestamp (UTC)**: `2026-11-26T06:14:05Z`
- **Actual Exit Code**: `0` (`0` errors, `0` warnings)

### 2. Production Build (`npm run build`)
- **Exact Command**: `npm run build` (`NODE_ENV=production vite build`)
- **Execution Timestamp (UTC)**: `2026-11-26T06:14:05Z` – `2026-11-26T06:14:08Z`
- **Actual Exit Code**: `0` (`0` errors, `0` warnings)
- **Actual Build Output**:
```text
> react-example@0.0.0 build
> NODE_ENV=production vite build

vite v8.3.8 building client environment for production...
transforming...
✓ 1676 modules transformed.
rendering chunks...
computing gzip size...
dist/index.html                             2.99 kB │ gzip:  1.17 kB
dist/assets/index-N7TfojBk.css             28.44 kB │ gzip:  6.48 kB
dist/assets/rolldown-runtime-WkwZ5CU-.js    0.59 kB │ gzip:  0.36 kB
dist/assets/vendor-icons-ZLfH6lDW.js        4.23 kB │ gzip:  1.84 kB
dist/assets/index-BHq8kTzB.js             166.63 kB │ gzip: 45.86 kB
dist/assets/vendor-react-CTym4sTV.js      218.74 kB │ gzip: 68.27 kB
✓ built in 643ms
EXIT_CODE_NPM_BUILD=0
```

### 3. Production Server Startup, Static Assets, Shutdown & Deployment Config
- **Startup (`package.json:8`, `server.ts:22, 1098-1166`)**:
  - `"start": "node server.ts"` imports cleanly under Node.js `v22.23.5` (verified via direct `import("./server.ts")`), **but** relies on Node 22+ native TypeScript type-stripping — it will fail on Node 20 LTS or earlier unless `server.ts` is compiled to JS or run via `tsx`.
  - Binds `0.0.0.0:${PORT}` where `PORT = Number(process.env.PORT) || 3000`.
- **Static Asset Handling (`server.ts:1110-1135`)**:
  - Serves `dist/assets` with `Cache-Control: public, max-age=31536000, immutable`.
  - Serves `dist/index.html` on `GET *` with `Cache-Control: no-cache`, returning `503` plain text if `dist/index.html` is absent.
  - **Weaknesses**:
    1. Calls synchronous `fs.existsSync(indexHtmlPath)` inside every `GET *` request handler (`server.ts:1128`), blocking the event loop on hot traffic.
    2. No Express compression (`gzip`/`brotli`) middleware — relies entirely on an upstream reverse proxy/CDN to compress the `390 kB` JS + `28 kB` CSS bundles.
    3. `package.json` still ships `"name": "react-example"`, `"version": "0.0.0"`, and includes `bun.lock` without `package-lock.json` despite `npm` scripts.
- **HTTP Timeouts & Graceful Shutdown (`server.ts:1137-1153`)**:
  - **No `server.keepAliveTimeout` / `server.headersTimeout` configured**: Node's default 5s keep-alive timeout commonly triggers intermittent `502 Bad Gateway` errors behind GCP/AWS load balancers (whose idle connection timeout is typically 60s–600s).
  - **Shutdown timeout mismatch**: `gracefulShutdown` force-exits after `10_000 ms` (`process.exit(1)`), whereas in-flight Gemini requests have a `25_000 ms` server deadline (`SERVER_GEMINI_DEADLINE_MS`). During rolling deploys, active Gemini requests can be severed mid-flight; idle keep-alive sockets are not explicitly drained (`server.closeIdleConnections?.()`).
- **Deployment Configuration**:
  - No `Dockerfile`, `.dockerignore`, `service.yaml` / Cloud Run config, health-check documentation, or CI/CD pipeline exists in the workspace.

---

## F. Findings Register, Outstanding Risks & Final Readiness Determination

### 1. Severity-Ranked Findings

#### Critical Findings (`0`)
None identified. No hardcoded secrets, client-side API key exposure, SQL/command injection, path traversal, SSRF, or XSS sinks were found.

#### High Findings (`3`)

| ID | Area | Location | Finding & Impact | Recommended Remediation |
| :---: | :--- | :--- | :--- | :--- |
| **H-1** | API Auth & Spend Protection | `server.ts:868, 951` | **Unauthenticated public access to billable Gemini routes with no global spend/quota cap.** Any external script or botnet can invoke `POST /api/ai/briefing` and `POST /api/ai/ask` directly across IPs, exhausting Gemini API quota or inflating costs. | Add bot/attestation protection (e.g., Cloudflare Turnstile / Firebase App Check) or session/origin gating, enforce a shared global hourly/daily Gemini call/token circuit breaker, and set hard provider billing caps. |
| **H-2** | Proxy & IP Trust | `server.ts:162-168, 766` | **Unconditional `trust proxy = 1` enables IP-spoofing rate-limit bypass (at 0 proxies) or global bucket collapse (at 2+ proxies).** Client-forged `X-Forwarded-For` headers bypass rate limits if origin is directly reachable; multi-hop CDN→LB chains collapse all users into one bucket. `X-Forwarded-Proto` reads the leftmost spoofable entry. | Make `trust proxy` explicitly configurable via env (`TRUST_PROXY_HOPS` / trusted proxy CIDRs), firewall the origin to accept traffic only from the load balancer, and derive HTTPS status strictly from `req.secure`. |
| **H-3** | Rate Limiting Architecture | `server.ts:181-232` | **In-memory per-process fixed-window rate limiter fails across multiple instances and allows FIFO eviction bypass & 2× window-boundary bursts.** Autoscaling replicas (`N`) multiply effective limits by `N`, restarts clear state, and >5,000 spoofed IPs evict active rate-limited entries early. | Replace with a shared atomic Redis sliding-window/token-bucket store (`rate-limit-redis` / `rate-limiter-flexible`) plus edge/WAF throttling (Cloud Armor / Cloudflare) before multi-instance production launch. |

#### Medium Findings (`6`)

| ID | Area | Location | Finding & Impact | Recommended Remediation |
| :---: | :--- | :--- | :--- | :--- |
| **M-1** | Client/Server Trust Boundary | `server.ts:274-366, 988` | **Server trusts client-supplied `air` measurements, `risk` level/score, and free-text summaries on `/api/ai/*`.** Callers can submit fabricated AQI readings or inject steering text via `risk.level`, `dominantPollutant`, `lowestExposureWindow.summary`, `peakPollutionWindow.summary`, or `measurementTimeIstLabel` (which is interpolated directly into the Q&A prompt instruction). | Allowlist `risk.level` and `dominantPollutant`, validate index-specific numeric bounds (`0..500`), treat all string fields as untrusted data (never interpolate into prompt instructions), and ideally fetch/cache air quality and compute risk server-side by city/coordinates. |
| **M-2** | Browser Security Headers | `server.ts:149-176`, `index.html:4-41` | **No `Content-Security-Policy` or clickjacking protection on HTML responses.** Only `/api/*` receives CSP; the SPA document lacks defense-in-depth against script injection or unauthorized framing outside preview mode. | Add an environment-aware HTML CSP (with `frame-ancestors` restricted in production and nonce/hash or externalized script for the extension-error handler in `index.html`). |
| **M-3** | Upstream Resilience | `server.ts:775-865` | **No server-side caching on `GET /api/air-quality`.** Every client load triggers a live Open-Meteo HTTPS call, risking upstream rate-limiting/blocking under concurrent city traffic. | Add bounded short-TTL server-side caching (e.g., 5–10 minutes keyed by rounded coordinates, plus stale-while-revalidate on transient Open-Meteo outages). |
| **M-4** | Production Server Hardening | `server.ts:1127-1153` | **Synchronous `fs.existsSync` per SPA request, untuned Node keep-alive timeouts, and shutdown/deadline race.** `fs.existsSync` blocks the event loop on every `GET *`; default 5s `keepAliveTimeout` risks LB `502`s; 10s shutdown force-exit cuts off 25s in-flight Gemini calls. | Check `dist/index.html` once at startup, set `server.keepAliveTimeout = 65_000` / `server.headersTimeout = 66_000`, align shutdown grace window (`>=30s`) with LB termination grace period, and drain idle sockets cleanly. |
| **M-5** | Deployment & Runtime Packaging | `package.json:2-8` | **No container/deployment manifests, Node 22-only `"start": "node server.ts"`, no Express compression, and placeholder package metadata (`react-example@0.0.0`).** | Pin `"engines": { "node": ">=22.18.0" }` (or pre-compile `server.ts` to JS), add `Dockerfile`/`.dockerignore`/CI workflow, verify proxy compression (or add middleware), and update package name/version. |
| **M-6** | Live Gemini Verification & Parsing | `server.ts:716-757, 892-925` | **Live end-to-end `source: "gemini"` response not verified under real traffic (upstream returned `503` during live checks), and briefing output relies on regex parsing of plain text.** | Verify live Gemini responses with production quota/credentials in staging, and consider switching `/api/ai/briefing` to Gemini `responseMimeType: 'application/json'` + `responseSchema` for deterministic parsing. |

#### Low Findings (`5`)

| ID | Area | Location | Finding & Impact |
| :---: | :--- | :--- | :--- |
| **L-1** | Documentation Drift | `README.md:230-241, 269` | `README.md` still reports `70 tests` and `85.17%` line coverage (actual workspace has `71 tests` and `85.02%` line coverage) and omits cross-model failover wording in the Architecture section. |
| **L-2** | Testing Blind Spots | `accessibility.test.tsx`, `server.test.ts` | UI tests use static SSR only (no real-browser E2E, keyboard focus, or `axe-core` audit; `AiBriefingPanel` is at `27.78%` branch coverage); `startServer()`, static serving, and graceful shutdown have `0%` automated coverage. |
| **L-3** | Non-API Error Handler | `server.ts:1079-1092`, `ErrorBoundary.tsx:18-21` | Non-`/api` server errors fall through to Express's default handler (safe only when `NODE_ENV=production`); `ErrorBoundary` displays raw React `error.message` strings to users. |
| **L-4** | Fallback Edge Cases | `src/lib/localFallback.ts:128`, `src/lib/apiClient.ts:57` | Substring matching (`q.includes('car')`) can false-match words like `"cardiac"`/`"care"` to commute guidance; `fetchLiveAirQuality` treats a `200 OK` malformed JSON proxy response as a proxy-unreachable fallback trigger instead of surfacing the error. |
| **L-5** | Lockfile / Tooling Consistency | `bun.lock`, `package.json` | Workspace ships `bun.lock` alongside `npm` scripts without a `package-lock.json` or `.nvmrc`, which can cause inconsistent installs across CI/production environments. |

---

### 2. Outstanding Production Risks
1. **Unbounded Gemini API abuse / quota exhaustion** from unauthenticated public AI routes and bypassable per-instance rate limiting.
2. **Intermittent upstream outages / IP throttling** from both Gemini (`503` observed live in container) and uncached Open-Meteo fan-out under concurrent users.
3. **Load-balancer `502`s and aborted requests during deploys** due to untuned Node keep-alive timeouts and the 10s shutdown vs. 25s Gemini deadline mismatch.
4. **Unverified interactive client flows and assistive-technology behavior** in real browsers (mobile & desktop) because current frontend tests are SSR-only.
5. **Non-blocking Phase 2 calibration advisories** remain open (`twoWheelerKgCo2PerKm = 0.06` sits at the 300–500 cc upper bracket vs. mainstream 110–150 cc scooters; `busKgCo2PerKm = 0.04` is conservative vs. non-AC SRTU `0.015161`).

---

### 3. Final Production Readiness Determination

- **Verdict**: **NOT READY FOR PUBLIC / MULTI-INSTANCE PRODUCTION DEPLOYMENT.**
- **Acceptable Current Use**: Controlled single-instance demo, evaluator preview, or internal staging behind a verified 1-hop HTTPS reverse proxy with hard external billing/quota limits on `GEMINI_API_KEY`.
- **Mandatory Blockers Before Public Production Launch**:
  1. Resolve **H-1** (anti-abuse/bot or auth gating + shared global Gemini quota/spend cap).
  2. Resolve **H-2** (explicit environment-configured `trust proxy` + origin lockdown).
  3. Resolve **H-3** (shared Redis rate limiter + edge/WAF rate limiting for multi-instance deployments).
  4. Resolve **M-1**, **M-2**, **M-3**, **M-4**, **M-5**, and complete live staging verification of **M-6** (live Gemini success path + real-browser E2E/accessibility check).
