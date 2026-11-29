# Multi-stage reproducible hardened container for BreatheBetter India (RC1)
# Single package manager: Bun (--frozen-lockfile against bun.lock)
# Runtime engine: Node 22 LTS Alpine (matches package.json engines.node >=22.18.0 and start: node server.ts)

FROM oven/bun:1-alpine AS builder
WORKDIR /app

# Install all workspace dependencies reproducibly using bun.lock
COPY package.json bun.lock ./
RUN bun install --frozen-lockfile

# Build production frontend bundle (dist/)
COPY . .
RUN bun run build

FROM oven/bun:1-alpine AS prod-deps
WORKDIR /app

# Install ONLY production runtime dependencies reproducibly (zero devDependencies)
COPY package.json bun.lock ./
RUN bun install --frozen-lockfile --production

FROM node:22-alpine AS runtime
WORKDIR /app

ENV NODE_ENV=production
ENV PORT=3000

# Copy package manifest and production-only node_modules from Bun frozen-lockfile stage
COPY --from=prod-deps /app/package.json ./package.json
COPY --from=prod-deps /app/node_modules ./node_modules

# Copy built frontend and server TypeScript entrypoints (executed via Node 22 native TS; excludes test files)
COPY --from=builder /app/dist ./dist
COPY --from=builder /app/server.ts ./server.ts
COPY --from=builder /app/server/*.ts ./server/
COPY --from=builder /app/src/lib/aqi.ts ./src/lib/aqi.ts
COPY --from=builder /app/src/lib/riskEngine.ts ./src/lib/riskEngine.ts
COPY --from=builder /app/src/data/cities.ts ./src/data/cities.ts
COPY --from=builder /app/src/types/airQuality.ts ./src/types/airQuality.ts

# Run as unprivileged built-in node user
RUN chown -R node:node /app
USER node

EXPOSE 3000

# Note: Cloud Run uses its configured Startup Probe (/api/ready) and Liveness Probe (/api/health).
# This HEALTHCHECK supports local Docker and non-Cloud-Run container runtimes.
HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:' + (process.env.PORT || 3000) + '/api/health').then((r) => process.exit(r.ok ? 0 : 1)).catch(() => process.exit(1))"

CMD ["node", "server.ts"]
