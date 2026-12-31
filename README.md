# PlaceMetric — AI Career Intelligence Platform

PlaceMetric helps students and early-career professionals get placement-ready. It scores resumes the way ATS software and recruiters do, maps skill gaps for a target role, builds a week-by-week learning path, runs AI mock interviews, recommends jobs, and issues certificates for passed skill assessments.

## Modules

| Area | What it does |
|---|---|
| **Dashboard** | Resume score trend, setup checklist, learning progress, top job matches |
| **Your Progress** | Resume, readiness and interview scores over time, best score per assessment subject, learning goals and applications by status |
| **Career Intelligence** | Best-fit career paths with fit %, skills to learn next, next actions |
| **Skill Analysis** | Readiness score for a target role, competency radar, matched vs. missing skills ranked by importance |
| **Learning Path** | Phased roadmap with goals, a proof project per phase and resources; progress is saved per goal |
| **Resume Analyzer** | PDF/text upload, overall + ATS score, section scores, prioritised fixes, bullet rewrites, score history; the resume can be deleted with its scores |
| **Mock Interview** | Behavioural / technical / system-design interviews with streamed coaching and a scored debrief |
| **Job Recommendations** | The newest openings with their skill match, or the best match first (by skills and by the meaning of the resume), filters kept in the URL, look-alike openings grouped into one card, an application tracker with notes, and links to the same search on LinkedIn, Naukri and Indeed, plus a "paste a JD" fit check with a cover-letter opener |
| **Job Market** | Counted from our own listings: the skills that openings for a role name most, openings by role and city, and the weekly trend, each with its sample size and hidden while there is too little data |
| **Assessments** | Timed MCQ tests; answers graded server-side; ≥70% issues a certificate |
| **Certificates** | Earned and external certificates; printable certificate view |
| **Ideas Lab** | Portfolio project ideas tailored to your skills, each with a ready-made resume bullet |
| **Admin** | For admins only, a 404 for everybody else: AI requests by who answered them, model and feature, failures, latency, Groq and JSearch quota, and the latest job syncs with a warning after 24 hours without a complete one. Totals only, nothing about a person |
| **Settings / Help** | Profile & academics, password change, account deletion; FAQ and support tickets |

## Tech stack

- **Framework:** Next.js 15 (App Router, React Server Components, Route Handlers), React 19, TypeScript (strict, `noUncheckedIndexedAccess`), Node.js 22+
- **UI:** Tailwind CSS v4 with design tokens, Radix primitives (dialog, dropdown), Recharts and Apache ECharts (loaded only on the job market page), Sonner toasts, next-themes (light/dark), self-hosted Schibsted Grotesk
- **Data:** Neon Postgres (serverless driver) through Drizzle ORM, with SQL migrations and pgvector for the search over the knowledge base; embedded **PGlite** (Postgres in WASM, with pgvector) for zero-setup local development and tests
- **Auth:** Better Auth with Google sign-in, email and password with verification and reset, sessions stored in Postgres, and `user` and `admin` roles
- **Email:** Resend, with React Email templates
- **AI:** Vercel AI SDK v7 with a fallback chain of two Groq models (`openai/gpt-oss-120b`, then `openai/gpt-oss-20b`) and a built-in offline engine (see [Architecture](#architecture)); versioned prompts, redaction of personal details before any model call, and structured outputs that are validated with Zod and repaired once if they don't fit
- **Quality:** Vitest (auth and migration tests run against an in-memory Postgres), Playwright in a real browser on the built app, ESLint (next/core-web-vitals), GitHub Actions for checks, migrations, deploys to Vercel and the job sync, multi-stage Docker image with a health check

## Architecture

```
Browser
  │
  ├─ signed-in pages ─▶ middleware.ts             no session cookie → /login
  │                       └▶ Server Components    requireUser(), onboarding check
  │                            └▶ lib/data.ts, lib/profile ──▶ Drizzle
  │
  ├─ /api/auth/** ────▶ Better Auth (lib/auth) ──▶ Drizzle, Resend (lib/email)
  │
  └─ /api/** ─────────▶ Route Handlers            route(): error mapping, request IDs, JSON logs
     (from features/*)    │                       requireApiUser(), Zod input, AI rate limit
                          ├▶ Drizzle
                          └▶ lib/ai/service.ts, which tries in order:
                               1. Groq, first model    ┐  redact() → versioned prompt → model
                               2. Groq, second model   ┘  → Zod check → name put back
                               3. lib/analysis    offline engine, same type of result
                             and records each attempt in llm_calls, without its content

Drizzle ──▶ Neon Postgres (production) or embedded PGlite (development, tests)

GitHub Actions, twice a day ──▶ scripts/sync-jobs.ts ──▶ jobs, job_sync_runs, market_snapshots, job_embeddings
     company boards (Greenhouse, Lever, Ashby) and JSearch, then the cleanup
```

The numbers are the fallback order: each step is used only if the one before it is unavailable or gives no usable output. The second model helps when the first one is at its limit, because Groq counts rate limits per model. Without `GROQ_API_KEY`, every AI feature runs on the offline engine and no user text is sent to an AI provider. `/api/health` reports the models in use, such as `"ai":"groq-primary,groq-secondary"`, or `"offline"`, and `llm_calls` records which one answered.

NVIDIA NIM can be added as a last step in local development by setting `NVIDIA_API_KEY`, for tests with invented data. Its trial terms allow neither personal data nor production use, so a production server ignores that key unless `NIM_IN_PRODUCTION` is `true`.

**Key design decisions**

- **Job listings come only from public or licensed APIs.** The company boards in `src/lib/jobs/boards.ts` are read in full; JSearch adds a broad search within its free quota: at most 5 requests a day, counted in `job_sync_runs`, rotating over 10 roles × 7 places with the roles people chose first. A listing is kept only if its title names one of our 10 roles and it is in India or remote from India. What a source does not say (salary, work mode, experience) stays unknown. Pay is stored only if it is in rupees a year or a month, plausible, and not contradicted by the listing's own text; hourly and contract rates are never converted. Listings that say the work is abroad and placeholder descriptions are left out. When a board and JSearch have the same opening, the board's is shown. **Apply** goes through `/jobs/[id]/apply`, which records the click and redirects only to the https address that the sync stored.
- **The product works without an AI provider.** `lib/analysis` is a deterministic engine: a taxonomy of about 90 skills, 10 role profiles, ATS heuristics and question banks. Unit tests hold its output to the Zod schemas a model's has to fit. Quizzes are the exception: each question is checked, but two of the banks have 6 questions instead of 8. The engine's measurements also go into the resume and skill-gap prompts, so that model scores stay consistent between runs.
- **Sources that exist.** Learning paths and job matches cite resources from the knowledge base only. The model is offered a numbered list (R1, R2, ...) and the output schema accepts no other value, so an invented source goes back for the repair. Reports store the ids; titles and links always come from the database. Mock interviews ask questions from the same knowledge base word for word, with a follow-up after each, and the debrief shows what a strong answer covers.
- **Graceful degradation.** Each model in the chain gets one request, plus one repair if its output does not fit the schema: the output goes back with the list of problems. The schemas also hold the instructions that code can check, such as one score for each resume section or 8 questions in a quiz, so ignoring one leads to the repair. After any other failure the next model is asked at once. All attempts share 45 seconds: then the one still running is stopped and the offline engine answers, so an AI outage lowers quality instead of breaking pages. A streamed interview reply changes model only while none of it has been shown.
- **Retired models.** Providers drop models without much notice. A 404 or 410 is logged as `ai_model_gone` and never retried, `/api/health` leaves that provider out, and `npm run doctor` fails if a configured model is no longer listed. `npm run ai:probe` compares replacements on the app's own prompts and schemas.
- **AI calls recorded without their content.** `llm_calls` has a row for every attempt: task, prompt version, provider, model, status, latency, tokens and how many details were redacted. It has no column for any part of a prompt or an answer.
- **Redaction enforced by types.** Everything a prompt is built from goes through `redact()` first. Model calls are built only from a `RedactedPrompt`, which nothing else in the code can create. [Security notes](#security-notes) lists what is removed.
- **Versioned prompts.** Each prompt is `{ id, version, build }` in its own file. Tests fail if its wording changes without a new version, or if personal details from the account, profile or resume get through.
- **Tests only on what they say.** Subjects come from the skill taxonomy, with aliases such as "JS" resolved to one name. A subject without an offline bank is offered only while an AI provider is available, and no other questions ever stand in for it. A certificate names the subject its questions were about, and the level only when a model wrote them for it: the offline banks are one mixed set. The form shows how many questions each test really has, and the result shows whether they came from the bank or a model.
- **Assessment integrity.** A model names the correct option but never its position. The server puts the options in a new random order for every test, for models and the offline bank alike, with the correct ones spread evenly, so always choosing the same position cannot pass. Correct answers never leave the server before submission; grading happens server-side, once: grade and certificate are saved in one transaction, submitting again returns the first result, and a unique constraint allows one certificate per attempt.
- **Ownership checks everywhere.** User data is reached only through the session user's id: queries filter by it, or check the owner of the parent row first. IDs are validated before use.
- **Consistent API errors.** `{ error: { code, message, requestId, fields? } }` with user-facing messages, field-level validation errors, and the request ID logged for support.

## Getting started

```bash
cp .env.example .env.local   # optional: every key can stay empty locally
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
| `DATABASE_URL_DIRECT` | for migrations | Neon direct connection string, used by `npm run db:migrate`, `npm run jobs:sync` and `npm run doctor`. |
| `DB_TARGET` | no | Development only. `remote` uses `DATABASE_URL` (set by `npm run dev:neon`); anything else uses local PGlite. |
| `AUTH_SECRET` | prod | ≥32 random chars for signing sessions. |
| `BETTER_AUTH_URL` | prod | Site base URL with no path; `https://` in production. |
| `GOOGLE_CLIENT_ID` / `GOOGLE_CLIENT_SECRET` | prod | Google OAuth client. Redirect URI: `<BETTER_AUTH_URL>/api/auth/callback/google`. |
| `RESEND_API_KEY` | prod | Sends verification and password-reset emails. |
| `EMAIL_FROM` | prod | Sender, e.g. `PlaceMetric <onboarding@resend.dev>`; that sender only delivers to your own Resend address until you verify a domain. |
| `ADMIN_EMAILS` | no | Comma-separated emails given the admin role. |
| `AI_PROVIDER` | no | `auto` (default) runs the provider chain (two Groq models, then the offline engine); `offline` forces the engine. |
| `AI_DISABLED_PROVIDERS` | no | Comma-separated steps of the chain to skip without removing keys: `groq-primary`, `groq-secondary`, `nim`. |
| `GROQ_API_KEY` / `GROQ_MODEL` / `GROQ_FALLBACK_MODEL` | no | Groq key, first model (default `openai/gpt-oss-120b`) and second model (default `openai/gpt-oss-20b`). |
| `NVIDIA_API_KEY` / `NIM_MODEL` / `NIM_BASE_URL` | no | Local tests with invented data only. NVIDIA NIM key, model (default `nvidia/nemotron-3.5-super-vl-120b-a12b`) and base URL (default `https://integrate.api.nvidia.com/v1`). |
| `NIM_IN_PRODUCTION` | no | `true` lets a production server use NIM. Leave it out: see [Architecture](#architecture). |
| `AI_RATE_LIMIT_PER_MINUTE` / `AI_DAILY_LIMIT` | no | Per-user AI request limits (defaults 10 a minute, 50 a day). The offline engine counts too. |
| `CLOUDFLARE_ACCOUNT_ID` / `CLOUDFLARE_API_TOKEN` / `EMBEDDING_MODEL` | no | Cloudflare Workers AI, for embeddings (default model `@cf/qwen/qwen3-embedding-0.6b`). Used by `npm run knowledge:sync` and `npm run jobs:sync`, and checked by doctor. The app also searches the knowledge base by meaning and embeds the resume for Best match with them; without them it searches by keyword and matches by skills. |
| `EMBEDDINGS_DISABLED` | no | `true` makes the app work as if Cloudflare were down, although the keys are set: search by keyword, Best match by skills. The two syncs ignore it. `/api/health` shows `"embeddings":"off"`. |
| `JSEARCH_API_KEY` | job sync only | RapidAPI key for JSearch (free Basic plan). Used by the sync job in GitHub Actions, never by the deployed app. |

Every variable is validated when the server starts (`src/lib/env-schema.ts`). In production the server refuses to start and lists each variable that is missing or malformed. `npm run doctor` goes further and makes one real call to each service (Neon, Google OAuth, Resend, Groq, NVIDIA NIM, Cloudflare Workers AI; JSearch with `--jsearch`), printing pass or fail with the likely fix.

## Scripts

| Command | Purpose |
|---|---|
| `npm run dev` / `build` / `start` | Develop, build, run |
| `npm run typecheck` · `lint` · `test` | Quality gates (all run in CI) |
| `npm run build:ci` | Build with no secrets (ignoring `.env.local`), as CI does, then check that a server started without them refuses to serve and names every missing variable. Don't run it while `npm run dev` is up (both use `.next`) |
| `npm run e2e` | Browser tests on the last `npm run build:ci`: sign-up, onboarding, resume, interview, jobs, tracker and admin. `e2e/server.ts` starts an in-memory Postgres and stand-ins for Groq and Resend, and any request to another host fails, so no key is needed and no quota is spent. Uses Edge on Windows; elsewhere run `npx playwright install chromium` first |
| `npm run db:generate` | Create a migration after editing `src/lib/db/schema.ts` |
| `npm run dev:neon` | Develop against the real database in `DATABASE_URL` (Neon); `npm run dev` always uses local PGlite |
| `npm run db:migrate` | Dry run: show the target and the SQL of each pending migration. Add `-- --apply` to apply them to `DATABASE_URL_DIRECT` |
| `npm run db:studio` | Browse the database with Drizzle Studio |
| `npm run doctor` | Test each external service with the real keys; `-- --send-email [address]` also sends a test email |
| `npm run ai:probe` | Compare NVIDIA NIM models, or Groq models written as `groq:<model id>`, on every structured output, with invented resumes: valid outputs after the app's one repair, instructions followed, server errors and timeouts, and p50/p95 latency. Takes model ids, `--runs N` and `--only quiz,ideas`; the default is 10 runs of the models in `src/lib/ai/nim-candidates.ts`, about 5 minutes |
| `npm run evals:record -- <file>` | Keep the outputs of a probe in `evals/recorded`, where the tests check them on every push. Needed after a prompt has changed |
| `npm run evals:live` | What the weekly workflow runs on the two Groq models, at most 40 requests each: structured outputs, stability of the resume score and quizzes judged by the other model one week, prompt injection the next |
| `npm run embed:probe` | Compare embedding models on 40 invented queries with known answers: recall@1, recall@5, mean reciprocal rank and latency. Takes about a minute; `--local <folder>` adds a model that runs on this computer |
| `npm run knowledge:check` | Check the files in `/knowledge` (format, coverage of each role, repeats) and that every link still works. `--offline` skips the links, `--review` writes everything to `.data/knowledge-review.md` for reading |
| `npm run knowledge:sync` | Dry run: show what differs between `/knowledge` and the tables in `DATABASE_URL_DIRECT`. Add `-- --apply` to copy it there and embed new and changed texts with Cloudflare Workers AI |
| `npm run search:eval` | Measure the search on 100 invented queries with labelled answers, read-only on `DATABASE_URL_DIRECT`. Baseline of 2026-12-30, recall@5: keyword 79.0%, vector 87.7%, hybrid 87.5% |
| `npm run search:tune` | Compare weights of the hybrid search on queries kept apart for that; the rule and the result are in `scripts/search-tuning-inputs.ts` |
| `npm run jobs:sync` | Dry run: read the company boards and show what would be kept and which JSearch searches are next. Writes nothing and spends no JSearch request. Add `-- --apply` to sync `DATABASE_URL_DIRECT` and embed new and changed listings |
| `npm run coach:eval -- groq-primary` | Tool-use check of the coach with one Groq model (or `groq-secondary`): 20 written conversations, 5 times each, on an in-memory database with invented people. At most 45 requests a day, so it goes on where it stopped; `.github/workflows/coach-eval.yml` does this every night until it is complete |
| `npm run citations:check` | Check that every source cited in saved learning paths, job matches and interviews is in the knowledge base, read-only on `DATABASE_URL_DIRECT`. Prints counts and unknown ids only |
| `npm run match:eval` | Measure the Best match sort: 10 invented resumes with labelled roles on a copy of the open listings, read-only on `DATABASE_URL_DIRECT`. On 2026-12-29 the right role filled 83% of the first 10 places, against 66% by skills alone |
| `npm run jobs:verify-boards` | Ask each company board once and show how many listings are kept; run it after editing `src/lib/jobs/boards.ts` |

## Project structure

```
src/
  app/
    (auth)/            sign-in, sign-up, email verification, password reset
    (onboarding)/      profile setup, required before the signed-in pages
    (app)/             signed-in pages (one folder per module) + shared layout, loading, error
    (legal)/           privacy policy and terms
    api/               route handlers (auth, account, resume, skills, learning, insights, jobs,
                       interview, assessments, certificates, ideas, support, health)
  components/
    ui/                design-system primitives (Button, Panel, Field, Badge, ScoreDial…)
    app/               shell: sidebar, topbar, nav config, providers, auth form, footer
  features/            components for each module, mostly client-side
  lib/
    ai/                service.ts (tasks), chain.ts (order, repair, time limits), providers.ts (Groq, NIM),
                       calls.ts (llm_calls), schemas.ts (Zod contracts)
      prompts/         versioned prompts, one file each
      redact/          removes personal details before a prompt is built
    analysis/          offline engine: taxonomy, scoring, question banks, career paths, grading
    auth/              Better Auth setup, session helpers, roles, client IP, browser client
    db/                Drizzle schema, connection (Neon | Postgres | PGlite), target selection, local seed
    email/             sending through Resend, React Email templates
    jobs/              filters, search and tracker, links to job sites, salary labels; the sync: boards.ts (companies),
                       sources.ts (APIs), normalise.ts (role, place, pay), sync.ts (saving, cap, cleanup), snapshot.ts (weekly market counts)
    knowledge/         format and coverage rules of the knowledge base, reading its files, copying them to Postgres, hybrid search
    profile/           onboarding and profile: rules, form values, data access
    resume/            text extraction from PDF, .txt and .md uploads
    data.ts            read queries used by pages
    env-schema.ts      environment rules, shared by the app, the scripts and the tests
    coach/             career coach: tools, one turn, listing check, answer filter, conversations and goals
    http.ts            route wrapper, ApiError, JSON body parsing
    limits.ts          AI and support limits per user, counted in Postgres
  instrumentation.ts   validates the environment when the server starts
  middleware.ts        sends visitors without a session cookie to /login
knowledge/             learning resources and interview questions (JSON), role guides (Markdown); the format is in src/lib/knowledge
drizzle/               SQL migrations
scripts/               doctor, migrate, build-ci, ai-probe, evals-record, evals-live, embed-probe, check-knowledge, sync-knowledge, search-eval, search-tune, match-eval, sync-jobs, verify-boards
evals/                 Recorded model outputs and the baselines that tests/evals.test.ts compares with
e2e/                   Playwright tests, with the server and stand-ins they run against
tests/                 Vitest suites; the resumes in fixtures/ are invented, the job API answers are recorded
.github/workflows/     checks, migrations and deploy; the job sync
```

## Deploy

Production runs on Vercel (Hobby, functions in `sin1`, next to Neon in Singapore). Git-triggered Vercel deploys are off (`vercel.json`); GitHub Actions deploys from `main`:

1. `verify` (typecheck, lint, tests, build, migrations in sync), `docker` and `e2e` (browser tests) pass.
2. `migrations-check` dry-runs `npm run db:migrate` against Neon and outputs how many migrations are pending.
3. `migrate` runs only if something is pending. It uses the `production` environment, so it waits for the owner's approval, then runs `npm run db:migrate -- --apply`.
4. `deploy` runs `vercel pull`, `vercel build --prod` and `vercel deploy --prebuilt --prod`, waits until the domain serves the new build, then checks that `/api/health` reports the database up and a Groq model in use. With nothing pending, it goes out without approval.
5. `knowledge` runs `npm run knowledge:sync -- --apply` next to the deploy, after `migrate`. It embeds only new and changed texts. If Cloudflare does not answer, the texts are saved without vectors and the job ends red; run it again to fill them in.

GitHub repository secrets: `VERCEL_TOKEN`, `VERCEL_ORG_ID`, `VERCEL_PROJECT_ID`, `DATABASE_URL_DIRECT`, `JSEARCH_API_KEY`, `CLOUDFLARE_ACCOUNT_ID`, `CLOUDFLARE_API_TOKEN`. Environment `production` with a required reviewer.

Vercel Production environment variables: `DATABASE_URL` (Neon pooled), `AUTH_SECRET`, `BETTER_AUTH_URL` (the production URL), `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `RESEND_API_KEY`, `EMAIL_FROM`, `ADMIN_EMAILS`, and `GROQ_API_KEY`. The app refuses to start if a required variable is missing or any is malformed; without `GROQ_API_KEY` it runs on the offline engine, and the smoke test fails. Register `<BETTER_AUTH_URL>/api/auth/callback/google` as a Google redirect URI.

### Job sync

`.github/workflows/sync-jobs.yml` runs at 01:47 and 13:47 UTC, or by hand from the Actions tab (**Sync jobs** > **Run workflow**). Two runs never overlap. The first run of each week (from Monday, UTC) also counts the open listings by source, company, role, place and skill in `market_snapshots`, because closed listings are deleted later and a trend could not be rebuilt. Each run ends by embedding new and changed listings for Best match. If a source, a single board, the cleanup or the embedding fails, the rest still runs, and then the run ends red and names what failed.

The same run closes listings not seen for 14 days and deletes them after 45, except those in anyone's tracker. It also deletes AI call records older than 90 days, rate limit counters older than 2 days and coach conversations without a message for 180 days.

**GitHub turns off scheduled workflows in a public repository after 60 days without activity.** Listings then go out of date and are no longer cleaned up. To start the schedule again, open **Actions** > **Sync jobs** > **Enable workflow**. A commit within the 60 days keeps it on.

## Security notes

- **Auth:** Better Auth with Google and email/password. Passwords are hashed with scrypt. Email sign-ups must verify their address before signing in (links last 24 hours); password reset links last 1 hour, and a reset signs out every other session. A new password equal to the current one is rejected.
- **Sessions:** stored in Postgres and checked against the database by every page and API route; the middleware only looks for the cookie. Sessions last 7 days and are refreshed daily. The cookie is httpOnly, SameSite=Lax, and Secure on https.
- **Minimum age 18:** an account can be created only by a request that confirms it (`requireAge` in `src/lib/auth/auth.ts`), for email and Google alike. Signing in with a Google address that has no account does not create one. The time of the confirmation is stored in `user.age_confirmed_at`; no date of birth is asked for.
- **Roles:** `user` or `admin`, set from `ADMIN_EMAILS` on account creation and re-checked at every sign-in. No auth endpoint can write the role.
- **Rate limits (auth):** stored in Postgres (`rate_limit`), keyed by client IP from `x-forwarded-for`, which Vercel overwrites. Sign-in 5 a minute, sign-up 3 a minute, reset and verification emails 3 per 5 minutes.
- **Rate limits (AI and support):** per user, in Postgres (`app_rate_limit`), so every serverless instance shares them. AI 10 requests a minute and 50 a day, the coach 3 messages a minute and 10 a day, support 3 messages a minute. The coach also stops using a Groq model once the app has spent 60% of its free requests or tokens in 24 hours, so that the reports can go on. Each check is one atomic upsert. Over the limit, the response is a 429 with `Retry-After` and a message that says how long to wait. A window starts at the first request in it, so a short burst across two windows can reach twice the limit.
- **No enumeration:** sign-up with an existing address gives the same response as a new one; the owner of that address gets an email explaining how to sign in.
- **Personal details:** before any AI call, everything the prompt is built from goes through `src/lib/ai/redact`. The candidate's name, emails, phone numbers, postal addresses, dates of birth, relatives' names, ID numbers (Aadhaar, PAN, passport and others) and links to profiles and personal sites become placeholders such as `[CANDIDATE]` and `[EMAIL]`. Sections such as "Personal Details" and "Declaration" are left out of the resume, and a city on its own is kept. Only the name is put back, on the server. Model calls are built from a `RedactedPrompt`, a type only `redact()` can make. Detection is rule-based and reads English labels, so an unusually written detail can still get through.
- **AI providers:** provider keys are only ever used on the server. The deploy's smoke test fails if `/api/health` reports `offline`, which means that production has no model in use. Zero Data Retention is on in the Groq account.
- **Logs:** AI failures are logged as a status and a short code, and failed queries without their values, because the full messages can quote a resume.
- **Uploads:** 5 MB cap, type and PDF magic-byte checks, text-only extraction. PDFs are discarded after extraction; resume text is clipped before prompting.
- **Prompt injection:** resumes, job descriptions, interview transcripts, typed roles and interests, and knowledge base entries go into a prompt only through `data()` in `src/lib/ai/prompts/data.ts`. It marks every line and puts them between tags that nothing inside can close. Telling a model to ignore orders in such text was not enough: in our tests both models still followed most of them. So a structured answer first names the lines that read like orders, in the same request, which stops many of them. For pasted job descriptions, the one text that strangers write, `lib/ai/guard.ts` then cuts the named lines out and asks once more, and the first answer is never used. None of this text goes into the system prompt. `tests/injection.test.ts` attacks every prompt; `npm run ai:probe -- --only attacks` does it with the real models. An order that the model does not recognise can still get through, so the output is also checked: only offered sources can be cited, links go only to our own pages, and pay figures are refused.
- **Career coach (engine only, not yet on a page):** the model may call 7 tools in at most 5 steps, which our code runs (`src/lib/ai/agent.ts`, `src/lib/coach`). The user id comes from the session: no tool takes one, and an input with an unknown field is refused. Every result is redacted and marked as material before the model reads it. Listings from the job search are written by strangers, so a model first names the orders in them and our code cuts these out; a text that could not be checked or cleaned is left out, and the coach gets only our own facts about that job. The coach can only suggest a goal, which counts for nothing until the person confirms it. Its answer is shown sentence by sentence, without links, pay figures and sources that no search returned. `tests/coach.test.ts` runs it with a model that tries to break each of these rules.
- **Headers:** HSTS, X-Frame-Options DENY, nosniff, Referrer-Policy and Permissions-Policy, set in `next.config.ts`.
- **Data ownership:** every query on user data filters by the session user's id, or follows a check that the parent row is theirs. Deleting an account cascades to all of that user's data.

## Production checklist

- [x] `npm run db:migrate -- --apply` in the deploy pipeline, behind owner approval
- [x] AI and support rate limits in Postgres, shared by every instance
- [ ] Ship logs (JSON to stdout) to your log platform; alert on `ai_call_failed_using_fallback` and `ai_model_gone`
- [x] First run of the job sync against the production database
- [x] Email verification and password reset (Resend)
- [ ] Show demand on Career Intelligence, as numbers from our own job listings
