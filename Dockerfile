# Pinned by digest (the multi-arch index of node:22-bookworm-slim) so a re-pushed tag cannot change the base under a build. Bump the digest
# deliberately when the Node patch or Debian security update is wanted.
FROM node:22-bookworm-slim@sha256:e9f565d32859f0cbfb52125eafe8be39390f24dac302dc3cdf566e8ba3ab21ee AS admin-build

# Build the isolated Admin Desk app with its own manifest and lockfile. Only the compiled dist is
# copied into the runtime image; the UI toolchain never becomes part of the shipped server image.
WORKDIR /admin
COPY admin/package.json admin/package-lock.json ./
RUN npm ci --no-audit --no-fund && npm cache clean --force
COPY admin/ ./
RUN npm run build

FROM node:22-bookworm-slim@sha256:e9f565d32859f0cbfb52125eafe8be39390f24dac302dc3cdf566e8ba3ab21ee AS parity-build

# Compile the TypeScript server and client in a build stage; the runtime image
# needs neither the TypeScript compiler nor development dependencies.
WORKDIR /app
COPY package*.json ./
# The explicit client build below runs after the browser sources are copied.
RUN npm ci --ignore-scripts
COPY tsconfig.server.json ./
COPY server ./server
COPY public ./public
COPY client-v2 ./client-v2
COPY client-ts ./client-ts
COPY client-entry ./client-entry
COPY scripts ./scripts
RUN npm run build:server && npm run build:typed-clients && npm run build:client

FROM node:22-bookworm-slim@sha256:e9f565d32859f0cbfb52125eafe8be39390f24dac302dc3cdf566e8ba3ab21ee
WORKDIR /app
COPY package*.json ./
# The parity stage supplies the exact compiled assets.
RUN npm ci --omit=dev --ignore-scripts && npm cache clean --force

# The runtime needs both independently compiled browser trees.
COPY --from=parity-build /app/public ./public
COPY --from=admin-build /admin/dist ./admin/dist
COPY server ./server
COPY --from=parity-build /app/server/typed ./server/typed
# The ecosystem file reads the host env file through this helper.
COPY scripts/loadEnvFile.cjs ./scripts/loadEnvFile.cjs
COPY ecosystem.config.cjs ./

ENV NODE_ENV=production
ENV PORT=8080
# Required at run time: -e POORUP_ALLOWED_ORIGINS=<your origin> and a declared
# network posture: -e POORUP_TRUST_PROXY_HOPS=<n>, or
# -e POORUP_TRUSTED_PROXY_ADDRESSES=<proxy IPs>, or
# -e POORUP_DIRECT_INTERNET=true when the app port is public with no proxy.
# Boot fails without both (serverConfig.js assertProductionCors / assertProxyPosture).
# Production refuses to boot without explicit positive rate limits; these match
# the defaults in .env.example.
ENV POORUP_HTTP_RATE_LIMIT=240
ENV POORUP_HTTP_RATE_WINDOW_MS=60000
ENV POORUP_SOCKET_RATE_LIMIT=120
ENV POORUP_SOCKET_RATE_WINDOW_MS=60000
# Durable defaults: JSON stores, sessions, and backups live under
# /var/lib/poorup. Mount a volume there or set POORUP_DATA_DIR /
# POORUP_BACKUP_DIR explicitly. Otherwise restarts wipe state.
ENV POORUP_DATA_DIR=/var/lib/poorup/data
ENV POORUP_BACKUP_DIR=/var/lib/poorup/backups
# Create the data and backup directories owned by the runtime user before the
# volume is declared, so a fresh volume inherits node ownership and writes work.
RUN mkdir -p /var/lib/poorup/data /var/lib/poorup/backups && chown -R node:node /var/lib/poorup
# Persistent JSON stores live outside the image layer: mount a volume at
# /var/lib/poorup, otherwise restarts lose accounts, matches, and sessions.
VOLUME ["/var/lib/poorup"]

USER node
EXPOSE 8080
# Readiness, not liveness: a draining or backup-stale container reports unhealthy.
HEALTHCHECK --interval=30s --timeout=5s --start-period=20s --retries=3 \
  CMD node -e "fetch('http://localhost:'+(process.env.PORT||8080)+'/readyz').then(r=>{if(!r.ok)process.exit(1)}).catch(()=>process.exit(1))"
CMD ["node", "server/typed/bootstrap.js"]
