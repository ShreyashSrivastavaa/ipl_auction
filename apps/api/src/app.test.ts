import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { FastifyInstance } from 'fastify';
import { buildApp } from './app.js';

describe('API App', () => {
  let app: FastifyInstance;

  beforeAll(async () => {
    app = await buildApp();
  });

  afterAll(async () => {
    await app.close();
  });

  it('returns /health with feature flags and realtime metrics', async () => {
    const res = await app.inject({ method: 'GET', url: '/health' });
    expect(res.statusCode).toBe(200);
    const body = res.json();
    expect(body.ok).toBe(true);
    expect(body.realtime).toBeDefined();
    expect(body.features).toBeDefined();
  });

  it('enforces RBAC on admin routes with standard error envelope', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/api/v1/admin/auctions/auc-1/bids',
      payload: {},
    });
    expect(res.statusCode).toBe(401);
    const body = res.json();
    expect(body.error.code).toBe('UNAUTHORIZED');
  });
});
