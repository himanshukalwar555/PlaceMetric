import { eq } from "drizzle-orm";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { redactQuery } from "@/lib/ai/redact";
import type { SavedJobMatch } from "@/lib/ai/schemas";
import { interviewFeedbackHeuristically, jobMatchHeuristically, skillGapHeuristically } from "@/lib/analysis/engine";
import { getDb, schema, type Database } from "@/lib/db";
import type { ChatMessage } from "@/lib/db/schema";
import { loadKnowledge } from "@/lib/knowledge/load";
import { syncKnowledge } from "@/lib/knowledge/sync";

// Reports, matches and interviews on the real knowledge base in an in-memory database: the real routes, pages and
// service. Only the session and the HTTPS requests to Groq and Cloudflare are faked.

const { knowledge } = loadKnowledge();
const RESOURCES = new Map(knowledge.resources.map((r) => [r.id, r]));
const QUESTIONS = new Map(knowledge.questions.map((q) => [q.id, q]));
const RESUME = "EXPERIENCE\n- Built the Ledgerbird payments service in Java and Spring Boot, cutting p95 latency by 40% for 6 teams. ".repeat(3);
const JD = "Job Title: Backend Engineer\nCompany: Ledgerline\nWe need 2+ years with Java, Kafka, Docker and Kubernetes, and care about tests.";

const session = vi.hoisted(() => ({ user: { id: "", name: "Priya Sharma" } }));
vi.mock("@/lib/auth/session", () => ({ requireApiUser: async () => session.user, requireUser: async () => session.user }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh() {}, push() {} }), notFound: () => { throw new Error("not found"); } }));

type SavedReport = typeof schema.skillGapReports.$inferSelect;

let db: Database;
/** What Groq was sent, and what it answers: an object as JSON, a string as a stream. */
let sent: { system: string; material: string; user: string; roles: string[] }[];
let answers: (object | string)[];
/** Bodies of the requests to Cloudflare, which is down here. */
let embedded: string[];

const groq = (reply: object | string) => {
  const usage = { prompt_tokens: 1, completion_tokens: 1, total_tokens: 2 };
  if (typeof reply !== "string") return Response.json({ id: "x", created: 1, model: "m", choices: [{ index: 0, message: { role: "assistant", content: JSON.stringify({ orders: [], answer: reply }) }, finish_reason: "stop" }], usage });
  const events = [{ choices: [{ index: 0, delta: { content: reply }, finish_reason: null }] }, { choices: [{ index: 0, delta: {}, finish_reason: "stop" }], usage }];
  return new Response(`${events.map((e) => `data: ${JSON.stringify({ id: "x", object: "chat.completion.chunk", created: 1, model: "m", ...e })}\n\n`).join("")}data: [DONE]\n\n`, { headers: { "content-type": "text/event-stream" } });
};

const OFFLINE = { AI_PROVIDER: "offline" };
/** Fresh modules, so that the service is built from these variables. The database is kept: it lives on globalThis. */
async function setUp(vars: Record<string, string> = {}) {
  vi.resetModules();
  const all = { GROQ_API_KEY: "gsk_test", NVIDIA_API_KEY: "", AI_PROVIDER: "", AI_DISABLED_PROVIDERS: "groq-secondary", AI_RATE_LIMIT_PER_MINUTE: "100", AI_DAILY_LIMIT: "100", CLOUDFLARE_ACCOUNT_ID: "", CLOUDFLARE_API_TOKEN: "", EMBEDDINGS_DISABLED: "", ...vars };
  for (const [name, value] of Object.entries(all)) vi.stubEnv(name, value);
}

beforeAll(async () => {
  db = await getDb();
  await syncKnowledge(db, knowledge, null, "@cf/test/model");
});

beforeEach(async () => {
  sent = [];
  answers = [];
  embedded = [];
  for (const level of ["log", "info", "warn", "error"] as const) vi.spyOn(console, level).mockImplementation(() => {});
  vi.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => {
    const { hostname } = new URL(String(input instanceof Request ? input.url : input));
    if (hostname === "api.cloudflare.com") {
      embedded.push(String(init!.body));
      return new Response(null, { status: 503 });
    }
    expect(hostname).toBe("api.groq.com");
    const { messages } = JSON.parse(String(init!.body)) as { messages: { role: string; content: string }[] };
    sent.push({ system: messages[0]!.content, material: messages[1]!.content, user: messages.at(-1)!.content, roles: messages.map((m) => m.role) });
    const reply = answers.shift();
    return reply === undefined ? new Response(null, { status: 500 }) : groq(reply);
  });
  const [u] = await db.insert(schema.user).values({ name: "Priya Sharma", email: `cite-${crypto.randomUUID()}@example.com` }).returning();
  session.user = { id: u!.id, name: u!.name };
  await db.insert(schema.resumes).values({ userId: u!.id, content: RESUME });
});
afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
});

const post = (body: unknown) => new Request("http://localhost/api", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
/** The titles offered to the model, by reference. */
const offeredIn = (prompt: string) => new Map([...prompt.matchAll(/^\| (R\d+): (.+) \([a-z]+, [a-z]+; teaches .+\)$/gm)].map((m) => [m[1]!, m[2]!]));
const titleOf = (id: string) => RESOURCES.get(id)?.title;

describe("skill gap", { timeout: 30_000 }, () => {
  const ask = async (targetRole = "Backend Engineer") => {
    const res = await (await import("@/app/api/skills/route")).POST(post({ targetRole }), undefined);
    expect(res.status).toBe(201);
    return ((await res.json()) as { report: SavedReport }).report;
  };
  const output = (...cited: string[][]) => {
    const report = skillGapHeuristically(RESUME, "Backend Engineer");
    return { ...report, roadmap: report.roadmap.map((p, i) => ({ ...p, resources: cited[i] ?? [] })) };
  };

  it("sends an invented source back, and saves the ids of the offered ones", async () => {
    await setUp();
    answers = [output(["R1", "R99"]), output(["R1", "R2"], [], ["R3"])];
    const { result, provider } = await ask();
    expect(provider).toBe("groq-primary");
    expect(sent).toHaveLength(2);
    expect(sent[1]!.user).toContain("roadmap.0.resources.1");

    const offered = offeredIn(sent[0]!.user);
    expect(offered.size).toBeGreaterThan(8);
    expect(result.roadmap.map((p) => (p.resources as string[]).map(titleOf))).toEqual([[offered.get("R1"), offered.get("R2")], [], [offered.get("R3")]]);
  });

  it("uses the offline engine, with real sources, when the model invents one twice", async () => {
    await setUp();
    answers = [output(["R99"]), output(["Some course"])];
    const { result, provider } = await ask();
    expect(provider).toBe("offline");
    const cited = result.roadmap.flatMap((p) => p.resources as string[]);
    expect(cited.length).toBeGreaterThan(3);
    expect(cited.filter((id) => !RESOURCES.has(id))).toEqual([]);
  });

  it.each(["Backend Engineer", "Data Scientist", "UI/UX Designer", "Quantum Gardener"])("cites something in every phase for a %s, also offline", async (role) => {
    await setUp(OFFLINE);
    const { result } = await ask(role);
    for (const p of result.roadmap) {
      expect(p.resources.length, p.title).toBeGreaterThan(0);
      for (const id of p.resources) expect(RESOURCES.has(id as string), String(id)).toBe(true);
    }
  });

  it("cites the right source when the person's name is in its title", async () => {
    await setUp();
    session.user.name = "Asha Primer";
    answers = [output(["R1", "R2", "R3"])];
    const { result, provider } = await ask();
    expect(provider).toBe("groq-primary");
    expect(sent[0]!.user).toMatch(/^\| R\d+: .*\[CANDIDATE_\d\]/m);
    const ids = result.roadmap[0]!.resources as string[];
    expect(ids).toHaveLength(3);
    expect(ids.every((id) => RESOURCES.has(id))).toBe(true);
  });
});

describe("job match", { timeout: 30_000 }, () => {
  const ask = async (jobDescription = JD) => {
    const res = await (await import("@/app/api/jobs/match/route")).POST(post({ jobDescription }), undefined);
    expect(res.status).toBe(201);
    return (await res.json()) as { match: { provider: string; result: { resources: { resource: string; why: string }[] } }; sources: Record<string, { title: string; url: string }> };
  };
  const output = (...refs: string[]) => ({ ...jobMatchHeuristically(RESUME, JD), resources: refs.map((resource) => ({ resource, why: "Teaches Kafka." })) });

  it("sends an invented source back, saves ids without repeats, and returns their titles and links from the database", async () => {
    await setUp();
    answers = [output("https://example.com/kafka"), output("R2", "R2", "R1")];
    const { match, sources } = await ask();
    expect(match.provider).toBe("groq-primary");
    const offered = offeredIn(sent[0]!.user);
    const ids = match.result.resources.map((r) => r.resource);
    expect(ids.map(titleOf)).toEqual([offered.get("R2"), offered.get("R1")]);
    expect(Object.keys(sources).sort()).toEqual(ids.toSorted());
    for (const id of ids) expect(sources[id]).toMatchObject({ title: RESOURCES.get(id)!.title, url: RESOURCES.get(id)!.url });
  });

  it("cites what teaches the missing skills offline, and nothing when no skill is missing", async () => {
    await setUp(OFFLINE);
    const { match } = await ask();
    expect(match.result.resources.length).toBeGreaterThan(1);
    for (const { resource, why } of match.result.resources) expect(RESOURCES.get(resource)!.skills).toContain(/^Teaches (.+), which/.exec(why)![1]);
    const { match: none } = await ask("Job Title: Backend Engineer\nCompany: Ledgerline\nWe need two years with Java and Spring Boot and nothing else at all.");
    expect(none.result.resources).toEqual([]);
  });

  it("sends Cloudflare nothing personal, and works while it is down", async () => {
    await setUp({ ...OFFLINE, CLOUDFLARE_ACCOUNT_ID: "a".repeat(32), CLOUDFLARE_API_TOKEN: "test-token-of-cloudflare" });
    const { match } = await ask(`${JD}\nSent to Priya Sharma, priya.sharma@example.com, +91 98765 43210, linkedin.com/in/priya-sharma-1a2b`);
    expect(match.result.resources.length).toBeGreaterThan(1);
    expect(embedded).toHaveLength(1);
    expect(embedded[0]).toContain("Kafka");
    expect(["priya", "sharma", "example.com", "98765", "linkedin.com/in", "CANDIDATE", "[EMAIL"].filter((s) => embedded[0]!.toLowerCase().includes(s.toLowerCase()))).toEqual([]);
  });
});

it("asks Cloudflare for nothing while embeddings are switched off, and still cites", async () => {
  await setUp({ ...OFFLINE, CLOUDFLARE_ACCOUNT_ID: "a".repeat(32), CLOUDFLARE_API_TOKEN: "test-token-of-cloudflare", EMBEDDINGS_DISABLED: "true" });
  const { resourcesFor } = await import("@/lib/knowledge/context");
  expect((await resourcesFor([], "Kafka streams", "Priya Sharma")).length).toBeGreaterThan(0);
  expect(embedded).toEqual([]);
  const health = async () => ((await (await import("@/app/api/health/route")).GET()).json() as Promise<{ embeddings: string }>).then((b) => b.embeddings);
  expect(await health()).toBe("off");
  await setUp({ ...OFFLINE, CLOUDFLARE_ACCOUNT_ID: "a".repeat(32), CLOUDFLARE_API_TOKEN: "test-token-of-cloudflare" });
  expect(await health()).toBe("on");
});

it("a search loses the person's details and the placeholders, and nothing else", () => {
  expect(redactQuery("Kafka for Priya Sharma (priya@example.com)", "Priya Sharma")).toMatch(/^Kafka for\s+\(\s*\)$/);
  expect(redactQuery("Senior C# developer, ASP.NET [remote]", "Priya Sharma")).toBe("Senior C# developer, ASP.NET [remote]");
});

describe("interview", { timeout: 60_000 }, () => {
  const start = async (role: string, mode: string) => {
    const res = await (await import("@/app/api/interview/route")).POST(post({ role, mode }), undefined);
    expect(res.status).toBe(201);
    const body = (await res.json()) as { session: { id: string } };
    // The questions to come are not sent to the browser.
    expect(Object.keys(body.session)).toEqual(["id"]);
    return saved(body.session.id);
  };
  const saved = async (id: string) => (await db.select().from(schema.interviewSessions).where(eq(schema.interviewSessions.id, id)))[0]!;
  const ctx = (id: string) => ({ params: Promise.resolve({ id }) });
  const reply = async (id: string, answer = "Because it is fast and simple.") => {
    const res = await (await import("@/app/api/interview/[id]/reply/route")).POST(post({ answer }), ctx(id));
    return res.status === 200 ? res.text() : res.status;
  };
  const feedback = async (id: string) => {
    const res = await (await import("@/app/api/interview/[id]/feedback/route")).POST(post({}), ctx(id));
    expect(res.status).toBe(200);
    return (await res.json()) as { notes: { id: string; question: string; strong: string[] }[] };
  };
  const old = async (messages: ChatMessage[]) => (await db.insert(schema.interviewSessions).values({ userId: session.user.id, role: "Backend Engineer", mode: "technical", messages }).returning())[0]!;

  it.each([["Backend Engineer", "technical"], ["Senior data analyst", "technical"], ["Product Manager", "behavioral"], ["Game Developer", "behavioral"], ["DevOps Engineer", "system_design"]])("for a %s, %s: plans questions that fit, easier ones first", async (role, mode) => {
    await setUp(OFFLINE);
    const s = await start(role, mode);
    const plan = s.questionIds.map((id) => QUESTIONS.get(id)!);
    expect(plan.length).toBeGreaterThanOrEqual(3);
    expect(new Set(s.questionIds).size).toBe(plan.length);
    expect(plan.every((q) => q.mode === mode)).toBe(true);
    const { namedRole } = await import("@/lib/analysis/taxonomy");
    const title = namedRole(role)?.title;
    expect(plan.every((q) => q.roles === "all" || (q.roles as string[]).includes(title ?? ""))).toBe(true);
    const levels = plan.map((q) => ["beginner", "intermediate", "advanced"].indexOf(q.level));
    expect(levels).toEqual(levels.toSorted());
    expect(s.messages[0]!.content.endsWith(`Next question: ${plan[0]!.question}`)).toBe(true);
  });

  it("asks other questions in the next interview", async () => {
    await setUp(OFFLINE);
    const [first, second, third] = [await start("Backend Engineer", "technical"), await start("Backend Engineer", "technical"), await start("Backend Engineer", "technical")];
    expect(new Set([first, second, third].flatMap((s) => s!.questionIds)).size).toBe(18);
  });

  it("has no plan for a role without questions, and works as before", async () => {
    await setUp(OFFLINE);
    const s = await start("Game Developer", "technical");
    expect(s.questionIds).toEqual([]);
    expect(s.messages[0]!.content).toContain("Next question: ");
    expect(await reply(s.id)).toContain("Next question: ");
    expect((await feedback(s.id)).notes).toEqual([]);
  });

  it("asks the planned questions word for word with a follow-up after each, for 12 answers", async () => {
    await setUp();
    const s = await start("Backend Engineer", "technical");
    const plan = s.questionIds.map((id) => QUESTIONS.get(id)!);
    for (let i = 1; i <= 12; i++) {
      // The model asks the follow-ups. Before a planned question it should only coach; here it asks one all the same.
      answers = [i % 2 ? `Good point.\n\nNext question: Why so, in case ${i}?` : `Fine answer ${i}.\n\n**Next question:** Something of my own?`];
      const shown = await reply(s.id, `My answer number ${i}.`);
      const expected = i === 12 ? "That was the last question. End the interview to get your feedback." : i % 2 ? `Next question: Why so, in case ${i}?` : `Next question: ${plan[i / 2]!.question}`;
      expect(shown).toBe(`${i % 2 ? "Good point." : `Fine answer ${i}.`}\n\n${expected}`);
      const current = plan[Math.ceil(i / 2) - 1]!;
      expect(sent.at(-1)!.material).toContain(current.strong[0]);
      if (i % 2 === 0 && i < 12) for (const text of [sent.at(-1)!.system, sent.at(-1)!.material]) expect(text).not.toContain(plan[i / 2]!.question);
    }
    expect(await reply(s.id)).toBe(409);
    const { messages } = await saved(s.id);
    expect(messages).toHaveLength(25);

    answers = [interviewFeedbackHeuristically(messages)];
    const { notes } = await feedback(s.id);
    expect(sent.at(-1)!.user).toContain(plan[5]!.strong[0]);
    expect(notes.map((n) => n.id)).toEqual(s.questionIds);
    expect((await feedback(s.id)).notes).toEqual(notes);
  });

  it("goes on with the plan when the models fail", async () => {
    await setUp();
    const s = await start("Backend Engineer", "technical");
    const plan = s.questionIds.map((id) => QUESTIONS.get(id)!);
    expect(await reply(s.id)).toMatch(new RegExp(`\\n\\nNext question: ${plan[0]!.followUp.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}$`));
    expect(String(await reply(s.id)).endsWith(`\n\nNext question: ${plan[1]!.question}`)).toBe(true);
    // Notes only on what was asked and answered.
    expect((await feedback(s.id)).notes.map((n) => n.id)).toEqual([plan[0]!.id]);
  });

  it("adds our follow-up when the model asks none", async () => {
    await setUp();
    const s = await start("Backend Engineer", "technical");
    answers = ["Good answer."];
    expect(await reply(s.id)).toBe(`Good answer.\n\nNext question: ${QUESTIONS.get(s.questionIds[0]!)!.followUp}`);
  });

  it("skips a planned question that has left the knowledge base", async () => {
    await setUp();
    const s = await start("Backend Engineer", "technical");
    await db.update(schema.interviewSessions).set({ questionIds: [s.questionIds[0]!, "q-gone", ...s.questionIds.slice(2)] }).where(eq(schema.interviewSessions.id, s.id));
    answers = ["Good.\n\nNext question: Why?", "Good.\n\nNext question: One by the model?", "Fine.\n\nNext question: Another one?"];
    await reply(s.id);
    expect(await reply(s.id)).toBe("Good.\n\nNext question: One by the model?");
    await reply(s.id);
    expect((await feedback(s.id)).notes.map((n) => n.id)).toEqual([s.questionIds[0]]);
  });

  it("goes on with an interview from before there were plans, and shows its feedback", async () => {
    await setUp();
    const s = await old([{ role: "assistant", content: "Next question: what does an index do?" }]);
    expect(s.questionIds).toEqual([]);
    answers = ["Good.\n\nNext question: And a lock?"];
    expect(await reply(s.id)).toBe("Good.\n\nNext question: And a lock?");
    expect(sent[0]!.system).not.toContain("Notes for you");
    expect((await feedback(s.id)).notes).toEqual([]);
    const html = renderToStaticMarkup(await (await import("@/app/(app)/interview/[id]/page")).default(ctx(s.id)));
    expect(html).toContain("Answer by answer");
    expect(html).not.toContain("What strong answers cover");
  });

  it("shows the notes once the interview is over, not before", async () => {
    await setUp(OFFLINE);
    const s = await start("Backend Engineer", "technical");
    const { default: Page } = await import("@/app/(app)/interview/[id]/page");
    await reply(s.id);
    expect(renderToStaticMarkup(await Page(ctx(s.id)))).not.toContain("strong answer");
    await feedback(s.id);
    expect(renderToStaticMarkup(await Page(ctx(s.id)))).toContain("What strong answers cover");
  });
});

describe("coaching only", () => {
  it.each([
    ["Good.\n\nNext question: Why?", "Good."],
    ["Good.\n\n**Next Question:** Why?", "Good."],
    ["Good. What is next? ", "Good. What is next?"],
    ["Next question: Why?", ""],
    ["The next question you should ask yourself is why.", "The next question you should ask yourself is why."],
  ])("%j becomes %j, however it is cut into pieces", async (text, expected) => {
    const { coachingOnly } = await import("@/lib/ai/service");
    for (let size = 1; size <= text.length; size++) {
      let out = "";
      const filter = coachingOnly((t) => void (out += t));
      for (let i = 0; i < text.length; i += size) filter.push(text.slice(i, i + size));
      filter.flush();
      expect(out, `pieces of ${size}`).toBe(expected);
    }
  });
});

describe("saved reports", { timeout: 30_000 }, () => {
  const base = () => skillGapHeuristically(RESUME, "Backend Engineer");
  const learning = async (resources: (string | { title: string; kind: string })[]) => {
    const report = base();
    await db.insert(schema.skillGapReports).values({ userId: session.user.id, targetRole: "Backend Engineer", readiness: 40, provider: "offline", result: { ...report, roadmap: report.roadmap.map((p) => ({ ...p, resources })) } });
    return renderToStaticMarkup(await (await import("@/app/(app)/learning/page")).default());
  };

  it("show title and link of a source as they are in the knowledge base now, and nothing for an id that is not in it", async () => {
    await setUp(OFFLINE);
    const r = knowledge.resources[0]!;
    const html = await learning([r.id, "res-invented", "q-backend-invented", knowledge.questions[0]!.id]);
    expect(html).toContain(`href="${r.url.replace(/&/g, "&amp;")}"`);
    expect(html).toContain('rel="noopener noreferrer"');
    expect(html).not.toMatch(/invented|q-backend|q-/);
  });

  it("from before there were sources still open, with the titles they had and no links", async () => {
    await setUp(OFFLINE);
    const html = await learning([{ title: "Kafka — official documentation", kind: "docs" }]);
    expect(html).toContain("Kafka — official documentation");
    expect(html).not.toContain("noopener");
  });

  it("job matches from before there were sources still open", async () => {
    await setUp(OFFLINE);
    const { JobMatchTool } = await import("@/features/job-match");
    const before: SavedJobMatch = jobMatchHeuristically(RESUME, JD);
    delete before.resources;
    const html = renderToStaticMarkup(createElement(JobMatchTool, { latest: before, latestSources: {}, hasResume: true }));
    expect(html).toContain("Cover letter opening");
    expect(html).not.toContain("Learn what is missing");
    // And after the resume was deleted, without the form.
    const kept = renderToStaticMarkup(createElement(JobMatchTool, { latest: before, latestSources: {}, hasResume: false }));
    expect(kept).toContain("Cover letter opening");
    expect(kept).toContain("Upload your resume first");
    expect(kept).not.toContain("<textarea");
  });
});

describe("without a knowledge base", { timeout: 60_000 }, () => {
  it("everything still works, with nothing cited", async () => {
    await setUp();
    const kept = await db.transaction(async (tx) => tx.select().from(schema.knowledgeItems));
    await db.delete(schema.knowledgeItems);
    try {
      const { skillGap, jobMatch } = await import("@/lib/ai/service");
      answers = [skillGapHeuristically(RESUME, "Backend Engineer"), jobMatchHeuristically(RESUME, JD)];
      const gap = await skillGap(RESUME, "Backend Engineer", session.user);
      const match = await jobMatch(RESUME, JD, session.user);
      expect([gap.provider, match.provider]).toEqual(["groq-primary", "groq-primary"]);
      expect(sent[0]!.user).toContain("There are no resources to offer");
      expect(gap.result.roadmap.flatMap((p) => p.resources)).toEqual([]);
      expect(match.result.resources).toEqual([]);
      const { planInterview } = await import("@/lib/knowledge/context");
      expect(await planInterview("Backend Engineer", "technical", session.user)).toEqual([]);
    } finally {
      expect(kept.length).toBeGreaterThan(0);
      await syncKnowledge(db, knowledge, null, "@cf/test/model");
    }
  });

  it("a failing database query costs the citations, not the report", async () => {
    await setUp();
    const { resourcesFor, questionsById, sourcesById } = await import("@/lib/knowledge/context");
    vi.spyOn(db, "select").mockImplementation(() => { throw new Error("Ledgerbird"); });
    expect(await resourcesFor(["Kafka"], "Kafka", "Priya")).toEqual([]);
    expect(await questionsById(["q-a", "q-b"])).toEqual([undefined, undefined]);
    expect(await sourcesById(["res-a"])).toEqual({});
  });
});
