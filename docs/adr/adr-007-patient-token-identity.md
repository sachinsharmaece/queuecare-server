# ADR-007 — Patient identity is a signed token, not an account

**Status:** Accepted · 2026-08-16

## Context

Patients need to view, confirm, cancel and reschedule their own appointment, and watch the live queue. They visit a clinic perhaps twice a year.

## Decision

Patient-facing pages authenticate via a URL-embedded token: `HMAC-SHA256(appointmentId + patientId + secret)`, 30-day expiry, scoped to a single appointment.

## Alternatives considered

**Patient accounts with registration.** Rejected: asking a patient to register would collapse adoption at exactly the moment the product needs frictionless behaviour. The link arrives in WhatsApp and must work on the first tap.

**Magic-link email.** Rejected: this segment runs on phone numbers, not email.

## Consequences

Anyone with the link has access. Acceptable because the link is delivered to the patient's own verified WhatsApp number and exposes one appointment's data and nothing else.

Tokens are revoked on cancellation. The raw token must never appear in analytics, logs, or referrer headers — the patient page sets `Referrer-Policy: no-referrer`.
