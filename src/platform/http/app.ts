import express from 'express';
import type { Store } from 'express-rate-limit';
import helmet from 'helmet';
import { errorHandler, notFound } from './error-handler.js';
import { rateLimiter } from './rate-limit.js';
import { requestId } from './request-id.js';
import { requestLogging } from './request-logging.js';
import { systemRoutes, type HealthChecks } from './system-routes.js';

export type AppDependencies = HealthChecks & {
  rateLimitStore: Store;
};

export function createApp(dependencies: AppDependencies): express.Express {
  const app = express();

  // Exactly one proxy (Caddy) sits in front in every deployed environment; trusting more
  // would let a client choose its own req.ip and escape the rate limiter.
  app.set('trust proxy', 1);

  app.use(requestId);
  app.use(requestLogging);
  app.use(helmet());

  // Health and version sit before the rate limiter: orchestrator probes and client boot
  // checks must never be throttled.
  app.use(systemRoutes(dependencies));

  app.use(rateLimiter(dependencies.rateLimitStore));
  app.use(express.json({ limit: '100kb' }));

  // Module routers mount here, under /api/v1, from M02.

  app.use(notFound);
  app.use(errorHandler);

  return app;
}
