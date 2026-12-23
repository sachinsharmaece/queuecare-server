# ADR-004 — All timestamps stored UTC; timezone held per tenant

**Status:** Accepted · 2026-08-16

## Context

Every clinic at launch is in `Asia/Kolkata`, which has no daylight saving time. Storing local times would therefore work correctly today.

## Decision

`startAt` and `endAt` are UTC. Each tenant stores an IANA timezone. All rendering and all schedule-rule evaluation converts through the tenant timezone using `date-fns-tz`.

## Alternatives considered

**Store local time.** Tempting precisely because India has no DST, so the shortcut has no visible cost at launch. Rejected because it breaks permanently the day the first clinic in another timezone signs up, and by then the migration touches every appointment row, every analytics query, and every reminder schedule.

## Consequences

Every date boundary in analytics is a tenant-timezone boundary, not a UTC boundary. "Today's appointments" is a computed range.

This is a known source of off-by-one bugs — `new Date().toDateString()` on a client is never a valid way to build a query. Write explicit tests for day boundaries.
