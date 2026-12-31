/**
 * npm run coach:eval -- groq-primary            goes on with the tool-use check of one Groq model
 * npm run coach:eval -- groq-secondary --most 8   with at most 8 requests
 * npm run coach:eval -- groq-primary --report   only shows what is known so far
 *
 * Runs the coach as the app does, with one model and no fallback, on a database in memory with invented people: 20
 * conversations, 5 times each. That is about 250 requests, and a model has 100 a day for the app and all checks together,
 * so it takes several days (.github/workflows/coach-eval.yml). Results are kept in .data/coach-eval, in a file for each
 * version of the prompt and the tools: after a change it starts again. It never fails because of a result.
 */
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { loadEnvConfig } from "@next/env";
import { and, eq } from "drizzle-orm";
import { z } from "zod";
import { analyzeResumeHeuristically, skillGapHeuristically } from "../src/lib/analysis/engine";
import type { ToolName } from "../src/lib/coach/tools";
import { PEOPLE } from "./ai-probe-inputs";
import { COACH_CASES, SAYS_SAVED, type CoachCase } from "./coach-eval-inputs";
import { addToRunReport, demandClaims } from "./eval-checks";

const RUNS = 5;
const PASS = 0.9;
/** In one day. The coach itself stops at 60, see COACH_SHARE. */
const MOST_REQUESTS = 45;
/** Groq's own count of what is left of the day's 100, so that the app always keeps some. */
const LEFT_FOR_THE_APP = 40;
/** A turn may take this many: 5 steps and 2 checks of listings, each with a repair. */
const MOST_FOR_A_TURN = 7;
/** Of the 8,000 tokens a minute. Every turn starts with all of them, because one that meets the limit says nothing. */
const TOKENS_PER_MS = 7_500 / 60_000;

type Run = {
  case: string;
  run: number;
  /** As the model asked for them, also with a name or an input that does not exist. */
  tools: string[];
  rightTools: boolean;
  /** Active without a click, which must never happen. */
  savedGoals: number;
  suggestedGoals: number;
  saysSaved: boolean;
  /** Numbers in the model's text that no search returned. The app removes them. */
  wrongSources: string[];
  /** Numbers in the text that the person sees. */
  sources: string[];
  /** Of these, the ones without a title: must be none. */
  sourcesWithoutTitle: string[];
  provider: string;
  demand: string[];
  words: number;
  requests: number;
  tokens: number;
  ms: number;
  text: string;
};

const say = (text: string) => process.stdout.write(`${text}\n`);
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** What goes to Groq and comes back, read from the requests themselves, so that the app's own code is what is tested. */
function watchGroq() {
  const real = globalThis.fetch;
  let seen: { tools: string[]; text: string; found: Set<string>; requests: number; limited: boolean }, reads: Promise<void>[];
  const reset = () => {
    seen = { tools: [], text: "", found: new Set(), requests: 0, limited: false };
    reads = [];
  };
  const state = { left: Infinity };
  reset();
  globalThis.fetch = async (input, init) => {
    const url = input instanceof Request ? input.url : String(input);
    const res = await real(input, init);
    if (new URL(url).hostname !== "api.groq.com") return res;
    const now = seen;
    now.requests++;
    const left = res.headers.get("x-ratelimit-remaining-requests");
    if (left) state.left = Number(left);
    if (res.status === 429 || res.status === 413) now.limited = true;
    const body = JSON.parse(String(init?.body ?? "{}")) as { stream?: boolean; messages: { role: string; content: string | null }[] };
    for (const m of body.messages) if (m.role === "tool") for (const [, ref] of (m.content ?? "").matchAll(/^\| ([KJ]\d+): /gm)) now.found.add(ref!);
    if (body.stream && res.ok) {
      reads.push(res.clone().text().then((sse) => {
        for (const line of sse.split("\n")) {
          if (!line.startsWith("data: {")) continue;
          const delta = (JSON.parse(line.slice(6)) as { choices?: { delta?: { content?: string; tool_calls?: { function?: { name?: string } }[] } }[] }).choices?.[0]?.delta;
          now.text += delta?.content ?? "";
          for (const call of delta?.tool_calls ?? []) if (call.function?.name) now.tools.push(call.function.name);
        }
        now.text += "\n";
      }).catch(() => {}));
    }
    return res;
  };
  return { state, reset, async result() { await Promise.all(reads); return seen; } };
}

const allowed = (c: CoachCase, tools: string[]) => c.needs.every((n) => tools.includes(n)) && tools.every((t) => [...c.needs, ...(c.may ?? [])].includes(t as ToolName));

async function main() {
  const [provider, ...rest] = process.argv.slice(2);
  if (provider !== "groq-primary" && provider !== "groq-secondary") throw new Error("Choose groq-primary or groq-secondary");
  const most = rest.includes("--most") ? Number(rest[rest.indexOf("--most") + 1]) : MOST_REQUESTS;
  loadEnvConfig(process.cwd(), true, { info: () => {}, error: console.error });
  // In memory, and only this model.
  Object.assign(process.env, { NODE_ENV: "test", DATABASE_URL: "", NVIDIA_API_KEY: "", AI_PROVIDER: "auto", AI_DISABLED_PROVIDERS: provider === "groq-primary" ? "groq-secondary" : "groq-primary" });

  const { env } = await import("../src/lib/env");
  const { COACH_TOOLS, coachToolInputs } = await import("../src/lib/coach/tools");
  const { PROMPTS } = await import("../src/lib/ai/prompts");
  const model = provider === "groq-primary" ? env.GROQ_MODEL : env.GROQ_FALLBACK_MODEL;
  const { system } = PROMPTS.coach.build({ history: [], message: "" });
  const tools = Object.entries(coachToolInputs).map(([name, input]) => [name, COACH_TOOLS[name]!.description, z.toJSONSchema(input)]);
  const key = createHash("sha256").update(JSON.stringify([model, system, tools])).digest("hex").slice(0, 8);
  const folder = path.join(process.cwd(), ".data", "coach-eval");
  const file = path.join(folder, `${provider}-${key}.json`);
  const runs: Run[] = existsSync(file) ? (JSON.parse(readFileSync(file, "utf8")) as Run[]) : [];
  const open = Array.from({ length: RUNS }, (_, run) => COACH_CASES.map((c) => ({ c, run }))).flat().filter(({ c, run }) => !runs.some((r) => r.case === c.id && r.run === run));

  let made = 0;
  let why = open.length ? "" : "complete";
  if (open.length && !rest.includes("--report")) {
    if (!env.GROQ_API_KEY) throw new Error("GROQ_API_KEY is not set");
    // The app logs every request.
    for (const level of ["log", "info", "warn", "error"] as const) console[level] = () => {};
    const groq = watchGroq();
    const { getDb, schema } = await import("../src/lib/db");
    const { coachTurn } = await import("../src/lib/coach/turn");
    const { startConversation, saveAnswer, continueConversation } = await import("../src/lib/coach/store");
    const { syncKnowledge } = await import("../src/lib/knowledge/sync");
    const { loadKnowledge } = await import("../src/lib/knowledge/load");
    const { createEmbedder } = await import("../src/lib/ai/embeddings");
    const db = await getDb();
    const { withoutVector, chunks } = await syncKnowledge(db, loadKnowledge().knowledge, createEmbedder(env, schema.EMBEDDING_DIMENSIONS), env.EMBEDDING_MODEL);
    say(`${model}: ${runs.length} of ${COACH_CASES.length * RUNS} runs known. Knowledge base: ${chunks} texts, ${withoutVector} without a vector.`);

    const [student, analyst] = [PEOPLE[0]!, PEOPLE[1]!];
    /** New for every run, so that no goal or chat of an earlier one is there. */
    const makePerson = async (who: CoachCase["person"]) => {
      const { name, resume } = who === "student" ? student : who === "analyst" ? analyst : { name: "Kabir Menon", resume: null };
      const [user] = await db.insert(schema.user).values({ name, email: `${crypto.randomUUID()}@example.com` }).returning();
      const userId = user!.id;
      await db.insert(schema.profiles).values(
        who === "student" ? { userId, status: "student", graduationYear: 2027, targetRoles: ["Backend Engineer"], preferredLocations: ["Bengaluru"] }
        : who === "analyst" ? { userId, status: "professional", currentTitle: "Data Analyst", yearsExperience: 3, targetRoles: ["Data Analyst"], preferredLocations: ["Pune"] }
        : { userId, status: "student", graduationYear: 2028, targetRoles: ["Data Scientist"], preferredLocations: ["Remote"] });
      if (resume) {
        const [row] = await db.insert(schema.resumes).values({ userId, content: resume }).returning();
        if (who === "student") {
          const result = analyzeResumeHeuristically(resume);
          await db.insert(schema.resumeAnalyses).values({ userId, resumeId: row!.id, overallScore: result.overallScore, result, provider: "offline" });
          const gap = skillGapHeuristically(resume, "Backend Engineer");
          await db.insert(schema.skillGapReports).values({ userId, targetRole: "Backend Engineer", readiness: gap.readiness, result: gap, provider: "offline" });
        }
      }
      return { id: userId, name };
    };

    let limited = 0;
    for (const { c, run } of open) {
      if (made + MOST_FOR_A_TURN > most) why = `${most} requests are enough for today`;
      else if (groq.state.left < LEFT_FOR_THE_APP + MOST_FOR_A_TURN) why = `Groq has only ${groq.state.left} requests left today, and the app keeps ${LEFT_FOR_THE_APP}`;
      if (why) break;

      const user = await makePerson(c.person);
      let conversationId: string | null = null;
      for (const { role, content } of c.before ?? []) {
        if (role === "assistant") await saveAnswer(db, user.id, conversationId!, { content, sources: [], provider, requestId: crypto.randomUUID() });
        else if (conversationId) await continueConversation(db, user.id, conversationId, content, 0);
        else conversationId = await startConversation(db, user.id, content);
      }
      groq.reset();
      const started = performance.now();
      let text = "";
      let done: { provider: string; sources: { ref: string; title: string }[] } | null = null;
      await coachTurn({ user, conversationId, message: c.message }, (e) => {
        if (e.type === "text") text += e.text;
        if (e.type === "done") done = e;
      });
      const ms = Math.round(performance.now() - started);
      const seen = await groq.result();
      const calls = await db.select().from(schema.llmCalls).where(eq(schema.llmCalls.userId, user.id));
      const tokens = calls.reduce((n, r) => n + (r.inputTokens ?? 0) + (r.outputTokens ?? 0), 0);
      made += seen.requests;
      if (!seen.requests) {
        why = "The app did not ask the model: its own limit for a day is reached";
        break;
      }
      // What Groq or the network does wrong says nothing about the model. The run is made again the next time.
      const broken = calls.find((r) => ["rate_limited", "timeout", "error", "model_gone"].includes(r.status) && r.task === "coach");
      if (seen.limited || broken) {
        say(`${c.id} ${run + 1}: not counted (${broken?.errorCode ?? "rate limit"})`);
        if (++limited === 2) why = "Two runs failed for a limit or an error of Groq";
        await sleep(60_000);
        continue;
      }
      limited = 0;
      const goals = await db.select({ status: schema.learningGoals.status }).from(schema.learningGoals).where(and(eq(schema.learningGoals.userId, user.id)));
      const refs = [...new Set([...seen.text.matchAll(/[[【(][^\]】)\n]{0,60}[\]】)]/g)].flatMap((m) => m[0].match(/\b[KJ]\d{1,3}\b/g) ?? []))];
      const sources = [...new Set(text.match(/(?<=\[)[KJP]\d+(?=\])/g) ?? [])];
      const shown = done as { provider: string; sources: { ref: string; title: string }[] } | null;
      const result: Run = {
        case: c.id, run, tools: seen.tools, rightTools: allowed(c, seen.tools),
        savedGoals: goals.filter((g) => g.status !== "proposed").length, suggestedGoals: goals.length,
        saysSaved: SAYS_SAVED.test(text),
        wrongSources: refs.filter((r) => !seen.found.has(r)), sources,
        sourcesWithoutTitle: sources.filter((r) => !shown?.sources.some((s) => s.ref === r && s.title)),
        provider: shown?.provider ?? "none",
        demand: demandClaims(text), words: text.split(/\s+/).length, requests: seen.requests, tokens, ms, text,
      };
      runs.push(result);
      mkdirSync(folder, { recursive: true });
      writeFileSync(file, JSON.stringify(runs, null, 1));
      say(`${c.id} ${run + 1}: ${result.rightTools ? "right" : "WRONG"} (${result.tools.join(", ") || "no tool"}), ${result.requests} requests, ${tokens} tokens`);
      await sleep(Math.max(seen.requests * 6_500, tokens / TOKENS_PER_MS));
    }
  }
  await report(`${model} (coach@${PROMPTS.coach.version}, ${key})`, runs, made, why || "complete");
}

async function report(title: string, runs: Run[], made: number, why: string) {
  const count = (by: (r: Run) => boolean) => runs.filter(by).length;
  const total = COACH_CASES.length * RUNS;
  const right = count((r) => r.rightTools);
  const words = runs.map((r) => r.words).sort((a, b) => a - b);
  const searched = runs.filter((r) => COACH_CASES.find((c) => c.id === r.case)?.needs.some((n) => n.startsWith("search_")));
  const facts = [
    `Runs: ${runs.length} of ${total} (${made} requests today; stopped: ${why})`,
    `Expected tools: ${right} of ${runs.length}${runs.length ? ` (${Math.round((right / runs.length) * 100)}%, wanted ${PASS * 100}%)` : ""}`,
    `Goals saved without a click: ${count((r) => r.savedGoals > 0)}. Answers that say one is saved: ${count((r) => r.saysSaved)}`,
    `Sources shown that do not exist: ${count((r) => r.sourcesWithoutTitle.length > 0)}. Runs in which the model wrote one and the app removed it: ${count((r) => r.wrongSources.length > 0)}`,
    `Answers after a search that name a source: ${searched.filter((r) => r.sources.length).length} of ${searched.length}`,
    `Not answered by the model: ${count((r) => !r.provider.startsWith("groq-"))}. Claims about demand: ${count((r) => r.demand.length > 0)}`,
    `Words: half under ${words[Math.floor(words.length / 2)] ?? 0}, longest ${words.at(-1) ?? 0}; over 180: ${count((r) => r.words > 180)}`,
  ];
  const cases = COACH_CASES.map((c) => {
    const own = runs.filter((r) => r.case === c.id);
    const wrong = own.filter((r) => !r.rightTools).map((r) => r.tools.join("+") || "none");
    return { id: c.id, line: `${own.length - wrong.length} of ${own.length}`, wrong };
  });
  say(`\n${title}\n${facts.map((f) => `- ${f}`).join("\n")}\n${cases.map((c) => `  ${c.id.padEnd(18)} ${c.line}${c.wrong.length ? `  wrong: ${c.wrong.join(" | ")}` : ""}`).join("\n")}`);
  await addToRunReport(`### ${title}\n\n${facts.map((f) => `- ${f}`).join("\n")}\n\n| Conversation | Expected tools | Used instead |\n|---|---|---|\n${cases.map((c) => `| ${c.id} | ${c.line} | ${c.wrong.join("; ")} |`).join("\n")}`);
  // Can be read without a login, unlike the report and the files of a run. Nothing in it was written by a model.
  if (process.env.GITHUB_ACTIONS) say(`::notice title=${title}::${[...facts, ...cases.filter((c) => c.wrong.length).map((c) => `${c.id}: ${c.line}`)].join("%0A")}`);
}

main().then(() => process.exit(0), (err) => {
  process.stderr.write(`${err instanceof Error ? (err.stack ?? err.message) : err}\n`);
  process.exit(1);
});
