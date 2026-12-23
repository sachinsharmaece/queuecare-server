# ADR-009 — Integrate the WhatsApp Cloud API directly, not through a BSP

**Status:** Accepted · 2026-08-16

## Context

WhatsApp is the delivery channel for the product's core value — reminders that reduce no-shows. Access is either direct via Meta's Cloud API, or through a Business Solution Provider that wraps it.

## Decision

Integrate the Cloud API directly. All provider calls sit behind a `MessageProvider` interface with three implementations: mock (development), Cloud API (production), and SMS (fallback for numbers not on WhatsApp).

## Alternatives considered

**A BSP platform.** They handle template submission workflow and onboarding, which is real convenience. Rejected on cost: Indian BSP platform fees run roughly ₹1,000–3,000 per month *on top of* Meta's per-message charges. With the first three customers paying ₹1,499 each, that fee is a material share of revenue for convenience an experienced engineer does not need.

## Consequences

You handle template submission, embedded signup, and webhook configuration yourself. Template approval takes 3–7 days and is **not under your control** — submit during M04, not M06, and develop against the mock so nothing is ever blocked on approval.

`MessageProvider` is the one place in this system where an interface with multiple implementations is earned. Elsewhere, do not abstract for a single implementation.

Per-message cost is the only variable cost in the system and it scales with usage. Build the per-tenant counter and soft cap from the start.
