# Architecture Decision Records

One file per decision. Each records the alternatives that were rejected and why.

These are not suggestions. When a session proposes something this list forbids, the ADR is the answer rather than a fresh debate — and a rule that genuinely needs to change is an amendment here, not an inline exception in one file.

| ID | Decision | Rejected alternative |
|----|----------|---------------------|
| [001](adr-001-shared-schema-multitenancy.md) | Shared DB, shared schema, `tenantId` discriminator | Database per tenant |
| [002](adr-002-schedule-rules-not-slots.md) | Store schedule rules, generate slots on demand | Materialise slot documents |
| [003](adr-003-booking-concurrency.md) | Partial unique index including `bookingIndex` | Redis lock; transaction |
| [004](adr-004-utc-storage.md) | UTC storage, tenant timezone at the boundary | Store local time |
| [005](adr-005-notifications-as-jobs.md) | Notifications are queued jobs | Inline HTTP on write |
| [006](adr-006-queue-eta-ewma.md) | EWMA of actual consultation duration | Static slot length; ML model |
| [007](adr-007-patient-token-identity.md) | Patient identity is a signed token | Patient accounts |
| [008](adr-008-practitioner-is-a-resource.md) | A practitioner is a resource, not a user | Practitioner extends User |
| [009](adr-009-whatsapp-cloud-api-direct.md) | WhatsApp Cloud API direct | A BSP platform |
| [010](adr-010-clinical-records-excluded.md) | Clinical records excluded; no cross-clinic sharing | Visit notes at MVP; private exchange |

Two ADRs carry blocking tests:

- **ADR-001** → `tests/isolation.spec.ts`
- **ADR-003** → `tests/booking-race.spec.ts`

Neither may be allowed to go red.
