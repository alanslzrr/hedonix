# syntax=docker/dockerfile:1.10
#
# Web application. Build context: repository root.
#
#   tools    locked dependencies, migrations and maintenance scripts
#   build    Next.js production build
#   runtime  standalone server output only

FROM node:22-bookworm-slim AS base

ENV NEXT_TELEMETRY_DISABLED=1 \
    COREPACK_ENABLE_DOWNLOAD_PROMPT=0 \
    COREPACK_HOME=/opt/corepack

RUN corepack enable && corepack prepare pnpm@10.30.3 --activate

WORKDIR /repo

FROM base AS deps

COPY pnpm-lock.yaml pnpm-workspace.yaml ./
COPY apps/web/package.json apps/web/
RUN pnpm install --frozen-lockfile

FROM deps AS tools

COPY apps/web/drizzle.config.ts apps/web/tsconfig.json apps/web/
COPY apps/web/drizzle apps/web/drizzle
COPY apps/web/scripts apps/web/scripts
COPY apps/web/src/server/db/schema.ts apps/web/src/server/db/

WORKDIR /repo/apps/web

USER node

CMD ["node_modules/.bin/drizzle-kit", "migrate"]

FROM deps AS build

COPY apps/web apps/web
RUN NEXT_OUTPUT=standalone pnpm --dir apps/web build

FROM node:22-bookworm-slim AS runtime

ENV NODE_ENV=production \
    NEXT_TELEMETRY_DISABLED=1 \
    HOSTNAME=0.0.0.0 \
    PORT=3000

WORKDIR /repo

COPY --from=build --chown=node:node /repo/apps/web/.next/standalone ./
COPY --from=build --chown=node:node /repo/apps/web/.next/static apps/web/.next/static

USER node

EXPOSE 3000

HEALTHCHECK --interval=10s --timeout=5s --start-period=30s --retries=6 \
    CMD ["node", "-e", "fetch('http://127.0.0.1:3000/login').then((r) => process.exit(r.ok ? 0 : 1), () => process.exit(1))"]

CMD ["node", "apps/web/server.js"]
