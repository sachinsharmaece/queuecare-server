import { z } from 'zod';

const dependencyStatusSchema = z.enum(['connected', 'disconnected']);

export const healthResponseSchema = z.object({
  status: z.enum(['ok', 'degraded']),
  mongo: dependencyStatusSchema,
  redis: dependencyStatusSchema,
});
export type HealthResponse = z.infer<typeof healthResponseSchema>;

export const versionResponseSchema = z.object({
  contractsHash: z.string(),
});
export type VersionResponse = z.infer<typeof versionResponseSchema>;
