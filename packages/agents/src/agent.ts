import type { Role, RuleConfig, WithdrawalReason } from '@ipl/shared';
import { getMaxLegalBidLakhs, getNextLegalBidLakhs, type EngineAuctionState, type EngineFranchiseState, type EngineLotState } from '@ipl/engine';

export type AgentPersonalityType =
  | 'AGGRESSIVE'
  | 'CONSERVATIVE'
  | 'BALANCED'
  | 'VALUE_HUNTER'
  | 'SPECIALIST';

export interface AgentPersonalityParams {
  type: AgentPersonalityType;
  valueMultiplier: number;
  marqueeBonus: number;
  uncappedBonus: number;
  specialistRole?: Role;
  specialistBonus: number;
}

export const PERSONALITY_PRESETS: Record<AgentPersonalityType, AgentPersonalityParams> = {
  AGGRESSIVE: {
    type: 'AGGRESSIVE',
    valueMultiplier: 1.18,
    marqueeBonus: 1.2,
    uncappedBonus: 0.95,
    specialistBonus: 1.0,
  },
  CONSERVATIVE: {
    type: 'CONSERVATIVE',
    valueMultiplier: 0.9,
    marqueeBonus: 0.95,
    uncappedBonus: 1.05,
    specialistBonus: 1.0,
  },
  BALANCED: {
    type: 'BALANCED',
    valueMultiplier: 1.0,
    marqueeBonus: 1.05,
    uncappedBonus: 1.0,
    specialistBonus: 1.0,
  },
  VALUE_HUNTER: {
    type: 'VALUE_HUNTER',
    valueMultiplier: 0.88,
    marqueeBonus: 0.85,
    uncappedBonus: 1.25,
    specialistBonus: 1.0,
  },
  SPECIALIST: {
    type: 'SPECIALIST',
    valueMultiplier: 0.98,
    marqueeBonus: 1.0,
    uncappedBonus: 1.0,
    specialistRole: 'ALL_ROUNDER',
    specialistBonus: 1.25,
  },
};

export const DEFAULT_FRANCHISE_PERSONALITIES: Record<string, AgentPersonalityType> = {
  CSK: 'CONSERVATIVE',
  MI: 'AGGRESSIVE',
  RCB: 'AGGRESSIVE',
  KKR: 'SPECIALIST',
  SRH: 'AGGRESSIVE',
  RR: 'VALUE_HUNTER',
  DC: 'BALANCED',
  PBKS: 'AGGRESSIVE',
  GT: 'BALANCED',
  LSG: 'VALUE_HUNTER',
};

const TARGET_ROLE_COUNTS: Record<Role, number> = {
  BATTER: 6,
  BOWLER: 7,
  ALL_ROUNDER: 4,
  WICKET_KEEPER: 2,
};

export interface PlayerRatingInput {
  basePriceLakhs: number;
  role: Role;
  isOverseas: boolean;
  iplAppearances: number;
}

/**
 * Derives a transparent "model rating" (0-100) and base valuation in lakhs
 * from legally ingested stats (no licensed ratings).
 */
export function computeModelRating(input: PlayerRatingInput): {
  modelRating: number;
  baseValueLakhs: number;
} {
  const baseScore = Math.min(45, Math.round(input.basePriceLakhs / 4));
  const expScore = Math.min(35, Math.round(Math.sqrt(Math.max(0, input.iplAppearances)) * 3.5));
  const roleScore = input.role === 'ALL_ROUNDER' || input.role === 'WICKET_KEEPER' ? 15 : 10;
  const modelRating = Math.max(35, Math.min(98, 15 + baseScore + expScore + roleScore));

  // Calibrated price band around base price & model rating
  const multiplier = 1 + (modelRating - 40) / 22;
  const baseValueLakhs = Math.round(input.basePriceLakhs * multiplier);

  return { modelRating, baseValueLakhs };
}

export interface AgentDecision {
  shouldBid: boolean;
  maxBidLakhs: number;
  nextBidLakhs: number;
  reactionDelayMs: number;
  withdrawReason?: WithdrawalReason;
}

export function evaluateAgentLotDecision(params: {
  franchise: EngineFranchiseState;
  lot: EngineLotState;
  state: EngineAuctionState;
  rules: RuleConfig;
  personality: AgentPersonalityParams;
  modelBaseValueLakhs: number;
  rng: () => number;
}): AgentDecision {
  const { franchise, lot, state, rules, personality, modelBaseValueLakhs, rng } = params;
  const reactionDelayMs = Math.round(400 + rng() * 1400);
  const nextBidLakhs = getNextLegalBidLakhs(lot.basePriceLakhs, lot.highBidLakhs, rules);

  // Hard constraint pre-checks (engine also enforces these)
  if (franchise.squadCount >= rules.squadMax.value) {
    return {
      shouldBid: false,
      maxBidLakhs: 0,
      nextBidLakhs,
      reactionDelayMs,
      withdrawReason: 'SQUAD_FULL',
    };
  }
  if (lot.isOverseas && franchise.overseasCount >= rules.overseasMax.value) {
    return {
      shouldBid: false,
      maxBidLakhs: 0,
      nextBidLakhs,
      reactionDelayMs,
      withdrawReason: 'OVERSEAS_FULL',
    };
  }

  const maxLegalBid = getMaxLegalBidLakhs(
    franchise.purseRemainingLakhs,
    franchise.squadCount,
    rules,
  );
  if (nextBidLakhs > maxLegalBid) {
    return {
      shouldBid: false,
      maxBidLakhs: maxLegalBid,
      nextBidLakhs,
      reactionDelayMs,
      withdrawReason: 'PURSE_RESERVE',
    };
  }

  // Role need (0.6 to 1.5)
  const ownedLots = Object.values(state.lots).filter((l) =>
    franchise.playerSeasonIds.includes(l.playerSeasonId),
  );
  const currentRoleCount = ownedLots.filter((l) => l.role === lot.role).length;
  const targetForRole = TARGET_ROLE_COUNTS[lot.role];
  const roleNeed =
    currentRoleCount >= targetForRole
      ? 0.6
      : Math.min(1.5, 0.9 + (targetForRole - currentRoleCount) * 0.15);

  if (currentRoleCount >= targetForRole + 2) {
    return {
      shouldBid: false,
      maxBidLakhs: 0,
      nextBidLakhs,
      reactionDelayMs,
      withdrawReason: 'ROLE_FILLED',
    };
  }

  // Scarcity: fewer remaining PENDING players of same role increases urgency
  const remainingSameRole = Object.values(state.lots).filter(
    (l) => l.status === 'PENDING' && l.role === lot.role,
  ).length;
  const scarcity = remainingSameRole <= 5 ? 1.25 : remainingSameRole <= 15 ? 1.1 : 1.0;

  // Personality multiplier + seeded noise (0.9 - 1.1)
  let pMult = personality.valueMultiplier;
  if (lot.basePriceLakhs >= 200) pMult *= personality.marqueeBonus;
  if (lot.basePriceLakhs <= 40) pMult *= personality.uncappedBonus;
  if (personality.specialistRole && personality.specialistRole === lot.role) {
    pMult *= personality.specialistBonus;
  }
  const noise = 0.9 + rng() * 0.2;

  // Budget penalty when remaining purse per remaining required slot is tight
  const slotsLeftToMin = Math.max(1, rules.squadMin.value - franchise.squadCount);
  const avgPursePerSlot = franchise.purseRemainingLakhs / slotsLeftToMin;
  const budgetPenalty = avgPursePerSlot < 150 ? Math.round((150 - avgPursePerSlot) * 0.6) : 0;

  const rawMaxBid = Math.round(modelBaseValueLakhs * roleNeed * scarcity * pMult * noise - budgetPenalty);
  const cappedMaxBid = Math.min(maxLegalBid, Math.max(lot.basePriceLakhs, rawMaxBid));

  if (nextBidLakhs > cappedMaxBid) {
    return {
      shouldBid: false,
      maxBidLakhs: cappedMaxBid,
      nextBidLakhs,
      reactionDelayMs,
      withdrawReason: 'OVER_VALUE',
    };
  }

  return {
    shouldBid: true,
    maxBidLakhs: cappedMaxBid,
    nextBidLakhs,
    reactionDelayMs,
  };
}
