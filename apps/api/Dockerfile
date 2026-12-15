FROM node:22-alpine AS base
RUN corepack enable && corepack prepare pnpm@11.25.0 --activate
WORKDIR /app

COPY pnpm-workspace.yaml package.json pnpm-lock.yaml tsconfig.base.json ./
COPY packages/shared/package.json packages/shared/
COPY packages/db/package.json packages/db/
COPY packages/engine/package.json packages/engine/
COPY apps/api/package.json apps/api/

RUN pnpm install --frozen-lockfile --filter @ipl/api...

COPY packages/shared packages/shared
COPY packages/db packages/db
COPY packages/engine packages/engine
COPY apps/api apps/api

RUN pnpm --filter @ipl/db generate
RUN pnpm --filter @ipl/api... build

EXPOSE 4000
CMD ["node", "apps/api/dist/index.js"]
