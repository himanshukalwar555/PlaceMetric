# PlaceMetric — AI Career Intelligence Platform

PlaceMetric helps students and early-career professionals get placement-ready. It scores resumes the way ATS software and recruiters do, maps skill gaps for a target role, builds a week-by-week learning path, runs AI mock interviews, recommends jobs, and issues certificates for passed skill assessments.

## Modules

| Area | What it does |
|---|---|
| **Dashboard** | Resume score trend, setup checklist, learning progress, top job matches |
| **Career Intelligence** | Best-fit career paths with fit %, demand, indicative India CTC (LPA), trending skills, next actions |
| **Skill Analysis** | Readiness score for a target role, competency radar, matched vs. missing skills ranked by importance |
| **Learning Path** | Phased roadmap with goals, a proof project per phase and resources; progress is saved per goal |
| **Resume Analyzer** | PDF/text upload, overall + ATS score, section scores, prioritised fixes, bullet rewrites, score history |
| **Mock Interview** | Behavioural / technical / system-design interviews with streamed coaching and a scored debrief |
| **Job Recommendations** | Listings ranked by skill overlap, filters and saved jobs, plus "paste a JD" fit check with a cover-letter opener |
| **Assessments** | Timed 8-question MCQ tests; answers graded server-side; ≥70% issues a certificate |
| **Certificates** | Earned and external certificates; printable certificate view |
| **Ideas Lab** | Portfolio project ideas tailored to your skills, each with a ready-made resume bullet |
| **Settings / Help** | Profile & academics, password change, account deletion; FAQ and support tickets |

## Tech stack

- **Framework:** Next.js 15 (App Router, React Server Components, Route Handlers), React 19, TypeScript (strict, `noUncheckedIndexedAccess`)
- **UI:** Tailwind CSS v4 with design tokens, Radix primitives (dialog, dropdown), Recharts, Sonner toasts, next-themes (light/dark), self-hosted Schibsted Grotesk
- **Data:** Neon Postgres (serverless driver) with pgvector, via Drizzle ORM with SQL migrations; embedded **PGlite** (Postgres in WASM, with pgvector) for zero-setup local development
- **AI:** Vercel AI SDK v7 with Anthropic or OpenAI; typed structured outputs validated by Zod; streaming for interviews
- **Auth:** Email + password (bcrypt, 12 rounds), HS256 JWT in an httpOnly, SameSite=Lax cookie (jose), edge middleware route guard
- **Quality:** Vitest unit tests, ESLint (next/core-web-vitals), GitHub Actions CI, multi-stage Docker image with health check

## Architecture

```
Browser ──▶ middleware.ts (JWT check, redirects)
   │
   ├─ Server Components (app/(app)/**/page.tsx) ──▶ lib/data.ts ──▶ Drizzle ──▶ Postgres / PGlite
   │
   └─ Client components (features/*) ──fetch──▶ Route Handlers (app/api/**)
                                                  │  route(): error mapping, request IDs, JSON logs
                                                  │  requireApiUser() · rateLimit() · Zod input
                                                  ▼
                                           lib/ai/service.ts
                                     ┌────────────┴────────────┐
                              LLM (Anthropic/OpenAI)   lib/analysis/* (deterministic engine)
                              grounded with measured   used when no key is set, and as the
                              signals + taxonomy       automatic fallback if the LLM call fails
```

**Key design decisions**

- **The product works without an API key.** `lib/analysis` is a deterministic engine (skills taxonomy of ~100 skills, 10 role profiles, ATS heuristics, question banks). It produces output in the exact Zod schemas the LLM must return — a unit test enforces this parity. With no key the app runs in "offline analysis mode"; with a key the engine's measured signals are passed into prompts so LLM scores stay consistent between runs.
- **Graceful degradation.** Every structured LLM call has a 60 s timeout, 2 retries, schema validation, and falls back to the engine on failure — an AI outage lowers quality instead of breaking pages.
- **Assessment integrity.** Correct answers never leave the server before submission; grading happens server-side and a submission can't be repeated.
- **Ownership checks everywhere.** Every query on user data filters by `userId`; IDs are validated before use.
- **Consistent API errors.** `{ error: { code, message, requestId, fields? } }` with user-facing messages, field-level validation errors, and the request ID logged for support.

## Getting started

```bash
cp .env.example .env.local   # optional: add GROQ_API_KEY and NVIDIA_API_KEY
npm install
npm run dev                  # http://localhost:3000
```

No database setup is needed for local development: `npm run dev` always uses an embedded Postgres in `./.data`, migrated and seeded with demo jobs on first start, even when `DATABASE_URL` is set. Use `npm run dev:neon` to work against the real database on purpose. The app never migrates or seeds a remote database; migrations run only through `npm run db:migrate -- --apply`.

### With Docker + Postgres

```bash
echo "AUTH_SECRET=$(openssl rand -base64 48)" > .env
docker compose up --build    # app on :3000, Postgres on :5432
```

The container runs in production mode, so it also needs the Google and Resend variables in `.env` (see below); without them it stops at startup and lists what is missing.

## Environment variables

| Variable | Required | Description |
|---|---|---|
| `DATABASE_URL` | prod | Neon pooled connection string (host contains `-pooler`). Used in production, and in development only with `npm run dev:neon`. |
| `DATABASE_URL_DIRECT` | for migrations | Neon direct connection string, used by `npm run db:migrate` and `npm run doctor`. |
| `DB_TARGET` | no | Development only. `remote` uses `DATABASE_URL` (set by `npm run dev:neon`); anything else uses local PGlite. |
| `AUTH_SECRET` | prod | ≥32 random chars for signing sessions. |
| `BETTER_AUTH_URL` | prod | Site base URL with no path; `https://` in production. |
| `GOOGLE_CLIENT_ID` / `GOOGLE_CLIENT_SECRET` | prod | Google OAuth client. Redirect URI: `<BETTER_AUTH_URL>/api/auth/callback/google`. |
| `RESEND_API_KEY` | prod | Sends verification and password-reset emails. |
| `EMAIL_FROM` | prod | Sender, e.g. `PlaceMetric <onboarding@resend.dev>`; that sender only delivers to your own Resend address until you verify a domain. |
| `ADMIN_EMAILS` | no | Comma-separated emails given the admin role. |
| `AI_PROVIDER` | no | `auto` (default) runs the provider chain (Groq, then NVIDIA NIM, then the offline engine); `offline` forces the engine. |
| `AI_DISABLED_PROVIDERS` | no | Comma-separated providers to skip without removing keys: `groq`, `nim`. |
| `GROQ_API_KEY` / `GROQ_MODEL` | no | Groq key and model (default `openai/gpt-oss-120b`). |
| `NVIDIA_API_KEY` / `NIM_MODEL` / `NIM_BASE_URL` | no | NVIDIA NIM key, model (NIM is skipped while unset) and base URL (default `https://integrate.api.nvidia.com/v1`). |
| `AI_RATE_LIMIT_PER_MINUTE` / `AI_DAILY_LIMIT` | no | Per-user AI request limits (defaults 10 a minute, 50 a day). |
| `JSEARCH_API_KEY` | job sync only | RapidAPI key for JSearch (free Basic plan). Used by the sync job in GitHub Actions, never by the deployed app. |

Every variable is validated when the server starts (`src/lib/env-schema.ts`). In production the server refuses to start and lists each variable that is missing or malformed. `npm run doctor` goes further and makes one real call to each service (Neon, Google OAuth, Resend, Groq, NVIDIA NIM; JSearch with `--jsearch`), printing pass or fail with the likely fix.

## Scripts

| Command | Purpose |
|---|---|
| `npm run dev` / `build` / `start` | Develop, build, run |
| `npm run typecheck` · `lint` · `test` | Quality gates (all run in CI) |
| `npm run build:ci` | Build with no secrets (ignoring `.env.local`), as CI does, then check that a server started without them refuses to serve and names every missing variable. Don't run it while `npm run dev` is up (both use `.next`) |
| `npm run db:generate` | Create a migration after editing `src/lib/db/schema.ts` |
| `npm run dev:neon` | Develop against the real database in `DATABASE_URL` (Neon); `npm run dev` always uses local PGlite |
| `npm run db:migrate` | Dry run: show the target and the SQL of each pending migration. Add `-- --apply` to apply them to `DATABASE_URL_DIRECT` |
| `npm run db:studio` | Browse the database with Drizzle Studio |
| `npm run doctor` | Test each external service with the real keys; `-- --send-email [address]` also sends a test email |

## Project structure

```
src/
  app/
    (auth)/            login, register
    (app)/             authenticated pages (one folder per module) + shared layout, loading, error
    api/               route handlers (auth, resume, skills, learning, insights, jobs,
                       interview, assessments, certificates, ideas, account, support, health)
  components/
    ui/                design-system primitives (Button, Panel, Field, Badge, ScoreDial…)
    app/               shell: sidebar, topbar, nav config, providers, auth form
  features/            client components for each module
  lib/
    ai/                schemas.ts (Zod contracts), prompts/ (versioned), redact/ (personal details),
                       service.ts (providers, fallback)
    analysis/          taxonomy, scoring engine, market data, grading
    auth/              password hashing, JWT, session helpers
    db/                Drizzle schema, connection (Neon | Postgres | PGlite), target selection, local seed
    data.ts            read queries used by pages
    http.ts            route wrapper, ApiError, JSON body parsing
drizzle/               generated SQL migrations
tests/                 Vitest suites
```

## Deploy

Production runs on Vercel (Hobby, functions in `sin1`, next to Neon in Singapore). Git-triggered Vercel deploys are off (`vercel.json`); GitHub Actions deploys from `main`:

1. `verify` (typecheck, lint, tests, build, migrations in sync) and `docker` pass.
2. `migrations-check` dry-runs `npm run db:migrate` against Neon and outputs how many migrations are pending.
3. `migrate` runs only if something is pending. It uses the `production` environment, so it waits for the owner's approval, then runs `npm run db:migrate -- --apply`.
4. `deploy` runs `vercel pull`, `vercel build --prod` and `vercel deploy --prebuilt --prod`, then checks `/api/health`. With nothing pending, it goes out without approval.

GitHub repository secrets: `VERCEL_TOKEN`, `VERCEL_ORG_ID`, `VERCEL_PROJECT_ID`, `DATABASE_URL_DIRECT`. Environment `production` with a required reviewer.

Vercel Production environment variables: `DATABASE_URL` (Neon pooled), `AUTH_SECRET`, `BETTER_AUTH_URL` (the production URL), `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `RESEND_API_KEY`, `EMAIL_FROM`, `ADMIN_EMAILS`. The app refuses to start if any is missing or malformed. Register `<BETTER_AUTH_URL>/api/auth/callback/google` as a Google redirect URI.

## Security notes

- **Auth:** Better Auth with Google and email/password. Passwords are hashed with scrypt. Email sign-ups must verify their address before signing in (links last 24 hours); password reset links last 1 hour, and a reset signs out every other session. A new password equal to the current one is rejected.
- **Sessions:** stored in Postgres and checked against the database by every page and API route; the middleware only looks for the cookie. Sessions last 7 days and are refreshed daily. The cookie is httpOnly, SameSite=Lax, and Secure on https.
- **Roles:** `user` or `admin`, set from `ADMIN_EMAILS` on account creation and re-checked at every sign-in. No auth endpoint can write the role.
- **Rate limits (auth):** stored in Postgres (`rate_limit`), keyed by client IP from `x-forwarded-for`, which Vercel overwrites. Sign-in 5 a minute, sign-up 3 a minute, reset and verification emails 3 per 5 minutes.
- **Rate limits (AI and support):** still held in process memory, so each serverless instance counts separately. Phase 2 moves them to Postgres.
- **No enumeration:** sign-up with an existing address gives the same response as a new one; the owner of that address gets an email explaining how to sign in.
- **Personal details:** before any AI call, everything the prompt is built from goes through `src/lib/ai/redact`. Emails, phone numbers, postal addresses, LinkedIn and GitHub links and the candidate's name become placeholders such as `[EMAIL]` and `[CANDIDATE]`; only the name is put back, on the server. Model calls are built from a `RedactedPrompt`, a type only `redact()` can make. Detection is rule-based, so an unusually written detail can still get through.
- **AI providers:** production runs on the offline engine until the provider chain ships (Phase 2), and the deploy's smoke test fails if `/api/health` reports any other provider. Provider keys are only ever used on the server.
- **Uploads:** 5 MB cap, type and PDF magic-byte checks, text-only extraction. PDFs are discarded after extraction; resume text is clipped before prompting and wrapped in delimiters.
- **Headers:** HSTS, X-Frame-Options DENY, nosniff, Referrer-Policy and Permissions-Policy, set in `next.config.ts`.
- **Data ownership:** every query on user data filters by the session user's id. Deleting an account cascades to all of that user's data.

## Production checklist

- [x] `npm run db:migrate -- --apply` in the deploy pipeline, behind owner approval
- [ ] Move the AI and support rate limits (`lib/rate-limit.ts`) to Postgres (Phase 2)
- [ ] Ship logs (JSON to stdout) to your log platform; alert on `ai_call_failed_using_fallback`
- [ ] Replace demo jobs with a real source (licensed job APIs)
- [x] Email verification and password reset (Resend)
- [ ] Review `lib/analysis/market.ts` salary ranges against your own placement data
