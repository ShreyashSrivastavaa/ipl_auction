import crypto from 'node:crypto';
import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { prisma, Prisma } from '@ipl/db';
import { createErrorEnvelope, RuleConfigSchema, type RuleConfig, type WithdrawalReason } from '@ipl/shared';
import { applyCommand, getNextLegalBidLakhs, type EngineAuctionState } from '@ipl/engine';
import {
  computeModelRating,
  createSeededRng,
  DEFAULT_FRANCHISE_PERSONALITIES,
  evaluateAgentLotDecision,
  PERSONALITY_PRESETS,
  solveBestXI,
} from '@ipl/agents';
import { requireRole } from '../auth.js';

interface SimSessionRecord {
  id: string;
  userFranchiseSeasonId: number;
  seed: number;
  rules: RuleConfig;
  state: EngineAuctionState;
  lotOrder: string[];
  lotCursor: number;
  modelRatings: Record<number, { modelRating: number; baseValueLakhs: number }>;
  withdrawals: Array<{
    lotId: string;
    franchiseCode: string;
    reason: WithdrawalReason;
  }>;
  keyCounter: number;
}

const simStore = new Map<string, SimSessionRecord>();

function runAiReactionStep(sim: SimSessionRecord, singleStepOnly: boolean): void {
  const rng = createSeededRng(sim.seed + sim.state.seq);
  const lotId = sim.state.currentLotId;
  if (!lotId) return;

  const maxIterations = singleStepOnly ? 1 : 30;
  for (let iter = 0; iter < maxIterations; iter++) {
    const lot = sim.state.lots[lotId];
    if (!lot || lot.status !== 'OPEN') break;

    const candidates: Array<{ fsId: number; delay: number; nextBid: number }> = [];
    for (const f of Object.values(sim.state.franchises)) {
      if (f.franchiseSeasonId === sim.userFranchiseSeasonId) continue;
      if (lot.withdrawnFranchiseSeasonIds.includes(f.franchiseSeasonId)) continue;
      if (lot.highBidderFranchiseSeasonId === f.franchiseSeasonId) continue;

      const pType = DEFAULT_FRANCHISE_PERSONALITIES[f.code] ?? 'BALANCED';
      const personality = PERSONALITY_PRESETS[pType];
      const rating = sim.modelRatings[lot.playerSeasonId]?.baseValueLakhs ?? lot.basePriceLakhs * 2;

      const decision = evaluateAgentLotDecision({
        franchise: f,
        lot,
        state: sim.state,
        rules: sim.rules,
        personality,
        modelBaseValueLakhs: rating,
        rng,
      });

      if (decision.shouldBid) {
        candidates.push({
          fsId: f.franchiseSeasonId,
          delay: decision.reactionDelayMs,
          nextBid: decision.nextBidLakhs,
        });
      } else if (decision.withdrawReason) {
        const w = applyCommand(
          sim.state,
          {
            type: 'WITHDRAW',
            lotId,
            franchiseSeasonId: f.franchiseSeasonId,
            reason: decision.withdrawReason,
            idempotencyKey: `sim-w-${++sim.keyCounter}`,
            expectedSeq: sim.state.seq,
            source: 'SIMULATED',
            at: new Date().toISOString(),
          },
          sim.rules,
        );
        if (w.ok) {
          sim.state = w.state;
          sim.withdrawals.push({
            lotId,
            franchiseCode: f.code,
            reason: decision.withdrawReason,
          });
        }
      }
    }

    if (candidates.length === 0) break;
    candidates.sort((a, b) => a.delay - b.delay);
    const chosen = candidates[0]!;
    const bid = applyCommand(
      sim.state,
      {
        type: 'PLACE_BID',
        lotId,
        franchiseSeasonId: chosen.fsId,
        amountLakhs: chosen.nextBid,
        idempotencyKey: `sim-b-${++sim.keyCounter}`,
        expectedSeq: sim.state.seq,
        source: 'SIMULATED',
        at: new Date().toISOString(),
      },
      sim.rules,
    );
    if (bid.ok) {
      sim.state = bid.state;
    } else {
      break;
    }
  }
}

function closeAndAdvanceLot(sim: SimSessionRecord): void {
  const lotId = sim.state.currentLotId;
  if (lotId) {
    const lot = sim.state.lots[lotId];
    if (lot && lot.status === 'OPEN') {
      const closeType = lot.highBidLakhs !== null ? 'SELL' : 'MARK_UNSOLD';
      const closed = applyCommand(
        sim.state,
        {
          type: closeType,
          lotId,
          idempotencyKey: `sim-close-${++sim.keyCounter}`,
          expectedSeq: sim.state.seq,
          source: 'SIMULATED',
          at: new Date().toISOString(),
        },
        sim.rules,
      );
      if (closed.ok) sim.state = closed.state;
    }
  }

  // Advance to next pending lot
  sim.lotCursor += 1;
  while (sim.lotCursor < sim.lotOrder.length) {
    const nextLotId = sim.lotOrder[sim.lotCursor]!;
    const nextLot = sim.state.lots[nextLotId];
    if (nextLot && nextLot.status === 'PENDING') {
      const act = applyCommand(
        sim.state,
        {
          type: 'ACTIVATE_LOT',
          lotId: nextLotId,
          idempotencyKey: `sim-act-${++sim.keyCounter}`,
          expectedSeq: sim.state.seq,
          source: 'SIMULATED',
          at: new Date().toISOString(),
        },
        sim.rules,
      );
      if (act.ok) sim.state = act.state;
      return;
    }
    sim.lotCursor += 1;
  }

  sim.state.status = 'COMPLETE';
}

function serializeSimView(sim: SimSessionRecord) {
  const currentLot = sim.state.currentLotId ? sim.state.lots[sim.state.currentLotId] ?? null : null;
  const nextBidLakhs = currentLot
    ? getNextLegalBidLakhs(currentLot.basePriceLakhs, currentLot.highBidLakhs, sim.rules)
    : null;

  return {
    id: sim.id,
    seed: sim.seed,
    status: sim.state.status,
    seq: sim.state.seq,
    userFranchiseSeasonId: sim.userFranchiseSeasonId,
    lotProgress: {
      current: Math.min(sim.lotCursor + 1, sim.lotOrder.length),
      total: sim.lotOrder.length,
    },
    currentLot: currentLot
      ? {
          ...currentLot,
          nextLegalBidLakhs: nextBidLakhs,
          modelRating: sim.modelRatings[currentLot.playerSeasonId]?.modelRating ?? 60,
        }
      : null,
    franchises: Object.values(sim.state.franchises).map((f) => ({
      ...f,
      personality:
        f.franchiseSeasonId === sim.userFranchiseSeasonId
          ? 'HUMAN'
          : DEFAULT_FRANCHISE_PERSONALITIES[f.code] ?? 'BALANCED',
    })),
    withdrawals: currentLot
      ? sim.withdrawals.filter((w) => w.lotId === currentLot.lotId)
      : [],
  };
}

export async function simRoutes(app: FastifyInstance): Promise<void> {
  app.post('/api/v1/sim', async (req, reply) => {
    const body = z
      .object({
        seasonId: z.number().int().positive(),
        franchiseId: z.number().int().positive(),
        seed: z.number().int().optional(),
        maxLots: z.number().int().min(10).max(282).default(40),
      })
      .safeParse(req.body);

    if (!body.success) {
      return reply
        .status(400)
        .send(createErrorEnvelope('VALIDATION_ERROR', 'Invalid simulation request', body.error.flatten()));
    }

    const season = await prisma.season.findUnique({
      where: { id: body.data.seasonId },
      include: {
        franchiseSeasons: {
          include: { franchise: true },
          orderBy: { id: 'asc' },
        },
        playerSeasons: {
          include: { player: true, retention: true },
          orderBy: { id: 'asc' },
          take: body.data.maxLots,
        },
      },
    });

    if (!season) {
      return reply.status(404).send(createErrorEnvelope('NOT_FOUND', 'Season not found'));
    }

    const userFs = season.franchiseSeasons.find((fs) => fs.franchiseId === body.data.franchiseId);
    if (!userFs) {
      return reply.status(404).send(createErrorEnvelope('NOT_FOUND', 'Franchise not in season'));
    }

    const rules = RuleConfigSchema.parse(season.rules);
    const seed = body.data.seed ?? Math.floor(Math.random() * 1_000_000);
    const simId = crypto.randomUUID();

    const franchises: EngineAuctionState['franchises'] = {};
    for (const fs of season.franchiseSeasons) {
      franchises[fs.id] = {
        franchiseSeasonId: fs.id,
        code: fs.franchise.code,
        purseStartLakhs: fs.purseStartLakhs,
        purseRemainingLakhs: fs.purseStartLakhs,
        squadCount: 0,
        overseasCount: 0,
        playerSeasonIds: [],
      };
    }

    const lots: EngineAuctionState['lots'] = {};
    const lotOrder: string[] = [];
    const modelRatings: SimSessionRecord['modelRatings'] = {};

    season.playerSeasons.forEach((ps, idx) => {
      const lotId = `sim-lot-${idx + 1}`;
      lotOrder.push(lotId);
      lots[lotId] = {
        lotId,
        setId: 'sim-set-1',
        playerSeasonId: ps.id,
        playerName: ps.player.name,
        role: ps.role,
        isOverseas: ps.isOverseas,
        basePriceLakhs: ps.basePriceLakhs,
        order: idx + 1,
        status: 'PENDING',
        highBidLakhs: null,
        highBidderFranchiseSeasonId: null,
        withdrawnFranchiseSeasonIds: [],
      };
      modelRatings[ps.id] = computeModelRating({
        basePriceLakhs: ps.basePriceLakhs,
        role: ps.role,
        isOverseas: ps.isOverseas,
        iplAppearances: 10,
      });
    });

    let state: EngineAuctionState = {
      auctionId: simId,
      seasonId: season.id,
      status: 'READY',
      seq: 0,
      currentSetId: 'sim-set-1',
      currentLotId: null,
      franchises,
      lots,
      salesByPlayerSeasonId: {},
      processedKeys: {},
    };

    const firstLotId = lotOrder[0];
    if (firstLotId) {
      const act = applyCommand(
        state,
        {
          type: 'ACTIVATE_LOT',
          lotId: firstLotId,
          idempotencyKey: 'sim-init-1',
          expectedSeq: 0,
          source: 'SIMULATED',
          at: new Date().toISOString(),
        },
        rules,
      );
      if (act.ok) state = act.state;
    }

    const sim: SimSessionRecord = {
      id: simId,
      userFranchiseSeasonId: userFs.id,
      seed,
      rules,
      state,
      lotOrder,
      lotCursor: 0,
      modelRatings,
      withdrawals: [],
      keyCounter: 1,
    };

    simStore.set(simId, sim);
    return reply.status(201).send(serializeSimView(sim));
  });

  app.get('/api/v1/sim/:id', async (req, reply) => {
    const { id } = z.object({ id: z.string() }).parse(req.params);
    const sim = simStore.get(id);
    if (!sim) {
      return reply.status(404).send(createErrorEnvelope('NOT_FOUND', 'Simulation not found'));
    }
    return serializeSimView(sim);
  });

  app.post('/api/v1/sim/:id/bid', async (req, reply) => {
    const { id } = z.object({ id: z.string() }).parse(req.params);
    const sim = simStore.get(id);
    if (!sim) {
      return reply.status(404).send(createErrorEnvelope('NOT_FOUND', 'Simulation not found'));
    }

    const body = z
      .object({
        lotId: z.string(),
        amountLakhs: z.number().int().positive(),
        idempotencyKey: z.string().min(1),
        expectedSeq: z.number().int().nonnegative(),
      })
      .parse(req.body);

    const res = applyCommand(
      sim.state,
      {
        type: 'PLACE_BID',
        lotId: body.lotId,
        franchiseSeasonId: sim.userFranchiseSeasonId,
        amountLakhs: body.amountLakhs,
        idempotencyKey: body.idempotencyKey,
        expectedSeq: body.expectedSeq,
        source: 'SIMULATED',
        at: new Date().toISOString(),
      },
      sim.rules,
    );

    if (!res.ok) {
      const status = res.error.error.code === 'STALE_SEQUENCE' ? 409 : 422;
      return reply.status(status).send(res.error);
    }

    sim.state = res.state;
    runAiReactionStep(sim, true);
    return serializeSimView(sim);
  });

  app.post('/api/v1/sim/:id/withdraw', async (req, reply) => {
    const { id } = z.object({ id: z.string() }).parse(req.params);
    const sim = simStore.get(id);
    if (!sim) {
      return reply.status(404).send(createErrorEnvelope('NOT_FOUND', 'Simulation not found'));
    }

    const lotId = sim.state.currentLotId;
    if (lotId) {
      const w = applyCommand(
        sim.state,
        {
          type: 'WITHDRAW',
          lotId,
          franchiseSeasonId: sim.userFranchiseSeasonId,
          reason: 'MANUAL_WITHDRAW',
          idempotencyKey: `sim-user-w-${++sim.keyCounter}`,
          expectedSeq: sim.state.seq,
          source: 'SIMULATED',
          at: new Date().toISOString(),
        },
        sim.rules,
      );
      if (w.ok) sim.state = w.state;
      runAiReactionStep(sim, false);
      closeAndAdvanceLot(sim);
    }

    return serializeSimView(sim);
  });

  app.post('/api/v1/sim/:id/complete-rest', async (req, reply) => {
    const { id } = z.object({ id: z.string() }).parse(req.params);
    const sim = simStore.get(id);
    if (!sim) {
      return reply.status(404).send(createErrorEnvelope('NOT_FOUND', 'Simulation not found'));
    }

    while (sim.state.status !== 'COMPLETE' && sim.state.currentLotId) {
      runAiReactionStep(sim, false);
      closeAndAdvanceLot(sim);
    }

    return serializeSimView(sim);
  });

  app.get('/api/v1/sim/:id/results', async (req, reply) => {
    const { id } = z.object({ id: z.string() }).parse(req.params);
    const sim = simStore.get(id);
    if (!sim) {
      return reply.status(404).send(createErrorEnvelope('NOT_FOUND', 'Simulation not found'));
    }

    const franchiseResults = Object.values(sim.state.franchises).map((f) => {
      const squad = f.playerSeasonIds.map((psId) => {
        const sale = sim.state.salesByPlayerSeasonId[psId];
        const lot = Object.values(sim.state.lots).find((l) => l.playerSeasonId === psId);
        return {
          playerSeasonId: psId,
          name: lot?.playerName ?? `Player ${psId}`,
          role: lot?.role ?? 'BATTER',
          isOverseas: lot?.isOverseas ?? false,
          priceLakhs: sale?.priceLakhs ?? 0,
          modelRating: sim.modelRatings[psId]?.modelRating ?? 60,
        };
      });

      const bestXI = solveBestXI(squad);
      return {
        franchiseSeasonId: f.franchiseSeasonId,
        code: f.code,
        isUser: f.franchiseSeasonId === sim.userFranchiseSeasonId,
        purseStartLakhs: f.purseStartLakhs,
        purseRemainingLakhs: f.purseRemainingLakhs,
        spentLakhs: f.purseStartLakhs - f.purseRemainingLakhs,
        squadSize: f.squadCount,
        overseasCount: f.overseasCount,
        squad,
        bestXI,
      };
    });

    const userResult = franchiseResults.find((f) => f.isUser) ?? franchiseResults[0];
    return {
      id: sim.id,
      seed: sim.seed,
      status: sim.state.status,
      userResult,
      standings: [...franchiseResults].sort(
        (a, b) => b.bestXI.balanceScore - a.bestXI.balanceScore,
      ),
    };
  });

  app.post('/api/v1/sim/:id/share', { preHandler: requireRole('USER') }, async (req, reply) => {
    const { id } = z.object({ id: z.string() }).parse(req.params);
    const sim = simStore.get(id);
    if (!sim) {
      return reply.status(404).send(createErrorEnvelope('NOT_FOUND', 'Simulation not found'));
    }

    const shareSlug = crypto.randomBytes(5).toString('hex');
    const userFranchise = sim.state.franchises[sim.userFranchiseSeasonId]!;
    const squad = userFranchise.playerSeasonIds.map((psId) => {
      const sale = sim.state.salesByPlayerSeasonId[psId];
      const lot = Object.values(sim.state.lots).find((l) => l.playerSeasonId === psId);
      return {
        playerSeasonId: psId,
        name: lot?.playerName ?? `Player ${psId}`,
        role: lot?.role ?? 'BATTER',
        isOverseas: lot?.isOverseas ?? false,
        priceLakhs: sale?.priceLakhs ?? 0,
        modelRating: sim.modelRatings[psId]?.modelRating ?? 60,
      };
    });
    const bestXI = solveBestXI(squad);

    const auction = await prisma.auction.create({
      data: {
        seasonId: sim.state.seasonId,
        mode: 'SIMULATION',
        status: 'COMPLETE',
        seed: sim.seed,
        seq: sim.state.seq,
      },
    });

    const saved = await prisma.savedSimulation.create({
      data: {
        userId: req.authUser!.id,
        auctionId: auction.id,
        shareSlug,
        score: {
          franchiseCode: userFranchise.code,
          balanceScore: bestXI.balanceScore,
          xi: bestXI.xi,
          strengths: bestXI.strengths,
          weaknesses: bestXI.weaknesses,
        } as unknown as Prisma.InputJsonValue,
      },
    });

    return { shareSlug: saved.shareSlug };
  });

  app.get('/api/v1/sim/shared/:slug', async (req, reply) => {
    const { slug } = z.object({ slug: z.string() }).parse(req.params);
    const saved = await prisma.savedSimulation.findUnique({
      where: { shareSlug: slug },
      include: { user: { select: { name: true } } },
    });
    if (!saved) {
      return reply.status(404).send(createErrorEnvelope('NOT_FOUND', 'Shared simulation not found'));
    }
    return {
      shareSlug: saved.shareSlug,
      ownerName: saved.user.name,
      score: saved.score,
      createdAt: saved.createdAt.toISOString(),
    };
  });
}
