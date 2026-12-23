import type { Worker } from 'bullmq';
import { config } from './platform/config/config.js';
import { closeMongo, connectMongo } from './platform/db/lifecycle.js';
import { logger } from './platform/logging/logger.js';
import { connectQueueRedis } from './platform/queue/connection.js';

// Consumers are added here as modules gain jobs; notifications come first, in M04.
// Every job re-reads current state from Mongo and aborts on a terminal status (R04),
// which is why the worker connects to Mongo before it has anything to consume.
const workers: Worker[] = [];

async function start(): Promise<void> {
  await connectMongo(config.MONGO_URL);
  const queueRedis = await connectQueueRedis();
  logger.info({ consumers: workers.length }, 'worker started');

  async function shutdown(signal: NodeJS.Signals): Promise<void> {
    logger.info({ signal }, 'worker shutting down');
    // close() lets in-flight jobs finish rather than abandoning them mid-send.
    await Promise.all(workers.map((worker) => worker.close()));
    await closeMongo();
    await queueRedis.quit();
    process.exit(0);
  }
  process.once('SIGTERM', shutdown);
  process.once('SIGINT', shutdown);
}

try {
  await start();
} catch (error) {
  logger.fatal({ err: error }, 'worker failed to start');
  process.exit(1);
}
