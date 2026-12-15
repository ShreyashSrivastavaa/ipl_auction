import { describe, expect, it } from 'vitest';
import { RuleConfigSchema } from './rules.js';

describe('RuleConfigSchema', () => {
  const validConfig = {
    auctionType: { value: 'MINI', sourceUrl: 'https://www.iplt20.com/auction/rules' },
    purseStartLakhs: { value: 12000, sourceUrl: 'https://www.iplt20.com/auction/rules' },
    squadMin: { value: 18, sourceUrl: 'https://www.iplt20.com/auction/rules' },
    squadMax: { value: 25, sourceUrl: 'https://www.iplt20.com/auction/rules' },
    overseasMax: { value: 8, sourceUrl: 'https://www.iplt20.com/auction/rules' },
    minimumBasePriceLakhs: { value: 30, sourceUrl: 'https://www.iplt20.com/auction/rules' },
    incrementSlabs: {
      slabs: [
        { upToLakhs: 100, incrementLakhs: 5 },
        { upToLakhs: 200, incrementLakhs: 10 },
        { upToLakhs: 500, incrementLakhs: 20 },
        { upToLakhs: null, incrementLakhs: 25 },
      ],
      sourceUrl: 'https://www.iplt20.com/auction/rules',
    },
    setOrder: {
      sets: [{ name: 'Marquee 1', round: 1, type: 'MARQUEE' }],
      sourceUrl: 'https://www.iplt20.com/auction/rules',
    },
    acceleratedRound: {
      enabled: true,
      startAfterSetOrder: 1,
      maxNominationsPerFranchise: 5,
      sourceUrl: 'https://www.iplt20.com/auction/rules',
    },
    unsoldRound: {
      enabled: true,
      basePriceDiscountFactor: 1,
      sourceUrl: 'https://www.iplt20.com/auction/rules',
    },
    retentionRules: {
      enabled: true,
      maxRetentions: 6,
      maxCapped: 5,
      maxUncapped: 2,
      topRetentionSlabLakhs: 1800,
      slabsLakhs: [1800, 1400, 1100, 1800, 1400, 400],
      rtmEnabled: true,
      maxRtm: 6,
      sourceUrl: 'https://www.iplt20.com/auction/rules',
    },
    overseasFeeCap: {
      enabled: true,
      topRetentionSlabLakhs: 1800,
      previousMegaAuctionHighestLakhs: 2700,
      sourceUrl: 'https://www.iplt20.com/auction/rules',
    },
    timers: {
      bidClockSeconds: 10,
      resetOnBidSeconds: 5,
      disconnectGraceSeconds: 30,
      sourceUrl: 'https://www.iplt20.com/auction/rules',
    },
  };

  it('accepts a valid season rule config', () => {
    const parsed = RuleConfigSchema.safeParse(validConfig);
    expect(parsed.success).toBe(true);
  });

  it('rejects squadMin > squadMax', () => {
    const invalid = {
      ...validConfig,
      squadMin: { value: 26, sourceUrl: 'https://www.iplt20.com/auction/rules' },
    };
    const parsed = RuleConfigSchema.safeParse(invalid);
    expect(parsed.success).toBe(false);
  });
});
