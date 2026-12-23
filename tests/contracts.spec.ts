import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import {
  APPOINTMENT_STATUSES,
  APPOINTMENT_STATUS_TRANSITIONS,
  TERMINAL_APPOINTMENT_STATUSES,
} from '../src/contracts/appointment-status.js';
import { contractsHash } from '../src/contracts/published.js';

describe('appointment status transition table', () => {
  it('has an entry for every status', () => {
    expect(Object.keys(APPOINTMENT_STATUS_TRANSITIONS).sort()).toEqual(
      [...APPOINTMENT_STATUSES].sort(),
    );
  });

  it('never transitions a status to itself', () => {
    for (const [from, targets] of Object.entries(APPOINTMENT_STATUS_TRANSITIONS)) {
      expect(targets, from).not.toContain(from);
    }
  });

  it('lets nothing leave completed or cancelled', () => {
    expect(APPOINTMENT_STATUS_TRANSITIONS.completed).toEqual([]);
    expect(APPOINTMENT_STATUS_TRANSITIONS.cancelled).toEqual([]);
  });

  it('treats every status with no way out as terminal', () => {
    const deadEnds = APPOINTMENT_STATUSES.filter(
      (status) => APPOINTMENT_STATUS_TRANSITIONS[status].length === 0,
    );
    for (const status of deadEnds) {
      expect(TERMINAL_APPOINTMENT_STATUSES).toContain(status);
    }
  });
});

describe('generated contracts.d.ts', () => {
  // Fails when a contract changed but `npm run generate:types` was not re-run, which
  // would ship clients a ContractsHash that never matches GET /version.
  it('is up to date with the schemas', () => {
    const generated = readFileSync('generated/contracts.d.ts', 'utf8');
    expect(generated).toContain(`export type ContractsHash = '${contractsHash}';`);
  });
});
