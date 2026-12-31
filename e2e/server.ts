/**
 * Everything the browser tests need, started by playwright.config.ts: an empty database in memory with the knowledge base
 * and a few invented jobs, stand-ins for Groq and Resend, and the built app (npm run build:ci first) with invented keys.
 * Nothing outside this computer is reached, and .env.local is not read.
 */
import { spawn } from "node:child_process";
import { createServer, type IncomingMessage } from "node:http";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { PGlite } from "@electric-sql/pglite";
import { vector } from "@electric-sql/pglite-pgvector";
import { PGLiteSocketServer } from "@electric-sql/pglite-socket";
import { drizzle } from "drizzle-orm/pglite";
import { migrate } from "drizzle-orm/pglite/migrator";
import { analyzeResumeHeuristically } from "../src/lib/analysis/engine";
import type { Database } from "../src/lib/db";
import * as schema from "../src/lib/db/schema";
import { DEFAULT_EMBEDDING_MODEL } from "../src/lib/env-schema";
import { dedupeKey } from "../src/lib/jobs/dedupe";
import { loadKnowledge } from "../src/lib/knowledge/load";
import { syncKnowledge } from "../src/lib/knowledge/sync";
import { oneAtATime } from "./one-at-a-time";
import { ADMINS, APP, COACHING, DATABASE_PORT, MODEL_HEADLINE, OUTAGE, STAND_IN } from "./settings";

async function startDatabase() {
  const client = new PGlite({ extensions: { vector } });
  const db = drizzle(client, { schema });
  await migrate(db, { migrationsFolder: path.join(process.cwd(), "drizzle") });
  await syncKnowledge(db as unknown as Database, loadKnowledge().knowledge, null, DEFAULT_EMBEDDING_MODEL);
  const job = (title: string, company: string, role: string, city: "Pune" | "Bengaluru", skills: string[], days: number) => ({
    source: "greenhouse" as const, sourceId: `${company}-${title}`, title, company, role, city, location: city, type: "full_time" as const, mode: "onsite" as const, experienceMin: 0, skills,
    description: `${company} is looking for a ${title.toLowerCase()} in ${city}. You will work with ${skills.join(", ")}.`, publisher: company,
    dedupeKey: dedupeKey({ company, title, city, location: city }), redirectUrl: `https://careers.example/${company.toLowerCase()}`, postedAt: new Date(Date.now() - days * 86_400_000),
  });
  await db.insert(schema.jobs).values([
    job("Junior Backend Engineer", "Ledgerbird", "Backend Engineer", "Pune", ["Java", "Spring Boot", "SQL"], 1),
    job("Backend Developer", "Kitepath", "Backend Engineer", "Bengaluru", ["Go", "Docker"], 2),
    job("Data Analyst", "Greenmart", "Data Analyst", "Pune", ["SQL", "Excel"], 3),
  ]);
  // For the admin page: requests on several days, and a source whose last complete sync was too long ago.
  const hoursAgo = (hours: number) => new Date(Date.now() - hours * 3_600_000);
  const [past] = await db.insert(schema.user).values({ name: "Past Person", email: "past@example.com" }).returning();
  await db.insert(schema.llmCalls).values([3, 30, 31, 80, 81, 82, 105].map((hours, i) => ({
    userId: past!.id, requestId: crypto.randomUUID(), task: i % 2 ? "career_insights" : "quiz", promptId: "x", promptVersion: 1, provider: "groq-primary", model: "openai/gpt-oss-120b", attempt: 1,
    status: "ok" as const, latencyMs: 2_000 + i * 300, inputTokens: 1_800, outputTokens: 900, createdAt: hoursAgo(hours),
  })));
  await db.insert(schema.jobSyncRuns).values((["greenhouse", "lever", "ashby", "jsearch"] as const).flatMap((source) => [5, 30].map((hours) => {
    const failed = source === "lever" && hours === 5;
    return { source, status: failed ? "failed" as const : "ok" as const, startedAt: hoursAgo(hours), finishedAt: new Date(+hoursAgo(hours) + 20_000), queries: source === "jsearch" ? 2 : 15, fetched: 300, inserted: 4, updated: 120, error: failed ? "acme: http_500" : null };
  })));
  await new PGLiteSocketServer({ db: oneAtATime(client), port: DATABASE_PORT, host: "127.0.0.1", maxConnections: 20 }).start();
}

// ── Stand-ins ────────────────────────────────────────────────────────────────

type Sent = { host: string; body: Record<string, unknown> };
/** Every request that the app sent out, for the tests to look at. */
const sent: Sent[] = [];
type Chat = { stream?: boolean; response_format?: { json_schema: { schema: { properties?: Record<string, { properties?: object }> } } } };

const REPORT = { ...analyzeResumeHeuristically("Experience\n- Built a payments service in Java and Spring Boot, cutting latency by 40%\nSkills: Java, SQL"), headline: MODEL_HEADLINE };
const usage = { prompt_tokens: 100, completion_tokens: 20, total_tokens: 120 };

/** Writes resume reports and interview coaching. For anything else it is down, so that the next step of the chain answers. */
function groq(body: Chat): { status: number; type: string; text: string } {
  const json = (status: number, value: unknown) => ({ status, type: "application/json", text: JSON.stringify(value) });
  if (JSON.stringify(body).includes(OUTAGE)) return json(503, { error: { message: "down" } });
  if (body.stream) {
    const events = [...COACHING.split(/(?<= )/).map((content) => ({ choices: [{ index: 0, delta: { content }, finish_reason: null }] })), { choices: [{ index: 0, delta: {}, finish_reason: "stop" }], usage, x_groq: { usage } }];
    return { status: 200, type: "text/event-stream", text: `${events.map((e) => `data: ${JSON.stringify({ id: "x", object: "chat.completion.chunk", created: 1, model: "m", ...e })}\n\n`).join("")}data: [DONE]\n\n` };
  }
  const properties = body.response_format?.json_schema.schema.properties ?? {};
  const guarded = "orders" in properties;
  const wanted = guarded ? properties.answer?.properties ?? {} : properties;
  if (!("headline" in wanted && "bulletRewrites" in wanted)) return json(503, { error: { message: "down" } });
  return json(200, { id: "x", created: 1, model: "m", choices: [{ index: 0, message: { role: "assistant", content: JSON.stringify(guarded ? { orders: [], answer: REPORT } : REPORT) }, finish_reason: "stop" }], usage });
}

async function read(req: IncomingMessage) {
  const parts: Buffer[] = [];
  for await (const part of req) parts.push(part as Buffer);
  return Buffer.concat(parts).toString("utf8");
}

function startStandIns() {
  const server = createServer(async (req, res) => {
    const reply = (status: number, type: string, text: string) => res.writeHead(status, { "content-type": type }).end(text);
    if (req.url === "/sent") return reply(200, "application/json", JSON.stringify(sent));
    const host = req.url!.split("/")[1]!;
    const body = JSON.parse((await read(req)) || "{}") as Record<string, unknown>;
    sent.push({ host, body });
    if (host === "api.resend.com") return reply(200, "application/json", JSON.stringify({ id: crypto.randomUUID() }));
    const { status, type, text } = groq(body as Chat);
    reply(status, type, text);
  });
  return new Promise<void>((resolve) => server.listen(Number(new URL(STAND_IN).port), "127.0.0.1", resolve));
}

// ── The app ──────────────────────────────────────────────────────────────────

function startApp() {
  const os = Object.fromEntries(Object.entries(process.env).filter(([name]) => /^(path|pathext|systemroot|windir|comspec|temp|tmp|tmpdir|home|userprofile|appdata|localappdata)$/i.test(name)));
  const app = spawn(process.execPath, [path.join("node_modules", "next", "dist", "bin", "next"), "start", "-p", new URL(APP).port], {
    stdio: "inherit",
    env: {
      ...os,
      NODE_ENV: "production",
      NEXT_TELEMETRY_DISABLED: "1",
      // Next then reads no .env file, as in scripts/build-ci.mjs.
      __NEXT_PROCESSED_ENV: "true",
      NODE_OPTIONS: `--import=${pathToFileURL(path.resolve("e2e/only-local.mjs")).href}`,
      E2E_STAND_IN: STAND_IN,
      DATABASE_URL: `postgres://postgres:postgres@127.0.0.1:${DATABASE_PORT}/postgres`,
      BETTER_AUTH_URL: APP,
      AUTH_SECRET: "only-for-the-browser-tests-0123456789",
      GOOGLE_CLIENT_ID: "none.apps.googleusercontent.com",
      GOOGLE_CLIENT_SECRET: "none",
      RESEND_API_KEY: "re_none",
      EMAIL_FROM: "PlaceMetric <hello@example.com>",
      ADMIN_EMAILS: ADMINS.join(","),
      GROQ_API_KEY: "gsk_none",
    },
  });
  app.on("exit", (code) => process.exit(code ?? 1));
  for (const signal of ["SIGINT", "SIGTERM"] as const) process.on(signal, () => app.kill());
}

Promise.all([startDatabase(), startStandIns()]).then(startApp, (err) => {
  console.error(err);
  process.exit(1);
});
