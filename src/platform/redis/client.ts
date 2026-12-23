import { Redis, type RedisOptions } from 'ioredis';
import { logger } from '../logging/logger.js';

export async function connectRedis(url: string, options: RedisOptions = {}): Promise<Redis> {
  // lazyConnect lets boot await the first connection and fail if Redis is absent,
  // instead of queueing commands against a server that may never appear.
  const redis = new Redis(url, { ...options, lazyConnect: true });
  // Without a listener ioredis prints reconnect errors itself, bypassing the logger.
  redis.on('error', (error) => logger.warn({ err: error }, 'redis connection error'));
  await redis.connect();
  return redis;
}
