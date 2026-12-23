import type { RequestHandler } from 'express';
import type { Redis } from 'ioredis';
import { rateLimit, type Store } from 'express-rate-limit';
import { RedisStore, type RedisReply } from 'rate-limit-redis';
import { AppError } from '../errors/app-error.js';

// Counters live in Redis so the limit holds across every API process; an in-memory
// store would give each process its own allowance.
export function createRedisRateLimitStore(redis: Redis): Store {
  return new RedisStore({
    prefix: 'ratelimit:',
    sendCommand: (command: string, ...args: string[]) =>
      redis.call(command, ...args) as Promise<RedisReply>,
  });
}

// A clinic's front desk and doctor share one NAT address, so the limit is per IP but
// generous; it exists to stop runaway clients, not to meter normal use.
export function rateLimiter(store: Store): RequestHandler {
  return rateLimit({
    windowMs: 60_000,
    limit: 300,
    standardHeaders: 'draft-8',
    legacyHeaders: false,
    store,
    handler: (_req, _res, next) => {
      next(new AppError(429, 'rate_limited', 'Too many requests'));
    },
  });
}
