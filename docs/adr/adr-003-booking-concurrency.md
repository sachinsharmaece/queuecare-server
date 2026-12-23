# ADR-003 — Prevent double-booking with a partial unique index

**Status:** Accepted, **revised** 2026-08-16 to add `bookingIndex`

## Context

Two receptionists, or a receptionist and a patient booking online, can submit for the same slot within milliseconds. The system must guarantee the slot is not oversold beyond its configured capacity.

A plain uniqueness rule on `(tenantId, practitionerId, startAt)` was the first design. It is wrong for this market: Indian OPD clinics deliberately book several patients into one nominal slot, treating the slot as an arrival window rather than an exclusive reservation. A rule forbidding that forbids exactly the behaviour clinics need.

## Decision

Add `slotCapacity` to the practitioner (default 1, typical real-world values 1–4) and `bookingIndex` to the appointment.

```
{ tenantId: 1, practitionerId: 1, startAt: 1, bookingIndex: 1 }
  unique, partialFilterExpression: { status: { $nin: ['cancelled', 'no_show'] } }
```

Booking reads the occupied indices for the slot, attempts an insert at the lowest free index, and on a duplicate-key error retries with the next free index. Bounded by `slotCapacity` attempts, then `409 SLOT_FULL`.

## Alternatives considered

**Redis distributed lock.** Rejected: locks fail on process crash, and it puts Redis availability on the critical booking path. A booking must not fail because the cache is down.

**MongoDB transaction with read-check-write.** Rejected: heavier, and still needs the index as a backstop.

**Optimistic concurrency on a slot document.** Rejected: requires materialised slots, which ADR-002 rejected.

## Consequences

The database is the only component that can give an absolute guarantee, and this approach costs one index and one error-handler branch. The retry loop is bounded and lock-free.

Fixed slot-start alignment is required — appointments must begin on generated boundaries. Practitioner-configurable slot duration is fine; arbitrary start times are not. State this during onboarding.

Second-order: once `slotCapacity > 1`, queue order must derive from arrival sequence rather than `startAt`. See ADR-006.

**Test (blocking):** 20 simultaneous bookings at one slot with `slotCapacity: 3` — exactly 3 succeed, 17 return `409`.
