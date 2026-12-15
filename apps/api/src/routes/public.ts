import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { prisma, Role, PlayerStatus } from '@ipl/db';
import { createErrorEnvelope, RuleConfigSchema } from '@ipl/shared';
import { getMaxLegalBidLakhs } from '@ipl/engine';
import { getAuctionSnapshot } from '../auction-service.js';
import { realtimeHub } from '../realtime.js';

export async function publicRoutes(app: FastifyInstance): Promise<void> {
  app.get('/api/v1/seasons', async () => {
    const seasons = await prisma.season.findMany({
      orderBy: { year: 'desc' },
      select: {
        id: true,
        year: true,
        name: true,
        rulesSourceUrl: true,
      },
    });
    return { seasons };
  });

  app.get('/api/v1/seasons/:id/rules', async (req, reply) => {
    const params = z.object({ id: z.coerce.number().int().positive() }).safeParse(req.params);
    if (!params.success) {
      return reply.status(400).send(createErrorEnvelope('VALIDATION_ERROR', 'Invalid season id'));
    }

    const season = await prisma.season.findUnique({ where: { id: params.data.id } });
    if (!season) {
      return reply.status(404).send(createErrorEnvelope('NOT_FOUND', 'Season not found'));
    }

    return {
      seasonId: season.id,
      year: season.year,
      name: season.name,
      rulesSourceUrl: season.rulesSourceUrl,
      rules: RuleConfigSchema.parse(season.rules),
    };
  });

  app.get('/api/v1/franchises', async (req) => {
    const query = z.object({ season: z.coerce.number().int().optional() }).parse(req.query);
    const season = query.season
      ? await prisma.season.findUnique({ where: { year: query.season } })
      : await prisma.season.findFirst({ orderBy: { year: 'desc' } });

    const franchises = await prisma.franchise.findMany({
      orderBy: { id: 'asc' },
      include: season
        ? {
            franchiseSeasons: {
              where: { seasonId: season.id },
              include: {
                retentions: { include: { playerSeason: { include: { player: true } } } },
                sales: { include: { playerSeason: { include: { player: true } } } },
              },
            },
          }
        : undefined,
    });

    const rules = season ? RuleConfigSchema.parse(season.rules) : null;

    return {
      seasonYear: season?.year ?? null,
      franchises: franchises.map((f) => {
        const fsRow = (f as { franchiseSeasons?: Array<any> }).franchiseSeasons?.[0];
        if (!fsRow || !rules) {
          return {
            id: f.id,
            code: f.code,
            name: f.name,
            primaryColor: f.primaryColor,
            secondaryColor: f.secondaryColor,
            seasonState: null,
          };
        }
        const retainedSpent = fsRow.retentions.reduce((acc: number, r: any) => acc + r.priceLakhs, 0);
        const auctionSpent = fsRow.sales.reduce((acc: number, s: any) => acc + s.priceLakhs, 0);
        const spentLakhs = retainedSpent + auctionSpent;
        const remainingLakhs = fsRow.purseStartLakhs - spentLakhs;
        const squadCount = fsRow.retentions.length + fsRow.sales.length;
        const overseasCount =
          fsRow.retentions.filter((r: any) => r.playerSeason.isOverseas).length +
          fsRow.sales.filter((s: any) => s.playerSeason.isOverseas).length;

        return {
          id: f.id,
          code: f.code,
          name: f.name,
          primaryColor: f.primaryColor,
          secondaryColor: f.secondaryColor,
          seasonState: {
            franchiseSeasonId: fsRow.id,
            purseStartLakhs: fsRow.purseStartLakhs,
            spentLakhs,
            remainingLakhs,
            maxBidLakhs: getMaxLegalBidLakhs(remainingLakhs, squadCount, rules),
            squadCount,
            indianCount: squadCount - overseasCount,
            overseasCount,
            openSlots: Math.max(0, rules.squadMax.value - squadCount),
            openOverseasSlots: Math.max(0, rules.overseasMax.value - overseasCount),
          },
        };
      }),
    };
  });

  app.get('/api/v1/franchises/:code', async (req, reply) => {
    const params = z.object({ code: z.string().min(2).max(10) }).parse(req.params);
    const query = z.object({ season: z.coerce.number().int().optional() }).parse(req.query);

    const franchise = await prisma.franchise.findUnique({
      where: { code: params.code.toUpperCase() },
    });
    if (!franchise) {
      return reply.status(404).send(createErrorEnvelope('NOT_FOUND', 'Franchise not found'));
    }

    const season = query.season
      ? await prisma.season.findUnique({ where: { year: query.season } })
      : await prisma.season.findFirst({ orderBy: { year: 'desc' } });

    if (!season) {
      return { franchise, season: null, warRoom: null };
    }

    const rules = RuleConfigSchema.parse(season.rules);
    const fsRow = await prisma.franchiseSeason.findUnique({
      where: {
        franchiseId_seasonId: {
          franchiseId: franchise.id,
          seasonId: season.id,
        },
      },
      include: {
        retentions: { include: { playerSeason: { include: { player: true } } } },
        sales: { include: { playerSeason: { include: { player: true } } } },
        bidEvents: {
          orderBy: { createdAt: 'desc' },
          take: 25,
          include: { lot: { include: { playerSeason: { include: { player: true } } } } },
        },
      },
    });

    if (!fsRow) {
      return { franchise, season: { id: season.id, year: season.year, name: season.name }, warRoom: null };
    }

    const squad = [
      ...fsRow.retentions.map((r) => ({
        playerId: r.playerSeason.playerId,
        playerSeasonId: r.playerSeasonId,
        name: r.playerSeason.player.name,
        nationality: r.playerSeason.player.nationality,
        role: r.playerSeason.role,
        isOverseas: r.playerSeason.isOverseas,
        priceLakhs: r.priceLakhs,
        salaryLakhs: r.priceLakhs,
        acquiredVia: 'RETAINED' as const,
      })),
      ...fsRow.sales.map((s) => ({
        playerId: s.playerSeason.playerId,
        playerSeasonId: s.playerSeasonId,
        name: s.playerSeason.player.name,
        nationality: s.playerSeason.player.nationality,
        role: s.playerSeason.role,
        isOverseas: s.playerSeason.isOverseas,
        priceLakhs: s.priceLakhs,
        salaryLakhs: s.salaryLakhs,
        acquiredVia: 'AUCTION' as const,
      })),
    ];

    const spentLakhs = squad.reduce((sum, p) => sum + p.priceLakhs, 0);
    const remainingLakhs = fsRow.purseStartLakhs - spentLakhs;
    const overseasCount = squad.filter((p) => p.isOverseas).length;
    const roleCounts = {
      BATTER: squad.filter((p) => p.role === 'BATTER').length,
      BOWLER: squad.filter((p) => p.role === 'BOWLER').length,
      ALL_ROUNDER: squad.filter((p) => p.role === 'ALL_ROUNDER').length,
      WICKET_KEEPER: squad.filter((p) => p.role === 'WICKET_KEEPER').length,
    };

    const biggestPurchase =
      squad.length > 0
        ? [...squad].sort((a, b) => b.priceLakhs - a.priceLakhs)[0]
        : null;

    const gaps: string[] = [];
    if (roleCounts.WICKET_KEEPER < 1) gaps.push('Needs at least 1 primary Wicket-Keeper');
    if (roleCounts.BOWLER < 5) gaps.push('Needs more specialist bowling depth');
    if (roleCounts.ALL_ROUNDER < 2) gaps.push('Needs all-rounder balance');
    if (squad.length < rules.squadMin.value) {
      gaps.push(`Needs ${rules.squadMin.value - squad.length} more players to reach minimum squad (${rules.squadMin.value})`);
    }

    return {
      franchise,
      season: { id: season.id, year: season.year, name: season.name, rules },
      warRoom: {
        franchiseSeasonId: fsRow.id,
        purseStartLakhs: fsRow.purseStartLakhs,
        spentLakhs,
        remainingLakhs,
        maxBidLakhs: getMaxLegalBidLakhs(remainingLakhs, squad.length, rules),
        squadSize: squad.length,
        indianCount: squad.length - overseasCount,
        overseasCount,
        openSlots: Math.max(0, rules.squadMax.value - squad.length),
        openOverseasSlots: Math.max(0, rules.overseasMax.value - overseasCount),
        roleCounts,
        biggestPurchase,
        gaps,
        squad,
        recentBids: fsRow.bidEvents.map((b) => ({
          seq: b.seq,
          amountLakhs: b.amountLakhs,
          playerName: b.lot.playerSeason.player.name,
          source: b.source,
          at: b.createdAt.toISOString(),
        })),
      },
    };
  });

  app.get('/api/v1/players', async (req) => {
    const q = z
      .object({
        season: z.coerce.number().int().optional(),
        role: z.nativeEnum(Role).optional(),
        overseas: z.enum(['true', 'false']).optional(),
        status: z.nativeEnum(PlayerStatus).optional(),
        q: z.string().optional(),
        cursor: z.coerce.number().int().optional(),
        limit: z.coerce.number().int().min(1).max(100).default(30),
      })
      .parse(req.query);

    const season = q.season
      ? await prisma.season.findUnique({ where: { year: q.season } })
      : await prisma.season.findFirst({ orderBy: { year: 'desc' } });

    if (!season) {
      return { items: [], nextCursor: null, total: 0 };
    }

    const where = {
      seasonId: season.id,
      ...(q.role ? { role: q.role } : {}),
      ...(q.overseas !== undefined ? { isOverseas: q.overseas === 'true' } : {}),
      ...(q.status ? { status: q.status } : {}),
      ...(q.q
        ? {
            player: {
              OR: [
                { name: { contains: q.q, mode: 'insensitive' as const } },
                { nationality: { contains: q.q, mode: 'insensitive' as const } },
              ],
            },
          }
        : {}),
    };

    const [total, rows] = await Promise.all([
      prisma.playerSeason.count({ where }),
      prisma.playerSeason.findMany({
        where,
        take: q.limit + 1,
        ...(q.cursor ? { cursor: { id: q.cursor }, skip: 1 } : {}),
        orderBy: { id: 'asc' },
        include: {
          player: true,
          sales: {
            include: {
              franchiseSeason: { include: { franchise: true } },
            },
          },
        },
      }),
    ]);

    const hasMore = rows.length > q.limit;
    const items = (hasMore ? rows.slice(0, q.limit) : rows).map((r) => ({
      playerId: r.playerId,
      playerSeasonId: r.id,
      name: r.player.name,
      nationality: r.player.nationality,
      dob: r.player.dob ? r.player.dob.toISOString() : null,
      battingStyle: r.player.battingStyle,
      bowlingStyle: r.player.bowlingStyle,
      role: r.role,
      isOverseas: r.isOverseas,
      capped: r.capped,
      basePriceLakhs: r.basePriceLakhs,
      status: r.status,
      sale: r.sales[0]
        ? {
            franchiseCode: r.sales[0].franchiseSeason.franchise.code,
            priceLakhs: r.sales[0].priceLakhs,
            salaryLakhs: r.sales[0].salaryLakhs,
          }
        : null,
    }));

    const nextCursor = hasMore ? rows[q.limit - 1]!.id : null;
    return { items, nextCursor, total, seasonYear: season.year };
  });

  app.get('/api/v1/players/:id', async (req, reply) => {
    const params = z.object({ id: z.coerce.number().int().positive() }).safeParse(req.params);
    if (!params.success) {
      return reply.status(400).send(createErrorEnvelope('VALIDATION_ERROR', 'Invalid player id'));
    }

    const player = await prisma.player.findUnique({
      where: { id: params.data.id },
      include: {
        playerSeasons: {
          orderBy: { season: { year: 'desc' } },
          include: {
            season: true,
            sales: {
              include: { franchiseSeason: { include: { franchise: true } } },
            },
            retention: {
              include: { franchiseSeason: { include: { franchise: true } } },
            },
          },
        },
        statLines: {
          orderBy: { season: { year: 'desc' } },
          include: { season: true },
        },
      },
    });

    if (!player) {
      return reply.status(404).send(createErrorEnvelope('NOT_FOUND', 'Player not found'));
    }

    return {
      player: {
        id: player.id,
        name: player.name,
        nationality: player.nationality,
        dob: player.dob ? player.dob.toISOString() : null,
        battingStyle: player.battingStyle,
        bowlingStyle: player.bowlingStyle,
      },
      seasons: player.playerSeasons.map((ps) => ({
        seasonYear: ps.season.year,
        seasonName: ps.season.name,
        role: ps.role,
        isOverseas: ps.isOverseas,
        capped: ps.capped,
        basePriceLakhs: ps.basePriceLakhs,
        status: ps.status,
        sale: ps.sales[0]
          ? {
              franchiseCode: ps.sales[0].franchiseSeason.franchise.code,
              priceLakhs: ps.sales[0].priceLakhs,
              salaryLakhs: ps.sales[0].salaryLakhs,
            }
          : null,
        retention: ps.retention
          ? {
              franchiseCode: ps.retention.franchiseSeason.franchise.code,
              priceLakhs: ps.retention.priceLakhs,
            }
          : null,
      })),
      statLines: player.statLines.map((st) => ({
        seasonYear: st.season.year,
        matches: st.matches,
        runs: st.runs,
        wickets: st.wickets,
        strikeRate: st.strikeRate,
        economy: st.economy,
        sourceUrl: st.sourceUrl,
      })),
    };
  });

  app.get('/api/v1/live/active', async () => {
    const auction = await prisma.auction.findFirst({
      where: { mode: 'LIVE' },
      orderBy: { createdAt: 'desc' },
      select: { id: true, status: true, seq: true },
    });
    return { auction };
  });

  app.get('/api/v1/live/:auctionId/snapshot', async (req, reply) => {
    const params = z.object({ auctionId: z.string().min(1) }).parse(req.params);
    const snapshot = await getAuctionSnapshot(params.auctionId);
    if (!snapshot) {
      return reply.status(404).send(createErrorEnvelope('NOT_FOUND', 'Auction not found'));
    }
    return snapshot;
  });

  app.get('/api/v1/live/:auctionId/events', async (req) => {
    const params = z.object({ auctionId: z.string().min(1) }).parse(req.params);
    const query = z.object({ afterSeq: z.coerce.number().int().min(0).default(0) }).parse(req.query);

    const events = await prisma.auctionEvent.findMany({
      where: {
        auctionId: params.auctionId,
        seq: { gt: query.afterSeq },
      },
      orderBy: { seq: 'asc' },
      take: 200,
    });

    return {
      auctionId: params.auctionId,
      events: events.map((e) => ({
        seq: e.seq,
        auctionId: e.auctionId,
        type: e.type,
        source: e.source,
        payload: e.payload,
        at: e.createdAt.toISOString(),
      })),
    };
  });

  app.get('/api/v1/live/:auctionId/stream', async (req, reply) => {
    const params = z.object({ auctionId: z.string().min(1) }).parse(req.params);

    reply.raw.writeHead(200, {
      'Content-Type': 'text/event-stream',
      'Cache-Control': 'no-cache, no-transform',
      Connection: 'keep-alive',
    });
    reply.raw.write(': connected\n\n');

    const cleanup = realtimeHub.registerSseClient(params.auctionId, reply);
    const heartbeat = setInterval(() => {
      try {
        reply.raw.write(': ping\n\n');
      } catch {
        clearInterval(heartbeat);
        cleanup();
      }
    }, 15000);

    req.raw.on('close', () => {
      clearInterval(heartbeat);
      cleanup();
    });
  });
}
