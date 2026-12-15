import { z } from 'zod';

const sourcedField = <T extends z.ZodTypeAny>(schema: T) =>
  z.object({
    value: schema,
    sourceUrl: z.string().url(),
  });

export const IncrementSlabSchema = z.object({
  upToLakhs: z.number().int().positive().nullable(),
  incrementLakhs: z.number().int().positive(),
});

export const AuctionSetConfigSchema = z.object({
  name: z.string().min(1),
  round: z.number().int().positive(),
  type: z.enum(['MARQUEE', 'CAPPED', 'UNCAPPED', 'ACCELERATED', 'UNSOLD']),
});

export const RuleConfigSchema = z
  .object({
    auctionType: sourcedField(z.enum(['MEGA', 'MINI'])),
    purseStartLakhs: sourcedField(z.number().int().positive()),
    squadMin: sourcedField(z.number().int().min(1)),
    squadMax: sourcedField(z.number().int().min(1)),
    overseasMax: sourcedField(z.number().int().min(0)),
    minimumBasePriceLakhs: sourcedField(z.number().int().nonnegative()),
    incrementSlabs: z.object({
      slabs: z.array(IncrementSlabSchema).min(1),
      sourceUrl: z.string().url(),
    }),
    setOrder: z.object({
      sets: z.array(AuctionSetConfigSchema).min(1),
      sourceUrl: z.string().url(),
    }),
    acceleratedRound: z.object({
      enabled: z.boolean(),
      startAfterSetOrder: z.number().int().nonnegative(),
      maxNominationsPerFranchise: z.number().int().positive().nullable(),
      sourceUrl: z.string().url(),
    }),
    unsoldRound: z.object({
      enabled: z.boolean(),
      basePriceDiscountFactor: z.number().positive().max(1),
      sourceUrl: z.string().url(),
    }),
    retentionRules: z.object({
      enabled: z.boolean(),
      maxRetentions: z.number().int().nonnegative(),
      maxCapped: z.number().int().nonnegative(),
      maxUncapped: z.number().int().nonnegative(),
      topRetentionSlabLakhs: z.number().int().nonnegative(),
      slabsLakhs: z.array(z.number().int().nonnegative()),
      rtmEnabled: z.boolean(),
      maxRtm: z.number().int().nonnegative(),
      sourceUrl: z.string().url(),
    }),
    overseasFeeCap: z.object({
      enabled: z.boolean(),
      topRetentionSlabLakhs: z.number().int().positive(),
      previousMegaAuctionHighestLakhs: z.number().int().positive().nullable(),
      sourceUrl: z.string().url(),
    }),
    timers: z.object({
      bidClockSeconds: z.number().int().positive(),
      resetOnBidSeconds: z.number().int().positive(),
      disconnectGraceSeconds: z.number().int().nonnegative(),
      sourceUrl: z.string().url(),
    }),
  })
  .refine((cfg) => cfg.squadMin.value <= cfg.squadMax.value, {
    message: 'squadMin must be less than or equal to squadMax',
    path: ['squadMin'],
  })
  .refine((cfg) => cfg.overseasMax.value <= cfg.squadMax.value, {
    message: 'overseasMax cannot exceed squadMax',
    path: ['overseasMax'],
  });

export type RuleConfig = z.infer<typeof RuleConfigSchema>;
export type IncrementSlab = z.infer<typeof IncrementSlabSchema>;
export type AuctionSetConfig = z.infer<typeof AuctionSetConfigSchema>;
