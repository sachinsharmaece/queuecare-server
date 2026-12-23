# ADR-010 — Clinical records excluded; no cross-clinic record sharing

**Status:** Accepted · 2026-08-16

## Context

Two related requests arrive constantly: let doctors record what happened at a visit, and let a doctor at Clinic B see what Clinic A recorded.

## Decision

**Clinical records are out of scope for MVP.** No diagnoses, prescriptions, lab results, or treatment notes. A short non-clinical `note` field is the limit.

**Cross-clinic record sharing is rejected outright**, not deferred.

## Alternatives considered

**Tier-1 visit notes — a single free-text field per appointment.** Genuinely tempting: it closes the "does it do EMR?" objection and creates the switching cost the product otherwise lacks. Deferred rather than rejected, but deliberately out of MVP, because the moment a doctor writes clinical content into a free-text box, that box is legally a medical record. The obligations attach regardless of how simple the UI is: append-only with amendments, read-auditing, retention minimums that contradict the 36-month purge, and separate encryption. Revisit after 50 paying clinics, and only with legal review.

**A centralised cross-clinic record store.** Rejected on four grounds:

1. **Consent.** The patient consented to Clinic A, which is the Data Fiduciary. A Processor making one fiduciary's health data readable by another is what DPDP purpose limitation prohibits.
2. **It destroys the invariant the security model rests on.** "Did tenant A read tenant B's data" stops being a binary question with one correct answer, so isolation can no longer be tested — only policy can be, which is far weaker.
3. **Clinics will refuse.** The patient list is the clinic's asset. Neighbouring clinics are competitors, not collaborators.
4. **India already built this.** ABDM, with ABHA IDs and a federated consent manager, is the national answer. A private parallel network means reinventing consent management and absorbing liability the ABDM framework deliberately distributes.

## Consequences

Expect to lose some deals to the EMR objection. Position the product as complementary to whatever records system the clinic already uses, and do not extend scope in response — an EMR half-built is worse than none.

If continuity of care becomes strategic, the path is **patient-brokered consent** (the patient grants a new doctor time-boxed read access from their own tokenised page, fully audited and revocable), which is the same shape as ABDM's consent manager and makes eventual HIP compliance an evolution rather than a rewrite. Note that phone number cannot be the cross-tenant identity key, because families share numbers.

Enforce in code review: no free-text clinical field.
