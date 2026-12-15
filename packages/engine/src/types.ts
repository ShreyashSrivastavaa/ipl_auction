import type {
  AuctionStatus,
  ErrorEnvelope,
  EventSource,
  LotStatus,
  Role,
  WithdrawalReason,
} from '@ipl/shared';

export interface EngineFranchiseState {
  franchiseSeasonId: number;
  code: string;
  purseStartLakhs: number;
  purseRemainingLakhs: number;
  squadCount: number;
  overseasCount: number;
  playerSeasonIds: number[];
}

export interface EngineLotState {
  lotId: string;
  setId: string;
  playerSeasonId: number;
  playerName: string;
  role: Role;
  isOverseas: boolean;
  basePriceLakhs: number;
  order: number;
  status: LotStatus;
  highBidLakhs: number | null;
  highBidderFranchiseSeasonId: number | null;
  withdrawnFranchiseSeasonIds: number[];
}

export interface EngineSaleRecord {
  lotId: string;
  playerSeasonId: number;
  franchiseSeasonId: number;
  priceLakhs: number;
  salaryLakhs: number;
  seq: number;
}

export interface EngineAuctionState {
  auctionId: string;
  seasonId: number;
  status: AuctionStatus;
  seq: number;
  currentSetId: string | null;
  currentLotId: string | null;
  franchises: Record<number, EngineFranchiseState>;
  lots: Record<string, EngineLotState>;
  salesByPlayerSeasonId: Record<number, EngineSaleRecord>;
  processedKeys: Record<string, true>;
}

export type EngineCommand =
  | {
      type: 'ACTIVATE_LOT';
      lotId: string;
      idempotencyKey: string;
      expectedSeq?: number;
      source: EventSource;
      at: string;
      actorId?: string;
    }
  | {
      type: 'PLACE_BID';
      lotId: string;
      franchiseSeasonId: number;
      amountLakhs: number;
      idempotencyKey: string;
      expectedSeq?: number;
      source: EventSource;
      at: string;
      actorId?: string;
    }
  | {
      type: 'WITHDRAW';
      lotId: string;
      franchiseSeasonId: number;
      reason: WithdrawalReason;
      idempotencyKey: string;
      expectedSeq?: number;
      source: EventSource;
      at: string;
      actorId?: string;
    }
  | {
      type: 'SELL';
      lotId: string;
      idempotencyKey: string;
      expectedSeq?: number;
      source: EventSource;
      at: string;
      actorId?: string;
    }
  | {
      type: 'MARK_UNSOLD';
      lotId: string;
      idempotencyKey: string;
      expectedSeq?: number;
      source: EventSource;
      at: string;
      actorId?: string;
    }
  | {
      type: 'PAUSE';
      idempotencyKey: string;
      expectedSeq?: number;
      source: EventSource;
      at: string;
      actorId?: string;
    }
  | {
      type: 'RESUME';
      idempotencyKey: string;
      expectedSeq?: number;
      source: EventSource;
      at: string;
      actorId?: string;
    }
  | {
      type: 'ADVANCE_SET';
      setId: string;
      idempotencyKey: string;
      expectedSeq?: number;
      source: EventSource;
      at: string;
      actorId?: string;
    }
  | {
      type: 'CORRECT';
      targetSeq: number;
      reason: string;
      correction:
        | { kind: 'VOID_SALE'; lotId: string }
        | { kind: 'NOTE_ONLY' };
      idempotencyKey: string;
      expectedSeq?: number;
      source: EventSource;
      at: string;
      actorId?: string;
    };

export interface EngineEvent {
  seq: number;
  auctionId: string;
  type:
    | 'lot.activated'
    | 'bid.placed'
    | 'bid.withdrawn'
    | 'lot.sold'
    | 'lot.unsold'
    | 'auction.paused'
    | 'auction.resumed'
    | 'set.changed'
    | 'auction.corrected';
  source: EventSource;
  at: string;
  actorId?: string;
  payload: Record<string, unknown>;
}

export type ApplyCommandResult =
  | {
      ok: true;
      state: EngineAuctionState;
      events: EngineEvent[];
      idempotentReplay: boolean;
    }
  | {
      ok: false;
      error: ErrorEnvelope;
    };
