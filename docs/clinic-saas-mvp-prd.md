# QueueCare — MVP Product Requirements & Architecture

**Working title:** QueueCare (placeholder)
**Doc type:** PRD + Solution Architecture (combined, MVP scope)
**Version:** 0.2 — amendments applied; runtime corrected 2026-12-23
**Owner:** Founding Engineer / Solution Architect
**Status:** Approved for build
**Target market:** India, tier-1 and tier-2 cities

> **Runtime correction, 2026-12-23.** Node 20 reached end-of-life in March 2026; this document now specifies **Node 24 LTS**. Library versions named anywhere below were current in August 2026 — do not pin from them. Let official scaffolders choose current majors. Where this document and `CLAUDE.md` disagree, `CLAUDE.md` wins.

---

## 1. Context and problem statement

Independent clinics with one to three practitioners run scheduling on paper registers, a shared WhatsApp number, or a generic calendar app. Three costs follow from this:

1. **Revenue leakage from no-shows.** Observed no-show rates in small outpatient clinics sit between 15% and 25%. For a clinic seeing 30 patients a day at an average ticket of ₹600, a 20% no-show rate represents roughly ₹3.6L of annual foregone capacity, of which some fraction is genuinely recoverable through reminders.
2. **Waiting-room congestion.** Patients arrive at their nominal slot time and wait 40–90 minutes. This drives negative reviews, front-desk conflict, and physical crowding.
3. **No operational visibility.** The clinic owner cannot answer basic questions: no-show rate by day of week, revenue per practitioner, peak load hours, repeat-visit rate.

Existing incumbents (Practo Ray, Halemind, and similar) are full practice-management/EMR suites. They are feature-complete and expensive to displace, because switching implies migrating clinical history. **We are not competing on EMR.** We compete on a narrow, measurable operational outcome that can be adopted in a single afternoon and abandoned without data loss.

### Positioning statement

> For small outpatient clinics that lose revenue to no-shows and lose goodwill to waiting-room congestion, QueueCare is a scheduling and patient-communication layer that reduces no-shows and gives patients a live queue position — without requiring the clinic to migrate any clinical records.

---

## 2. Goals and non-goals

### 2.1 Product goals (MVP)

| ID | Goal | Measured by |
|----|------|-------------|
| G1 | Reduce clinic no-show rate | No-show % at day 30 vs. self-reported baseline |
| G2 | Make front-desk booking faster than paper | Median time to create an appointment < 15s |
| G3 | Give patients a credible wait estimate | Estimate within ±10 min of actual for p75 of visits |
| G4 | Give the owner a weekly operational view | Weekly digest opened by ≥ 50% of owners |
| G5 | Convert trial to paid | ≥ 25% of activated clinics convert at day 14 |

### 2.2 Explicit non-goals for MVP

These are deliberately excluded. Each has a note on why, because the pressure to build them will be constant.

- **EMR / clinical notes / prescriptions.** Invites regulatory scope, demands migration, and is where incumbents are strongest. Revisit only after 50 paying clinics.
- **Pharmacy and inventory.** Different buyer, different workflow.
- **Insurance and TPA claims.** High complexity, low relevance to the target segment (mostly cash/UPI practices).
- **Native mobile apps.** A responsive PWA covers both the receptionist (desktop/tablet) and the patient (mobile web via WhatsApp link). Native adds app-store friction to a workflow that starts from a message.
- **Teleconsultation / video.** Commoditised, and not the wedge.
- **ABDM / ABHA integration.** Design the data model to not preclude it (see §7.4), but do not build it. It is a sales talking point, not an MVP requirement.
- **Multi-branch / franchise hierarchy.** Model the tenant so it can be added (see ADR-001), but ship single-location only.

### 2.3 Application inventory

**Five repositories. Four built in phase 1, one in phase 2.** Separate repos per surface; `contracts` and the worker live inside the server repo rather than standing alone.

| # | Repository | Contains | Stack | Origin | Phase |
|---|-----------|----------|-------|--------|-------|
| 1 | `queuecare-server` | API + Worker + Contracts | Node 24 · Express 5 · TS · Zod | `api.queuecare.in` | 1 |
| 2 | `queuecare-web` | Marketing, `/book/:slug`, `/a/:token` | Next.js 14 · TS · Tailwind | `queuecare.in` | 1 |
| 3 | `queuecare-crm` | Clinic staff console | React 18 · Vite · TS · Tailwind | `app.queuecare.in` | 1 |
| 4 | `queuecare-console` | Platform admin | React 18 · Vite · TS · Tailwind | `admin.queuecare.in` | 1 |
| 5 | `queuecare-mobile` | Practitioner app | RN CLI · TS · NativeWind | iOS / Android | **2** |

Package manager is **npm** throughout.

**Deployable processes: 5.** The server repo ships two — `src/index.ts` (API) and `src/worker.ts` (worker) — from one image with different entrypoints. They are split so a reminder backlog can never slow a booking, but they share repositories, models, and domain services, so splitting the repo would mean duplicating the entire data layer for no benefit.

**Why each boundary exists — these are not arbitrary splits:**

1. **`queuecare-web` is not "the marketing site".** It owns every patient-facing surface: marketing, the public booking page, and the tokenised patient/queue page. Booking pages must be server-rendered because ranking for local searches is free acquisition for the clinic, and it is the strongest reason they keep paying. An SPA cannot deliver that.

2. **`queuecare-crm` is a separate SPA** — no SEO requirement, long sessions, heavy interactivity. SSR would add cost for nothing.

3. **`queuecare-console` is a separate origin, not just a separate route.** It is the only client that reads across tenants. Sharing an origin with the CRM would mean an XSS in the receptionist's app — used all day on a shared front-desk PC — could reach a platform admin session, since same origin means same cookie scope. Separate origins make that boundary browser-enforced rather than code-enforced. It also carries mandatory TOTP, which cannot be applied to half an application.

4. **`queuecare-mobile` targets doctors, not patients.** Patients will not install an app for two visits a year; WhatsApp plus a web page already covers them. The doctor will — today's list between patients, one-tap status changes without walking to the front desk. Roughly six screens; everything low-frequency and high-consequence (staff, billing, settings, merge, export) deep-links out to the CRM in a browser. **It needs zero new endpoints**, which is the argument for settling the permission model in phase 1.

### 2.3.0 Shared toolchain

Identical in all five repos, so context-switching between them costs nothing:

| Tool | Configuration |
|------|--------------|
| TypeScript | `strict: true`. No `any` in committed code |
| ESLint | Shared base config; the no-raw-collection-access rule is server-only |
| Prettier | Formatting only — no stylistic ESLint rules that fight it |
| Husky + lint-staged | **pre-commit → lint-staged only** (format + lint changed files, target < 2s). **pre-push → typecheck + tests** |
| MongoDB 7 | Self-hosted in Docker. Only `queuecare-server` connects; clients never touch it |

The hook split matters more than it looks. Putting test suites in pre-commit makes every commit slow enough that someone starts passing `--no-verify`, and hooks that get bypassed protect nothing.

**State management — recommendation against Redux Toolkit.** In the CRM, the console, and the mobile app, nearly everything on screen is *server* state: appointments, patients, availability, queue position. Redux Toolkit manages client state well, but using it for server state means hand-writing cache invalidation, loading flags, refetch-on-focus, and optimistic rollback — all of which **TanStack Query** provides directly. Use TanStack Query for server state and React Context for the genuinely client-side slice (access token, active tenant, UI preferences). Add Redux Toolkit only if a concrete need appears; it likely will not at this scope.

### 2.3.1 Type sharing across repos

`contracts` lives at `src/contracts/` inside `queuecare-server`, so the backend has no versioning problem. The four clients do, and the resolution is **generate types, do not share code**:

- An npm script `generate:types` in the server repo emits a standalone `contracts.d.ts` from the Zod schemas
- That file is committed into each client repo
- `GET /version` returns the contracts hash the API was built against; clients check it on boot and show a hard banner on mismatch

Drift becomes visible in a diff rather than silent at runtime. A published private package would be cleaner in principle but adds a registry, versioning, and a publish step to every schema change — not worth it at this size.

```
queuecare-server/
├── src/
│   ├── index.ts               API entrypoint
│   ├── worker.ts              worker entrypoint
│   ├── contracts/             Zod schemas, types, permissions, transitions
│   ├── modules/               identity, tenancy, scheduling, appointments,
│   │                          patients, queue, notifications, billing,
│   │                          analytics, audit
│   ├── platform/              db, redis, queue, config, logging, errors, http
│   └── repositories/          the ONLY place with raw collection access
├── tests/
│   ├── isolation.spec.ts      blocks CI
│   └── booking-race.spec.ts   blocks CI
├── infra/docker-compose.yml
├── docs/                      PRD, RBAC addendum, ADRs
├── scripts/backup.sh, restore.sh
└── CLAUDE.md                  full version; clients carry a short pointer
```

Dev ports: api `4000`, web `3000`, crm `5173`, console `5174`.

### 2.3.2 Local development environment

**VS Code + the Claude Code extension**, with all repos open in one workspace.

| Concern | Setup |
|---------|-------|
| Editor | VS Code, one `.code-workspace` file listing all four phase-1 repos as folders |
| Agent | Claude Code extension, run per-repo — each has its own `CLAUDE.md` |
| Runtime | Node 24 LTS via nvm-windows, pinned with `.nvmrc` in every repo (Node 20 is EOL) |
| Infra | Docker Desktop — Mongo, Redis, and Caddy from `queuecare-server/infra/docker-compose.yml`. Never install Mongo or Redis natively |
| Package manager | npm |
| Parent folder | `queuecare/` on disk holding all repos as siblings — convenience only, not a workspace |
| Extensions | ESLint, Prettier, Tailwind CSS IntelliSense, MongoDB for VS Code, Thunder Client or REST Client |
| Env | `.env.example` committed in every repo; `.env` git-ignored |

Run one Claude Code session per repo rather than one across all of them. The invariants differ per surface, and a session with four codebases in context drifts faster.

### 2.4 Success criteria for the MVP phase

The MVP is considered validated if, within 90 days of first install:

- 10 clinics have completed onboarding and run ≥ 14 consecutive days of live bookings
- ≥ 3 clinics are paying
- Median measured no-show reduction ≥ 5 percentage points against baseline
- WhatsApp reminder delivery rate ≥ 95%

If no-show reduction is not measurable, the core value hypothesis is wrong and the product should pivot toward queue management alone.

---

## 3. Personas

**Priya — Front-desk receptionist (primary user, not the buyer)**
Handles walk-ins, phone bookings, payments, and patient queries simultaneously. Moderate digital literacy; fast on WhatsApp, slower on unfamiliar web forms. Her adoption decides everything. If any core action takes more clicks than her paper register, she reverts to paper and the account churns silently.
*Design implication:* one-screen booking, keyboard-first, phone-number-as-primary-key, no mandatory fields beyond name and phone.

**Dr. Sharma — Clinic owner (buyer, light user)**
Sees 25–40 patients daily. Opens the product perhaps twice a week, usually on mobile. Cares about revenue, no-shows, and not having to think about software.
*Design implication:* the weekly WhatsApp digest is his primary interface, not the dashboard.

**Ramesh — Patient (highest volume, zero onboarding)**
Books through a link, receives reminders, checks queue position. Will never install anything or create a password.
*Design implication:* all patient surfaces are tokenised public URLs. No login, ever.

---

## 4. MVP scope

Prioritised as **P0** (no launch without it), **P1** (needed within 6 weeks of launch), **P2** (deferred, listed to prevent re-litigation).

### 4.1 P0 — Launch blocking

| ID | Capability | Notes |
|----|-----------|-------|
| F1 | Clinic onboarding: clinic profile, practitioners, working hours, slot duration, holidays | Self-serve, < 10 min |
| F2 | Staff auth with roles (Owner, Receptionist) | Email + password, JWT sessions |
| F3 | Appointment CRUD with conflict prevention | Hard guarantee of no double-booking (see ADR-003) |
| F4 | Patient records: name, phone, DOB, gender, notes | Phone is the natural key within a tenant |
| F5 | Day view (agenda) and week view | Day view is the receptionist's home screen |
| F6 | Walk-in capture | Walk-ins are 40–60% of volume; must not be a second-class path |
| F7 | Appointment lifecycle: `scheduled → confirmed → arrived → in_progress → completed / no_show / cancelled` | Drives all metrics |
| F8 | WhatsApp: booking confirmation, 24h reminder, 2h reminder | Utility templates via Cloud API, direct |
| F9 | Patient self-service page (tokenised link): view, confirm, cancel, reschedule | No auth |
| F10 | Live queue: patient sees position and ETA | The visible differentiator |
| F11 | Owner dashboard: appointments, no-show %, revenue, top hours | Read-only, 5 tiles |
| F12 | Public booking page per clinic | `/book/:clinicSlug` |
| F13 | Subscription billing: 14-day trial, then Razorpay subscription | Gate on trial expiry, not on feature |
| F14 | Audit log of who changed what | Required for trust and for support triage |

### 4.2 P1 — Fast follow

- Payment collection at the clinic (cash/UPI marking, daily reconciliation view)
- Owner weekly digest on WhatsApp
- Configurable reminder timing and templates per clinic
- Recurring appointments (physio, dental follow-ups)
- CSV import of existing patient list
- Waitlist with auto-fill on cancellation
- Practitioner-level leave and blocked slots

### 4.3 P2 — Deferred (documented, not scheduled)

Multi-branch, prepaid deposits to secure slots, IVR reminder fallback, review-request automation, patient documents/file upload, staff shift rostering, referral tracking.

---

## 5. Core user journeys

### 5.1 Receptionist books an appointment (the 15-second path)

1. Types phone number into a single search box on the day view.
2. System matches an existing patient, or shows "New patient — Ramesh?" inline.
3. Available slots for the selected practitioner render as chips for today and tomorrow.
4. Click slot → appointment created → WhatsApp confirmation dispatched asynchronously.

Design constraints: no modal stack, no page navigation, no mandatory email, no captcha. Slot chips must render from cached availability so there is no perceived latency between selecting a patient and seeing slots.

### 5.2 Patient books themselves

Public link (WhatsApp bio, Google Business profile, clinic poster) → select practitioner and slot → enter name and phone → OTP verification → confirmation message. OTP is required here and only here; it is the only defence against public-form abuse.

### 5.3 Reminder and confirmation loop

At T-24h and T-2h, a scheduled job dispatches a template message with Confirm and Cancel buttons. A confirm response moves the appointment to `confirmed`; a cancel moves it to `cancelled` and, if the waitlist feature is live, triggers backfill. Every state change writes to the audit log with the actor recorded as `patient:<appointmentId>`.

### 5.4 Live queue

The receptionist marks a patient `arrived` on entry, and `in_progress` when the patient enters the consultation room. Completing one appointment recomputes ETAs for everyone behind it in that practitioner's queue and pushes the update to open patient pages. The patient page shows position, ETA, and a "leave and come back" reassurance line.

---

## 6. Domain model

### 6.1 Entities

```
Identity (global — a person who can log in, one per human)
 └── Membership (tenant-scoped: role, optional practitionerId)

Tenant (Clinic)
 ├── Memberships                      OWNER | MANAGER | PRACTITIONER | RECEPTIONIST
 ├── Practitioners                    a BOOKABLE RESOURCE, not a user; identityId may be null
 ├── Schedules                        weekly recurring availability per practitioner
 ├── ScheduleExceptions               leave, holidays, ad-hoc blocks
 ├── Patients                         phone indexed, NOT unique (families share numbers)
 ├── Appointments                     the central aggregate
 ├── QueueEntries                     derived from arrived/in_progress appointments
 ├── Notifications                    outbound message log with delivery state
 ├── Subscription                     plan, status, Razorpay refs
 └── AuditEvents                      append-only
```

### 6.2 Appointment state machine

```
                ┌──────────────┐
                │  scheduled   │◄──── created (staff or patient)
                └──────┬───────┘
          confirm ┌────┴────┐ cancel
                  ▼         ▼
           ┌───────────┐  ┌───────────┐
           │ confirmed │  │ cancelled │ (terminal)
           └─────┬─────┘  └───────────┘
        arrived  │
                 ▼
           ┌───────────┐   no-show sweep (T+30m, not arrived)
           │  arrived  │            │
           └─────┬─────┘            ▼
      start      │            ┌───────────┐
                 ▼            │  no_show  │ (terminal)
          ┌─────────────┐     └───────────┘
          │ in_progress │
          └──────┬──────┘
                 ▼
          ┌─────────────┐
          │  completed  │ (terminal)
          └─────────────┘
```

Transitions are enforced server-side by an explicit transition table, not by client-supplied status values. Illegal transitions return `409 Conflict`. `no_show` is set by a scheduled sweep 30 minutes past slot start when the appointment is not `arrived`, and is manually reversible by staff for 24 hours (misclassification will happen and must be cheap to fix, since this field drives the metric we sell on).

### 6.3 Key collections (MongoDB)

```js
// patients — NOTE: phone is indexed, NOT unique. One number serves a whole family.
{
  _id, tenantId,
  phone,                               // index only; uniqueness would force fake numbers
  isPrimaryContact: Boolean,
  relationToPrimary: 'self' | 'child' | 'spouse' | 'parent' | 'other',
  name, dob, gender
}
// index: { tenantId: 1, phone: 1 }   — non-unique

// appointments
{
  _id, tenantId,                       // tenantId on EVERY document, non-negotiable
  practitionerId, patientId,
  startAt: ISODate,                    // always UTC
  endAt: ISODate,
  bookingIndex: Number,                // 0 .. slotCapacity-1 — permits configured overbooking
  status: 'scheduled',
  source: 'staff' | 'public' | 'walk_in',
  bookingToken: 'hashed',              // patient self-service access
  arrivedAt, startedAt, completedAt,
  feeAmount, paymentStatus,
  createdBy, createdAt, updatedAt, version
}

// Indexes
{ tenantId: 1, practitionerId: 1, startAt: 1 }
{ tenantId: 1, startAt: 1, status: 1 }              // day view
{ tenantId: 1, patientId: 1, startAt: -1 }          // patient history
{ tenantId: 1, practitionerId: 1, startAt: 1, bookingIndex: 1 }
  unique, partialFilterExpression: { status: { $nin: ['cancelled','no_show'] } }
```

That partial unique index is the double-booking guarantee. See ADR-003.

---

## 7. Architecture

### 7.1 System diagram

```
                    ┌──────────────────────────────────────┐
                    │            Clients                    │
                    │  Staff PWA (React)                    │
                    │  Patient page (React, tokenised)      │
                    │  Public booking page (SSR for SEO)    │
                    └───────────────┬──────────────────────┘
                                    │ HTTPS
                    ┌───────────────▼──────────────────────┐
                    │   Nginx / Caddy — TLS, rate limit     │
                    └───────────────┬──────────────────────┘
                                    │
                    ┌───────────────▼──────────────────────┐
                    │   Node.js API (Express 5)              │
                    │   ├── tenant resolution middleware    │
                    │   ├── auth + RBAC                     │
                    │   ├── domain services                 │
                    │   └── WebSocket gateway (queue)       │
                    └───┬──────────┬──────────┬────────────┘
                        │          │          │
              ┌─────────▼──┐ ┌─────▼─────┐ ┌──▼──────────────┐
              │  MongoDB   │ │   Redis   │ │  BullMQ workers │
              │  (primary) │ │ cache +   │ │  ├─ reminders   │
              │            │ │ pub/sub + │ │  ├─ no-show     │
              │            │ │ queues    │ │  ├─ digests     │
              └────────────┘ └───────────┘ │  └─ webhooks    │
                                            └──┬──────────────┘
                                               │
                    ┌──────────────────────────▼─────────────┐
                    │  External: WhatsApp Cloud API (direct), │
                    │  Interakt / Gupshup), Razorpay, Resend  │
                    │  Sentry, Better Stack                   │
                    └────────────────────────────────────────┘
```

### 7.2 Stack

| Layer | Choice | Rationale |
|-------|--------|-----------|
| Frontend (crm, console) | React 18 + Vite + TypeScript + Tailwind + TanStack Query | Query handles cache invalidation and optimistic updates, which is most of the receptionist UX |
| Frontend (web) | Next.js 14 + TypeScript + Tailwind | SSR for the booking page; SEO is the point |
| Mobile (phase 2) | React Native CLI + TypeScript + NativeWind | NativeWind keeps Tailwind class vocabulary shared with the web clients |
| Toolchain (all repos) | TypeScript strict, ESLint, Prettier, Husky + lint-staged | pre-commit runs lint-staged only; typecheck and tests run pre-push |
| Backend | Node 24 + Express 5 + TypeScript + Zod | Express 5 propagates async errors natively. Add a Zod validation middleware from `packages/contracts`, a typed async handler wrapper, helmet, express-rate-limit on a Redis store, and pino-http |
| Database | MongoDB 7, self-hosted in Docker | **Not Atlas.** M0 free is 512MB with no backups; M10 at ~$57/mo would consume the first customers' revenue. Revisit past ~50 clinics |
| Cache / queue | Redis 7 (Upstash or self-hosted) | BullMQ backing store, availability cache, pub/sub for queue updates |
| Jobs | BullMQ | Delayed jobs, retries with backoff, dead-letter queue |
| Realtime | Socket.IO, Redis adapter | Queue updates; falls back to polling cleanly |
| Auth | JWT access (15 min) + refresh in httpOnly cookie | Standard, no vendor lock-in |
| Payments | Razorpay Subscriptions | UPI mandates and autopay are essential for the Indian SMB segment |
| Messaging | WhatsApp Cloud API, direct | No BSP platform fee (₹1,000–3,000/mo saved). You handle template submission and webhooks yourself — tractable, and material at three customers |
| Hosting | Single VPS (Hetzner/DigitalOcean, 4 vCPU / 8GB) + Docker Compose | Serves 100+ clinics comfortably; migrate to managed containers when it stops fitting |
| CI/CD | GitHub Actions → build image → deploy over SSH | Simple and debuggable |
| Observability | Sentry, Pino → Better Stack, `/healthz` + uptime monitor | Non-optional at MVP |

### 7.3 Service decomposition (modular monolith)

One deployable, clear internal boundaries. Each module exposes a service interface; cross-module access goes through that interface, never through another module's repository layer.

```
src/
  modules/
    identity/       auth, users, roles, sessions
    tenancy/        clinic config, onboarding, subscription state
    scheduling/     practitioners, schedules, availability, slot generation
    appointments/   lifecycle, conflict prevention, walk-ins
    patients/       records, dedupe, search
    queue/          live queue, ETA calculation, realtime push
    notifications/  templates, dispatch, delivery webhooks, retries
    billing/        Razorpay integration, plan gating
    analytics/      aggregation, dashboard, digests
    audit/          append-only event log
  platform/
    db/ redis/ queue/ config/ logging/ errors/ http/
```

Deliberately **not** microservices. At this scale, distributed transactions and cross-service debugging cost far more than the modularity gains. The boundaries above are what allow extraction later if any module actually needs independent scaling — `notifications` is the only realistic candidate.

### 7.4 Data isolation

Every tenant-scoped document carries `tenantId`. Enforcement is layered:

1. Tenant resolution middleware extracts `tenantId` from the JWT and attaches it to the request context.
2. A repository base class injects `tenantId` into every query and every write. Application code cannot construct a raw unfiltered query through the sanctioned path.
3. A lint rule plus a code-review checklist item flags direct `collection.find()` calls outside repositories.
4. An integration test suite asserts cross-tenant access returns 404 for every resource-fetching endpoint. This suite runs on every PR and is the single most important test file in the repo.

---

## 8. Architecture decision records

Each decision lives in its own file under [`adr/`](adr/), recording the alternatives that were rejected and why. When a session proposes something this table forbids, the ADR is the answer rather than a fresh debate.

| ID | Decision | Rejected alternative |
|----|----------|---------------------|
| [ADR-001](adr/adr-001-shared-schema-multitenancy.md) | Shared DB, shared schema, `tenantId` discriminator | Database per tenant |
| [ADR-002](adr/adr-002-schedule-rules-not-slots.md) | Store schedule rules, generate slots on demand | Materialise slot documents |
| [ADR-003](adr/adr-003-booking-concurrency.md) | Partial unique index including `bookingIndex` | Redis lock; transaction |
| [ADR-004](adr/adr-004-utc-storage.md) | UTC storage, tenant timezone at the boundary | Store local time |
| [ADR-005](adr/adr-005-notifications-as-jobs.md) | Notifications are queued jobs | Inline HTTP on write |
| [ADR-006](adr/adr-006-queue-eta-ewma.md) | EWMA of actual consultation duration | Static slot length; ML model |
| [ADR-007](adr/adr-007-patient-token-identity.md) | Patient identity is a signed token | Patient accounts |
| [ADR-008](adr/adr-008-practitioner-is-a-resource.md) | A practitioner is a resource, not a user | Practitioner extends User |
| [ADR-009](adr/adr-009-whatsapp-cloud-api-direct.md) | WhatsApp Cloud API direct | A BSP platform |
| [ADR-010](adr/adr-010-clinical-records-excluded.md) | Clinical records excluded; no cross-clinic sharing | Visit notes at MVP; private exchange |

ADR-008 through ADR-010 were decided in conversation but never written into this document; they are recorded in `adr/` for the first time.

Two carry blocking tests: **ADR-001** → `tests/isolation.spec.ts`, **ADR-003** → `tests/booking-race.spec.ts`. Neither may go red.

## 9. Key API surface

`/api/v1`, JSON, JWT bearer auth except where noted.

```
POST   /auth/register                       create clinic + owner
POST   /auth/login
POST   /auth/refresh

GET    /clinic                              profile + settings
PATCH  /clinic

GET    /practitioners
POST   /practitioners
PUT    /practitioners/:id/schedule
POST   /practitioners/:id/exceptions        leave / blocked slots

GET    /availability?practitionerId&from&to  generated slots
GET    /patients?search=<phone|name>
POST   /patients

GET    /appointments?date&practitionerId     day view
POST   /appointments                         Idempotency-Key required
PATCH  /appointments/:id/status              validated transition
PATCH  /appointments/:id/reschedule
DELETE /appointments/:id                     soft cancel

GET    /queue/:practitionerId                current queue + ETAs
GET    /analytics/summary?from&to

POST   /billing/subscribe
POST   /webhooks/razorpay                    signature-verified, public
POST   /webhooks/whatsapp                    signature-verified, public

# Unauthenticated patient / public surfaces
GET    /public/clinics/:slug
GET    /public/clinics/:slug/availability
POST   /public/bookings                      OTP-gated, rate-limited
GET    /public/appointments/:token
POST   /public/appointments/:token/confirm
POST   /public/appointments/:token/cancel
```

**Cross-cutting API rules**

- All mutating endpoints accept an `Idempotency-Key` header; the key and its response are stored in Redis for 24 hours. Public booking and appointment creation *require* it — flaky mobile networks on the patient path produce genuine duplicate submissions.
- Errors follow a single envelope: `{ error: { code, message, details } }`. `code` is a stable machine-readable string; `message` is never shown raw to a patient.
- Webhooks verify signatures before any parsing, respond `200` within 2 seconds, and hand off to a queue. Never process a webhook inline.
- Pagination is cursor-based on `(startAt, _id)`.

---

## 10. Non-functional requirements

| Category | Requirement |
|----------|-------------|
| Availability | 99.5% monthly. Clinic hours (08:00–22:00 IST) are the critical window; deploys are restricted to 23:00–06:00 IST |
| Latency | p95 < 300 ms for read endpoints; p95 < 500 ms for appointment creation; day view interactive < 1.5 s on 4G |
| Scale target | 200 clinics, 10k appointments/day, 30k messages/day — comfortably within a single 4 vCPU VPS |
| Message delivery | ≥ 95% delivery rate; reminder dispatched within 5 min of scheduled time |
| Backups | Daily automated MongoDB snapshot, 30-day retention, **restore tested monthly** — an untested backup is not a backup |
| RTO / RPO | RTO 4 hours, RPO 24 hours |
| Browser support | Chrome/Safari/Firefox last 2 versions; Android Chrome ≥ 100 |
| Accessibility | Keyboard-navigable booking flow; WCAG AA contrast; the receptionist path must be fully operable without a mouse |

---

## 11. Security and compliance

### 11.1 Baseline controls

- TLS 1.2+ everywhere; HSTS enabled
- Passwords hashed with argon2id
- Encryption at rest on the volume; field-level encryption for patient phone and DOB
- Rate limits: 5 OTP requests per phone per hour; 100 req/min per authenticated session; 20 req/min per IP on public booking
- OTP: 6 digits, 10-minute expiry, 5-attempt lockout, hashed at rest
- Secrets in environment variables via Doppler or SOPS; never committed
- Dependency scanning via Dependabot; `npm audit` gate in CI
- Audit log is append-only and covers every appointment status change, patient record edit, and staff permission change

### 11.2 DPDP Act 2023 (India)

The Digital Personal Data Protection Act applies. Health data is personal data; the clinic is the Data Fiduciary and QueueCare is a Data Processor. MVP obligations:

- **Consent notice** at the point of collection on the public booking form, in plain language, covering purpose and retention
- **Data Processing Agreement** template offered to every clinic at onboarding
- **Purpose limitation** — appointment data is used only for scheduling and reminders; no secondary use, no cross-tenant model training
- **Erasure** — a patient deletion endpoint that anonymises rather than hard-deletes, preserving appointment counts for the clinic's own analytics while removing identifiers
- **Retention** — patient records purged 36 months after last appointment unless the clinic configures otherwise
- **Breach notification** — a documented internal runbook with a named responder, even if that responder is you

Not required at MVP but worth noting in the roadmap: ISO 27001 and a SOC 2 Type I become relevant only when selling to chains.

### 11.3 Explicitly out of scope

Not an EMR, so no requirement to comply with EMR Standards for India 2016. Do not store diagnoses, prescriptions, or lab results — doing so changes the regulatory posture materially. This constraint should be enforced in code review: no free-text clinical field beyond a short non-clinical `note`.

---

## 12. Observability

**Logging.** Pino, structured JSON, every line carrying `requestId`, `tenantId`, and `userId`. Patient phone numbers are redacted at the serialiser level, not at call sites.

**Metrics.** Track from day one: appointments created per hour; WhatsApp delivery success rate; job queue depth and age of oldest job; slot-generation p95; `409 SLOT_TAKEN` rate (a sudden rise means a UI race condition); active tenants in the last 7 days.

**Alerting.** Page on: queue depth > 500, delivery rate < 90% over 15 minutes, API 5xx rate > 1%, health check failing for 2 minutes.

**Product analytics.** PostHog, self-hosted. The event that matters most is `appointment_created` segmented by `source`, because it tells you whether the receptionist has actually adopted the tool or is only entering walk-ins after the fact.

---

## 13. Delivery plan

Ten weeks, assuming one engineer at roughly 20 hours per week.

| Weeks | Milestone | Exit criteria |
|-------|-----------|---------------|
| 1–2 | Foundation | Repo, Docker Compose, CI, auth, tenancy middleware, cross-tenant isolation test suite green |
| 3–4 | Scheduling core | Practitioners, schedule rules, slot generation, appointment CRUD, conflict index proven under a concurrent-write test |
| 5 | Receptionist UX | Day view, 15-second booking path, walk-in flow, status transitions. **Usability-test with one real receptionist before proceeding** |
| 6 | Notifications | Cloud API integration, template approval submitted early (approval takes 3–7 days — start in week 4), reminder jobs, delivery webhooks, retry and DLQ |
| 7 | Patient surfaces | Public booking page, OTP, tokenised appointment page, confirm/cancel |
| 8 | Queue + analytics | Live queue, EWMA ETA, WebSocket push, owner dashboard |
| 9 | Billing + hardening | Razorpay subscriptions, trial gating, rate limits, Sentry, backups with a tested restore, load test |
| 10 | Pilot | 3 friendly clinics live, daily support contact, baseline no-show captured before switch-on |

**Critical path note:** WhatsApp template approval is the highest-variance dependency and is not under your control. Submit templates in week 4, not week 6. Build a mock `MessageProvider` implementation behind the same interface so development is never blocked on approval.

---

## 14. Risks

| Risk | Likelihood | Impact | Mitigation |
|------|-----------|--------|------------|
| Receptionist reverts to paper | High | Critical | Week-5 usability test with a real receptionist; instrument time-to-book; on-site observation during pilot |
| WhatsApp template rejection or policy change | Medium | High | Submit early; keep templates strictly utility-category; build SMS fallback adapter behind the same interface |
| No measurable no-show reduction | Medium | Critical | Capture baseline before switch-on; if unmoved after 30 days across 3 clinics, pivot to queue management as the primary value prop |
| Clinics demand EMR before paying | High | Medium | Position explicitly as complementary; expect to lose some deals; do not extend scope during MVP |
| Cross-tenant data leak | Low | Critical | Four-layer enforcement (§7.4); isolation test suite blocking on every PR |
| Solo-founder support load at scale | High | Medium | Self-serve onboarding, in-app help, WhatsApp support with defined hours; cap pilot at 10 clinics |
| Payment failures on UPI autopay mandates | Medium | Medium | 7-day grace period, dunning sequence, never lock out mid-clinic-day |

---

## 15. Open questions

1. **Pricing model** — flat ₹1,499/clinic/month, or per-practitioner? Per-practitioner scales revenue with value but penalises the exact 2–3 doctor clinics we target. *Recommendation: flat, with a fair-use cap of 5 practitioners; revisit after 20 paying clinics.*
2. **Who owns the WhatsApp number** — shared QueueCare sender, or the clinic's own WABA? Shared is faster to onboard; own-number is far better for trust and deliverability. *Recommendation: shared for the trial, own-number as a paid onboarding step.*
3. **Should walk-ins consume slots** — or occupy a parallel queue? This materially changes the queue ETA model. *Needs field observation during pilot.*
4. **No-show baseline** — most clinics cannot state their current rate. How do we establish a credible before-figure? *Options: two weeks of shadow data entry before reminders are enabled, or accept self-reported baselines with the accuracy caveat stated.*
5. **Cancellation window policy** — configurable per clinic, or fixed? Fixed is simpler; clinics will ask for configurability within a month.

---

## 16. Appendix — portfolio framing

If this is also a portfolio artifact, the elements that read as senior-level are: the ADRs with rejected alternatives stated, the concurrency guarantee in ADR-003, the multi-layer tenant isolation with a blocking test suite, the idempotency treatment on both API and job layers, the timezone decision made against the easy shortcut, and the explicit non-goals list. Those demonstrate judgement under constraint, which is what the role is actually assessed on. Feature count does not.

Include in the repo: this document, an `docs/architecture/` folder with the ADRs split into individual files, a load-test report with real numbers on real hardware, and a short README section on what you would do differently at 10× scale.

---

## 17. Revision log

**v0.2 — amendments applied.** This document now incorporates the corrections from the identity/RBAC addendum. It is the single source of truth; where the addendum's Part F lists an amendment, it has been applied here.

| Change | Section |
|--------|---------|
| Application inventory added — 5 repos (4 phase-1, 1 phase-2) | §2.3 (new) |
| Type sharing via generated `.d.ts`, not a published package | §2.3.1 (new) |
| Local dev environment: VS Code + Claude Code extension, npm, Docker | §2.3.2 (new) |
| Shared toolchain locked; TanStack Query over Redux Toolkit for server state | §2.3.0 (new), §7.2 |
| `Users` → `Identity` + `Membership`; practitioner decoupled from login | §6.1 |
| Patient phone uniqueness **removed** — families share numbers | §6.1, §6.3 |
| `bookingIndex` added; unique index revised to permit overbooking | §6.3, ADR-003 |
| Fastify → Express 5, with the middleware Fastify was providing | §7.1, §7.2 |
| pnpm workspace → npm, separate repo per client surface | §2.3 |
| MongoDB Atlas M10 → self-hosted in Docker | §7.2 |
| WhatsApp BSP → Cloud API direct | §7.2, ADR-005, §13 |

**Still open, deliberately:** clinical records and visit notes remain out of scope (§2.2, §11.3) by decision, not oversight. Revisit after 50 paying clinics. Cross-clinic record sharing is rejected outright — if it ever becomes strategic, the path is ABDM HIP compliance, not a private exchange.

**Before session one:** copy the ten invariants from the build blueprint into `CLAUDE.md` at the repo root. They are easy to violate one file at a time and expensive to repair afterwards.

---

### v0.2a — 2026-12-23

| Change | Section |
|--------|---------|
| **Node 20 → Node 24 LTS** (Node 20 reached EOL March 2026) | §2.3, §2.3.2, §7.2 |
| Version header corrected to 0.2 — the v0.2 amendments were applied in August but the header was never updated | header |
| Instruction added: do not pin library versions from this document | header |
| §8 replaced with an index; ADRs split into `docs/adr/`, one file per decision | §8 |
| ADR-008, ADR-009, ADR-010 written up for the first time | `docs/adr/` |
