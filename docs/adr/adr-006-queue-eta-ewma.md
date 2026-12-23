# ADR-006 — Queue ETA from an EWMA of actual consultation durations

**Status:** Accepted, **revised** 2026-08-16 for arrival-order queueing

## Context

The patient page shows a live queue position and an estimated wait. The estimate needs to be credible, because a visibly wrong estimate is worse than none.

## Decision

Maintain an exponentially weighted moving average of `completedAt − startedAt` per practitioner, α = 0.3, seeded with the configured slot duration and updated on each completion.

```
ETA(position n) = now + (n × EWMA) + remaining time of the in-progress consultation
```

Each sample is clamped to 3× the configured slot duration before entering the average, so one 90-minute consultation does not skew the rest of the session.

Queue order derives from **arrival sequence**, not `startAt` — once `slotCapacity > 1` (ADR-003), several patients share a nominal slot time.

## Alternatives considered

**Static slot duration.** Rejected: clinics run late cumulatively, so a static estimate is wrong by 11am every single day.

**A regression model over time-of-day and appointment type.** Rejected: unjustifiable before there is data, and it needs training infrastructure the project does not have.

## Consequences

Accuracy is poor in the first week per practitioner. Until 10 samples exist, seed from configuration and present ETAs as **ranges** ("approximately 30–40 minutes"), never precise times.

EWMA adapts within a session, needs no training infrastructure, and is explainable to a doctor who asks how the number is computed — which matters more than marginal accuracy.

Recompute and push to open patient pages on every completion event.
