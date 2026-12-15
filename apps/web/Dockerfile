FROM node:22-alpine AS base
RUN corepack enable && corepack prepare pnpm@11.25.0 --activate
WORKDIR /app

COPY pnpm-workspace.yaml package.json pnpm-lock.yaml tsconfig.base.json ./
COPY packages/shared/package.json packages/shared/
COPY apps/web/package.json apps/web/

RUN pnpm install --frozen-lockfile --filter @ipl/web...

COPY packages/shared packages/shared
COPY apps/web apps/web

RUN pnpm --filter @ipl/shared build
RUN pnpm --filter @ipl/web build

EXPOSE 3000
CMD ["pnpm", "--filter", "@ipl/web", "start"]
