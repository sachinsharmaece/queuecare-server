# QueueCare — Identity, Access Control, Edge Cases & Lean Infrastructure

**Companion to:** MVP PRD & Architecture v0.1
**Doc type:** Architecture addendum
**Version:** 0.1 (content unchanged; status updated 2026-12-23)
**Status:** **Amendments applied.** Part F's amendment list is historical — every item in it was folded into the PRD, which is now v0.2. This document remains the reference for the identity model (Part B), the edge-case register (Part C), infrastructure costs (Part D), and market risks (Part E).

---

## Part A — Frontend topology

### A.1 Confirmed decision

| Surface | Tech | Deployment | Why |
|---------|------|-----------|-----|
| Marketing + public booking + patient pages | Next.js 14 (App Router) | Cloudflare Pages / Vercel free tier | SEO matters, and these pages must render fast on 4G for cold visitors |
| Staff CRM | React 18 + Vite SPA | Cloudflare Pages | Zero SEO need, heavy interactivity, long sessions. SSR would add cost and complexity for nothing |
| Practitioner mobile | React Native CLI | Deferred | See A.3 |

### A.2 Correction — patient surfaces belong in Next.js, not the SPA

The PRD implied the public booking page and the tokenised patient page live with the app. They should not. Reasoning:

1. **SEO is the point.** `queuecare.in/book/dr-sharma-dental-indore` should rank for "dentist Vijay Nagar Indore". That is free customer acquisition for the clinic and the single strongest reason a clinic keeps paying. An SPA cannot deliver it.
2. **Link trust.** Every patient link is delivered over WhatsApp. Links on the same apex domain as the marketing site preview correctly and look legitimate. Links to `app.queuecare.in` do not.
3. **Cold-load performance.** The patient opens one page, once, on a mid-range Android over 4G. Shipping a 400KB SPA bundle for a page they view for 20 seconds is the wrong trade.

**Resulting domain layout:**

```
queuecare.in                        Next.js — marketing, pricing, blog
queuecare.in/book/:clinicSlug       Next.js — public booking (SSG + ISR, revalidate 300s)
queuecare.in/a/:token               Next.js — patient appointment + live queue
app.queuecare.in                    React SPA — staff CRM
api.queuecare.in                    Fastify API
```

Auth cookie implication: the refresh cookie is scoped to `app.queuecare.in` with `SameSite=Lax`, so no patient-facing page ever carries staff credentials. Patient pages set `Referrer-Policy: no-referrer` so tokens never leak in outbound referrers.

### A.3 The mobile app should target doctors, not patients

Stated plan is a React Native patient app. Recommend reversing this.

Patients will not install an app to visit a clinic twice a year. Installation is a conversion cliff at exactly the moment you need frictionless behaviour, and WhatsApp plus a web page already delivers everything the patient needs: reminders, confirm, cancel, queue position.

The person who *would* install an app is the doctor. Concretely useful to them: today's list on the phone between patients, a tap to mark the current patient complete without walking to the front desk, push when the next patient arrives, and yesterday's numbers. That is a real daily-use case and it strengthens the buyer relationship, which is where churn is decided.

**Recommendation:** ship a practitioner app in phase 2, and keep the patient experience on WhatsApp plus a PWA indefinitely.

### A.4 Code sharing

A light pnpm workspace, not a full monorepo build system:

```
packages/
  contracts/     Zod schemas + inferred TS types, shared by API and all clients
  ui/            (only once RN exists — until then, duplicate freely)
apps/
  api/  web/  app/
```

`contracts` is the one that earns its keep immediately: define request and response schemas once, use them for Fastify validation and client-side types simultaneously. Do not build a shared component library before you have two consumers.

---

## Part B — Identity, membership and access control

### B.1 The core modelling error to avoid

The PRD loosely coupled `User` and `Practitioner`. That collapses under your own requirements. The fix is to separate three concepts that are usually conflated:

| Concept | Scope | Meaning |
|---------|-------|---------|
| **Identity** | Global | A person who can log in. One per human, ever. |
| **Membership** | Tenant | This identity's role at this clinic. |
| **Practitioner** | Tenant | A *bookable resource* with a calendar. May or may not have an Identity behind it. |

The critical insight: **a Practitioner is a resource, not a user.** Once decoupled, five edge cases resolve themselves at no extra cost:

| Scenario | Representation |
|----------|---------------|
| Two owners of one clinic | 2 Identities, 2 Memberships with `role: OWNER` |
| Owner is also a doctor | 1 Identity, Membership `role: OWNER`, plus a Practitioner with `identityId` set |
| Visiting/locum doctor who never logs in | Practitioner with `identityId: null` |
| Doctor works at two clinics | 1 Identity, 2 Memberships, 2 Practitioners (independent schedules and fees) |
| Doctor leaves | Practitioner set inactive (history intact); Membership revoked separately |

### B.2 Schema

```js
// identities — global, NOT tenant-scoped
{
  _id, email, phone,
  passwordHash,                 // argon2id
  emailVerifiedAt, phoneVerifiedAt,
  name, avatarUrl,
  status: 'active' | 'suspended',
  lastLoginAt, createdAt
}
// unique index: { email: 1 }

// memberships — the join table that makes everything else work
{
  _id, identityId, tenantId,
  role: 'OWNER' | 'MANAGER' | 'PRACTITIONER' | 'RECEPTIONIST',
  grants: [],                   // additive permission overrides, rarely used
  revokes: [],                  // subtractive, rarely used
  practitionerId: ObjectId|null,// set when this person is also bookable
  status: 'invited' | 'active' | 'suspended',
  invitedBy, invitedAt, acceptedAt,
  createdAt, updatedAt
}
// unique index: { identityId: 1, tenantId: 1 }
// index:        { tenantId: 1, status: 1 }

// practitioners — a bookable calendar
{
  _id, tenantId,
  identityId: ObjectId|null,    // null for locums who never log in
  displayName,                  // "Dr. A. Sharma" — shown to patients
  qualifications, registrationNo,
  specialties: [],
  consultationFee, defaultSlotMinutes, slotCapacity,
  colorHex,                     // calendar UI
  isActive, deactivatedAt,
  createdAt
}
```

`grants` and `revokes` exist because clinics always produce one request the four roles do not cover ("let the senior receptionist see the daily revenue total"). Having a per-membership override escape hatch prevents you from inventing a fifth role every month. Use it sparingly and log every change.

### B.3 Token strategy for multi-tenant identities

Since one identity can belong to several clinics, the session cannot assume a single tenant.

**Refresh token** — identity-scoped, opaque random 32 bytes, hashed in Mongo, 30-day sliding expiry, `httpOnly` `Secure` `SameSite=Lax` cookie on `app.queuecare.in`. Rotated on every use; reuse of a rotated token revokes the entire family (standard refresh-token-reuse detection).

**Access token** — tenant-scoped JWT, 15-minute TTL, held in memory only (never `localStorage`):

```json
{
  "sub": "identity_id",
  "tid": "tenant_id",
  "mid": "membership_id",
  "role": "OWNER",
  "pid": "practitioner_id | null",
  "pv": 7,
  "exp": 1234567890
}
```

`pv` is the permission version — an integer on the membership, incremented on any role or override change. The API rejects a token whose `pv` is behind the stored value, forcing a silent refresh. This gives immediate revocation without a Redis lookup on every request.

Clinic switching is `POST /auth/switch-tenant` with a `tenantId`; it validates the membership and mints a new access token. Sessions are per-tenant; there is no ambient "current clinic" state on the server.

### B.4 Permission model

Roles are bundles of permissions; **application code checks permissions, never role strings.** A single `if (user.role === 'OWNER')` scattered in a controller is how RBAC becomes unmaintainable by month four.

Permissions are `resource:action` with an implicit scope dimension of `own` or `all`.

| Permission | OWNER | MANAGER | PRACTITIONER | RECEPTIONIST |
|-----------|:-----:|:-------:|:------------:|:------------:|
| `appointment:read` | all | all | own | all |
| `appointment:create` | ✓ | ✓ | own | ✓ |
| `appointment:update` | all | all | own | all |
| `appointment:cancel` | all | all | own | all |
| `appointment:status` | all | all | own | all |
| `appointment:backdate` | ✓ | ✓ | — | ✓ |
| `patient:read` | ✓ | ✓ | ✓ | ✓ |
| `patient:create` | ✓ | ✓ | ✓ | ✓ |
| `patient:update` | ✓ | ✓ | — | ✓ |
| `patient:merge` | ✓ | ✓ | — | — |
| `patient:delete` | ✓ | — | — | — |
| `patient:export` | ✓ | — | — | — |
| `queue:manage` | ✓ | ✓ | own | ✓ |
| `payment:record` | ✓ | ✓ | — | ✓ |
| `payment:refund` | ✓ | ✓ | — | — |
| `analytics:view` | all | all | own | — |
| `analytics:revenue` | all | all | own | — |
| `practitioner:manage` | ✓ | ✓ | — | — |
| `schedule:manage` | all | all | own | — |
| `staff:invite` | ✓ | ✓ | — | — |
| `staff:role_change` | ✓ | — | — | — |
| `clinic:settings` | ✓ | ✓ | — | — |
| `clinic:branding` | ✓ | ✓ | — | — |
| `billing:manage` | ✓ | — | — | — |
| `audit:read` | ✓ | ✓ | — | — |
| `clinic:delete` | ✓ | — | — | — |

Notes on specific rows:

- **`analytics:revenue` scoped `own` for practitioners** is not cosmetic. In multi-doctor clinics, doctors on revenue-share arrangements must not see each other's numbers. Getting this wrong loses the account.
- **`payment:refund` withheld from receptionists** is standard cash-handling separation of duties.
- **`patient:export` restricted to OWNER** — the departing-receptionist-takes-the-patient-list scenario is real and the clinic will ask about it.
- **`appointment:backdate`** exists because receptionists genuinely enter yesterday's walk-ins the next morning. Allow it, flag the record, exclude it from no-show metrics.

### B.5 Enforcement mechanics

```ts
// Single authority. No role strings anywhere else in the codebase.
function can(ctx: AuthContext, permission: Permission): Scope | null {
  if (ctx.membership.revokes.includes(permission)) return null;
  if (ctx.membership.grants.includes(permission)) return 'all';
  return ROLE_MATRIX[ctx.role][permission] ?? null;   // 'all' | 'own' | null
}

// Scope resolution happens in the repository layer, not the controller.
function scopeFilter(ctx: AuthContext, scope: Scope) {
  if (scope === 'all') return { tenantId: ctx.tenantId };
  return { tenantId: ctx.tenantId, practitionerId: ctx.practitionerId };
}
```

Three enforcement layers, all required:

1. **Route guard** — `requires('appointment:cancel')` on the route definition. Rejects early with 403.
2. **Repository scope injection** — every query gets both `tenantId` and, where the scope is `own`, `practitionerId`. This is what makes `own` real rather than advisory.
3. **UI capability list** — `GET /me` returns the resolved permission list; the client hides what the user cannot do. **This is UX, not security.** Never the only check.

### B.6 Invariants that must be enforced server-side

| Invariant | Rationale |
|-----------|-----------|
| At least one active OWNER per tenant | Prevents a clinic locking itself out permanently |
| An identity cannot change its own role | Standard privilege-escalation guard |
| An identity cannot suspend or delete itself | Prevents accidental lockout and audit gaps |
| Only OWNER may create another OWNER | Contains the blast radius of a compromised manager account |
| A practitioner cannot be hard-deleted with appointments | Deactivate instead; history must survive |
| A membership cannot reference a practitioner from another tenant | Cross-tenant contamination guard — covered by the isolation test suite |

### B.7 Staff onboarding is invitation-based

Never let an owner set a staff password. Owner enters name, phone, role → system creates a membership with `status: 'invited'` and sends a WhatsApp/email link with a 72-hour single-use token → invitee sets their own password.

This means you never handle a shared credential, revocation is a single status flip, and audit attribution is real.

**Field reality to accommodate:** two or three receptionists frequently share one front-desk PC and will share one login if switching is slow. Do not fight this with policy — reduce the friction. A 30-day refresh cookie, a fast account switcher on the login screen, and named accounts that stay logged in. If shared logins persist during the pilot, add an optional 4-digit staff PIN captured at shift start and stamped onto `createdBy`. Do not build the PIN before observing the need.

### B.8 Support impersonation — design it now

You will need to see a clinic's screen to resolve a support ticket, probably in week one of the pilot. Building it later means building it under pressure.

Requirements: a separate `platform_admins` collection outside the tenant model; impersonation requires a typed free-text reason; the session is read-only by default and capped at 60 minutes; a persistent red banner renders in the UI; every impersonated request is tagged `impersonatedBy` in logs and audit; and the clinic owner receives a notification that support accessed their account. That last item costs nothing and converts a trust liability into a trust asset.

---

## Part C — Edge case register

Grouped by subsystem. Severity: **C** critical (data loss, breach, or clinic can't operate), **H** high (visible breakage), **M** medium.

### C.1 Scheduling and time

| # | Edge case | Sev | Handling |
|---|-----------|-----|----------|
| S1 | **Intentional overbooking** — many clinics book 3–4 patients into one 15-min slot deliberately | **C** | See C.2 below. This invalidates the PRD's unique index as written. |
| S2 | Concurrent booking of the last free capacity in a slot | C | Unique index on `(tenantId, practitionerId, startAt, bookingIndex)`; assign the first free index, retry on duplicate key up to `slotCapacity` times, then 409 |
| S3 | Working hours changed after appointments exist | H | Never cascade-cancel. Flag affected appointments `outsideHours` and surface a conflict-resolution list on the day view |
| S4 | Doctor takes emergency leave with 20 booked patients | H | Bulk-reschedule tool with a preview and one-click bulk notify. P1 at latest — this happens monthly |
| S5 | Receptionist's PC clock is wrong | H | All status timestamps assigned server-side. Never accept a client timestamp for `arrivedAt` / `completedAt` |
| S6 | Back-dated entry of yesterday's walk-ins | M | Permitted via `appointment:backdate`, flagged `enteredLate`, excluded from no-show and ETA statistics |
| S7 | Slot duration changed mid-day | M | New duration applies only to slots generated after the change; existing appointments keep their `endAt` |
| S8 | Appointment created 30 minutes before its slot | M | Reminder scheduler skips any reminder whose `scheduledFor` is in the past |
| S9 | Clinic closes early (power cut, emergency) | M | "Close queue for today" action → bulk-notify remaining patients with a reschedule link |
| S10 | Public holiday not configured | M | Ship a seeded Indian holiday calendar; clinic opts in per holiday during onboarding |

### C.2 The overbooking correction

The PRD's guarantee — a partial unique index on `(tenantId, practitionerId, startAt)` — assumes one appointment per slot. That assumption is wrong for this market. Indian OPD practice routinely books multiple patients per nominal slot, with the slot functioning as an arrival window rather than an exclusive reservation.

**Revised design:**

```js
// Add to practitioners
slotCapacity: Number   // default 1; typical real-world values 1–4

// Add to appointments
bookingIndex: Number   // 0 .. slotCapacity-1

// Revised index
{ tenantId: 1, practitionerId: 1, startAt: 1, bookingIndex: 1 }
  unique, partialFilterExpression: { status: { $nin: ['cancelled', 'no_show'] } }
```

Booking algorithm: read occupied indices for the slot, attempt insert at the lowest free index, and on a duplicate-key error retry with the next free index. Bounded by `slotCapacity` attempts, then return `409 SLOT_FULL`.

This preserves the database-level guarantee from ADR-003 while supporting the actual workflow. The retry loop is bounded and lock-free. **ADR-003 is amended accordingly.**

Second-order consequence: the queue ETA model in ADR-006 must be driven by arrival order within the slot, not by `startAt`, once capacity exceeds one.

### C.3 Patient identity

| # | Edge case | Sev | Handling |
|---|-----------|-----|----------|
| P1 | **One phone number shared by an entire family** | **C** | See C.4. This invalidates `unique(tenantId, phone)` in the PRD |
| P2 | Patient changes phone number | H | Merge tool; old number retained in `previousPhones[]` for search |
| P3 | Duplicate records from typos or transliteration | H | Fuzzy-match suggestion at creation time; `patient:merge` with full audit trail and reversibility for 24h |
| P4 | Wrong number entered — messages reach a stranger | H | Every template carries an opt-out line; opt-out sets `messagingOptOut` on the phone and halts all future sends to it |
| P5 | Walk-in patient with no phone | M | Phone optional for `source: walk_in`; record flagged `unreachable`; no reminders attempted |
| P6 | Name recorded in Devanagari or mixed script | M | Store as entered, never transliterate. Search is phone-first with name as a secondary substring match |
| P7 | Patient asks for deletion under DPDP | M | Anonymise identifiers, retain the appointment row for the clinic's counts |

### C.4 The family-phone correction

`unique(tenantId, phone)` in the PRD is wrong. A single mobile number commonly serves a whole household — a mother books for two children and a parent. Enforcing uniqueness forces the receptionist into a workaround (fake numbers, or all appointments under one name), which corrupts your data permanently and silently.

**Revised design:**

```js
// patients
{
  _id, tenantId,
  phone,                       // indexed, NOT unique
  isPrimaryContact: Boolean,   // the phone's owner
  relationToPrimary: 'self' | 'child' | 'spouse' | 'parent' | 'other',
  name, dob, gender, ...
}
// index: { tenantId: 1, phone: 1 }   — non-unique
// index: { tenantId: 1, name: 'text' }
```

UX consequence: searching a phone with multiple patients shows a chooser — "3 patients on this number: Ramesh (self), Aarav (child), Sunita (spouse)" — with an inline "add family member" option. This is a two-second interaction and it earns disproportionate goodwill from receptionists.

Messaging consequence: reminders go to the phone but must name the patient explicitly, since the recipient may not be the patient.

### C.5 Notifications

| # | Edge case | Sev | Handling |
|---|-----------|-----|----------|
| N1 | Appointment cancelled after the reminder job was queued | **C** | **Job payloads carry references, never snapshots.** The worker re-reads current appointment state at execution and aborts if the status is terminal |
| N2 | WhatsApp template rejected or policy changed | H | All BSP calls behind a `MessageProvider` interface with mock and SMS implementations; submit templates in week 4 |
| N3 | Patient blocks the business number | H | Delivery webhook marks permanently undeliverable; stop retrying; surface in the UI so the receptionist calls instead |
| N4 | Number is not registered on WhatsApp | H | Same as N3 — mark unreachable rather than burning retries |
| N5 | BSP rate limit hit during a morning burst | M | Worker concurrency cap plus exponential backoff; reminders have a 5-minute delivery SLA, not real-time |
| N6 | Duplicate send after a worker crash and requeue | M | Idempotency key `appointmentId:type:scheduledFor`, held 7 days |
| N7 | Clinic edits reminder text into something Meta rejects | M | Free-text is not permitted in templates; expose only approved variables |
| N8 | Message cost spike from a high-volume clinic | M | Per-tenant monthly message counter with a soft cap and an owner alert |

N1 deserves emphasis because it is the single most common bug in scheduled-notification systems. If the job payload contains the appointment time and patient name captured at enqueue time, then a rescheduled appointment sends a reminder for the old time. Store `{ appointmentId, type }` and nothing else.

### C.6 Queue

| # | Edge case | Sev | Handling |
|---|-----------|-----|----------|
| Q1 | Doctor sees an emergency out of order | H | Manual drag-reorder plus a `priority` flag; ETA recomputes for everyone behind |
| Q2 | Patient marked arrived, then leaves | M | `left_waiting` status; removed from queue, excluded from the EWMA sample |
| Q3 | Doctor takes a break mid-session | M | "Pause queue" with an expected resume time; ETAs shift by the pause duration |
| Q4 | Patient page open for two hours on mobile | M | Socket.IO with a heartbeat; on disconnect, fall back to 30-second polling; hard-stop updates once the appointment completes |
| Q5 | First day for a new practitioner — no EWMA history | M | Seed from `defaultSlotMinutes`; display "approximately" ranges, never precise times, until 10 samples exist |
| Q6 | A consultation runs 90 minutes and skews the average | M | Clamp each sample to 3× the configured slot duration before feeding the EWMA |

### C.7 Billing and lifecycle

| # | Edge case | Sev | Handling |
|---|-----------|-----|----------|
| B1 | **Trial or subscription expires at 11am with 20 patients waiting** | **C** | Never hard-lock. 7-day grace, then read-only degradation: existing appointments visible and completable, new bookings blocked. A clinic locked out mid-session churns and leaves a 1-star review |
| B2 | UPI autopay mandate fails | H | Dunning at days 1, 3, and 7 via WhatsApp and email; suspend only after day 10 |
| B3 | GST invoice required | H | Capture GSTIN at signup; Razorpay invoicing with the correct place-of-supply. Indian B2B buyers need this for input credit and will ask on day one |
| B4 | Clinic wants to leave and export data | M | Self-serve CSV export of patients and appointments. Counterintuitively reduces churn — the absence of lock-in removes the objection to signing up |
| B5 | Clinic deleted by accident | M | Soft delete with 30-day recovery; hard purge afterwards |
| B6 | Downgrade below the current practitioner count | M | Block the downgrade until practitioners are deactivated; show exactly which ones |

### C.8 Connectivity — the one you cannot design away

Clinic internet in tier-2 India is unreliable. A receptionist who cannot book during a 20-minute outage reverts to paper, and may not come back.

**MVP (must ship):**
- Service worker caches today's appointment list, so the day view stays readable during an outage
- An explicit offline banner — silent failure is far worse than visible failure
- All mutations carry idempotency keys and retry automatically on reconnect
- The write path fails loudly with a "not saved, will retry" state rather than a false success

**P1 (the differentiator):**
- IndexedDB outbox for appointment creation. Queue writes locally, replay on reconnect, and reconcile server-side using the idempotency key. Conflicts are rare because slot collisions are resolved by the unique index and surfaced as a review list.

Do not attempt full offline-first with CRDT-style merging. The complexity is not justified; an outbox with server-side conflict surfacing covers 95% of the real scenario.

---

## Part D — Lean infrastructure

Target: under ₹2,000/month in fixed costs at pilot scale, excluding per-message charges.

### D.1 What to run and where

| Component | Choice | Monthly cost | Note |
|-----------|--------|-------------|------|
| Application server | Hetzner CPX21 (3 vCPU, 4GB, Nuremberg or Ashburn) | ~₹700 | Comfortably serves 50+ clinics. Falkenstein adds ~180ms RTT to India; acceptable, but test it |
| MongoDB | Self-hosted in Docker on the same VPS | ₹0 | **Not Atlas.** M0 free tier is 512MB with no backups; M10 is ~$57/mo, which is your entire early revenue |
| Redis | Self-hosted in Docker, same VPS | ₹0 | Set `maxmemory` and an eviction policy so it cannot starve Mongo |
| TLS / reverse proxy | Caddy | ₹0 | Automatic certificates, near-zero configuration |
| Marketing + patient site | Cloudflare Pages | ₹0 | Generous free tier, global edge |
| Staff SPA | Cloudflare Pages | ₹0 | |
| Backups | `mongodump` → Cloudflare R2 | ₹0 | 10GB free; zero egress fees |
| Error tracking | Sentry free tier | ₹0 | 5k errors/month is plenty |
| Uptime monitoring | UptimeRobot free | ₹0 | 5-minute checks |
| Logs | Pino → rotated files on disk | ₹0 | `grep` is a perfectly good log search tool at this scale. Do not pay for log ingestion at MVP |
| Product analytics | PostHog Cloud free | ₹0 | 1M events/month |
| Transactional email | Brevo or Resend free tier | ₹0 | Low volume; WhatsApp is the primary channel |
| Payments | Razorpay | ₹0 fixed | ~2% per transaction |
| Domain | `.in` registration | ~₹100 | |
| **Fixed total** | | **~₹800/month** | |

### D.2 The one unavoidable variable cost

WhatsApp messaging is charged by Meta per message, and this is the cost that scales with your success rather than staying flat.

**Recommendation: integrate the WhatsApp Cloud API directly rather than through a BSP.** Indian BSP platform fees run roughly ₹1,000–3,000 per month on top of Meta's per-message charges. Going direct eliminates that entirely, at the cost of handling template submission, embedded signup, and webhook configuration yourself — perfectly tractable for an experienced engineer, and a meaningful saving when your first three customers are paying ₹1,499 each.

**Verify current Meta India pricing before finalising your price point.** Meta restructured WhatsApp Business pricing during 2025, moving from conversation-based to per-message billing with different treatment for utility templates sent inside an open service window. Do not build a pricing model on remembered numbers — check the current rate card, model it at three messages per appointment, and confirm your gross margin at your target ticket size. A clinic seeing 30 patients a day generates on the order of 2,700 messages a month, which is large enough that mispricing it can invert your unit economics.

Cost controls to build regardless of the rate: a per-tenant monthly message counter, a soft cap with an owner alert, and configurable reminder counts so a clinic can choose one reminder instead of two.

### D.3 What the single-VPS choice actually costs you

Being explicit, since this is the main compromise: one server means a single point of failure, no automatic failover, and a full outage during a host incident.

Accepted at MVP, with these non-negotiable mitigations:

1. **Entire infrastructure as `docker-compose.yml` in git.** Rebuild on a fresh box in under 30 minutes.
2. **Nightly `mongodump` to R2, 30-day retention.**
3. **A monthly restore drill, executed and logged.** An untested backup is not a backup. Put a recurring calendar reminder on it.
4. **Memory limits on every container** so Mongo cannot OOM-kill the API.
5. **A documented status page or WhatsApp broadcast list** for outage communication. Clinics forgive downtime; they do not forgive silence.

Migrate off a single box when you exceed roughly 50 paying clinics, or on the first incident that costs a customer — whichever comes first.

### D.4 Deliberately not paying for, at MVP

Managed Kubernetes, managed MongoDB, a BSP platform, log ingestion (Datadog, Better Stack paid tiers), a paid CI runner, feature-flag services, a customer-support platform, a paid email marketing tool. Each is justifiable later; none is justifiable before revenue.

The one place not to economise is **error tracking**. Running blind on production is the expensive option, and the free tier is adequate.

---

## Part E — Market challenges

Ordered by how likely each is to kill the product.

**1. Distribution, not engineering, is the binding constraint.** Cold-calling clinics converts poorly and burns time you do not have. The channels that actually work in this segment are dental and physiotherapy equipment dealers who already visit these clinics weekly, local IDA/IAP association WhatsApp groups, pharma medical representatives, and referrals from your first three customers. Budget as much time for distribution as for the build. This is the part most engineers underestimate.

**2. Receptionist non-adoption is the top churn driver.** The buyer is the doctor; the user is the receptionist; the doctor will not notice non-adoption for weeks. Instrument `appointment_created` by `source` and alert internally when a clinic's staff-created bookings fall below a threshold — that metric is your churn early-warning system, several weeks ahead of the cancellation.

**3. The "does it do EMR?" objection will come up in most sales calls.** Answer directly: it does not, by design, and it sits alongside whatever records system they use. You will lose some deals to this. Do not respond by extending scope — an EMR half-built is worse than none.

**4. Price anchoring against incumbents.** Clinics compare against what they already pay for practice-management software. Compete on time-to-value — running the same afternoon versus a multi-week onboarding — rather than on price, and lead with the measured no-show reduction rather than a feature list.

**5. Owner disengagement.** The doctor pays but barely uses the product, so the value becomes invisible by month three and the renewal gets questioned. The weekly WhatsApp digest is the entire countermeasure, which is why it is P1 and not P2. It should state a rupee figure: "You recovered an estimated ₹14,400 from reduced no-shows this month."

**6. WhatsApp number trust.** Reminders arriving from an unknown shared number get ignored or reported. Own-number onboarding (the clinic's own verified WABA) markedly improves both delivery and trust, and is worth positioning as a paid onboarding step rather than absorbing as a cost.

---

## Part F — Amendments to the PRD

| PRD section | Change |
|-------------|--------|
| §6.1 Entities | `Users` becomes `Identities` + `Memberships`; `Practitioners` decoupled from login |
| §6.3 Patients | `unique(tenantId, phone)` **removed** — replaced with a non-unique index and family grouping |
| §6.3 Appointments | Add `bookingIndex`; revise the unique index to include it |
| §7.2 Stack | MongoDB Atlas M10 → self-hosted Mongo in Docker; BSP → WhatsApp Cloud API direct |
| §7.4 Isolation | Add membership-based tenant resolution and the `pv` permission-version check |
| ADR-003 | **Amended** — the unique index now includes `bookingIndex` to permit configured overbooking |
| ADR-006 | Amended — queue order derives from arrival sequence, not `startAt`, when `slotCapacity > 1` |
| §4.1 P0 | Add F15 offline read cache, F16 invitation-based staff onboarding, F17 support impersonation |
| §13 Plan | Add ~1 week for the identity and RBAC layer; move it into weeks 1–2, before scheduling |
