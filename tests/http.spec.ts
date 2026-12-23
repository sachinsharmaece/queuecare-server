import express from 'express';
import { MemoryStore } from 'express-rate-limit';
import request from 'supertest';
import { describe, expect, expectTypeOf, it } from 'vitest';
import { z } from 'zod';
import { createApp, type AppDependencies } from '../src/platform/http/app.js';
import { errorHandler, notFound } from '../src/platform/http/error-handler.js';
import { handler } from '../src/platform/http/handler.js';
import { validate, type ValidatedRequest } from '../src/platform/http/validate.js';

function appWith(overrides: Partial<AppDependencies> = {}) {
  return createApp({
    rateLimitStore: new MemoryStore(),
    checkMongo: async () => true,
    checkRedis: async () => true,
    ...overrides,
  });
}

// A throwaway router exercising the plumbing the way an M02 module will.
function plumbingApp() {
  const app = express();
  app.use(express.json());

  const echoSchemas = {
    params: z.object({ slot: z.coerce.number().int() }),
    query: z.object({ walkIn: z.enum(['true', 'false']).default('false') }),
    body: z.object({ name: z.string().min(1) }),
  };
  app.post(
    '/echo/:slot',
    validate(echoSchemas),
    handler(async (req: ValidatedRequest<typeof echoSchemas>) => {
      // Checked by npm run typecheck: handlers see parsed types, not Express strings.
      expectTypeOf(req.params.slot).toEqualTypeOf<number>();
      expectTypeOf(req.query.walkIn).toEqualTypeOf<'true' | 'false'>();
      expectTypeOf(req.body.name).toEqualTypeOf<string>();
      return {
        slot: req.params.slot,
        walkIn: req.query.walkIn,
        name: req.body.name,
      };
    }),
  );
  app.get(
    '/explode',
    handler(async () => {
      throw new Error('connection string mongodb://secret@host leaked');
    }),
  );
  app.use(notFound);
  app.use(errorHandler);
  return app;
}

describe('validate + handler', () => {
  it('passes parsed, coerced values to the handler and sends its return value', async () => {
    const response = await request(plumbingApp()).post('/echo/3').send({ name: 'Asha' });
    expect(response.status).toBe(200);
    expect(response.body).toEqual({ slot: 3, walkIn: 'false', name: 'Asha' });
  });

  it('reports every failing location in one validation envelope', async () => {
    const response = await request(plumbingApp()).post('/echo/abc?walkIn=maybe').send({ name: '' });
    expect(response.status).toBe(400);
    expect(response.body.error.code).toBe('validation_failed');
    const locations = response.body.error.details.issues.map(
      (issue: { location: string }) => issue.location,
    );
    expect(locations).toEqual(['params', 'query', 'body']);
  });
});

describe('error envelope', () => {
  it('maps malformed JSON to malformed_request', async () => {
    const response = await request(plumbingApp())
      .post('/echo/1')
      .set('content-type', 'application/json')
      .send('{"name":');
    expect(response.status).toBe(400);
    expect(response.body).toEqual({
      error: {
        code: 'malformed_request',
        message: 'Request body is not valid JSON',
        details: null,
      },
    });
  });

  it('hides the message of unexpected errors', async () => {
    const response = await request(plumbingApp()).get('/explode');
    expect(response.status).toBe(500);
    expect(response.body).toEqual({
      error: { code: 'internal_error', message: 'Internal server error', details: null },
    });
  });

  it('answers unknown routes with route_not_found', async () => {
    const response = await request(appWith()).get('/nope');
    expect(response.status).toBe(404);
    expect(response.body.error.code).toBe('route_not_found');
  });
});

describe('system routes', () => {
  it('reports both dependencies connected', async () => {
    const response = await request(appWith()).get('/healthz');
    expect(response.status).toBe(200);
    expect(response.body).toEqual({ status: 'ok', mongo: 'connected', redis: 'connected' });
  });

  it('returns 503 naming the dependency that is down', async () => {
    const response = await request(appWith({ checkRedis: async () => false })).get('/healthz');
    expect(response.status).toBe(503);
    expect(response.body).toEqual({
      status: 'degraded',
      mongo: 'connected',
      redis: 'disconnected',
    });
  });

  it('returns the contracts hash', async () => {
    const response = await request(appWith()).get('/version');
    expect(response.body.contractsHash).toMatch(/^[0-9a-f]{16}$/);
  });

  it('echoes a request id on every response', async () => {
    const response = await request(appWith()).get('/version').set('x-request-id', 'req-12345678');
    expect(response.headers['x-request-id']).toBe('req-12345678');
  });
});

describe('rate limiter', () => {
  it('answers with the error envelope once the limit is exceeded', async () => {
    const app = appWith();
    for (let i = 0; i < 300; i++) await request(app).get('/nope');
    const response = await request(app).get('/nope');
    expect(response.status).toBe(429);
    expect(response.body.error.code).toBe('rate_limited');
  });
});
