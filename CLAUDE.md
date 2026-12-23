# QueueCare — Engineering Rules

Read this before every task. These rules hold in every file and every session.

## What this is

A scheduling and patient-communication SaaS for small Indian clinics (1–3 practitioners). It reduces no-shows via WhatsApp reminders and gives patients a live queue position. **It is not an EMR** and must never become one.

Primary user is the receptionist. Primary buyer is the doctor. If the receptionist finds it slower than her paper register, the account churns — regardless of how good anything else is.

## Repository

**This file lives in `queuecare-server`.** Package manager is **npm**. Five repos total; this one contains the API, the worker, and contracts.

```
queuecare-server/       ← you are here
├── src/index.ts        API entrypoint          (port 4000)
├── src/worker.ts       BullMQ consumers        (no ingress)
├── src/contracts/      Zod schemas, types, permissions, transition table
├── src/modules/        identity, tenancy, scheduling, appointments, patients,
│                       queue, notifications, billing, analytics, audit
├── src/platform/       db, redis, queue, config, logging, errors, http
├── src/repositories/   the ONLY place with raw collection access
├── tests/              isolation.spec.ts, booking-race.spec.ts — both block CI
└── infra/docker-compose.yml
```

API and worker ship from one image with different start commands. They share repositories, models, and domain services — do not split them.

Client repos (separate, each with a short CLAUDE.md pointing here):

| Repo | Stack | Origin | Phase |
|---|---|---|---|
| `queuecare-web` | Next.js App Router | `queuecare.in` | 1 |
| `queuecare-crm` | React + Vite SPA | `app.queuecare.in` | 1 |
| `queuecare-console` | React + Vite SPA | `admin.queuecare.in` | 1 |
| `queuecare-mobile` | React Native CLI | iOS / Android | 2 |

**Type sharing:** `npm run generate:types` emits a standalone `contracts.d.ts` that each client repo commits. `GET /version` returns the contracts hash so clients can banner on mismatch. Contracts is a local folder here — never publish it as a package.

**Runtime: Node 24 LTS.** Node 20 is end-of-life as of March 2026 — if any doc in `docs/` still says Node 20, the doc is stale and this line wins. Do not pin library versions from `docs/`; those were written in August 2026. Install current majors and let official scaffolders choose.

Stack: TypeScript, Express 5, MongoDB 7 (self-hosted Docker), Redis 7, BullMQ, Socket.IO, Razorpay, WhatsApp Cloud API direct. Dev tooling: `tsx` for watch mode, `vitest` for tests, ESLint flat config.

Dev ports: api 4000, web 3000, crm 5173, console 5174.

**Local dev:** Windows host, VS Code + Claude Code extension, one session per repo. Node 24 via nvm-windows (`.nvmrc`). Mongo, Redis, Caddy from Docker with **named volumes, never bind mounts**. Inline env vars (`NODE_ENV=test vitest`) do not work in PowerShell — keep env in `.env` files or use `cross-env`.

---

## The ten invariants

These are not style preferences. Each is cheap to hold now and expensive to repair later.

### R01 — Every tenant-scoped query goes through the repository base class
No raw `collection.find()` / `updateOne()` / `deleteOne()` outside `repositories/`. The base class injects `tenantId` into every query and every write. A missing `tenantId` filter is a data breach, not a bug.

Enforced structurally: every collection handle comes from `src/platform/db/collections.ts`, and `no-restricted-imports` forbids importing that module outside `src/repositories/`. Do not weaken this rule by pattern-matching method names instead — `Array.prototype.find` is everywhere and the false positives make the rule useless.

### R02 — Never branch on role strings in application code
Only `can(ctx, 'appointment:cancel')`, which returns `'all' | 'own' | null`. `if (user.role === 'OWNER')` anywhere outside the permission module is a defect. Scope resolution (`own` adds `practitionerId` to the filter) happens in the repository layer, never in controllers.

### R03 — All timestamps stored UTC
Tenant timezone (`Asia/Kolkata`) applied only at render and at schedule-rule evaluation, via `date-fns-tz`. "Today" is a computed tenant-timezone range, never a UTC day. This is a frequent source of off-by-one bugs — write tests for day boundaries.

### R04 — Job payloads carry identifiers, never snapshots
`{ appointmentId, type }` and nothing else. The worker re-reads current state at execution and aborts if the status is terminal. Snapshotting the appointment time or patient name at enqueue means a rescheduled appointment sends a reminder for the old time — the most common bug in scheduled-notification systems.

### R05 — Status transitions validate server-side against the transition table
The table lives in `src/contracts/`. Client-supplied status values are input, not authority. Illegal transitions return `409`.

### R06 — Status timestamps are assigned by the server
Never trust a client clock for `arrivedAt`, `startedAt`, or `completedAt`. Front-desk PC clocks are frequently wrong.

### R07 — Patient phone is indexed, NOT unique
One number serves an entire family in this market. Enforcing uniqueness forces receptionists to invent fake numbers, which corrupts the data silently and permanently. Phone search returns all patients on that number so the UI can show a chooser.

### R08 — No clinical free-text fields
No diagnoses, prescriptions, lab results, or treatment notes. Storing clinical content makes this a medical record and changes the regulatory posture of the entire product. A short non-clinical `note` field is the limit.

### R09 — All mutating endpoints accept `Idempotency-Key`
Required on appointment creation and public booking. Key plus response cached in Redis for 24h. Flaky mobile networks produce genuine duplicate submissions.

### R10 — The platform namespace never touches the tenant repository base class
`platformAdmins` is a separate collection outside the tenant model, with a separate JWT audience, separate middleware, and its own route namespace `/api/v1/platform/*`. It must not be able to read patient data — aggregate counts only. There is no sanctioned bypass of R01.

---

## Two tests that must never go red

**`tests/isolation.spec.ts`** — for every resource type, a request authenticated as tenant A receives `404` (not `403`) for a resource belonging to tenant B. This blocks CI.

**`tests/booking-race.spec.ts`** — 20 simultaneous booking requests at one slot with `slotCapacity: 3`. Exactly 3 succeed, 17 return `409`. This blocks CI.

If either fails, stop and fix it before writing anything else.

---

## Decisions already made — do not relitigate

| Decision | Do not propose |
|---|---|
| Shared DB, shared schema, `tenantId` discriminator | Database per tenant |
| Schedule stored as weekly rules, slots generated on demand + cached 60s | Materialising slot documents |
| Unique partial index on `(tenantId, practitionerId, startAt, bookingIndex)` excluding `cancelled`/`no_show` | Redis locks or transactions for booking |
| A practitioner is a **bookable resource**, not a user. `identityId` may be null | Practitioner extends User |
| Identity (global) → Membership (tenant, holds role) → Practitioner (tenant, resource) | Collapsing these |
| Patient auth is a signed HMAC token in the URL, scoped to one appointment | Patient accounts or logins |
| Queue ETA from an EWMA of actual consultation duration, α = 0.3, clamped at 3× slot | Static slot duration; an ML model |
| WhatsApp Cloud API direct | A BSP platform |
| Modular monolith | Microservices |
| Clinical records and cross-clinic sharing are out of scope | Adding visit notes "just a small text field" |

`bookingIndex` exists because Indian OPD clinics deliberately book several patients into one nominal slot — the slot is an arrival window, not an exclusive reservation.

---

## Conventions

- **Toolchain, identical in all five repos:** TypeScript `strict: true` + `noUncheckedIndexedAccess`, ESLint flat config, Prettier, Husky + lint-staged. Hooks: **pre-commit runs lint-staged only** (format + lint changed files, under ~2s); **pre-push runs typecheck + tests**. Never put the test suites in pre-commit — slow commits lead to `--no-verify`, and bypassed hooks protect nothing.
- **State in clients:** TanStack Query for all server state; React Context for the client-only slice (access token, active tenant, UI preferences). Do not add Redux Toolkit.
- **Styling:** Tailwind in web/crm/console, NativeWind in mobile — same class vocabulary across all four clients.
- Error envelope: `{ error: { code, message, details } }`. `code` is a stable machine-readable string; `message` is never shown raw to a patient.
- Express 5 (async errors propagate natively — no `express-async-errors`). Validation via a Zod middleware reading schemas from `src/contracts/`. Controllers return values through a typed async handler wrapper rather than calling `res.json` directly.
- Pagination is cursor-based on `(startAt, _id)`.
- Webhooks: verify the signature **before** parsing, respond `200` within 2s, hand off to a queue. Never process inline.
- Logs are Pino JSON with `requestId`, `tenantId`, `userId`. Phone and email are redacted at the serialiser, not at call sites.
- Access tokens live in memory only. Never `localStorage`. Refresh token is an httpOnly cookie scoped to the app origin.
- `GET /me` returns the resolved permission list so clients can hide unavailable controls. **This is UX, never the only check.**

## Code style

Write like an experienced engineer who expects to maintain this in two years. Optimise for the next person reading it — not for cleverness, and not for defensive completeness.

**Do:**
- Boring, obvious names. `findActiveMembership`, not `getMembershipData`. Use the domain vocabulary from the PRD — practitioner, membership, slot, walk-in, no-show — everywhere, including local variables.
- Early returns instead of nested conditionals. Guard clauses at the top; the happy path unindented at the bottom.
- The same shape for every module: `routes.ts`, `service.ts`, `repository.ts`, `types.ts`. Predictable structure beats locally optimal structure — someone opening `patients/` should already know where things are from having read `appointments/`.
- Comments explain **why**, never what. `// Retry is bounded by slotCapacity: a duplicate key here means a concurrent booking took this index` is useful. `// loop through appointments` is noise.
- Handle errors where you can actually do something about them. Let everything else reach the error middleware.
- Delete dead code. Do not comment it out.
- Keep files under ~300 lines. Past that, a file is usually doing two things.

**Do not:**
- Add an abstraction for one implementation. No interface, factory, or base class until there is a second real case. `MessageProvider` is the deliberate exception — it has three implementations by design.
- Wrap everything in `try/catch`. A catch that logs and rethrows is worse than no catch; a catch that swallows the error is a bug.
- Write JSDoc that restates the TypeScript signature.
- Create a `utils.ts` dumping ground. Put helpers beside what uses them, or in a named module (`dates.ts`, `phone.ts`).
- Mix `.then()` and `await`. Always `await`.
- Add configuration options nobody asked for, or "flexibility" for requirements that do not exist.
- Leave `console.log`. Use the Pino logger — `no-console` is an ESLint error.
- Use barrel files that re-export everything — they hide dependencies and slow the typechecker.

**The test:** a competent developer joining in month six should open any file and understand it without asking questions. If a piece of code needs a paragraph to justify its structure, simplify the structure.

## Anti-goals for MVP

EMR, prescriptions, pharmacy, inventory, insurance claims, teleconsultation, ABDM integration, multi-branch hierarchy, native patient app. Model the data so none of these is precluded; build none of them.

## When something here conflicts with a request

Say so and cite the rule. These were decided against real alternatives — `docs/` has the reasoning. If a rule genuinely needs to change, that is a deliberate amendment to the ADR, not an inline exception in one file.
