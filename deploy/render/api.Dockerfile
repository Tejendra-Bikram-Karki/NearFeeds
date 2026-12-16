# syntax=docker/dockerfile:1
# The API for Render's free web service, used with the site on Vercel (docs/VERCEL.md).
# Render can't pick a target in the main Dockerfile, and its free plan has no
# pre-deploy step, so this image applies migrations and the idempotent seed
# each time it starts, then runs the API on the port Render gives it.
FROM node:26-slim
ENV NEXT_TELEMETRY_DISABLED=1 TURBO_TELEMETRY_DISABLED=1
RUN npm install -g pnpm@12.29.0
WORKDIR /repo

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

COPY . .
RUN pnpm install --frozen-lockfile \
  && pnpm db:generate \
  && pnpm turbo run build --filter=@nearfeeds/api...

ENV NODE_ENV=production
EXPOSE 10000
CMD ["sh", "-c", "pnpm db:deploy && pnpm --filter @nearfeeds/database db:seed && cd apps/api && API_PORT=${PORT:-10000} exec node dist/main.js"]
