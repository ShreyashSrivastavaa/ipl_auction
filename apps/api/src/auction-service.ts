import { prisma, Prisma } from '@ipl/db';
import {
  applyCommand,
  type ApplyCommandResult,
  type EngineAuctionState,
  type EngineCommand,
  type EngineEvent,
  type EngineFranchiseState,
  type EngineLotState,
} from '@ipl/engine';
import { createErrorEnvelope, RuleConfigSchema, type RuleConfig } from '@ipl/shared';
import { realtimeHub } from './realtime.js';

export interface AuctionSnapshot {
  auctionId: string;
  seasonId: number;
  seasonYear: number;
  seasonName: string;
  mode: string;
  status: string;
  seq: number;
  currentSetId: string | null;
  currentLotId: string | null;
  rules: RuleConfig;
  franchises: Array<
    EngineFranchiseState & {
      name: string;
      primaryColor: string;
      secondaryColor: string;
    }
  >;
  sets: Array<{
    id: string;
    name: string;
    order: number;
    round: number;
    totalLots: number;
    completedLots: number;
  }>;
  currentLot:
    | (EngineLotState & {
        nationality: string;
        battingStyle: string | null;
        bowlingStyle: string | null;
        dob: string | null;
        capped: boolean;
        setName: string;
        bidHistory: Array<{
          seq: number;
          franchiseSeasonId: number;
          franchiseCode: string;
          amountLakhs: number;
          source: string;
          at: string;
        }>;
      })
    | null;
  upcomingLots: Array<{
    lotId: string;
    playerSeasonId: number;
    playerName: string;
    role: string;
    isOverseas: boolean;
    basePriceLakhs: number;
    setName: string;
    status: string;
  }>;
  recentSales: Array<{
    lotId: string;
    playerSeasonId: number;
    playerName: string;
    franchiseSeasonId: number;
    franchiseCode: string;
    priceLakhs: number;
    salaryLakhs: number;
    isOverseas: boolean;
  }>;
  recentEvents: Array<{
    seq: number;
    type: string;
    source: string;
    payload: unknown;
    at: string;
  }>;
}

const snapshotCache = new Map<string, { seq: number; snapshot: AuctionSnapshot; cachedAt: number }>();
const SNAPSHOT_TTL_MS = 3000;

export function invalidateSnapshotCache(auctionId: string): void {
  snapshotCache.delete(auctionId);
}

async function buildEngineStateTx(
  tx: Prisma.TransactionClient,
  auctionId: string,
): Promise<{
  state: EngineAuctionState;
  rules: RuleConfig;
}> {
  const auction = await tx.auction.findUnique({
    where: { id: auctionId },
    include: {
      season: true,
      sets: {
        orderBy: { order: 'asc' },
        include: {
          lots: {
            orderBy: { order: 'asc' },
            include: {
              playerSeason: {
                include: { player: true },
              },
              bidEvents: {
                orderBy: { seq: 'asc' },
              },
            },
          },
        },
      },
      sales: true,
    },
  });

  if (!auction) {
    throw Object.assign(new Error(`Auction ${auctionId} not found`), {
      envelope: createErrorEnvelope('NOT_FOUND', `Auction ${auctionId} not found`),
      statusCode: 404,
    });
  }

  const rules = RuleConfigSchema.parse(auction.season.rules);

  // Lock franchise rows FOR UPDATE in id order
  const franchiseSeasons = await tx.$queryRaw<
    Array<{ id: number; franchiseId: number; purseStartLakhs: number; code: string }>
  >`
    SELECT fs.id, fs."franchiseId", fs."purseStartLakhs", f.code
    FROM "FranchiseSeason" fs
    JOIN "Franchise" f ON f.id = fs."franchiseId"
    WHERE fs."seasonId" = ${auction.seasonId}
    ORDER BY fs.id ASC
    FOR UPDATE OF fs
  `;

  const retentions = await tx.retention.findMany({
    where: { franchiseSeason: { seasonId: auction.seasonId } },
    include: { playerSeason: true },
  });

  const franchises: Record<number, EngineFranchiseState> = {};
  for (const fsRow of franchiseSeasons) {
    franchises[fsRow.id] = {
      franchiseSeasonId: fsRow.id,
      code: fsRow.code,
      purseStartLakhs: fsRow.purseStartLakhs,
      purseRemainingLakhs: fsRow.purseStartLakhs,
      squadCount: 0,
      overseasCount: 0,
      playerSeasonIds: [],
    };
  }

  for (const ret of retentions) {
    const f = franchises[ret.franchiseSeasonId];
    if (!f) continue;
    f.purseRemainingLakhs -= ret.priceLakhs;
    f.squadCount += 1;
    if (ret.playerSeason.isOverseas) {
      f.overseasCount += 1;
    }
    f.playerSeasonIds.push(ret.playerSeasonId);
  }

  const lots: Record<string, EngineLotState> = {};
  let currentSetId: string | null = null;
  for (const s of auction.sets) {
    for (const l of s.lots) {
      const lastBid = l.bidEvents[l.bidEvents.length - 1];
      if (l.id === auction.currentLotId) {
        currentSetId = s.id;
      }
      lots[l.id] = {
        lotId: l.id,
        setId: s.id,
        playerSeasonId: l.playerSeasonId,
        playerName: l.playerSeason.player.name,
        role: l.playerSeason.role,
        isOverseas: l.playerSeason.isOverseas,
        basePriceLakhs: l.playerSeason.basePriceLakhs,
        order: l.order,
        status: l.status,
        highBidLakhs: lastBid ? lastBid.amountLakhs : null,
        highBidderFranchiseSeasonId: lastBid ? lastBid.franchiseSeasonId : null,
        withdrawnFranchiseSeasonIds: [],
      };
    }
  }

  // Hydrate withdrawn franchises on active lot from AuctionEvent
  if (auction.currentLotId) {
    const activeLotEvents = await tx.auctionEvent.findMany({
      where: {
        auctionId,
        type: { in: ['lot.activated', 'bid.withdrawn'] },
      },
      orderBy: { seq: 'asc' },
    });
    const activeLot = lots[auction.currentLotId];
    if (activeLot) {
      let lastActivationSeq = 0;
      for (const ev of activeLotEvents) {
        const p = ev.payload as Record<string, unknown>;
        if (ev.type === 'lot.activated' && p.lotId === auction.currentLotId) {
          lastActivationSeq = ev.seq;
          activeLot.withdrawnFranchiseSeasonIds = [];
        } else if (
          ev.type === 'bid.withdrawn' &&
          p.lotId === auction.currentLotId &&
          ev.seq > lastActivationSeq
        ) {
          const fsId = Number(p.franchiseSeasonId);
          if (!activeLot.withdrawnFranchiseSeasonIds.includes(fsId)) {
            activeLot.withdrawnFranchiseSeasonIds.push(fsId);
          }
        }
      }
    }
  }

  const salesByPlayerSeasonId: EngineAuctionState['salesByPlayerSeasonId'] = {};
  for (const sale of auction.sales) {
    const f = franchises[sale.franchiseSeasonId];
    const lot = lots[sale.lotId];
    if (f) {
      f.purseRemainingLakhs -= sale.priceLakhs;
      f.squadCount += 1;
      if (lot?.isOverseas) {
        f.overseasCount += 1;
      }
      f.playerSeasonIds.push(sale.playerSeasonId);
    }
    salesByPlayerSeasonId[sale.playerSeasonId] = {
      lotId: sale.lotId,
      playerSeasonId: sale.playerSeasonId,
      franchiseSeasonId: sale.franchiseSeasonId,
      priceLakhs: sale.priceLakhs,
      salaryLakhs: sale.salaryLakhs,
      seq: auction.seq,
    };
  }

  // Check if idempotencyKey already exists in BidEvent or AuctionEvent
  const processedKeys: Record<string, true> = {};
  const existingBidKeys = await tx.bidEvent.findMany({
    where: { auctionId },
    select: { idempotencyKey: true },
  });
  for (const b of existingBidKeys) {
    processedKeys[b.idempotencyKey] = true;
  }

  return {
    state: {
      auctionId: auction.id,
      seasonId: auction.seasonId,
      status: auction.status,
      seq: auction.seq,
      currentSetId: currentSetId ?? auction.sets[0]?.id ?? null,
      currentLotId: auction.currentLotId,
      franchises,
      lots,
      salesByPlayerSeasonId,
      processedKeys,
    },
    rules,
  };
}

export async function executeAuctionCommand(
  auctionId: string,
  command: EngineCommand,
): Promise<ApplyCommandResult> {
  const result = await prisma.$transaction(async (tx) => {
    const { state, rules } = await buildEngineStateTx(tx, auctionId);
    const res = applyCommand(state, command, rules);
    if (!res.ok || res.idempotentReplay) {
      return res;
    }

    const next = res.state;
    await tx.auction.update({
      where: { id: auctionId },
      data: {
        status: next.status,
        currentLotId: next.currentLotId,
        seq: next.seq,
      },
    });

    for (const ev of res.events) {
      await tx.auctionEvent.create({
        data: {
          auctionId,
          seq: ev.seq,
          type: ev.type,
          source: ev.source,
          actorId: ev.actorId ?? null,
          payload: ev.payload as Prisma.InputJsonValue,
        },
      });

      if (ev.type === 'lot.activated') {
        const lotId = String(ev.payload.lotId);
        await tx.lot.update({
          where: { id: lotId },
          data: { status: 'OPEN' },
        });
      } else if (ev.type === 'bid.placed') {
        await tx.bidEvent.create({
          data: {
            auctionId,
            lotId: String(ev.payload.lotId),
            franchiseSeasonId: Number(ev.payload.franchiseSeasonId),
            amountLakhs: Number(ev.payload.amountLakhs),
            seq: ev.seq,
            idempotencyKey: command.idempotencyKey,
            source: ev.source,
          },
        });
      } else if (ev.type === 'lot.sold') {
        const lotId = String(ev.payload.lotId);
        const playerSeasonId = Number(ev.payload.playerSeasonId);
        const franchiseSeasonId = Number(ev.payload.franchiseSeasonId);
        const priceLakhs = Number(ev.payload.priceLakhs);
        const salaryLakhs = Number(ev.payload.salaryLakhs);

        await tx.lot.update({
          where: { id: lotId },
          data: { status: 'SOLD' },
        });
        await tx.playerSeason.update({
          where: { id: playerSeasonId },
          data: { status: 'SOLD' },
        });
        await tx.sale.create({
          data: {
            auctionId,
            lotId,
            playerSeasonId,
            franchiseSeasonId,
            priceLakhs,
            salaryLakhs,
          },
        });
      } else if (ev.type === 'lot.unsold') {
        const lotId = String(ev.payload.lotId);
        const playerSeasonId = Number(ev.payload.playerSeasonId);
        await tx.lot.update({
          where: { id: lotId },
          data: { status: 'UNSOLD' },
        });
        await tx.playerSeason.update({
          where: { id: playerSeasonId },
          data: { status: 'UNSOLD' },
        });
      } else if (ev.type === 'auction.corrected') {
        const corr = ev.payload.correction as { kind: string; lotId?: string };
        if (corr.kind === 'VOID_SALE' && corr.lotId) {
          const existingSale = await tx.sale.findUnique({ where: { lotId: corr.lotId } });
          if (existingSale) {
            await tx.sale.delete({ where: { id: existingSale.id } });
            await tx.playerSeason.update({
              where: { id: existingSale.playerSeasonId },
              data: { status: 'AVAILABLE' },
            });
          }
          await tx.lot.update({
            where: { id: corr.lotId },
            data: { status: 'PENDING' },
          });
        }
      }
    }

    return res;
  });

  if (result.ok && !result.idempotentReplay) {
    invalidateSnapshotCache(auctionId);
    for (const ev of result.events) {
      realtimeHub.broadcast(ev as EngineEvent);
    }
  }

  return result;
}

export async function getAuctionSnapshot(auctionId: string): Promise<AuctionSnapshot | null> {
  const cached = snapshotCache.get(auctionId);
  if (cached && Date.now() - cached.cachedAt < SNAPSHOT_TTL_MS) {
    return cached.snapshot;
  }

  const auction = await prisma.auction.findUnique({
    where: { id: auctionId },
    include: {
      season: true,
      sets: {
        orderBy: { order: 'asc' },
        include: {
          lots: {
            orderBy: { order: 'asc' },
            include: {
              playerSeason: {
                include: { player: true },
              },
              bidEvents: {
                orderBy: { seq: 'asc' },
                include: {
                  franchiseSeason: {
                    include: { franchise: true },
                  },
                },
              },
            },
          },
        },
      },
      sales: {
        orderBy: { createdAt: 'desc' },
        include: {
          playerSeason: { include: { player: true } },
          franchiseSeason: { include: { franchise: true } },
        },
      },
      events: {
        orderBy: { seq: 'desc' },
        take: 30,
      },
    },
  });

  if (!auction) return null;

  const rules = RuleConfigSchema.parse(auction.season.rules);

  const franchiseSeasons = await prisma.franchiseSeason.findMany({
    where: { seasonId: auction.seasonId },
    include: {
      franchise: true,
      retentions: { include: { playerSeason: true } },
    },
    orderBy: { id: 'asc' },
  });

  const franchiseMap = new Map<
    number,
    EngineFranchiseState & { name: string; primaryColor: string; secondaryColor: string }
  >();
  for (const fsRow of franchiseSeasons) {
    let purseRemainingLakhs = fsRow.purseStartLakhs;
    let squadCount = 0;
    let overseasCount = 0;
    const playerSeasonIds: number[] = [];

    for (const r of fsRow.retentions) {
      purseRemainingLakhs -= r.priceLakhs;
      squadCount += 1;
      if (r.playerSeason.isOverseas) overseasCount += 1;
      playerSeasonIds.push(r.playerSeasonId);
    }

    franchiseMap.set(fsRow.id, {
      franchiseSeasonId: fsRow.id,
      code: fsRow.franchise.code,
      name: fsRow.franchise.name,
      primaryColor: fsRow.franchise.primaryColor,
      secondaryColor: fsRow.franchise.secondaryColor,
      purseStartLakhs: fsRow.purseStartLakhs,
      purseRemainingLakhs,
      squadCount,
      overseasCount,
      playerSeasonIds,
    });
  }

  for (const sale of auction.sales) {
    const f = franchiseMap.get(sale.franchiseSeasonId);
    if (f) {
      f.purseRemainingLakhs -= sale.priceLakhs;
      f.squadCount += 1;
      if (sale.playerSeason.isOverseas) f.overseasCount += 1;
      f.playerSeasonIds.push(sale.playerSeasonId);
    }
  }

  let currentSetId: string | null = null;
  let currentLot: AuctionSnapshot['currentLot'] = null;
  const upcomingLots: AuctionSnapshot['upcomingLots'] = [];
  const setsSummary: AuctionSnapshot['sets'] = [];

  for (const s of auction.sets) {
    let completedLots = 0;
    for (const l of s.lots) {
      if (l.status === 'SOLD' || l.status === 'UNSOLD') {
        completedLots += 1;
      }
      if (l.id === auction.currentLotId) {
        currentSetId = s.id;
        const lastBid = l.bidEvents[l.bidEvents.length - 1];
        currentLot = {
          lotId: l.id,
          setId: s.id,
          playerSeasonId: l.playerSeasonId,
          playerName: l.playerSeason.player.name,
          role: l.playerSeason.role,
          isOverseas: l.playerSeason.isOverseas,
          basePriceLakhs: l.playerSeason.basePriceLakhs,
          order: l.order,
          status: l.status,
          highBidLakhs: lastBid ? lastBid.amountLakhs : null,
          highBidderFranchiseSeasonId: lastBid ? lastBid.franchiseSeasonId : null,
          withdrawnFranchiseSeasonIds: [],
          nationality: l.playerSeason.player.nationality,
          battingStyle: l.playerSeason.player.battingStyle,
          bowlingStyle: l.playerSeason.player.bowlingStyle,
          dob: l.playerSeason.player.dob ? l.playerSeason.player.dob.toISOString() : null,
          capped: l.playerSeason.capped,
          setName: s.name,
          bidHistory: l.bidEvents.map((b) => ({
            seq: b.seq,
            franchiseSeasonId: b.franchiseSeasonId,
            franchiseCode: b.franchiseSeason.franchise.code,
            amountLakhs: b.amountLakhs,
            source: b.source,
            at: b.createdAt.toISOString(),
          })),
        };
      } else if (l.status === 'PENDING' && upcomingLots.length < 25) {
        upcomingLots.push({
          lotId: l.id,
          playerSeasonId: l.playerSeasonId,
          playerName: l.playerSeason.player.name,
          role: l.playerSeason.role,
          isOverseas: l.playerSeason.isOverseas,
          basePriceLakhs: l.playerSeason.basePriceLakhs,
          setName: s.name,
          status: l.status,
        });
      }
    }
    setsSummary.push({
      id: s.id,
      name: s.name,
      order: s.order,
      round: s.round,
      totalLots: s.lots.length,
      completedLots,
    });
  }

  const snapshot: AuctionSnapshot = {
    auctionId: auction.id,
    seasonId: auction.seasonId,
    seasonYear: auction.season.year,
    seasonName: auction.season.name,
    mode: auction.mode,
    status: auction.status,
    seq: auction.seq,
    currentSetId,
    currentLotId: auction.currentLotId,
    rules,
    franchises: [...franchiseMap.values()],
    sets: setsSummary,
    currentLot,
    upcomingLots,
    recentSales: auction.sales.slice(0, 20).map((s) => ({
      lotId: s.lotId,
      playerSeasonId: s.playerSeasonId,
      playerName: s.playerSeason.player.name,
      franchiseSeasonId: s.franchiseSeasonId,
      franchiseCode: s.franchiseSeason.franchise.code,
      priceLakhs: s.priceLakhs,
      salaryLakhs: s.salaryLakhs,
      isOverseas: s.playerSeason.isOverseas,
    })),
    recentEvents: auction.events.map((e) => ({
      seq: e.seq,
      type: e.type,
      source: e.source,
      payload: e.payload,
      at: e.createdAt.toISOString(),
    })),
  };

  snapshotCache.set(auctionId, { seq: auction.seq, snapshot, cachedAt: Date.now() });
  return snapshot;
}
