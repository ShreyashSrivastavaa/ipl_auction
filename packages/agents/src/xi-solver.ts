import type { Role } from '@ipl/shared';

export interface SquadPlayerForXI {
  playerSeasonId: number;
  name: string;
  role: Role;
  isOverseas: boolean;
  priceLakhs: number;
  modelRating: number;
}

export interface BestXIResult {
  xi: SquadPlayerForXI[];
  balanceScore: number;
  formula: string;
  breakdown: {
    battingDepth: number;
    bowlingOptions: number;
    allRounderCover: number;
    keeperCount: number;
    overseasCount: number;
  };
  strengths: string[];
  weaknesses: string[];
}

/**
 * Selects the Best XI by constraint solving:
 * - At most 11 players
 * - At least 1 Wicket-Keeper
 * - At least 5 bowling options (BOWLER + ALL_ROUNDER)
 * - At most 4 overseas players
 * Computes a 0-100 Balance Score with a published formula.
 */
export function solveBestXI(squad: SquadPlayerForXI[]): BestXIResult {
  const sorted = [...squad].sort((a, b) => b.modelRating - a.modelRating);
  const xi: SquadPlayerForXI[] = [];
  const used = new Set<number>();
  let overseas = 0;

  const canAdd = (p: SquadPlayerForXI) =>
    !used.has(p.playerSeasonId) && xi.length < 11 && (!p.isOverseas || overseas < 4);

  const add = (p: SquadPlayerForXI) => {
    used.add(p.playerSeasonId);
    xi.push(p);
    if (p.isOverseas) overseas += 1;
  };

  // 1. Ensure at least 1 Wicket-Keeper
  const keeper = sorted.find((p) => p.role === 'WICKET_KEEPER' && canAdd(p));
  if (keeper) add(keeper);

  // 2. Ensure up to 5 bowling options (BOWLER or ALL_ROUNDER)
  for (const p of sorted) {
    const bowlingCount = xi.filter((x) => x.role === 'BOWLER' || x.role === 'ALL_ROUNDER').length;
    if (bowlingCount >= 5) break;
    if ((p.role === 'BOWLER' || p.role === 'ALL_ROUNDER') && canAdd(p)) {
      add(p);
    }
  }

  // 3. Fill remaining XI slots by highest model rating within overseas <= 4
  for (const p of sorted) {
    if (xi.length >= 11) break;
    if (canAdd(p)) add(p);
  }

  const keepers = xi.filter((p) => p.role === 'WICKET_KEEPER').length;
  const batters = xi.filter((p) => p.role === 'BATTER' || p.role === 'WICKET_KEEPER').length;
  const allRounders = xi.filter((p) => p.role === 'ALL_ROUNDER').length;
  const bowlers = xi.filter((p) => p.role === 'BOWLER' || p.role === 'ALL_ROUNDER').length;

  const battingScore = Math.min(25, Math.round((batters + allRounders) * 3.5));
  const bowlingScore = Math.min(30, bowlers * 6);
  const allRounderScore = Math.min(15, allRounders * 5);
  const keeperScore = keepers >= 1 ? 15 : 0;
  const overseasScore = overseas <= 4 && xi.length === 11 ? 15 : Math.max(0, 15 - (11 - xi.length) * 2);

  const balanceScore = Math.max(
    0,
    Math.min(100, battingScore + bowlingScore + allRounderScore + keeperScore + overseasScore),
  );

  const strengths: string[] = [];
  const weaknesses: string[] = [];
  if (keepers >= 1) strengths.push('Specialist wicket-keeper secured');
  else weaknesses.push('Missing specialist wicket-keeper');
  if (bowlers >= 5) strengths.push(`${bowlers} bowling options in Best XI`);
  else weaknesses.push(`Only ${bowlers} bowling options (target 5+)`);
  if (allRounders >= 2) strengths.push('Strong all-rounder flexibility');
  else weaknesses.push('Thin all-rounder cover');
  if (xi.length < 11) weaknesses.push(`Incomplete XI (${xi.length}/11 players)`);

  return {
    xi,
    balanceScore,
    formula:
      'BalanceScore = min(25, (Batters+AR)*3.5) + min(30, BowlingOptions*6) + min(15, AR*5) + (Keepers>=1 ? 15 : 0) + (XI==11 && OS<=4 ? 15 : fit)',
    breakdown: {
      battingDepth: batters + allRounders,
      bowlingOptions: bowlers,
      allRounderCover: allRounders,
      keeperCount: keepers,
      overseasCount: overseas,
    },
    strengths,
    weaknesses,
  };
}
