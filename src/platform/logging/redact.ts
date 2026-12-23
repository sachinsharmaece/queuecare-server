// Phone numbers and emails are the PII this product handles most, and they turn up in
// log objects under many names (phone, phoneNumber, guardianPhone, email, ownerEmail).
// Matching by key at the serialiser means a call site cannot forget to redact.
const PII_KEY = /phone|email/i;
export const REDACTED = '[REDACTED]';

function isPlainObject(value: unknown): value is Record<string, unknown> {
  if (value === null || typeof value !== 'object') return false;
  const prototype: unknown = Object.getPrototypeOf(value);
  return prototype === Object.prototype || prototype === null;
}

// Copies rather than mutates: the object being logged may be live application state.
// Only plain objects and arrays are walked; Errors, Dates and ObjectIds pass through
// to their own serialisers.
export function redactPii(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(redactPii);
  if (!isPlainObject(value)) return value;

  const copy: Record<string, unknown> = {};
  for (const [key, inner] of Object.entries(value)) {
    copy[key] = PII_KEY.test(key) ? REDACTED : redactPii(inner);
  }
  return copy;
}

// Phone search is a query parameter (GET /patients?phone=...), so request URLs carry PII too.
export function redactUrl(url: string): string {
  const queryStart = url.indexOf('?');
  if (queryStart === -1) return url;

  const params = new URLSearchParams(url.slice(queryStart + 1));
  for (const key of [...params.keys()]) {
    if (PII_KEY.test(key)) params.set(key, REDACTED);
  }
  return `${url.slice(0, queryStart)}?${params.toString()}`;
}
