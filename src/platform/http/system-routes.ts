import { Router } from 'express';
import { contractsHash } from '../../contracts/published.js';
import type { HealthResponse, VersionResponse } from '../../contracts/system.js';
import { handler } from './handler.js';

export type HealthChecks = {
  checkMongo: () => Promise<boolean>;
  checkRedis: () => Promise<boolean>;
};

export function systemRoutes(checks: HealthChecks): Router {
  const router = Router();

  router.get(
    '/healthz',
    handler(async (_req, res): Promise<HealthResponse> => {
      const [mongo, redis] = await Promise.all([checks.checkMongo(), checks.checkRedis()]);
      const healthy = mongo && redis;
      res.status(healthy ? 200 : 503);
      return {
        status: healthy ? 'ok' : 'degraded',
        mongo: mongo ? 'connected' : 'disconnected',
        redis: redis ? 'connected' : 'disconnected',
      };
    }),
  );

  // Clients call this on boot and banner when it differs from their committed
  // contracts.d.ts ContractsHash.
  router.get(
    '/version',
    handler((): VersionResponse => ({ contractsHash })),
  );

  return router;
}
