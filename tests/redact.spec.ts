import { describe, expect, it } from 'vitest';
import { REDACTED, redactPii, redactUrl } from '../src/platform/logging/redact.js';

describe('redactPii', () => {
  it('redacts phone and email keys at any depth and in any casing', () => {
    const logged = {
      patient: { name: 'Asha', phone: '+919812345678', guardianPhone: '+919800000000' },
      staff: [{ ownerEmail: 'dr@example.in', role: 'OWNER' }],
      PHONE: '9812345678',
    };
    expect(redactPii(logged)).toEqual({
      patient: { name: 'Asha', phone: REDACTED, guardianPhone: REDACTED },
      staff: [{ ownerEmail: REDACTED, role: 'OWNER' }],
      PHONE: REDACTED,
    });
  });

  it('does not mutate the object being logged', () => {
    const patient = { phone: '+919812345678' };
    redactPii({ patient });
    expect(patient.phone).toBe('+919812345678');
  });

  it('leaves non-plain objects for their own serialisers', () => {
    const error = new Error('boom');
    expect(redactPii({ err: error })).toEqual({ err: error });
  });
});

describe('redactUrl', () => {
  it('redacts phone and email query parameters', () => {
    expect(redactUrl('/api/v1/patients?phone=9812345678&limit=20')).toBe(
      `/api/v1/patients?phone=${encodeURIComponent(REDACTED)}&limit=20`,
    );
  });

  it('leaves URLs without a query alone', () => {
    expect(redactUrl('/healthz')).toBe('/healthz');
  });
});
