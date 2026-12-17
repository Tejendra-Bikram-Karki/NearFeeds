# syntax=docker/dockerfile:1
# Production images for NearFeeds. One file, four targets:
#   docker build --target api     -t nearfeeds-api .
#   docker build --target worker  -t nearfeeds-worker .
#   docker build --target web     -t nearfeeds-web --build-arg API_INTERNAL_URL=http://api:4000/api/v1 .
#   docker build --target migrate -t nearfeeds-migrate .
# docker-compose.prod.yml builds and runs all four.

ARG NODE_VERSION=26

FROM node:${NODE_VERSION}-slim AS base
ENV NEXT_TELEMETRY_DISABLED=1 TURBO_TELEMETRY_DISABLED=1
RUN npm install -g pnpm@12.29.0 && pnpm --version
WORKDIR /repo

# Install every workspace dependency once (cached until the lockfile changes).
FROM base AS deps
COPY pnpm-lock.yaml pnpm-workspace.yaml package.json ./
COPY apps/api/package.json apps/api/
COPY apps/web/package.json apps/web/
COPY apps/worker/package.json apps/worker/
COPY database/package.json database/
COPY packages/config/package.json packages/config/
COPY packages/constants/package.json packages/constants/
COPY packages/ui/package.json packages/ui/
COPY packages/validation/package.json packages/validation/
RUN pnpm install --frozen-lockfile

# Build the whole monorepo. The web app's API address is fixed at build time
# (Next.js rewrites are compiled into the build), so pass it as a build argument.
FROM deps AS build
ARG API_INTERNAL_URL=http://api:4000/api/v1
ARG NEXT_PUBLIC_MAP_TILE_URL
ARG NEXT_PUBLIC_MAP_ATTRIBUTION
ENV NEXT_OUTPUT_STANDALONE=1 \
    API_INTERNAL_URL=${API_INTERNAL_URL} \
    NEXT_PUBLIC_MAP_TILE_URL=${NEXT_PUBLIC_MAP_TILE_URL} \
    NEXT_PUBLIC_MAP_ATTRIBUTION=${NEXT_PUBLIC_MAP_ATTRIBUTION}
COPY . .
RUN pnpm install --frozen-lockfile \
  && pnpm db:generate \
  && NODE_ENV=production pnpm build \
  && pnpm --filter @nearfeeds/api deploy --prod --legacy /out/api \
  && pnpm --filter @nearfeeds/worker deploy --prod --legacy /out/worker \
  && pnpm --filter @nearfeeds/database deploy --legacy /out/migrate \
  && cp -r database/prisma database/seeds database/src database/generated \
    database/prisma7.config.ts database/tsconfig.json /out/migrate/ \
  && sh deploy/slim-bundle.sh app /out/api \
  && sh deploy/slim-bundle.sh app /out/worker \
  && sh deploy/slim-bundle.sh migrate /out/migrate

# Runs database migrations, then the idempotent seed (roles, sectors, categories).
# Only the Prisma CLI, tsx and the seed files: a few hundred MB instead of the
# whole build. Grant the first admin with:  npm run admin:grant -- you@example.com
FROM node:${NODE_VERSION}-slim AS migrate
ENV NODE_ENV=production
WORKDIR /app
COPY --from=build --chown=node:node /out/migrate ./
USER node
CMD ["sh", "-c", "npm run -s db:deploy && npm run -s db:seed"]

FROM node:${NODE_VERSION}-slim AS api
ENV NODE_ENV=production
WORKDIR /app
COPY --from=build --chown=node:node /out/api ./
USER node
EXPOSE 4000
HEALTHCHECK --interval=15s --timeout=5s --start-period=30s --retries=5 \
  CMD node -e "fetch('http://127.0.0.1:'+(process.env.API_PORT||4000)+'/api/v1/health/live').then(r=>process.exit(r.ok?0:1),()=>process.exit(1))"
CMD ["node", "dist/main.js"]

# Background jobs: notification emails, expiring unpaid orders and ended boosts.
FROM node:${NODE_VERSION}-slim AS worker
ENV NODE_ENV=production
WORKDIR /app
COPY --from=build --chown=node:node /out/worker ./
USER node
CMD ["node", "dist/main.js"]

FROM node:${NODE_VERSION}-slim AS web
ENV NODE_ENV=production PORT=3000 HOSTNAME=0.0.0.0 NEXT_TELEMETRY_DISABLED=1
WORKDIR /app
COPY --from=build --chown=node:node /repo/apps/web/.next/standalone ./
COPY --from=build --chown=node:node /repo/apps/web/.next/static ./apps/web/.next/static
COPY --from=build --chown=node:node /repo/apps/web/public ./apps/web/public
USER node
EXPOSE 3000
HEALTHCHECK --interval=15s --timeout=5s --start-period=30s --retries=5 \
  CMD node -e "fetch('http://127.0.0.1:3000/').then(r=>process.exit(r.status<500?0:1),()=>process.exit(1))"
CMD ["node", "apps/web/server.js"]
