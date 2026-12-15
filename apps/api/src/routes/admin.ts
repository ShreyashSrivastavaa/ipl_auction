import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { prisma, Role } from '@ipl/db';
import { createErrorEnvelope } from '@ipl/shared';
import { requireRole } from '../auth.js';
import { executeAuctionCommand, getAuctionSnapshot } from '../auction-service.js';

function mapEngineErrorStatus(code: string): number {
  switch (code) {
    case 'NOT_FOUND':
      return 404;
    case 'STALE_SEQUENCE':
    case 'PLAYER_ALREADY_SOLD':
      return 409;
    case 'VALIDATION_ERROR':
      return 400;
    default:
      return 422;
  }
}

export async function adminRoutes(app: FastifyInstance): Promise<void> {
  const adminGuard = requireRole('ADMIN');

  app.post(
    '/api/v1/admin/auctions/:id/lots/:lotId/activate',
    { preHandler: adminGuard },
    async (req, reply) => {
      const params = z.object({ id: z.string(), lotId: z.string() }).parse(req.params);
      const body = z
        .object({
          idempotencyKey: z.string().min(1),
          expectedSeq: z.number().int().nonnegative().optional(),
          source: z.enum(['MANUAL', 'VERIFIED']).default('MANUAL'),
        })
        .parse(req.body);

      const res = await executeAuctionCommand(params.id, {
        type: 'ACTIVATE_LOT',
        lotId: params.lotId,
        idempotencyKey: body.idempotencyKey,
        expectedSeq: body.expectedSeq,
        source: body.source,
        at: new Date().toISOString(),
        actorId: req.authUser?.id,
      });

      if (!res.ok) {
        return reply.status(mapEngineErrorStatus(res.error.error.code)).send(res.error);
      }
      return { ok: true, seq: res.state.seq, events: res.events, idempotentReplay: res.idempotentReplay };
    },
  );

  app.post(
    '/api/v1/admin/auctions/:id/bids',
    {
      preHandler: adminGuard,
      config: {
        rateLimit: {
          max: 10,
          timeWindow: '1 second',
        },
      },
    },
    async (req, reply) => {
      const params = z.object({ id: z.string() }).parse(req.params);
      const body = z
        .object({
          lotId: z.string().min(1),
          franchiseSeasonId: z.number().int().positive(),
          amountLakhs: z.number().int().positive(),
          idempotencyKey: z.string().min(1),
          expectedSeq: z.number().int().nonnegative().optional(),
          source: z.enum(['MANUAL', 'VERIFIED']).default('MANUAL'),
        })
        .parse(req.body);

      const res = await executeAuctionCommand(params.id, {
        type: 'PLACE_BID',
        lotId: body.lotId,
        franchiseSeasonId: body.franchiseSeasonId,
        amountLakhs: body.amountLakhs,
        idempotencyKey: body.idempotencyKey,
        expectedSeq: body.expectedSeq,
        source: body.source,
        at: new Date().toISOString(),
        actorId: req.authUser?.id,
      });

      if (!res.ok) {
        if (res.error.error.code === 'STALE_SEQUENCE') {
          const snapshot = await getAuctionSnapshot(params.id);
          return reply.status(409).send(
            createErrorEnvelope('STALE_SEQUENCE', res.error.error.message, {
              ...res.error.error.details,
              snapshot,
            }),
          );
        }
        return reply.status(mapEngineErrorStatus(res.error.error.code)).send(res.error);
      }

      return { ok: true, seq: res.state.seq, events: res.events, idempotentReplay: res.idempotentReplay };
    },
  );

  app.post('/api/v1/admin/auctions/:id/sell', { preHandler: adminGuard }, async (req, reply) => {
    const params = z.object({ id: z.string() }).parse(req.params);
    const body = z
      .object({
        lotId: z.string().min(1),
        idempotencyKey: z.string().min(1),
        expectedSeq: z.number().int().nonnegative().optional(),
        source: z.enum(['MANUAL', 'VERIFIED']).default('MANUAL'),
      })
      .parse(req.body);

    const res = await executeAuctionCommand(params.id, {
      type: 'SELL',
      lotId: body.lotId,
      idempotencyKey: body.idempotencyKey,
      expectedSeq: body.expectedSeq,
      source: body.source,
      at: new Date().toISOString(),
      actorId: req.authUser?.id,
    });

    if (!res.ok) {
      return reply.status(mapEngineErrorStatus(res.error.error.code)).send(res.error);
    }
    return { ok: true, seq: res.state.seq, events: res.events, idempotentReplay: res.idempotentReplay };
  });

  app.post('/api/v1/admin/auctions/:id/unsold', { preHandler: adminGuard }, async (req, reply) => {
    const params = z.object({ id: z.string() }).parse(req.params);
    const body = z
      .object({
        lotId: z.string().min(1),
        idempotencyKey: z.string().min(1),
        expectedSeq: z.number().int().nonnegative().optional(),
        source: z.enum(['MANUAL', 'VERIFIED']).default('MANUAL'),
      })
      .parse(req.body);

    const res = await executeAuctionCommand(params.id, {
      type: 'MARK_UNSOLD',
      lotId: body.lotId,
      idempotencyKey: body.idempotencyKey,
      expectedSeq: body.expectedSeq,
      source: body.source,
      at: new Date().toISOString(),
      actorId: req.authUser?.id,
    });

    if (!res.ok) {
      return reply.status(mapEngineErrorStatus(res.error.error.code)).send(res.error);
    }
    return { ok: true, seq: res.state.seq, events: res.events, idempotentReplay: res.idempotentReplay };
  });

  app.post('/api/v1/admin/auctions/:id/pause', { preHandler: adminGuard }, async (req, reply) => {
    const params = z.object({ id: z.string() }).parse(req.params);
    const body = z
      .object({
        idempotencyKey: z.string().min(1),
        expectedSeq: z.number().int().nonnegative().optional(),
      })
      .parse(req.body);

    const res = await executeAuctionCommand(params.id, {
      type: 'PAUSE',
      idempotencyKey: body.idempotencyKey,
      expectedSeq: body.expectedSeq,
      source: 'MANUAL',
      at: new Date().toISOString(),
      actorId: req.authUser?.id,
    });

    if (!res.ok) {
      return reply.status(mapEngineErrorStatus(res.error.error.code)).send(res.error);
    }
    return { ok: true, seq: res.state.seq, events: res.events };
  });

  app.post('/api/v1/admin/auctions/:id/resume', { preHandler: adminGuard }, async (req, reply) => {
    const params = z.object({ id: z.string() }).parse(req.params);
    const body = z
      .object({
        idempotencyKey: z.string().min(1),
        expectedSeq: z.number().int().nonnegative().optional(),
      })
      .parse(req.body);

    const res = await executeAuctionCommand(params.id, {
      type: 'RESUME',
      idempotencyKey: body.idempotencyKey,
      expectedSeq: body.expectedSeq,
      source: 'MANUAL',
      at: new Date().toISOString(),
      actorId: req.authUser?.id,
    });

    if (!res.ok) {
      return reply.status(mapEngineErrorStatus(res.error.error.code)).send(res.error);
    }
    return { ok: true, seq: res.state.seq, events: res.events };
  });

  app.post('/api/v1/admin/events/:eventId/correct', { preHandler: adminGuard }, async (req, reply) => {
    const params = z.object({ eventId: z.string() }).parse(req.params);
    const body = z
      .object({
        reason: z.string().min(3),
        kind: z.enum(['VOID_SALE', 'NOTE_ONLY']).default('NOTE_ONLY'),
        lotId: z.string().optional(),
        idempotencyKey: z.string().min(1),
      })
      .parse(req.body);

    const targetEvent = await prisma.auctionEvent.findUnique({ where: { id: params.eventId } });
    if (!targetEvent) {
      return reply.status(404).send(createErrorEnvelope('NOT_FOUND', 'Target event not found'));
    }

    const res = await executeAuctionCommand(targetEvent.auctionId, {
      type: 'CORRECT',
      targetSeq: targetEvent.seq,
      reason: body.reason,
      correction:
        body.kind === 'VOID_SALE' && body.lotId
          ? { kind: 'VOID_SALE', lotId: body.lotId }
          : { kind: 'NOTE_ONLY' },
      idempotencyKey: body.idempotencyKey,
      source: 'MANUAL',
      at: new Date().toISOString(),
      actorId: req.authUser?.id,
    });

    if (!res.ok) {
      return reply.status(mapEngineErrorStatus(res.error.error.code)).send(res.error);
    }
    return { ok: true, seq: res.state.seq, events: res.events };
  });

  app.get('/api/v1/admin/auctions/:id/audit', { preHandler: adminGuard }, async (req) => {
    const params = z.object({ id: z.string() }).parse(req.params);
    const events = await prisma.auctionEvent.findMany({
      where: { auctionId: params.id },
      orderBy: { seq: 'desc' },
      take: 200,
      include: { actor: { select: { id: true, name: true, email: true } } },
    });
    return { events };
  });

  app.post('/api/v1/admin/import/players', { preHandler: adminGuard }, async (req, reply) => {
    const ImportItemSchema = z.object({
      name: z.string().min(1),
      nationality: z.string().min(1),
      role: z.nativeEnum(Role),
      basePriceLakhs: z.number().int().positive(),
      capped: z.boolean().default(true),
      battingStyle: z.string().nullable().optional(),
      bowlingStyle: z.string().nullable().optional(),
      sourceUrl: z.string().url(),
    });

    const body = z
      .object({
        seasonYear: z.number().int(),
        dryRun: z.boolean().default(true),
        players: z.array(z.unknown()).min(1).max(1000),
      })
      .safeParse(req.body);

    if (!body.success) {
      return reply
        .status(400)
        .send(createErrorEnvelope('VALIDATION_ERROR', 'Invalid import request', body.error.flatten()));
    }

    const season = await prisma.season.findUnique({ where: { year: body.data.seasonYear } });
    if (!season) {
      return reply.status(404).send(createErrorEnvelope('NOT_FOUND', 'Season not found'));
    }

    const validItems: Array<z.infer<typeof ImportItemSchema>> = [];
    const errors: Array<{ index: number; issues: string[] }> = [];

    body.data.players.forEach((item, index) => {
      const parsed = ImportItemSchema.safeParse(item);
      if (parsed.success) {
        validItems.push(parsed.data);
      } else {
        errors.push({
          index,
          issues: parsed.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`),
        });
      }
    });

    if (body.data.dryRun || errors.length > 0) {
      return {
        dryRun: body.data.dryRun,
        committed: false,
        validCount: validItems.length,
        errorCount: errors.length,
        errors,
      };
    }

    const imported = await prisma.$transaction(async (tx) => {
      let count = 0;
      for (const item of validItems) {
        const existing = await tx.player.findFirst({
          where: { name: item.name, nationality: item.nationality },
        });
        const player = existing
          ? await tx.player.update({
              where: { id: existing.id },
              data: {
                battingStyle: item.battingStyle ?? existing.battingStyle,
                bowlingStyle: item.bowlingStyle ?? existing.bowlingStyle,
              },
            })
          : await tx.player.create({
              data: {
                name: item.name,
                nationality: item.nationality,
                battingStyle: item.battingStyle ?? null,
                bowlingStyle: item.bowlingStyle ?? null,
              },
            });

        await tx.playerSeason.upsert({
          where: {
            playerId_seasonId: {
              playerId: player.id,
              seasonId: season.id,
            },
          },
          update: {
            role: item.role,
            isOverseas: item.nationality.toLowerCase() !== 'india',
            capped: item.capped,
            basePriceLakhs: item.basePriceLakhs,
          },
          create: {
            playerId: player.id,
            seasonId: season.id,
            role: item.role,
            isOverseas: item.nationality.toLowerCase() !== 'india',
            capped: item.capped,
            basePriceLakhs: item.basePriceLakhs,
          },
        });
        count += 1;
      }
      return count;
    });

    return {
      dryRun: false,
      committed: true,
      validCount: imported,
      errorCount: 0,
      errors: [],
    };
  });
}
