# ADR-002 — Store availability as rules, generate slots on demand

**Status:** Accepted · 2026-08-16

## Context

A practitioner's availability must be queryable as concrete bookable slots. It can either be stored that way, or derived from rules at read time.

## Decision

Persist weekly schedule rules and exceptions. Compute concrete slots at query time, cached in Redis for 60 seconds keyed by `(tenantId, practitionerId, date)`.

## Alternatives considered

**Materialise every slot as a document.** Rejected: it means writing thousands of rows per practitioner per month, and a painful backfill whenever working hours change. Small clinics change working hours often — a doctor shifting Tuesday evenings is a routine event, not an exception — so the backfill would be a recurring operational cost rather than a rare one.

## Consequences

Slot computation must be fast; target under 20 ms for a seven-day window. The cache invalidates on any appointment write or schedule change for that practitioner and date.

A schedule change takes effect immediately with no migration, which is the main thing this buys.
