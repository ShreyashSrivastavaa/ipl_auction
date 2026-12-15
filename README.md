# IPL Auction Platform

Dark broadcast-style IPL Auction command centre, player database, franchise war rooms, and deterministic auction engine.

## Workspace Structure

- `apps/web` — Next.js App Router frontend (`@ipl/web`)
- `apps/api` — Fastify + Socket.IO + SSE API server (`@ipl/api`)
- `packages/engine` — Pure deterministic auction state machine (`@ipl/engine`)
- `packages/shared` — Zod `RuleConfigSchema`, error envelope, enums, design tokens (`@ipl/shared`)
- `packages/db` — Prisma schema & 282-player IPL 2027 shortlist seed (`@ipl/db`)

## Local Setup

1. Copy `.env.example` to `.env` and adjust secrets if needed.
2. Start PostgreSQL 16 and Redis 7:
   ```bash
   docker compose up -d
   ```
3. Install dependencies, push/migrate schema, and seed the 282-player IPL 2027 shortlist:
   ```bash
   pnpm install
   pnpm db:generate
   pnpm db:migrate
   pnpm --filter @ipl/db seed
   ```
4. Start API and Web in development:
   ```bash
   pnpm dev
   ```

## Environment Variables

See `.env.example` for all required variables (`DATABASE_URL`, `REDIS_URL`, `SESSION_SECRET`, `CORS_ORIGIN`, `NEXT_PUBLIC_API_URL`, `NEXT_PUBLIC_WS_URL`, `FEATURE_SIMULATOR`, `FEATURE_MULTIPLAYER`, `LIVE_FEED_KILL_SWITCH`).

## Auction-Day Runbook

1. Verify `/health` returns `ok: true` and `liveFeedKillSwitch: false`.
2. Ensure an `ADMIN` or `SUPERADMIN` user is signed in at `/admin`.
3. Every admin action requires `idempotencyKey` and `expectedSeq` (returns `409 STALE_SEQUENCE` with fresh snapshot on conflict).
4. If an incorrect bid or sale is recorded, use **Correction** (`POST /api/v1/admin/events/:eventId/correct`) with a mandatory reason—never delete rows.
5. Emergency stop: set `LIVE_FEED_KILL_SWITCH=true` and restart/reload `apps/api` to halt realtime broadcasts immediately.
