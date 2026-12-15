import 'dotenv/config';
import { z } from 'zod';

const EnvSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  API_PORT: z.coerce.number().int().positive().default(4000),
  API_HOST: z.string().default('0.0.0.0'),
  CORS_ORIGIN: z.string().default('http://localhost:3000'),
  DATABASE_URL: z.string().default('postgresql://postgres:postgres@localhost:5432/ipl_auction?schema=public'),
  REDIS_URL: z.string().optional().default(''),
  SESSION_SECRET: z.string().default('dev-session-secret-change-in-production-32bytes'),
  COOKIE_SECURE: z
    .string()
    .optional()
    .transform((v) => v === 'true'),
  FEATURE_SIMULATOR: z
    .string()
    .optional()
    .transform((v) => v === 'true'),
  FEATURE_MULTIPLAYER: z
    .string()
    .optional()
    .transform((v) => v === 'true'),
  LIVE_FEED_KILL_SWITCH: z
    .string()
    .optional()
    .transform((v) => v === 'true'),
  LOG_LEVEL: z.string().default('info'),
});

export const env = EnvSchema.parse(process.env);
