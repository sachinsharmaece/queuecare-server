import type { Collection } from 'mongodb';

// The only module that hands out MongoDB collection handles. ESLint forbids importing it
// anywhere but src/repositories/ (CLAUDE.md R01), so every query passes through a
// repository whose base class injects tenantId.
//
// Entries arrive with their repositories from M02, in this shape:
//   appointments: () => db().collection<AppointmentDoc>('appointments'),
export const collections = {} satisfies Record<string, () => Collection>;
