import { config } from './platform/config/config.js';
import { closeMongo, connectMongo, pingMongo } from './platform/db/lifecycle.js';
import { createApp } from './platform/http/app.js';
import { isReachable } from './platform/http/health.js';
import { createRedisRateLimitStore } from './platform/http/rate-limit.js';
import { logger } from './platform/logging/logger.js';
import { connectRedis } from './platform/redis/client.js';

async function start(): Promise<void> {
  await connectMongo(config.MONGO_URL);
  const redis = await connectRedis(config.REDIS_URL);

  const app = createApp({
    rateLimitStore: createRedisRateLimitStore(redis),
    checkMongo: () => isReachable(pingMongo),
    checkRedis: () => isReachable(() => redis.ping()),
  });

  const server = app.listen(config.PORT, (error) => {
    // The listen callback runs outside start(), so a thrown error would bypass the
    // fatal log below and crash with a bare stack trace.
    if (error) {
      logger.fatal({ err: error, port: config.PORT }, 'api failed to listen');
      process.exit(1);
    }
    logger.info({ port: config.PORT }, 'api listening');
  });

  async function shutdown(signal: NodeJS.Signals): Promise<void> {
    logger.info({ signal }, 'api shutting down');
    await new Promise((resolve) => server.close(resolve));
    await closeMongo();
    await redis.quit();
    process.exit(0);
  }
  process.once('SIGTERM', shutdown);
  process.once('SIGINT', shutdown);
}

try {
  await start();
} catch (error) {
  logger.fatal({ err: error }, 'api failed to start');
  process.exit(1);
}
