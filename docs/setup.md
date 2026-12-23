# QueueCare — Boilerplate Setup Plan

**Scope:** getting all five repositories to a verified "it runs clean" state, before M01 writes any domain code.
**Target:** Windows host, VS Code + Claude Code extension, npm.
**Estimated time:** ~3 hours for the four phase-1 repos, done once.

---

## 0. Corrections to the earlier docs

Four months have passed since the architecture docs were written. Two things in them are now wrong:

| Doc says | Reality (Dec 2026) | Action |
|---|---|---|
| **Node 20 LTS** | **Node 20 is EOL** — last updated March 2026. Current LTS lines are 22, 24, 26 | Use **Node 24 LTS**. It is 19 months old, so every tool in the stack supports it; Node 26 is the newest LTS if you prefer |
| Pinned versions — React 18, Next.js 14, Express 5 | Majors have moved | **Do not pin versions from any of these docs.** Let the official scaffolder pick. What matters architecturally is Next.js **App Router**, Express **5.x**, and Vite — not the major number |

Update `.nvmrc`, the Docker base image, and the `engines` field to 24 everywhere. Fix the stack tables in the PRD when you next touch it.

---

## 1. Windows prerequisites — do this first

### 1.1 The CRLF trap

This will cost you an afternoon if you skip it. Git on Windows defaults to `core.autocrlf=true`, which converts LF to CRLF on checkout. Prettier defaults to `endOfLine: "lf"`. Result: **every file in every repo shows as modified and fails lint**, with no obvious cause.

```bash
git config --global core.autocrlf false
git config --global core.eol lf
```

And commit a `.gitattributes` in every repo (contents in §3). Do this *before* the first `npm install` — fixing it afterwards means re-normalising the whole tree.

### 1.2 Everything else

| Tool | Install | Verify |
|---|---|---|
| **Node 24 LTS** | [nvm-windows](https://github.com/coreybutler/nvm-windows) → `nvm install 24 && nvm use 24` | `node -v` → v24.x |
| **Docker Desktop** | WSL2 backend (not Hyper-V) | `docker run hello-world` |
| **Git** | Include Git Bash — Husky hooks need it | `git --version` |
| **VS Code** | + ESLint, Prettier, Tailwind IntelliSense, MongoDB, REST Client | — |

### 1.3 Two Windows gotchas that will bite later

**Inline env vars fail in PowerShell.** `NODE_ENV=test vitest` works in bash, not in PowerShell or cmd. Either keep all env in `.env` files (preferred — you already have config validation) or add `cross-env` to any script that needs an inline variable.

**Use named Docker volumes for Mongo, never bind mounts.** Bind-mounting a Windows path into a Linux container for Mongo's data directory gives poor performance and occasional lock errors. `volumes: mongo-data:/data/db` with a named volume at the bottom of the compose file.

### 1.4 Optional: develop inside WSL2

For a Node + Docker + Mongo stack, working inside WSL2 (VS Code Remote-WSL, repos on the Linux filesystem) removes the CRLF problem, the env-var problem, and the Docker filesystem performance problem in one move. The cost is one more layer to understand and slightly more awkward file access from Windows.

Worth it if you hit friction. Not worth switching to pre-emptively if the native setup is working.

---

## 2. Order of work

| Step | Repo | What | Time |
|---|---|---|---|
| 1 | `queuecare-server` | Full M01 scaffold — this repo is canonical | ~90 min |
| 2 | — | Extract the shared config from it (§3) | 15 min |
| 3 | `queuecare-crm` | Vite scaffold + shared config + API client | ~30 min |
| 4 | `queuecare-web` | Next scaffold + shared config | ~30 min |
| 5 | `queuecare-console` | Copy of crm's setup | ~15 min |
| 6 | `queuecare-mobile` | **Nothing.** Phase 2 | — |

**Why scaffold the three clients now rather than at M05.** The toolchain decisions are fresh and the config is copied once instead of re-derived in week 5, which is how four repos end up with four different ESLint configs. The cost is three repos sitting mostly empty for a month, and a `npm install` to refresh deps when you get there. Worth it.

**Why not mobile.** It is phase 2, needs zero new endpoints, and React Native scaffolds age fastest of anything here. Scaffolding it now buys nothing and guarantees a stale project.

---

## 3. Canonical shared config

Create these in `queuecare-server` first, then copy the identical files into each client repo. Server is the source of truth; when a config changes, change it there and re-copy.

### `.gitattributes` — all repos

```
* text=auto eol=lf

*.png  binary
*.jpg  binary
*.jpeg binary
*.gif  binary
*.ico  binary
*.woff  binary
*.woff2 binary
*.pdf  binary
```

### `.editorconfig` — all repos

```ini
root = true

[*]
charset = utf-8
end_of_line = lf
indent_style = space
indent_size = 2
insert_final_newline = true
trim_trailing_whitespace = true

[*.md]
trim_trailing_whitespace = false
```

### `.prettierrc` — all repos

```json
{
  "semi": true,
  "singleQuote": true,
  "trailingComma": "all",
  "printWidth": 100,
  "tabWidth": 2,
  "endOfLine": "lf"
}
```

`endOfLine: "lf"` plus the `.gitattributes` above is what keeps Windows and CI agreeing.

### `tsconfig.json` — server

```json
{
  "compilerOptions": {
    "target": "ES2023",
    "module": "NodeNext",
    "moduleResolution": "NodeNext",
    "lib": ["ES2023"],

    "strict": true,
    "noUncheckedIndexedAccess": true,
    "noImplicitOverride": true,
    "noFallthroughCasesInSwitch": true,

    "esModuleInterop": true,
    "resolveJsonModule": true,
    "skipLibCheck": true,
    "forceConsistentCasingInFileNames": true,

    "rootDir": "src",
    "outDir": "dist",
    "sourceMap": true
  },
  "include": ["src"],
  "exclude": ["node_modules", "dist"]
}
```

`noUncheckedIndexedAccess` makes array and record access return `T | undefined`. It is noisy at first and it catches real bugs in a codebase where a wrong lookup is a tenant-isolation issue. Keep it. If it genuinely fights you in week two, turn it off then — not pre-emptively.

Do **not** add `exactOptionalPropertyTypes`. It fights the MongoDB driver's types constantly for very little return.

Client repos keep the `compilerOptions` their scaffolder generates (they need `jsx`, DOM libs, and bundler resolution) but must match on `strict`, `noUncheckedIndexedAccess`, and `forceConsistentCasingInFileNames`.

### `eslint.config.js` — all repos (flat config)

```js
import js from '@eslint/js';
import tseslint from 'typescript-eslint';
import prettier from 'eslint-config-prettier';

export default tseslint.config(
  { ignores: ['dist', 'build', '.next', 'coverage', 'node_modules'] },

  js.configs.recommended,
  ...tseslint.configs.recommended,
  prettier,

  {
    rules: {
      '@typescript-eslint/no-unused-vars': ['error', { argsIgnorePattern: '^_' }],
      '@typescript-eslint/no-explicit-any': 'error',
      'no-console': 'error',
      eqeqeq: ['error', 'always', { null: 'ignore' }],
    },
  },
);
```

`no-console: error` is what actually enforces "use the Pino logger" from CLAUDE.md. `no-explicit-any: error` enforces strict mode in practice.

### Enforcing R01 structurally — server only

CLAUDE.md R01 says no raw collection access outside `repositories/`. The obvious implementation is an ESLint rule matching `.find()` calls — **do not do that.** `Array.prototype.find` is everywhere and you will drown in false positives.

Instead make the invariant structural. All collection handles come from exactly one module:

```ts
// src/platform/db/collections.ts — the ONLY place that hands out collection handles
export const collections = {
  identities: () => db().collection<IdentityDoc>('identities'),
  memberships: () => db().collection<MembershipDoc>('memberships'),
  appointments: () => db().collection<AppointmentDoc>('appointments'),
  // ...
};
```

Then forbid importing it anywhere but repositories. Append to `eslint.config.js`:

```js
  {
    files: ['src/**/*.ts'],
    ignores: ['src/repositories/**', 'src/platform/db/**'],
    rules: {
      'no-restricted-imports': ['error', {
        patterns: [{
          group: ['**/platform/db/collections', '**/platform/db/client'],
          message:
            'Collection handles are only available inside src/repositories/. ' +
            'Use a repository so tenantId is injected — CLAUDE.md R01.',
        }],
      }],
    },
  },
```

Zero false positives, and it makes the rule impossible to violate by accident rather than merely discouraged. This is the single highest-value line of config in the project.

### Husky + lint-staged — all repos

```bash
npm i -D husky lint-staged
npx husky init
```

`.husky/pre-commit`:
```sh
npx lint-staged
```

`.husky/pre-push`:
```sh
npm run typecheck && npm test
```

In `package.json`:
```json
"lint-staged": {
  "*.{ts,tsx}": ["eslint --fix", "prettier --write"],
  "*.{json,md,yml,yaml,css}": ["prettier --write"]
}
```

Keep pre-commit at lint-staged only. The moment commits take more than two or three seconds, someone reaches for `--no-verify` and the hooks stop protecting anything. Typecheck and tests belong in pre-push and CI.

In client repos `npm test` may not exist yet — use `npm run typecheck` alone in pre-push until it does.

---

## 4. `queuecare-server`

No official scaffolder exists for an Express API, which is exactly why M01 is a Claude Code session rather than a command. Before running it:

1. `git init`, commit the `.gitattributes` and `.editorconfig` from §3 **first**
2. Commit `CLAUDE.md` at the root and the PRD + RBAC addendum in `docs/`
3. Then run the **M01** prompt from the build blueprint

Append to the M01 prompt, since the blueprint predates these decisions:

> Node 24 LTS, not Node 20 (which is EOL). Do not pin versions from the docs — install current majors. Use `tsx` for dev (`tsx watch`), not `ts-node`. Use `vitest`, not Jest. ESLint flat config (`eslint.config.js`), not `.eslintrc`. Use named Docker volumes for Mongo data, never a bind mount — this is a Windows host. All collection handles come from a single `src/platform/db/collections.ts`, and `no-restricted-imports` forbids importing it outside `src/repositories/`.

### Expected `package.json` scripts

```json
{
  "scripts": {
    "dev": "tsx watch src/index.ts",
    "dev:worker": "tsx watch src/worker.ts",
    "build": "tsc -p tsconfig.json",
    "start:api": "node dist/index.js",
    "start:worker": "node dist/worker.js",
    "typecheck": "tsc --noEmit",
    "lint": "eslint .",
    "format": "prettier --write .",
    "test": "vitest run",
    "test:watch": "vitest",
    "generate:types": "tsx scripts/generate-types.ts"
  },
  "engines": { "node": ">=24" }
}
```

### Verification — all must pass before M02

- [ ] `docker compose up` brings api, worker, mongo, redis, caddy up clean
- [ ] `curl localhost:4000/healthz` reports Mongo **and** Redis connected
- [ ] `npm run typecheck` and `npm run lint` both exit 0
- [ ] A deliberate `console.log` fails lint
- [ ] Importing `platform/db/collections` from a module file fails lint; from `repositories/` it passes
- [ ] Deleting a required env var makes boot fail with a readable message naming it
- [ ] A commit runs lint-staged in under ~3s; a push runs typecheck
- [ ] CI is green on the first push
- [ ] **No domain code exists** — no collections, no models, no auth, no routes beyond `/healthz`

That last box is the one to be strict about. M01's job is the skeleton. Domain work starts in M02, and M02 starts with the isolation test.

---

## 5. `queuecare-crm`

```bash
npm create vite@latest . -- --template react-ts
npm install
npm i -D tailwindcss @tailwindcss/vite
npm i @tanstack/react-query @tanstack/react-query-devtools react-router-dom
```

Check Tailwind's current install flow before running the above — it changed from a PostCSS plugin to a Vite plugin, and may have changed again. The scaffolder and Tailwind's own docs are authoritative; this file is not.

Then:
1. Delete the Vite demo content — `App.css`, the logos, the counter
2. Copy in the §3 shared config, replacing what Vite generated
3. Set `server.port = 5173` and a `/api` proxy to `localhost:4000` in `vite.config.ts` so dev has no CORS
4. Commit the generated `contracts.d.ts` from the server repo (empty placeholder until M02 produces one)

### Minimum structure

```
src/
├── main.tsx
├── app/
│   ├── router.tsx
│   └── providers.tsx        QueryClientProvider, AuthProvider, TenantProvider
├── lib/
│   ├── api.ts               fetch wrapper: auth header, error envelope, Idempotency-Key
│   └── queryClient.ts
├── features/                appointments/, patients/, queue/, staff/, settings/
└── components/
```

`features/` mirrors the server's `modules/` deliberately — same vocabulary on both sides of the wire.

### The one thing worth building now

`src/lib/api.ts`. Everything else can wait for M05, but the fetch wrapper is where the cross-cutting rules live: attach the access token, parse the `{ error: { code, message, details } }` envelope into a typed error, generate an `Idempotency-Key` for every mutation, and trigger silent refresh on 401. Getting this right once means no feature code ever thinks about it.

### Verification

- [ ] `npm run dev` serves on 5173
- [ ] Typecheck and lint pass on the stripped scaffold
- [ ] A Tailwind class visibly applies
- [ ] `/api/healthz` through the Vite proxy reaches the server

---

## 6. `queuecare-web`

```bash
npx create-next-app@latest . --typescript --tailwind --app --eslint
```

Say **no** to the `src/` directory prompt only if you want `app/` at the root; either is fine, just be consistent with the other repos.

Then:
1. Copy in the §3 shared config, merging rather than replacing Next's ESLint config — it carries rules you want (`next/core-web-vitals`)
2. Strip the template home page
3. Set `dev` to port 3000 explicitly
4. Add `Referrer-Policy: no-referrer` in `next.config.js` headers **now**, scoped to `/a/:path*` — it is a one-line security requirement from ADR-007 and it is easy to forget until it matters

### Route skeleton

```
app/
├── page.tsx                      marketing home
├── pricing/page.tsx
├── book/[clinicSlug]/page.tsx    SSG + ISR revalidate 300
└── a/[token]/page.tsx            patient appointment + queue
```

Create these as stubs now. Having the route shape in place makes M07 a fill-in rather than a design session.

### Verification

- [ ] `npm run build` succeeds — catches App Router mistakes that `dev` hides
- [ ] `/a/test` responds with the `Referrer-Policy: no-referrer` header
- [ ] Typecheck and lint pass

---

## 7. `queuecare-console`

Same scaffold as the CRM. Copy `queuecare-crm`'s config, `lib/api.ts`, and provider setup; change the port to 5174 and point the API client at `/api/v1/platform`.

Keep it deliberately plain — no design system, no component library, no polish. It has roughly eight screens and nobody outside the company will ever see it. Tables and forms.

One thing to get right at scaffold time: the auth flow is **separate** from the clinic auth. Different token audience, different storage key, mandatory TOTP. Do not import the CRM's auth provider — copy it and strip the tenant-switching, or the two will converge in a way that defeats the whole point of the separate origin.

---

## 8. `queuecare-mobile`

Create the repo with a README stating it is phase 2 and scaffold nothing. React Native project templates go stale faster than anything else in this stack, and the app needs no endpoints that phases 1–8 do not already build.

---

## 9. `.env.example` — commit in every repo

**server**
```
NODE_ENV=development
PORT=4000
MONGO_URL=mongodb://localhost:27017/queuecare
REDIS_URL=redis://localhost:6379
JWT_ACCESS_SECRET=
JWT_REFRESH_SECRET=
PATIENT_TOKEN_SECRET=
TENANT_DEFAULT_TZ=Asia/Kolkata
WHATSAPP_PROVIDER=mock
WHATSAPP_PHONE_NUMBER_ID=
WHATSAPP_ACCESS_TOKEN=
WHATSAPP_WEBHOOK_SECRET=
RAZORPAY_KEY_ID=
RAZORPAY_KEY_SECRET=
RAZORPAY_WEBHOOK_SECRET=
SENTRY_DSN=
```

`WHATSAPP_PROVIDER=mock` is the default on purpose — development must never depend on Meta template approval.

**clients**
```
VITE_API_URL=http://localhost:4000      # or NEXT_PUBLIC_API_URL
```

`.env` goes in `.gitignore` in all five repos. Check this before the first commit, not after.

---

## 10. Day-one checklist

```
[ ] git config --global core.autocrlf false
[ ] Node 24 active (node -v)
[ ] Docker Desktop running on WSL2 backend
[ ] queuecare-server: .gitattributes + .editorconfig committed FIRST
[ ] queuecare-server: CLAUDE.md at root, docs/ populated, committed BEFORE any code
[ ] M01 prompt run with the §4 amendments appended
[ ] All §4 verification boxes ticked — especially "no domain code exists"
[ ] Shared config copied to the three client repos
[ ] Each client: dev server runs, typecheck and lint pass
[ ] .env ignored everywhere; .env.example committed everywhere
[ ] Each client repo has the short CLAUDE.md
```

Then M02 — and M02 opens with `tests/isolation.spec.ts`, written before the repositories it protects.

---

**Sources for the version corrections:** [Node.js Releases](https://nodejs.org/en/about/releases/)
