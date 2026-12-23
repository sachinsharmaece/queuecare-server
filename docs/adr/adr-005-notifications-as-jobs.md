# ADR-005 — Notifications are queued jobs, never inline HTTP calls

**Status:** Accepted · 2026-08-16

## Context

Booking confirmations are immediate; reminders fire at T-24h and T-2h. All of them call an external messaging provider that can be slow, rate-limited, or down.

## Decision

Appointment writes enqueue a BullMQ job. Workers call the provider. Delivery status arrives by webhook and updates the `Notification` document.

Job payloads carry `{ appointmentId, type }` and nothing else. The worker re-reads current state at execution and aborts if the status is terminal.

## Alternatives considered

**Inline HTTP call on write.** Rejected: a provider outage would fail bookings. The receptionist's booking must never depend on Meta being up.

**Snapshotting the appointment into the job payload.** Rejected, and worth stating explicitly because it is the default thing to do. If the payload carries the appointment time and patient name captured at enqueue, a rescheduled appointment sends a reminder for the old time. This is the most common bug in scheduled-notification systems.

## Consequences

Delivery is eventually consistent. The UI shows `queued → sent → delivered → read → failed` rather than claiming success at creation.

Every job carries an idempotency key of `appointmentId:type:scheduledFor`, held 7 days, so a requeue after a worker crash cannot double-send.

Retries use exponential backoff with a dead-letter queue. Permanent failures — number blocked, not on WhatsApp — stop retrying and surface in the CRM so the receptionist calls instead.
