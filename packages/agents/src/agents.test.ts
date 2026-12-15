import { describe, expect, it } from 'vitest';
import type { RuleConfig } from '@ipl/shared';
import { applyCommand, type EngineAuctionState } from '@ipl/engine';
import {
  computeModelRating,
  createSeededRng,
  evaluateAgentLotDecision,
  PERSONALITY_PRESETS,
  solveBestXI,
} from './index.js';

const SIM_RULES: RuleConfig = {
  auctionType: { value: 'MINI', sourceUrl: 'https://example.com/rules' },
  purseStartLakhs: { value: 2500, sourceUrl: 'https://example.com/rules' },
  squadMin: { value: 3, sourceUrl: 'https://example.com/rules' },
  squadMax: { value: 6, sourceUrl: 'https://example.com/rules' },
  overseasMax: { value: 2, sourceUrl: 'https://example.com/rules' },
  minimumBasePriceLakhs: { value: 30, sourceUrl: 'https://example.com/rules' },
  incrementSlabs: {
    slabs: [
      { upToLakhs: 100, incrementLakhs: 10 },
      { upToLakhs: 500, incrementLakhs: 25 },
      { upToLakhs: null, incrementLakhs: 50 },
    ],
    sourceUrl: 'https://example.com/rules',
  },
  setOrder: {
    sets: [{ name: 'Set 1', round: 1, type: 'MARQUEE' }],
    sourceUrl: 'https://example.com/rules',
  },
  acceleratedRound: {
    enabled: false,
    startAfterSetOrder: 1,
    maxNominationsPerFranchise: null,
    sourceUrl: 'https://example.com/rules',
  },
  unsoldRound: {
    enabled: false,
    basePriceDiscountFactor: 1,
    sourceUrl: 'https://example.com/rules',
  },
  retentionRules: {
    enabled: false,
    maxRetentions: 0,
    maxCapped: 0,
    maxUncapped: 0,
    topRetentionSlabLakhs: 1800,
    slabsLakhs: [],
    rtmEnabled: false,
    maxRtm: 0,
    sourceUrl: 'https://example.com/rules',
  },
  overseasFeeCap: {
    enabled: true,
    topRetentionSlabLakhs: 1800,
    previousMegaAuctionHighestLakhs: 2700,
    sourceUrl: 'https://example.com/rules',
  },
  timers: {
    bidClockSeconds: 10,
    resetOnBidSeconds: 5,
    disconnectGraceSeconds: 30,
    sourceUrl: 'https://example.com/rules',
  },
};

function runSeededAuction(seed: number): EngineAuctionState {
  const rng = createSeededRng(seed);
  const lots: EngineAuctionState['lots'] = {};
  const roles = ['BATTER', 'BOWLER', 'ALL_ROUNDER', 'WICKET_KEEPER'] as const;

  for (let i = 1; i <= 12; i++) {
    lots[`lot-${i}`] = {
      lotId: `lot-${i}`,
      setId: 'set-1',
      playerSeasonId: 200 + i,
      playerName: `Sim Player ${i}`,
      role: roles[i % 4]!,
      isOverseas: i % 3 === 0,
      basePriceLakhs: i <= 4 ? 100 : 40,
      order: i,
      status: 'PENDING',
      highBidLakhs: null,
      highBidderFranchiseSeasonId: null,
      withdrawnFranchiseSeasonIds: [],
    };
  }

  let state: EngineAuctionState = {
    auctionId: `sim-${seed}`,
    seasonId: 1,
    status: 'READY',
    seq: 0,
    currentSetId: 'set-1',
    currentLotId: null,
    franchises: {
      1: { franchiseSeasonId: 1, code: 'CSK', purseStartLakhs: 2500, purseRemainingLakhs: 2500, squadCount: 0, overseasCount: 0, playerSeasonIds: [] },
      2: { franchiseSeasonId: 2, code: 'MI', purseStartLakhs: 2500, purseRemainingLakhs: 2500, squadCount: 0, overseasCount: 0, playerSeasonIds: [] },
      3: { franchiseSeasonId: 3, code: 'RCB', purseStartLakhs: 2500, purseRemainingLakhs: 2500, squadCount: 0, overseasCount: 0, playerSeasonIds: [] },
      4: { franchiseSeasonId: 4, code: 'RR', purseStartLakhs: 2500, purseRemainingLakhs: 2500, squadCount: 0, overseasCount: 0, playerSeasonIds: [] },
    },
    lots,
    salesByPlayerSeasonId: {},
    processedKeys: {},
  };

  const personalities = [
    PERSONALITY_PRESETS.CONSERVATIVE,
    PERSONALITY_PRESETS.AGGRESSIVE,
    PERSONALITY_PRESETS.BALANCED,
    PERSONALITY_PRESETS.VALUE_HUNTER,
  ];

  let keySeq = 0;
  for (let i = 1; i <= 12; i++) {
    const lotId = `lot-${i}`;
    const act = applyCommand(
      state,
      {
        type: 'ACTIVATE_LOT',
        lotId,
        idempotencyKey: `k-${++keySeq}`,
        expectedSeq: state.seq,
        source: 'SIMULATED',
        at: '2026-01-01T00:00:00Z',
      },
      SIM_RULES,
    );
    if (!act.ok) continue;
    state = act.state;

    const lotRef = state.lots[lotId]!;
    const { baseValueLakhs } = computeModelRating({
      basePriceLakhs: lotRef.basePriceLakhs,
      role: lotRef.role,
      isOverseas: lotRef.isOverseas,
      iplAppearances: i * 5,
    });

    for (let tick = 0; tick < 25; tick++) {
      const lot = state.lots[lotId]!;
      if (lot.status !== 'OPEN') break;

      const candidates: Array<{ fsId: number; delay: number; nextBid: number }> = [];
      for (const f of Object.values(state.franchises)) {
        if (lot.withdrawnFranchiseSeasonIds.includes(f.franchiseSeasonId)) continue;
        if (lot.highBidderFranchiseSeasonId === f.franchiseSeasonId) continue;

        const decision = evaluateAgentLotDecision({
          franchise: f,
          lot,
          state,
          rules: SIM_RULES,
          personality: personalities[f.franchiseSeasonId - 1]!,
          modelBaseValueLakhs: baseValueLakhs,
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
            state,
            {
              type: 'WITHDRAW',
              lotId,
              franchiseSeasonId: f.franchiseSeasonId,
              reason: decision.withdrawReason,
              idempotencyKey: `k-${++keySeq}`,
              expectedSeq: state.seq,
              source: 'SIMULATED',
              at: '2026-01-01T00:00:01Z',
            },
            SIM_RULES,
          );
          if (w.ok) state = w.state;
        }
      }

      if (candidates.length === 0) break;
      candidates.sort((a, b) => a.delay - b.delay);
      const winner = candidates[0]!;
      const bid = applyCommand(
        state,
        {
          type: 'PLACE_BID',
          lotId,
          franchiseSeasonId: winner.fsId,
          amountLakhs: winner.nextBid,
          idempotencyKey: `k-${++keySeq}`,
          expectedSeq: state.seq,
          source: 'SIMULATED',
          at: '2026-01-01T00:00:02Z',
        },
        SIM_RULES,
      );
      if (bid.ok) state = bid.state;
    }

    const finalLot = state.lots[lotId]!;
    if (finalLot.status === 'OPEN') {
      const close = applyCommand(
        state,
        {
          type: finalLot.highBidLakhs !== null ? 'SELL' : 'MARK_UNSOLD',
          lotId,
          idempotencyKey: `k-${++keySeq}`,
          expectedSeq: state.seq,
          source: 'SIMULATED',
          at: '2026-01-01T00:00:03Z',
        },
        SIM_RULES,
      );
      if (close.ok) state = close.state;
    }
  }

  return state;
}

describe('AI Agents Simulator', () => {
  it('reproduces the exact same result for the same seed', () => {
    const runA = runSeededAuction(4242);
    const runB = runSeededAuction(4242);
    expect(runA.seq).toBe(runB.seq);
    expect(runA.franchises).toEqual(runB.franchises);
    expect(runA.salesByPlayerSeasonId).toEqual(runB.salesByPlayerSeasonId);
  });

  it('maintains all hard invariants across 1,000 seeded runs', () => {
    for (let seed = 1; seed <= 1000; seed++) {
      const finalState = runSeededAuction(seed);
      const allSold: number[] = [];

      for (const f of Object.values(finalState.franchises)) {
        expect(f.purseRemainingLakhs).toBeGreaterThanOrEqual(0);
        expect(f.squadCount).toBeLessThanOrEqual(SIM_RULES.squadMax.value);
        expect(f.overseasCount).toBeLessThanOrEqual(SIM_RULES.overseasMax.value);
        allSold.push(...f.playerSeasonIds);
      }

      expect(new Set(allSold).size).toBe(allSold.length);
    }
  }, 30000);

  it('solves Best XI respecting keeper, bowling, and overseas <= 4 constraints', () => {
    const squad = Array.from({ length: 14 }, (_, i) => ({
      playerSeasonId: i + 1,
      name: `Player ${i + 1}`,
      role: (['WICKET_KEEPER', 'BOWLER', 'ALL_ROUNDER', 'BATTER'] as const)[i % 4]!,
      isOverseas: i < 6,
      priceLakhs: 100,
      modelRating: 90 - i,
    }));

    const result = solveBestXI(squad);
    expect(result.xi).toHaveLength(11);
    expect(result.breakdown.keeperCount).toBeGreaterThanOrEqual(1);
    expect(result.breakdown.overseasCount).toBeLessThanOrEqual(4);
    expect(result.balanceScore).toBeGreaterThanOrEqual(0);
    expect(result.balanceScore).toBeLessThanOrEqual(100);
  });
});
