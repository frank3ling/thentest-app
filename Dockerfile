FROM node:22-alpine AS frontend
WORKDIR /app/frontend
COPY code/frontend/package.json code/frontend/package-lock.json ./
RUN npm ci
COPY code/frontend/ .
RUN npm run build

FROM node:22-alpine AS api-builder
WORKDIR /app
COPY code/api/package.json code/api/package-lock.json ./
RUN npm ci
COPY code/api/tsconfig.json ./
COPY code/api/src ./src
RUN npm run build

FROM node:22-alpine
WORKDIR /app
COPY --chown=node:node code/api/package.json code/api/package-lock.json ./
RUN npm ci --omit=dev
COPY --chown=node:node prompts ./prompts
COPY --chown=node:node --from=api-builder /app/dist ./dist
COPY --chown=node:node --from=frontend /app/frontend/dist ./public
COPY --chown=node:node code/api/drizzle ./drizzle
RUN mkdir -p /app/data && chown -R node:node /app/data

USER node

ENV NODE_ENV=production
ENV DATABASE_PATH=/app/data/invariants.db
ENV API_PORT=3000

EXPOSE 3000
CMD ["node", "dist/index.js"]
