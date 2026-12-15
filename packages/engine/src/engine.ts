import { createErrorEnvelope, type ErrorCode, type RuleConfig } from '@ipl/shared';
import { computeSaleFinancials, getMaxLegalBidLakhs, getNextLegalBidLakhs } from './rules-helpers.js';
import type {
  ApplyCommandResult,
  EngineAuctionState,
  EngineCommand,
  EngineEvent,
  EngineFranchiseState,
  EngineLotState,
} from './types.js';

function fail(
  code: ErrorCode,
  message: string,
  details: Record<string, unknown> = {},
): ApplyCommandResult {
  return {
    ok: false,
    error: createErrorEnvelope(code, message, details),
  };
}

function cloneState(state: EngineAuctionState): EngineAuctionState {
  const franchises: Record<number, EngineFranchiseState> = {};
  for (const [id, f] of Object.entries(state.franchises)) {
    franchises[Number(id)] = {
      ...f,
      playerSeasonIds: [...f.playerSeasonIds],
    };
  }

  const lots: Record<string, EngineLotState> = {};
  for (const [id, l] of Object.entries(state.lots)) {
    lots[id] = {
      ...l,
      withdrawnFranchiseSeasonIds: [...l.withdrawnFranchiseSeasonIds],
    };
  }

  return {
    ...state,
    franchises,
    lots,
    salesByPlayerSeasonId: { ...state.salesByPlayerSeasonId },
    processedKeys: { ...state.processedKeys },
  };
}

/**
 * Pure, deterministic state transition for the IPL Auction Engine.
 * Used identically by live admin mode, simulator, and multiplayer rooms.
 */
export function applyCommand(
  state: EngineAuctionState,
  command: EngineCommand,
  rules: RuleConfig,
): ApplyCommandResult {
  if (state.processedKeys[command.idempotencyKey]) {
    return {
      ok: true,
      state,
      events: [],
      idempotentReplay: true,
    };
  }

  if (command.expectedSeq !== undefined && command.expectedSeq !== state.seq) {
    return fail('STALE_SEQUENCE', 'Expected sequence does not match current auction sequence', {
      expectedSeq: command.expectedSeq,
      currentSeq: state.seq,
    });
  }

  const next = cloneState(state);
  next.processedKeys[command.idempotencyKey] = true;

  switch (command.type) {
    case 'ACTIVATE_LOT': {
      if (next.status !== 'READY' && next.status !== 'RUNNING') {
        return fail('INVALID_STATE_TRANSITION', `Cannot activate lot when auction is ${next.status}`);
      }
      if (next.currentLotId !== null) {
        const active = next.lots[next.currentLotId];
        if (active && active.status === 'OPEN') {
          return fail('INVALID_STATE_TRANSITION', 'Another lot is currently open', {
            currentLotId: next.currentLotId,
          });
        }
      }
      const lot = next.lots[command.lotId];
      if (!lot) {
        return fail('NOT_FOUND', `Lot ${command.lotId} not found`);
      }
      if (lot.status !== 'PENDING' && lot.status !== 'UNSOLD') {
        return fail('INVALID_STATE_TRANSITION', `Lot ${command.lotId} is already ${lot.status}`);
      }
      if (next.salesByPlayerSeasonId[lot.playerSeasonId]) {
        return fail('PLAYER_ALREADY_SOLD', 'Player has already been sold in this auction', {
          playerSeasonId: lot.playerSeasonId,
        });
      }

      lot.status = 'OPEN';
      lot.highBidLakhs = null;
      lot.highBidderFranchiseSeasonId = null;
      lot.withdrawnFranchiseSeasonIds = [];
      next.status = 'RUNNING';
      next.currentLotId = lot.lotId;
      next.currentSetId = lot.setId;
      next.seq += 1;

      const event: EngineEvent = {
        seq: next.seq,
        auctionId: next.auctionId,
        type: 'lot.activated',
        source: command.source,
        at: command.at,
        actorId: command.actorId,
        payload: {
          lotId: lot.lotId,
          setId: lot.setId,
          playerSeasonId: lot.playerSeasonId,
          basePriceLakhs: lot.basePriceLakhs,
        },
      };

      return { ok: true, state: next, events: [event], idempotentReplay: false };
    }

    case 'PLACE_BID': {
      // 1. Lot is open
      if (next.status !== 'RUNNING') {
        return fail('LOT_NOT_OPEN', `Auction is ${next.status}, not RUNNING`);
      }
      if (next.currentLotId !== command.lotId) {
        return fail('LOT_NOT_OPEN', `Lot ${command.lotId} is not the active lot`);
      }
      const lot = next.lots[command.lotId];
      if (!lot || lot.status !== 'OPEN') {
        return fail('LOT_NOT_OPEN', `Lot ${command.lotId} is not open`);
      }

      const franchise = next.franchises[command.franchiseSeasonId];
      if (!franchise) {
        return fail('NOT_FOUND', `FranchiseSeason ${command.franchiseSeasonId} not found`);
      }

      // 2. Franchise not withdrawn
      if (lot.withdrawnFranchiseSeasonIds.includes(command.franchiseSeasonId)) {
        return fail('FRANCHISE_WITHDRAWN', 'Franchise has withdrawn from this lot', {
          franchiseSeasonId: command.franchiseSeasonId,
        });
      }

      // 3. Not already highest bidder
      if (lot.highBidderFranchiseSeasonId === command.franchiseSeasonId) {
        return fail('ALREADY_HIGHEST_BIDDER', 'Franchise is already the highest bidder');
      }

      // 4. Amount equals a legal next increment
      const expectedBidLakhs = getNextLegalBidLakhs(
        lot.basePriceLakhs,
        lot.highBidLakhs,
        rules,
      );
      if (command.amountLakhs !== expectedBidLakhs) {
        return fail('INVALID_INCREMENT', 'Bid amount does not match legal next increment', {
          expectedBidLakhs,
          receivedBidLakhs: command.amountLakhs,
        });
      }

      // 5. Squad slots available
      if (franchise.squadCount >= rules.squadMax.value) {
        return fail('SQUAD_FULL', 'Franchise has reached maximum squad size', {
          squadMax: rules.squadMax.value,
        });
      }

      // 6. Overseas slot available if overseas
      if (lot.isOverseas && franchise.overseasCount >= rules.overseasMax.value) {
        return fail('OVERSEAS_LIMIT_REACHED', 'Franchise has reached maximum overseas players', {
          overseasMax: rules.overseasMax.value,
        });
      }

      // 7. Purse covers amount while keeping enough to fill minimum squad at base prices
      const maxLegalBid = getMaxLegalBidLakhs(
        franchise.purseRemainingLakhs,
        franchise.squadCount,
        rules,
      );
      if (command.amountLakhs > maxLegalBid) {
        return fail('INSUFFICIENT_PURSE', 'Bid exceeds maximum allowed purse after minimum squad reserve', {
          amountLakhs: command.amountLakhs,
          maxLegalBidLakhs: maxLegalBid,
          purseRemainingLakhs: franchise.purseRemainingLakhs,
        });
      }

      lot.highBidLakhs = command.amountLakhs;
      lot.highBidderFranchiseSeasonId = command.franchiseSeasonId;
      next.seq += 1;

      const event: EngineEvent = {
        seq: next.seq,
        auctionId: next.auctionId,
        type: 'bid.placed',
        source: command.source,
        at: command.at,
        actorId: command.actorId,
        payload: {
          lotId: lot.lotId,
          franchiseSeasonId: command.franchiseSeasonId,
          amountLakhs: command.amountLakhs,
        },
      };

      return { ok: true, state: next, events: [event], idempotentReplay: false };
    }

    case 'WITHDRAW': {
      if (next.status !== 'RUNNING' || next.currentLotId !== command.lotId) {
        return fail('LOT_NOT_OPEN', `Lot ${command.lotId} is not active`);
      }
      const lot = next.lots[command.lotId];
      if (!lot || lot.status !== 'OPEN') {
        return fail('LOT_NOT_OPEN', `Lot ${command.lotId} is not open`);
      }
      if (!next.franchises[command.franchiseSeasonId]) {
        return fail('NOT_FOUND', `FranchiseSeason ${command.franchiseSeasonId} not found`);
      }
      if (!lot.withdrawnFranchiseSeasonIds.includes(command.franchiseSeasonId)) {
        lot.withdrawnFranchiseSeasonIds.push(command.franchiseSeasonId);
      }
      next.seq += 1;

      const event: EngineEvent = {
        seq: next.seq,
        auctionId: next.auctionId,
        type: 'bid.withdrawn',
        source: command.source,
        at: command.at,
        actorId: command.actorId,
        payload: {
          lotId: lot.lotId,
          franchiseSeasonId: command.franchiseSeasonId,
          reason: command.reason,
        },
      };

      return { ok: true, state: next, events: [event], idempotentReplay: false };
    }

    case 'SELL': {
      if (next.status !== 'RUNNING' || next.currentLotId !== command.lotId) {
        return fail('LOT_NOT_OPEN', `Lot ${command.lotId} is not active`);
      }
      const lot = next.lots[command.lotId];
      if (!lot || lot.status !== 'OPEN') {
        return fail('LOT_NOT_OPEN', `Lot ${command.lotId} is not open`);
      }
      if (lot.highBidLakhs === null || lot.highBidderFranchiseSeasonId === null) {
        return fail('INVALID_STATE_TRANSITION', 'Cannot sell lot with no bids');
      }
      if (next.salesByPlayerSeasonId[lot.playerSeasonId]) {
        return fail('PLAYER_ALREADY_SOLD', 'Player has already been sold in this auction');
      }

      const buyer = next.franchises[lot.highBidderFranchiseSeasonId];
      if (!buyer) {
        return fail('NOT_FOUND', 'Winning franchise not found');
      }

      // Re-validate hard invariants at settlement
      if (buyer.squadCount >= rules.squadMax.value) {
        return fail('SQUAD_FULL', 'Winning franchise squad is full');
      }
      if (lot.isOverseas && buyer.overseasCount >= rules.overseasMax.value) {
        return fail('OVERSEAS_LIMIT_REACHED', 'Winning franchise overseas limit reached');
      }
      const maxLegalBid = getMaxLegalBidLakhs(buyer.purseRemainingLakhs, buyer.squadCount, rules);
      if (lot.highBidLakhs > maxLegalBid) {
        return fail('INSUFFICIENT_PURSE', 'Winning bid exceeds allowed purse');
      }

      const { priceLakhs, salaryLakhs } = computeSaleFinancials(
        lot.highBidLakhs,
        lot.isOverseas,
        rules,
      );

      buyer.purseRemainingLakhs -= priceLakhs;
      buyer.squadCount += 1;
      if (lot.isOverseas) {
        buyer.overseasCount += 1;
      }
      buyer.playerSeasonIds.push(lot.playerSeasonId);

      lot.status = 'SOLD';
      next.currentLotId = null;
      next.seq += 1;

      next.salesByPlayerSeasonId[lot.playerSeasonId] = {
        lotId: lot.lotId,
        playerSeasonId: lot.playerSeasonId,
        franchiseSeasonId: buyer.franchiseSeasonId,
        priceLakhs,
        salaryLakhs,
        seq: next.seq,
      };

      const event: EngineEvent = {
        seq: next.seq,
        auctionId: next.auctionId,
        type: 'lot.sold',
        source: command.source,
        at: command.at,
        actorId: command.actorId,
        payload: {
          lotId: lot.lotId,
          playerSeasonId: lot.playerSeasonId,
          franchiseSeasonId: buyer.franchiseSeasonId,
          priceLakhs,
          salaryLakhs,
        },
      };

      return { ok: true, state: next, events: [event], idempotentReplay: false };
    }

    case 'MARK_UNSOLD': {
      if (next.status !== 'RUNNING' || next.currentLotId !== command.lotId) {
        return fail('LOT_NOT_OPEN', `Lot ${command.lotId} is not active`);
      }
      const lot = next.lots[command.lotId];
      if (!lot || lot.status !== 'OPEN') {
        return fail('LOT_NOT_OPEN', `Lot ${command.lotId} is not open`);
      }
      if (lot.highBidLakhs !== null) {
        return fail('INVALID_STATE_TRANSITION', 'Cannot mark lot unsold when it has bids');
      }

      lot.status = 'UNSOLD';
      next.currentLotId = null;
      next.seq += 1;

      const event: EngineEvent = {
        seq: next.seq,
        auctionId: next.auctionId,
        type: 'lot.unsold',
        source: command.source,
        at: command.at,
        actorId: command.actorId,
        payload: {
          lotId: lot.lotId,
          playerSeasonId: lot.playerSeasonId,
        },
      };

      return { ok: true, state: next, events: [event], idempotentReplay: false };
    }

    case 'PAUSE': {
      if (next.status !== 'RUNNING') {
        return fail('INVALID_STATE_TRANSITION', `Cannot pause auction in ${next.status} state`);
      }
      next.status = 'PAUSED';
      next.seq += 1;

      const event: EngineEvent = {
        seq: next.seq,
        auctionId: next.auctionId,
        type: 'auction.paused',
        source: command.source,
        at: command.at,
        actorId: command.actorId,
        payload: {},
      };

      return { ok: true, state: next, events: [event], idempotentReplay: false };
    }

    case 'RESUME': {
      if (next.status !== 'PAUSED') {
        return fail('INVALID_STATE_TRANSITION', `Cannot resume auction in ${next.status} state`);
      }
      next.status = 'RUNNING';
      next.seq += 1;

      const event: EngineEvent = {
        seq: next.seq,
        auctionId: next.auctionId,
        type: 'auction.resumed',
        source: command.source,
        at: command.at,
        actorId: command.actorId,
        payload: {},
      };

      return { ok: true, state: next, events: [event], idempotentReplay: false };
    }

    case 'ADVANCE_SET': {
      if (next.status !== 'READY' && next.status !== 'RUNNING') {
        return fail('INVALID_STATE_TRANSITION', `Cannot advance set when auction is ${next.status}`);
      }
      if (next.currentLotId !== null) {
        return fail('INVALID_STATE_TRANSITION', 'Close the active lot before advancing set');
      }
      next.currentSetId = command.setId;
      next.seq += 1;

      const event: EngineEvent = {
        seq: next.seq,
        auctionId: next.auctionId,
        type: 'set.changed',
        source: command.source,
        at: command.at,
        actorId: command.actorId,
        payload: { setId: command.setId },
      };

      return { ok: true, state: next, events: [event], idempotentReplay: false };
    }

    case 'CORRECT': {
      if (!command.reason.trim()) {
        return fail('VALIDATION_ERROR', 'Correction reason is required');
      }
      if (command.targetSeq <= 0 || command.targetSeq > next.seq) {
        return fail('NOT_FOUND', `Target sequence ${command.targetSeq} does not exist`);
      }

      if (command.correction.kind === 'VOID_SALE') {
        const lot = next.lots[command.correction.lotId];
        if (!lot) {
          return fail('NOT_FOUND', `Lot ${command.correction.lotId} not found`);
        }
        const sale = next.salesByPlayerSeasonId[lot.playerSeasonId];
        if (!sale || sale.lotId !== lot.lotId) {
          return fail('INVALID_STATE_TRANSITION', 'No active sale found for this lot');
        }
        const buyer = next.franchises[sale.franchiseSeasonId];
        if (buyer) {
          buyer.purseRemainingLakhs += sale.priceLakhs;
          buyer.squadCount = Math.max(0, buyer.squadCount - 1);
          if (lot.isOverseas) {
            buyer.overseasCount = Math.max(0, buyer.overseasCount - 1);
          }
          buyer.playerSeasonIds = buyer.playerSeasonIds.filter((id) => id !== lot.playerSeasonId);
        }
        delete next.salesByPlayerSeasonId[lot.playerSeasonId];
        lot.status = 'PENDING';
        lot.highBidLakhs = null;
        lot.highBidderFranchiseSeasonId = null;
        lot.withdrawnFranchiseSeasonIds = [];
      }

      next.seq += 1;
      const event: EngineEvent = {
        seq: next.seq,
        auctionId: next.auctionId,
        type: 'auction.corrected',
        source: command.source,
        at: command.at,
        actorId: command.actorId,
        payload: {
          targetSeq: command.targetSeq,
          reason: command.reason,
          correction: command.correction,
        },
      };

      return { ok: true, state: next, events: [event], idempotentReplay: false };
    }
  }
}

/**
 * Replays an ordered list of recorded EngineEvents onto an initial state
 * and verifies that the resulting state is deterministic and exact.
 */
export function replayEvents(
  initialState: EngineAuctionState,
  events: EngineEvent[],
  rules: RuleConfig,
): EngineAuctionState {
  let current = cloneState(initialState);
  const sorted = [...events].sort((a, b) => a.seq - b.seq);

  for (const ev of sorted) {
    const key = `replay-${ev.seq}`;
    let cmd: EngineCommand;

    switch (ev.type) {
      case 'lot.activated':
        cmd = {
          type: 'ACTIVATE_LOT',
          lotId: String(ev.payload.lotId),
          idempotencyKey: key,
          expectedSeq: current.seq,
          source: ev.source,
          at: ev.at,
          actorId: ev.actorId,
        };
        break;
      case 'bid.placed':
        cmd = {
          type: 'PLACE_BID',
          lotId: String(ev.payload.lotId),
          franchiseSeasonId: Number(ev.payload.franchiseSeasonId),
          amountLakhs: Number(ev.payload.amountLakhs),
          idempotencyKey: key,
          expectedSeq: current.seq,
          source: ev.source,
          at: ev.at,
          actorId: ev.actorId,
        };
        break;
      case 'bid.withdrawn':
        cmd = {
          type: 'WITHDRAW',
          lotId: String(ev.payload.lotId),
          franchiseSeasonId: Number(ev.payload.franchiseSeasonId),
          reason: ev.payload.reason as any,
          idempotencyKey: key,
          expectedSeq: current.seq,
          source: ev.source,
          at: ev.at,
          actorId: ev.actorId,
        };
        break;
      case 'lot.sold':
        cmd = {
          type: 'SELL',
          lotId: String(ev.payload.lotId),
          idempotencyKey: key,
          expectedSeq: current.seq,
          source: ev.source,
          at: ev.at,
          actorId: ev.actorId,
        };
        break;
      case 'lot.unsold':
        cmd = {
          type: 'MARK_UNSOLD',
          lotId: String(ev.payload.lotId),
          idempotencyKey: key,
          expectedSeq: current.seq,
          source: ev.source,
          at: ev.at,
          actorId: ev.actorId,
        };
        break;
      case 'auction.paused':
        cmd = {
          type: 'PAUSE',
          idempotencyKey: key,
          expectedSeq: current.seq,
          source: ev.source,
          at: ev.at,
          actorId: ev.actorId,
        };
        break;
      case 'auction.resumed':
        cmd = {
          type: 'RESUME',
          idempotencyKey: key,
          expectedSeq: current.seq,
          source: ev.source,
          at: ev.at,
          actorId: ev.actorId,
        };
        break;
      case 'set.changed':
        cmd = {
          type: 'ADVANCE_SET',
          setId: String(ev.payload.setId),
          idempotencyKey: key,
          expectedSeq: current.seq,
          source: ev.source,
          at: ev.at,
          actorId: ev.actorId,
        };
        break;
      case 'auction.corrected':
        cmd = {
          type: 'CORRECT',
          targetSeq: Number(ev.payload.targetSeq),
          reason: String(ev.payload.reason),
          correction: ev.payload.correction as any,
          idempotencyKey: key,
          expectedSeq: current.seq,
          source: ev.source,
          at: ev.at,
          actorId: ev.actorId,
        };
        break;
    }

    const res = applyCommand(current, cmd, rules);
    if (!res.ok) {
      throw new Error(`Replay failed at seq ${ev.seq}: ${res.error.error.code} - ${res.error.error.message}`);
    }
    current = res.state;
  }

  return current;
}
