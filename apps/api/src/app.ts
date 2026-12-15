import Fastify, { type FastifyInstance } from 'fastify';
import cookie from '@fastify/cookie';
import cors from '@fastify/cors';
import rateLimit from '@fastify/rate-limit';
import { ZodError } from 'zod';
import { createErrorEnvelope } from '@ipl/shared';
import { env } from './config.js';
import { csrfOriginCheck, resolveAuthUser } from './auth.js';
import { publicRoutes } from './routes/public.js';
import { authRoutes } from './routes/auth.js';
import { adminRoutes } from './routes/admin.js';
import { simRoutes } from './routes/sim.js';
import { realtimeHub } from './realtime.js';

export async function buildApp(): Promise<FastifyInstance> {
  const app = Fastify({
    logger: {
      level: env.LOG_LEVEL,
    },
  });

  await app.register(cookie, {
    secret: env.SESSION_SECRET,
  });

  await app.register(cors, {
    origin: env.CORS_ORIGIN,
    credentials: true,
  });

  await app.register(rateLimit, {
    max: 120,
    timeWindow: '1 minute',
  });

  app.addHook('onRequest', async (req) => {
    req.authUser = await resolveAuthUser(req);
  });

  app.addHook('onRequest', csrfOriginCheck);

  app.get('/health', async () => {
    return {
      ok: true,
      uptimeSeconds: Math.round(process.uptime()),
      features: {
        simulator: env.FEATURE_SIMULATOR,
        multiplayer: env.FEATURE_MULTIPLAYER,
        liveFeedKillSwitch: env.LIVE_FEED_KILL_SWITCH,
      },
      realtime: realtimeHub.getMetrics(),
    };
  });

  await app.register(publicRoutes);
  await app.register(authRoutes);
  await app.register(adminRoutes);
  await app.register(simRoutes);

  app.setErrorHandler((err, _req, reply) => {
    if (err instanceof ZodError) {
      return reply
        .status(400)
        .send(createErrorEnvelope('VALIDATION_ERROR', 'Validation failed', err.flatten()));
    }
    const maybeEnvelope = (err as { envelope?: unknown; statusCode?: number }).envelope;
    if (maybeEnvelope) {
      return reply
        .status((err as { statusCode?: number }).statusCode ?? 400)
        .send(maybeEnvelope);
    }
    app.log.error(err);
    return reply
      .status(500)
      .send(createErrorEnvelope('INTERNAL_ERROR', 'An unexpected error occurred'));
  });

  return app;
}
