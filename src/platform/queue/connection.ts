import type { Redis } from 'ioredis';
import { config } from '../config/config.js';
import { connectRedis } from '../redis/client.js';

// BullMQ workers block on Redis and require maxRetriesPerRequest: null; a connection
// shared with request handling would make ordinary commands wait forever during an outage.
export async function connectQueueRedis(): Promise<Redis> {
  return connectRedis(config.REDIS_URL, { maxRetriesPerRequest: null });
}
