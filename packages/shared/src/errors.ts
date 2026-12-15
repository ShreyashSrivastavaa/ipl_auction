import { z } from 'zod';

export const ErrorCodeSchema = z.enum([
  'LOT_NOT_OPEN',
  'FRANCHISE_WITHDRAWN',
  'ALREADY_HIGHEST_BIDDER',
  'INVALID_INCREMENT',
  'SQUAD_FULL',
  'OVERSEAS_LIMIT_REACHED',
  'INSUFFICIENT_PURSE',
  'STALE_SEQUENCE',
  'INVALID_STATE_TRANSITION',
  'PLAYER_ALREADY_SOLD',
  'DUPLICATE_IDEMPOTENCY_KEY',
  'VALIDATION_ERROR',
  'UNAUTHORIZED',
  'FORBIDDEN',
  'NOT_FOUND',
  'RATE_LIMITED',
  'INTERNAL_ERROR',
]);

export type ErrorCode = z.infer<typeof ErrorCodeSchema>;

export const ErrorEnvelopeSchema = z.object({
  error: z.object({
    code: ErrorCodeSchema,
    message: z.string(),
    details: z.record(z.unknown()).default({}),
  }),
});

export type ErrorEnvelope = z.infer<typeof ErrorEnvelopeSchema>;

export function createErrorEnvelope(
  code: ErrorCode,
  message: string,
  details: Record<string, unknown> = {},
): ErrorEnvelope {
  return {
    error: {
      code,
      message,
      details,
    },
  };
}
