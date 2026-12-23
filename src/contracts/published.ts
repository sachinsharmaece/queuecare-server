import { createHash } from 'node:crypto';
import { z } from 'zod';
import {
  APPOINTMENT_STATUS_TRANSITIONS,
  TERMINAL_APPOINTMENT_STATUSES,
  appointmentStatusSchema,
} from './appointment-status.js';
import { errorCodeSchema, errorEnvelopeSchema } from './errors.js';
import { permissionSchema, roleSchema } from './permissions.js';
import { healthResponseSchema, versionResponseSchema } from './system.js';

// Everything the four client repos see. A schema not listed here does not reach
// contracts.d.ts and does not affect the hash, so adding to this list is the act of
// publishing it.
const publishedSchemas = {
  Role: roleSchema,
  Permission: permissionSchema,
  AppointmentStatus: appointmentStatusSchema,
  ErrorCode: errorCodeSchema,
  ErrorEnvelope: errorEnvelopeSchema,
  HealthResponse: healthResponseSchema,
  VersionResponse: versionResponseSchema,
};

// Data tables are published as literal types alongside the schemas.
const publishedTables = {
  AppointmentStatusTransitions: APPOINTMENT_STATUS_TRANSITIONS,
  TerminalAppointmentStatuses: TERMINAL_APPOINTMENT_STATUSES,
};

export type ContractsDocument = {
  schemas: Record<string, Record<string, unknown>>;
  tables: typeof publishedTables;
};

export function buildContractsDocument(): ContractsDocument {
  const registry = z.registry<{ id: string }>();
  for (const [id, schema] of Object.entries(publishedSchemas)) {
    registry.add(schema, { id });
  }
  const { schemas } = z.toJSONSchema(registry, { uri: (id) => `#/$defs/${id}` });
  return { schemas, tables: publishedTables };
}

// Hashes the schema document rather than the generated .d.ts, so a formatting change in
// the generator does not tell every client its contracts drifted.
export function computeContractsHash(document: ContractsDocument): string {
  return createHash('sha256').update(JSON.stringify(document)).digest('hex').slice(0, 16);
}

export const contractsHash = computeContractsHash(buildContractsDocument());
