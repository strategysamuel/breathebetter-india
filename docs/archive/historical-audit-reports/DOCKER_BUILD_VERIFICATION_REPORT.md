# BreatheBetter India — Docker Build & Container Runtime Verification Report

**Application Version**: `breathebetter-india@1.0.0-rc.1`  
**Verification Date (UTC)**: `2026-11-26`  
**Updated `Dockerfile` SHA-256**: `a9566c224e82db006748f663806316a0d83963334043505eb9678fc632aa17e1`

---

## 1. Root Cause of Critical Blocker (`BLOCKER-C1`)

- The workspace uses **Bun** (`v1.4.4`, lockfile `bun.lock` with `lockfileVersion: 2`, `70,756` bytes) as its single lockfile-backed package manager and **Node 22 LTS** (`engines.node: ">=22.18.0"`, `"start": "node server.ts"`) as its production runtime engine.
- No `package-lock.json` or `npm-shrinkwrap.json` exists in the repository.
- The prior `Dockerfile` executed `RUN npm ci` and `RUN npm ci --omit=dev`, which fails deterministically with exit code `1` whenever `package-lock.json` is absent.

---

## 2. Selected Reproducible Container Build Strategy

Implemented a **single-package-manager, 3-stage `Dockerfile`** (zero mixed package managers, strict lockfile verification, no lockfile bypass):

1. **Stage 1 (`builder` — `oven/bun:1-alpine`)**:
   - Copies `package.json` and `bun.lock`.
   - Runs `bun install --frozen-lockfile` (strict lockfile verification).
   - Copies application source (excluding `.dockerignore` entries including `.aistudio`, `server.test.ts`, `server/__tests__`, `src/**/__tests__`) and runs `bun run build` (`NODE_ENV=production vite build`).
2. **Stage 2 (`prod-deps` — `oven/bun:1-alpine`)**:
   - Copies `package.json` and `bun.lock`.
   - Runs `bun install --frozen-lockfile --production` (installs production dependency graph only; excludes dev-only packages `typescript`, `autoprefixer`, `@types/express`, `@types/react`, `@types/react-dom` — `159` packages vs `184` in builder).
   - *Transparency Note on Transitive Peer Dependencies*: `package.json` lists `vite`, `@tailwindcss/vite`, and `@vitejs/plugin-react` under `dependencies` (matching the workspace template for dev-server middleware mode), so Bun resolves Vite's optional/peer graph (`tailwindcss`, `esbuild`, `tsx`, `@types/node`) as transitive dependencies of `vite` while excluding all direct dev-only tooling (`typescript`, `autoprefixer`, `@types/react`, `@types/react-dom`, `@types/express`). None of those build tools are imported when `NODE_ENV=production`.
3. **Stage 3 (`runtime` — `node:22-alpine`)**:
   - Sets `ENV NODE_ENV=production` and `ENV PORT=3000`.
   - Copies `package.json`, `node_modules` from `prod-deps`, `dist/` from `builder`, and ONLY the exact runtime TypeScript entrypoints required by `server.ts`: `server.ts`, `server/*.ts` (excludes `server/__tests__`), `src/lib/aqi.ts`, `src/lib/riskEngine.ts`, `src/data/cities.ts`, `src/types/airQuality.ts`.
   - Verified via static import audit (`grep` across `server.ts`, `server/*.ts`, and transitive `src/` imports) that zero additional source files are required at runtime.
   - Runs as unprivileged built-in `USER node`, exposes `3000`, defines `HEALTHCHECK` against `/api/health`, and executes `CMD ["node", "server.ts"]`.

---

## 3. Verification Execution & Environment Disclosure

### Sandbox Environment Tool Check
```text
docker: NOT_FOUND
podman: NOT_FOUND
bun:    /usr/local/bin/bun (v1.4.4)
node:   /usr/local/bin/node (v22.23.5)
npm:    /usr/local/bin/npm (v10.9.9)
```

> **Honesty Disclosure**: Because neither `docker` nor `podman` is installed inside this containerless AI Studio sandbox, an actual OCI image build (`docker build` / `gcloud builds submit`) against remote `oven/bun:1-alpine` and `node:22-alpine` base images **could not be executed here** and remains **Gate #1 (`NOT VERIFIED`)** for Cloud Build / CI execution before staging cutover.

### Clean Isolated 3-Stage Build & Runtime Verification (Executed Locally)

To verify every build, dependency, filesystem-layout, startup, probe, CSP, and shutdown step defined in `Dockerfile`, an isolated `/tmp` 3-stage pipeline mirroring `Dockerfile` line-by-line was executed on `2026-11-26`:

| Verification Step | Exact Command / Check Executed | Exit / HTTP Status | Observed Result |
| --- | --- | --- | --- |
| **Stage 1 (`builder`)** | `bun install --frozen-lockfile --no-progress && bun run build` | `0` | `184 packages installed [633.00ms]`; `vite v8.3.8` built `dist/index.html` (`1.81 kB`) + `dist/assets/*` in `722ms`. |
| **Stage 2 (`prod-deps`)** | `bun install --frozen-lockfile --production --no-progress` | `0` | `159 packages installed [549.00ms]`; confirmed `typescript`, `autoprefixer`, `@types/express`, `@types/react`, `@types/react-dom` are absent. |
| **Stage 3 (`runtime` startup)** | Exact `Dockerfile` `COPY` file set; `NODE_ENV=production PORT=3199 SHUTDOWN_GRACE_MS=7500 CSP_FRAME_ANCESTORS="'none'" node server.ts` | Running | Logged `BreatheBetter India server listening on http://0.0.0.0:3199 (env=production, store=unavailable, proxyMode=direct)`. |
| **Liveness Probe** | `GET http://127.0.0.1:3199/api/health` | `200` | `{"status":"ok","service":"breathebetter-india"}` |
| **Fail-Closed Readiness Probe** | `GET http://127.0.0.1:3199/api/ready` (no secrets configured) | `503` | `{"status":"not_ready","service":"breathebetter-india","checks":{"lifecycle":"ok","securityStore":"unavailable","sessionSigning":"unconfigured","buildAssets":"ok"}}` |
| **Fail-Closed Billable AI** | `POST http://127.0.0.1:3199/api/ai/briefing` | `503` | `{"error":"SESSION_SIGNING_UNAVAILABLE"/SESSION_SIGNING_UNCONFIGURED...}` (0 Gemini calls). |
| **Production SPA & CSP** | `GET http://127.0.0.1:3199/` | `200` | `Content-Security-Policy` includes `script-src 'self'` (no `'unsafe-inline'`) and `frame-ancestors 'none'`; `X-Frame-Options: DENY`. |
| **Graceful `SIGTERM` Drain** | `kill -TERM $PID && wait $PID` | `0` | Logged `[server] Received SIGTERM; draining in-flight requests cleanly...` → `[server] Graceful shutdown complete.` (`SIGTERM_EXIT_CODE=0`). |

---

## 4. Mandatory Operator Command to Complete Real Docker / Cloud Build Gate

Run on any Docker-enabled CI host or Google Cloud Build before staging deployment:

```bash
# Local Docker verification:
docker build --no-cache -t breathebetter-india:rc1 .
docker run --rm -d --name bb-smoke -p 3000:3000 \
  -e SHUTDOWN_GRACE_MS=7500 \
  -e CSP_FRAME_ANCESTORS="'none'" \
  breathebetter-india:rc1
curl -fsS http://127.0.0.1:3000/api/health
curl -i http://127.0.0.1:3000/api/ready   # Expected: 503 until REDIS_URL & SESSION_SIGNING_SECRET are mounted
docker stop bb-smoke

# Or Google Cloud Build directly into Artifact Registry:
gcloud builds submit \
  --tag="<REGION>-docker.pkg.dev/<PROJECT_ID>/<REPO>/breathebetter-india:1.0.0-rc.1" \
  --project="<PROJECT_ID>"
```
