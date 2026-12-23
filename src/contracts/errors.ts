import { z } from 'zod';

// Clients branch on these, so a code is never renamed once shipped — add a new one instead.
export const ERROR_CODES = [
  'validation_failed',
  'malformed_request',
  'payload_too_large',
  'bad_request',
  'route_not_found',
  'rate_limited',
  'internal_error',
] as const;

export const errorCodeSchema = z.enum(ERROR_CODES);
export type ErrorCode = z.infer<typeof errorCodeSchema>;

// `message` is for developers and logs; it is never shown raw to a patient.
export const errorEnvelopeSchema = z.object({
  error: z.object({
    code: errorCodeSchema,
    message: z.string(),
    details: z.unknown(),
  }),
});
export type ErrorEnvelope = z.infer<typeof errorEnvelopeSchema>;
