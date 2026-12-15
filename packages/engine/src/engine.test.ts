import { describe, expect, it } from 'vitest';
import * as fc from 'fast-check';
import type { RuleConfig } from '@ipl/shared';
import {
  applyCommand,
  computeSaleFinancials,
  getNextLegalBidLakhs,
  replayEvents,
  type EngineAuctionState,
  type EngineEvent,
} from './index.js';

const TEST_RULES: RuleConfig = {
  auctionType: { value: 'MINI', sourceUrl: 'https://example.com/rules' },
  purseStartLakhs: { value: 2000, sourceUrl: 'https://example.com/rules' },
  squadMin: { value: 2, sourceUrl: 'https://example.com/rules' },
  squadMax: { value: 5, sourceUrl: 'https://example.com/rules' },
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
    previousMegaAuctionHighestLakhs: 2500,
    sourceUrl: 'https://example.com/rules',
  },
  timers: {
    bidClockSeconds: 10,
    resetOnBidSeconds: 5,
    disconnectGraceSeconds: 30,
    sourceUrl: 'https://example.com/rules',
  },
};

function makeInitialState(purseLakhs = 2000, lotCount = 6): EngineAuctionState {
  const lots: EngineAuctionState['lots'] = {};
  for (let i = 1; i <= lotCount; i++) {
    lots[`lot-${i}`] = {
      lotId: `lot-${i}`,
      setId: 'set-1',
      playerSeasonId: 100 + i,
      playerName: `Player ${i}`,
      role: i % 4 === 0 ? 'WICKET_KEEPER' : 'BATTER',
      isOverseas: i % 2 === 0,
      basePriceLakhs: 50,
      order: i,
      status: 'PENDING',
      highBidLakhs: null,
      highBidderFranchiseSeasonId: null,
      withdrawnFranchiseSeasonIds: [],
    };
  }

  return {
    auctionId: 'auc-test',
    seasonId: 1,
    status: 'READY',
    seq: 0,
    currentSetId: 'set-1',
    currentLotId: null,
    franchises: {
      1: {
        franchiseSeasonId: 1,
        code: 'CSK',
        purseStartLakhs: purseLakhs,
        purseRemainingLakhs: purseLakhs,
        squadCount: 0,
        overseasCount: 0,
        playerSeasonIds: [],
      },
      2: {
        franchiseSeasonId: 2,
        code: 'MI',
        purseStartLakhs: purseLakhs,
        purseRemainingLakhs: purseLakhs,
        squadCount: 0,
        overseasCount: 0,
        playerSeasonIds: [],
      },
      3: {
        franchiseSeasonId: 3,
        code: 'RCB',
        purseStartLakhs: purseLakhs,
        purseRemainingLakhs: purseLakhs,
        squadCount: 0,
        overseasCount: 0,
        playerSeasonIds: [],
      },
    },
    lots,
    salesByPlayerSeasonId: {},
    processedKeys: {},
  };
}

describe('Auction Engine', () => {
  it('applies overseas fee cap: charges full price to purse, records capped salary', () => {
    const { priceLakhs, salaryLakhs } = computeSaleFinancials(2200, true, TEST_RULES);
    expect(priceLakhs).toBe(2200);
    expect(salaryLakhs).toBe(1800);

    const domestic = computeSaleFinancials(2200, false, TEST_RULES);
    expect(domestic.priceLakhs).toBe(2200);
    expect(domestic.salaryLakhs).toBe(2200);
  });

  it('handles idempotency keys and rejects stale expectedSeq', () => {
    let state = makeInitialState();
    const res1 = applyCommand(
      state,
      {
        type: 'ACTIVATE_LOT',
        lotId: 'lot-1',
        idempotencyKey: 'k1',
        expectedSeq: 0,
        source: 'MANUAL',
        at: '2026-01-01T00:00:00Z',
      },
      TEST_RULES,
    );
    expect(res1.ok).toBe(true);
    if (!res1.ok) return;
    state = res1.state;

    // Duplicate idempotency key is a no-op replay
    const dup = applyCommand(
      state,
      {
        type: 'ACTIVATE_LOT',
        lotId: 'lot-1',
        idempotencyKey: 'k1',
        expectedSeq: 0,
        source: 'MANUAL',
        at: '2026-01-01T00:00:00Z',
      },
      TEST_RULES,
    );
    expect(dup.ok).toBe(true);
    if (dup.ok) {
      expect(dup.idempotentReplay).toBe(true);
      expect(dup.events).toHaveLength(0);
    }

    // Stale sequence returns STALE_SEQUENCE
    const stale = applyCommand(
      state,
      {
        type: 'PLACE_BID',
        lotId: 'lot-1',
        franchiseSeasonId: 1,
        amountLakhs: 50,
        idempotencyKey: 'k2',
        expectedSeq: 0,
        source: 'MANUAL',
        at: '2026-01-01T00:00:01Z',
      },
      TEST_RULES,
    );
    expect(stale.ok).toBe(false);
    if (!stale.ok) {
      expect(stale.error.error.code).toBe('STALE_SEQUENCE');
    }
  });

  it('maintains all invariants and exact event-log replay across 200 random command sequences', () => {
    fc.assert(
      fc.property(
        fc.array(
          fc.record({
            action: fc.constantFrom('BID', 'WITHDRAW', 'SELL', 'UNSOLD'),
            franchiseId: fc.constantFrom(1, 2, 3),
          }),
          { minLength: 10, maxLength: 60 },
        ),
        (steps) => {
          const initial = makeInitialState(2500, 6);
          let state = initial;
          const events: EngineEvent[] = [];
          let keyCounter = 0;

          for (let lotIdx = 1; lotIdx <= 6; lotIdx++) {
            const lotId = `lot-${lotIdx}`;
            const act = applyCommand(
              state,
              {
                type: 'ACTIVATE_LOT',
                lotId,
                idempotencyKey: `key-${++keyCounter}`,
                expectedSeq: state.seq,
                source: 'SIMULATED',
                at: '2026-01-01T00:00:00Z',
              },
              TEST_RULES,
            );
            if (!act.ok) continue;
            state = act.state;
            events.push(...act.events);

            for (const step of steps) {
              const lot = state.lots[lotId];
              if (!lot || lot.status !== 'OPEN') break;

              if (step.action === 'BID') {
                const nextBid = getNextLegalBidLakhs(
                  lot.basePriceLakhs,
                  lot.highBidLakhs,
                  TEST_RULES,
                );
                const res = applyCommand(
                  state,
                  {
                    type: 'PLACE_BID',
                    lotId,
                    franchiseSeasonId: step.franchiseId,
                    amountLakhs: nextBid,
                    idempotencyKey: `key-${++keyCounter}`,
                    expectedSeq: state.seq,
                    source: 'SIMULATED',
                    at: '2026-01-01T00:00:01Z',
                  },
                  TEST_RULES,
                );
                if (res.ok) {
                  state = res.state;
                  events.push(...res.events);
                }
              } else if (step.action === 'WITHDRAW') {
                const res = applyCommand(
                  state,
                  {
                    type: 'WITHDRAW',
                    lotId,
                    franchiseSeasonId: step.franchiseId,
                    reason: 'OVER_VALUE',
                    idempotencyKey: `key-${++keyCounter}`,
                    expectedSeq: state.seq,
                    source: 'SIMULATED',
                    at: '2026-01-01T00:00:02Z',
                  },
                  TEST_RULES,
                );
                if (res.ok) {
                  state = res.state;
                  events.push(...res.events);
                }
              } else if (step.action === 'SELL') {
                const res = applyCommand(
                  state,
                  {
                    type: 'SELL',
                    lotId,
                    idempotencyKey: `key-${++keyCounter}`,
                    expectedSeq: state.seq,
                    source: 'SIMULATED',
                    at: '2026-01-01T00:00:03Z',
                  },
                  TEST_RULES,
                );
                if (res.ok) {
                  state = res.state;
                  events.push(...res.events);
                }
              } else if (step.action === 'UNSOLD') {
                const res = applyCommand(
                  state,
                  {
                    type: 'MARK_UNSOLD',
                    lotId,
                    idempotencyKey: `key-${++keyCounter}`,
                    expectedSeq: state.seq,
                    source: 'SIMULATED',
                    at: '2026-01-01T00:00:03Z',
                  },
                  TEST_RULES,
                );
                if (res.ok) {
                  state = res.state;
                  events.push(...res.events);
                }
              }
            }

            // Close lot if still open so next lot can activate
            const openLot = state.lots[lotId];
            if (openLot && openLot.status === 'OPEN') {
              const closeType = openLot.highBidLakhs !== null ? 'SELL' : 'MARK_UNSOLD';
              const res = applyCommand(
                state,
                {
                  type: closeType,
                  lotId,
                  idempotencyKey: `key-${++keyCounter}`,
                  expectedSeq: state.seq,
                  source: 'SIMULATED',
                  at: '2026-01-01T00:00:04Z',
                },
                TEST_RULES,
              );
              if (res.ok) {
                state = res.state;
                events.push(...res.events);
              }
            }
          }

          // Invariants:
          for (const f of Object.values(state.franchises)) {
            expect(f.purseRemainingLakhs).toBeGreaterThanOrEqual(0);
            expect(f.squadCount).toBeLessThanOrEqual(TEST_RULES.squadMax.value);
            expect(f.overseasCount).toBeLessThanOrEqual(TEST_RULES.overseasMax.value);
            expect(new Set(f.playerSeasonIds).size).toBe(f.playerSeasonIds.length);
          }

          // No player sold twice across franchises
          const allSoldPlayers = Object.values(state.franchises).flatMap((f) => f.playerSeasonIds);
          expect(new Set(allSoldPlayers).size).toBe(allSoldPlayers.length);

          // Event-log replay reproduces exact final state
          const replayed = replayEvents(initial, events, TEST_RULES);
          expect(replayed.seq).toBe(state.seq);
          expect(replayed.franchises).toEqual(state.franchises);
          expect(replayed.salesByPlayerSeasonId).toEqual(state.salesByPlayerSeasonId);
        },
      ),
      { numRuns: 200 },
    );
  });
});
