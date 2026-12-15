import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { prisma } from '@ipl/db';
import { createErrorEnvelope } from '@ipl/shared';
import {
  clearSessionCookie,
  createSession,
  hashPassword,
  hashToken,
  SESSION_COOKIE_NAME,
  setSessionCookie,
  verifyPassword,
} from '../auth.js';

export async function authRoutes(app: FastifyInstance): Promise<void> {
  app.post('/api/v1/auth/register', async (req, reply) => {
    const body = z
      .object({
        email: z.string().email(),
        name: z.string().min(2).max(60),
        password: z.string().min(8).max(128),
      })
      .safeParse(req.body);

    if (!body.success) {
      return reply
        .status(400)
        .send(createErrorEnvelope('VALIDATION_ERROR', 'Invalid registration payload', body.error.flatten()));
    }

    const existing = await prisma.user.findUnique({ where: { email: body.data.email } });
    if (existing) {
      return reply
        .status(409)
        .send(createErrorEnvelope('VALIDATION_ERROR', 'Email already registered'));
    }

    const passwordHash = await hashPassword(body.data.password);
    const user = await prisma.user.create({
      data: {
        email: body.data.email,
        name: body.data.name,
        passwordHash,
        role: 'USER',
      },
    });

    const session = await createSession(user.id);
    setSessionCookie(reply, session.token, session.expiresAt);

    return reply.status(201).send({
      user: {
        id: user.id,
        email: user.email,
        name: user.name,
        role: user.role,
      },
    });
  });

  app.post('/api/v1/auth/login', async (req, reply) => {
    const body = z
      .object({
        email: z.string().email(),
        password: z.string().min(1),
      })
      .safeParse(req.body);

    if (!body.success) {
      return reply
        .status(400)
        .send(createErrorEnvelope('VALIDATION_ERROR', 'Invalid login payload'));
    }

    const user = await prisma.user.findUnique({ where: { email: body.data.email } });
    if (!user || !user.passwordHash) {
      return reply.status(401).send(createErrorEnvelope('UNAUTHORIZED', 'Invalid credentials'));
    }

    const valid = await verifyPassword(user.passwordHash, body.data.password);
    if (!valid) {
      return reply.status(401).send(createErrorEnvelope('UNAUTHORIZED', 'Invalid credentials'));
    }

    const session = await createSession(user.id);
    setSessionCookie(reply, session.token, session.expiresAt);

    return {
      user: {
        id: user.id,
        email: user.email,
        name: user.name,
        role: user.role,
      },
    };
  });

  app.post('/api/v1/auth/logout', async (req, reply) => {
    const token = req.cookies?.[SESSION_COOKIE_NAME];
    if (token) {
      await prisma.session.deleteMany({ where: { tokenHash: hashToken(token) } });
    }
    clearSessionCookie(reply);
    return { ok: true };
  });

  app.get('/api/v1/auth/me', async (req) => {
    return { user: req.authUser };
  });
}
