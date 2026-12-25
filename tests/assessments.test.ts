import { eq } from "drizzle-orm";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { gradeAssessment, PASS_MARK } from "@/lib/analysis/grading";
import { ASSESSMENT_SKILLS, quizHeuristically } from "@/lib/analysis/market";
import { arrangeQuiz } from "@/lib/analysis/quiz";
import { getDb, schema, type Database } from "@/lib/db";
import { quizDraft } from "./fixtures/quiz";

// The real routes on an in-memory database. Only the session is faked, and the request to Groq where there is one.

const session = vi.hoisted(() => ({ user: { id: "", name: "Priya Sharma" } }));
vi.mock("@/lib/auth/session", () => ({ requireApiUser: async () => session.user }));

type Started = { id: string; questions: { question: string; options: string[] }[] };

let db: Database;
beforeAll(async () => {
  db = await getDb();
}, 60_000);
afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
});

async function signIn() {
  const [u] = await db.insert(schema.user).values({ name: "Priya Sharma", email: `quiz-${crypto.randomUUID()}@example.com` }).returning();
  session.user = { id: u!.id, name: u!.name };
}

/** Fresh modules, so the provider chain is built from these variables. */
async function load(vars: Record<string, string> = { AI_PROVIDER: "offline" }) {
  vi.resetModules();
  vi.spyOn(console, "log").mockImplementation(() => {});
  vi.spyOn(console, "warn").mockImplementation(() => {});
  for (const [name, value] of Object.entries({ GROQ_API_KEY: "", NVIDIA_API_KEY: "", AI_DISABLED_PROVIDERS: "", AI_PROVIDER: "", ...vars })) vi.stubEnv(name, value);
  const [start, submit] = await Promise.all([import("@/app/api/assessments/route"), import("@/app/api/assessments/[id]/submit/route")]);
  const post = (body: unknown) => new Request("http://localhost/api/assessments", { method: "POST", body: JSON.stringify(body) });
  return {
    start: (skill: string) => start.POST(post({ skill, level: "beginner" }), undefined),
    submit: (id: string, answers: number[]) => submit.POST(post({ answers }), { params: Promise.resolve({ id }) }),
  };
}

const stored = async (id: string) => (await db.select().from(schema.assessments).where(eq(schema.assessments.id, id)))[0]!;

/** The payload holds the test and nothing else, so nothing in it says which option is right. */
async function expectNoKey(text: string) {
  const payload = JSON.parse(text) as Started;
  const row = await stored(payload.id);
  expect(payload).toEqual({ id: row.id, skill: row.skill, level: row.level, questions: row.questions.map(({ question, options }) => ({ question, options })) });
  for (const q of row.questions) expect(text).not.toContain(JSON.stringify(q.explanation).slice(1, -1));
  return { payload, row };
}

describe("assessments", { timeout: 30_000 }, () => {
  it("covers the 7 tests of the offline bank", () => expect(ASSESSMENT_SKILLS).toHaveLength(7));

  it.each([...ASSESSMENT_SKILLS, "Anything else"])("%s: always choosing the same position fails, and nothing sent before submitting has the key", async (skill) => {
    await signIn();
    const { start, submit } = await load();
    for (const position of [0, 1, 2, 3]) {
      const res = await start(skill);
      expect(res.status).toBe(201);
      const { payload, row } = await expectNoKey(await res.text());
      const count = payload.questions.length;

      const refused = await submit(payload.id, [position]);
      expect(refused.status).toBe(400);
      expect(Object.keys(await refused.json())).toEqual(["error"]);

      const result = await (await submit(payload.id, Array(count).fill(position))).json();
      expect(result, `always ${position}`).toMatchObject({ passed: false, certificate: null });
      expect(result.score).toBeLessThan(PASS_MARK);
      expect(result.review.map((r: { correct: number }) => r.correct)).toEqual(row.questions.map((q) => q.answer));
      // The key is known now, so a second try must not count.
      expect(await (await submit(payload.id, row.questions.map((q) => q.answer))).json()).toEqual(result);
    }
  });

  it("passes someone who chooses the right options, wherever they are", async () => {
    await signIn();
    const { start, submit } = await load();
    const { id, questions } = (await (await start("SQL")).json()) as Started;
    const right = new Map(quizHeuristically("SQL").map((q) => [q.question, q.correct]));
    const result = await (await submit(id, questions.map((q) => q.options.indexOf(right.get(q.question)!)))).json();
    expect(result).toMatchObject({ score: 100, passed: true });
  });

  it("gives one grade and one certificate for two submissions at once", async () => {
    await signIn();
    const { start, submit } = await load();
    const { id, questions } = (await (await start("SQL")).json()) as Started;
    const right = (await stored(id)).questions.map((q) => q.answer);
    const one = right.with(0, (right[0]! + 1) % 4);

    const responses = await Promise.all([submit(id, right), submit(id, one)]);
    expect(responses.map((r) => r.status)).toEqual([200, 200]);
    const [first, second] = await Promise.all(responses.map((r) => r.json()));
    expect(second).toEqual(first);
    expect(first.passed).toBe(true);

    const row = await stored(id);
    expect(row).toMatchObject({ status: "submitted", score: first.score, answers: first.review.map((r: { chosen: number }) => r.chosen) });
    expect(row.answers).toHaveLength(questions.length);
    const certificates = await db.select().from(schema.certificates).where(eq(schema.certificates.userId, session.user.id));
    expect(certificates).toEqual([expect.objectContaining({ id: first.certificate.id, assessmentId: id, score: first.score })]);

    // Also once the first response has been lost.
    expect(await (await submit(id, right)).json()).toEqual(first);
  });

  it("saves no grade when the certificate cannot be saved, and the database refuses a second one for an attempt", async () => {
    await signIn();
    const { start, submit } = await load();
    vi.spyOn(console, "error").mockImplementation(() => {});
    const { id } = (await (await start("SQL")).json()) as Started;
    const certificate = { userId: session.user.id, title: "SQL", issuer: "PlaceMetric Assessments", source: "assessment" as const, assessmentId: id };
    await db.insert(schema.certificates).values(certificate);
    await expect(db.insert(schema.certificates).values(certificate)).rejects.toMatchObject({ cause: { code: "23505", constraint: "certificates_assessment_unique" } });

    expect((await submit(id, (await stored(id)).questions.map((q) => q.answer))).status).toBe(500);
    expect(await stored(id)).toMatchObject({ status: "in_progress", score: null, answers: null });
  });

  it("allows any number of certificates from elsewhere", async () => {
    await signIn();
    const external = { userId: session.user.id, title: "AWS", issuer: "Amazon", source: "external" as const };
    await db.insert(schema.certificates).values([external, external]);
    expect(await db.select().from(schema.certificates).where(eq(schema.certificates.userId, session.user.id))).toHaveLength(2);
  });

  it("sends no key for a quiz from a model either", async () => {
    await signIn();
    const { start } = await load({ GROQ_API_KEY: "gsk_test" });
    const content = JSON.stringify(quizDraft());
    vi.spyOn(globalThis, "fetch").mockResolvedValue(Response.json({ id: "x", created: 1, model: "m", choices: [{ index: 0, message: { role: "assistant", content }, finish_reason: "stop" }] }));
    const { row } = await expectNoKey(await (await start("SQL")).text());
    expect(row.provider).toBe("groq");
    row.questions.forEach((q, i) => expect(q.options[q.answer]).toBe(`Right ${i + 1}`));
  });

  it("gives the assessments page no questions, also while a test is open", async () => {
    await signIn();
    const { start } = await load();
    await start("SQL");
    const { assessmentHistory } = await import("@/lib/data");
    const history = await assessmentHistory(session.user.id);
    expect(history.map((h) => Object.keys(h).sort())).toEqual([["createdAt", "id", "level", "score", "skill", "status"]]);
  });
});

describe("the length of the options", () => {
  const byLength = { longest: 0, "second longest": 1, "third longest": 2, shortest: 3 };

  describe.each([...ASSESSMENT_SKILLS, "Anything else"])("%s", (skill) => {
    it.each(Object.entries(byLength))("always choosing the %s fails, even when every tie goes the right way", (_, rank) => {
      const questions = arrangeQuiz(quizHeuristically(skill));
      const answers = questions.map(({ options, answer }) => {
        const length = options.map((o) => o.length).sort((a, b) => b - a)[rank]!;
        return options[answer]!.length === length ? answer : options.findIndex((o) => o.length === length);
      });
      expect(gradeAssessment(questions, answers).score).toBeLessThan(PASS_MARK);
    });
  });
});

describe("the order of the options", () => {
  const { questions } = quizDraft();
  const runs = Array.from({ length: 300 }, () => arrangeQuiz(questions));

  it.each([8, 6])("spreads the right ones evenly over %i questions, every time", (count) => {
    for (let run = 0; run < 300; run++) {
      const answers = arrangeQuiz(questions.slice(0, count)).map((q) => q.answer);
      const times = [0, 1, 2, 3].map((p) => answers.filter((a) => a === p).length);
      expect(Math.max(...times)).toBe(2);
      expect(Math.min(...times)).toBe(Math.floor(count / 4));
    }
  });

  it("is new each time: every option of every question turns up at every position", () => {
    questions.forEach((q, i) => {
      for (const option of [q.correct, ...q.wrong]) expect(new Set(runs.map((run) => run[i]!.options.indexOf(option)))).toEqual(new Set([0, 1, 2, 3]));
    });
  });

  it("keeps the key on the right option", () => {
    for (const run of runs) run.forEach((q, i) => expect(q.options[q.answer]).toBe(questions[i]!.correct));
  });
});
