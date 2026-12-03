# Wallet: one image serving the API and the built web app.
# Alpine for both stages so native modules (argon2) match the runtime libc.

FROM node:24-alpine AS build
RUN corepack enable
WORKDIR /app
COPY package.json pnpm-lock.yaml ./
RUN pnpm install --frozen-lockfile
COPY . .
# Railway passes the commit; it is stamped into both apps (FR-VER-2).
ARG RAILWAY_GIT_COMMIT_SHA
ARG SOURCE_COMMIT
ENV RAILWAY_GIT_COMMIT_SHA=$RAILWAY_GIT_COMMIT_SHA SOURCE_COMMIT=$SOURCE_COMMIT NX_DAEMON=false NX_NO_CLOUD=true NODE_ENV=production
RUN pnpm nx run-many -t build -p api web --output-style=static

FROM node:24-alpine AS deps
RUN corepack enable
WORKDIR /app
COPY --from=build /app/dist/apps/api/package.json /app/dist/apps/api/pnpm-lock.yaml ./
RUN pnpm install --prod --frozen-lockfile

FROM node:24-alpine
# pg_dump for encrypted backups (NFR-BKP-1). It must be at least the server's major version
# (Railway runs Postgres 18); a newer pg_dump also dumps older servers.
RUN apk add --no-cache postgresql18-client tini
WORKDIR /app/api
ENV NODE_ENV=production PORT=3000
COPY --from=deps /app/node_modules ./node_modules
COPY --from=build /app/dist/apps/api ./
COPY --from=build /app/dist/apps/web/browser ../web/browser
USER node
EXPOSE 3000
HEALTHCHECK --interval=30s --timeout=5s --start-period=30s CMD wget -qO- http://127.0.0.1:${PORT}/api/health || exit 1
ENTRYPOINT ["/sbin/tini", "--"]
CMD ["node", "main.js"]
