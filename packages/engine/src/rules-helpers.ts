import type { IncrementSlab, RuleConfig } from '@ipl/shared';

/**
 * Returns the legal bid increment (in integer lakhs) for the current price.
 */
export function getIncrementForPrice(
  currentPriceLakhs: number,
  slabs: IncrementSlab[],
): number {
  for (const slab of slabs) {
    if (slab.upToLakhs === null || currentPriceLakhs < slab.upToLakhs) {
      return slab.incrementLakhs;
    }
  }
  const lastSlab = slabs[slabs.length - 1];
  if (!lastSlab) {
    throw new Error('Increment slabs cannot be empty');
  }
  return lastSlab.incrementLakhs;
}

/**
 * Returns the next legal bid amount in integer lakhs.
 * If there is no current high bid, the opening legal bid is the lot base price.
 */
export function getNextLegalBidLakhs(
  basePriceLakhs: number,
  currentHighBidLakhs: number | null,
  rules: RuleConfig,
): number {
  if (currentHighBidLakhs === null) {
    return basePriceLakhs;
  }
  const increment = getIncrementForPrice(
    currentHighBidLakhs,
    rules.incrementSlabs.slabs,
  );
  return currentHighBidLakhs + increment;
}

/**
 * Computes the maximum bid a franchise can legally place while reserving
 * enough purse to fill its remaining minimum squad slots at minimum base price.
 */
export function getMaxLegalBidLakhs(
  purseRemainingLakhs: number,
  currentSquadCount: number,
  rules: RuleConfig,
): number {
  const squadAfterPurchase = currentSquadCount + 1;
  const remainingToMin = Math.max(0, rules.squadMin.value - squadAfterPurchase);
  const reserveLakhs = remainingToMin * rules.minimumBasePriceLakhs.value;
  return Math.max(0, purseRemainingLakhs - reserveLakhs);
}

/**
 * Computes purse charge (full bid) and player salary (capped for overseas
 * players in mini auctions when overseasFeeCap is enabled).
 */
export function computeSaleFinancials(
  bidLakhs: number,
  isOverseas: boolean,
  rules: RuleConfig,
): { priceLakhs: number; salaryLakhs: number } {
  const priceLakhs = bidLakhs;
  if (!rules.overseasFeeCap.enabled || !isOverseas) {
    return { priceLakhs, salaryLakhs: priceLakhs };
  }
  const cap = Math.min(
    rules.overseasFeeCap.topRetentionSlabLakhs,
    rules.overseasFeeCap.previousMegaAuctionHighestLakhs ??
      rules.overseasFeeCap.topRetentionSlabLakhs,
  );
  return {
    priceLakhs,
    salaryLakhs: Math.min(priceLakhs, cap),
  };
}
