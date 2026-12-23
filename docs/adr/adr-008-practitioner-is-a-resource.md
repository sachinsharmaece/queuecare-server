# ADR-008 — A practitioner is a bookable resource, not a user

**Status:** Accepted · 2026-08-16

## Context

Real clinics produce requirements that a naive `User` model cannot express: two owners of one clinic; an owner who is also a practising doctor; a visiting locum who never logs in; a doctor who works at two clinics on different days; a doctor who leaves but whose appointment history must survive.

## Decision

Separate three concepts:

| Concept | Scope | Meaning |
|---------|-------|---------|
| **Identity** | Global | A person who can log in. One per human, ever |
| **Membership** | Tenant | This identity's role at this clinic; may carry a `practitionerId` |
| **Practitioner** | Tenant | A bookable calendar. `identityId` may be `null` |

## Alternatives considered

**`Practitioner extends User`, or a `role: 'doctor'` flag on the user.** Rejected: it cannot represent a locum with no login, and it forces a second account for a doctor working at two clinics — which then fragments their identity and breaks cross-clinic session switching.

## Consequences

All five scenarios above resolve at no extra modelling cost:

| Scenario | Representation |
|----------|---------------|
| Two owners | 2 Identities, 2 Memberships with `role: OWNER` |
| Owner is also a doctor | 1 Identity, Membership `OWNER`, plus a Practitioner with `identityId` set |
| Locum who never logs in | Practitioner with `identityId: null` |
| Doctor at two clinics | 1 Identity, 2 Memberships, 2 Practitioners |
| Doctor leaves | Practitioner deactivated; Membership revoked separately |

Because one identity can hold several memberships, the access token must be tenant-scoped and clinic switching is an explicit endpoint. See `rbac.md` §B.3.
