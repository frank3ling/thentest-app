# Base image pinned by digest (multi-arch index of node:22-alpine, resolved 2026-12-03) so a
# rebuild of the same commit uses the same base. The tag stays for readability. Update the digest
# with Dependabot/Renovate (ecosystem `docker`) once configured, or by hand:
#   docker buildx imagetools inspect node:22-alpine
# The OS-upgrade layer in the final stage still pulls the latest Alpine patches on every build.
FROM node:22-alpine@sha256:1314fb30ec37592d5845e5a160d522c0e680972aa534549940b8d73bde88481a AS frontend
WORKDIR /app/frontend
COPY code/frontend/package.json code/frontend/package-lock.json ./
RUN npm ci
COPY code/frontend/ .
RUN npm run build

FROM node:22-alpine@sha256:1314fb30ec37592d5845e5a160d522c0e680972aa534549940b8d73bde88481a AS api-builder
WORKDIR /app
COPY code/api/package.json code/api/package-lock.json ./
RUN npm ci
COPY code/api/tsconfig.json ./
COPY code/api/src ./src
RUN npm run build

FROM node:22-alpine@sha256:1314fb30ec37592d5845e5a160d522c0e680972aa534549940b8d73bde88481a
WORKDIR /app
# node:22-alpine bakes in whatever Alpine OS packages were current when that
# image was built. Force them to their latest patched versions at build time
# rather than waiting on an upstream image rebuild (Docker Sec Scan gate:
# CRITICAL/HIGH must be clean).
# OS_PATCH_DATE (set by CI to the current day) invalidates this layer daily;
# otherwise the GHA build cache keeps serving an upgrade from an older build.
ARG OS_PATCH_DATE=unset
RUN echo "OS patch date: ${OS_PATCH_DATE}" && apk update && apk upgrade --no-cache
# Code, assets and migrations stay owned by root and read-only for the runtime user `node`;
# it writes only to /app/data (database, generated jwt.key).
COPY code/api/package.json code/api/package-lock.json ./
# npm's own bundled dependencies (tar, brace-expansion, ...) get flagged by
# the same scan, but that code never runs in the shipped container — CMD
# below is `node dist/index.js`, not npm. Remove npm's global install after
# using it for `npm ci` instead of chasing its upstream CVEs indefinitely.
RUN npm ci --omit=dev && \
    rm -rf /usr/local/lib/node_modules/npm /usr/local/lib/node_modules/corepack \
      /usr/local/bin/npm /usr/local/bin/npx /usr/local/bin/corepack
COPY prompts ./prompts
COPY --from=api-builder /app/dist ./dist
COPY --from=frontend /app/frontend/dist ./public
COPY code/api/drizzle ./drizzle
RUN mkdir -p /app/data && chown -R node:node /app/data

USER node

ENV NODE_ENV=production
ENV DATABASE_PATH=/app/data/invariants.db
ENV API_PORT=3000

EXPOSE 3000

# Health probe against the DB-aware endpoint (F-API-124) so orchestrators can
# detect a hung process, not just a crashed one. Follows API_PORT if it is changed.
HEALTHCHECK --interval=30s --timeout=3s --start-period=10s --retries=3 \
  CMD wget -qO- "http://localhost:${API_PORT:-3000}/api/v1/health" || exit 1

CMD ["node", "dist/index.js"]
