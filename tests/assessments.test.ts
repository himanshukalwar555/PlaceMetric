import { eq } from "drizzle-orm";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { gradeAssessment, PASS_MARK } from "@/lib/analysis/grading";
import { ASSESSMENT_SKILLS, assessmentSubjects, certificateTitle, quizHeuristically, testLevel } from "@/lib/analysis/market";
import { arrangeQuiz } from "@/lib/analysis/quiz";
import { findSubject, searchSubjects } from "@/lib/analysis/subjects";
import { SKILLS } from "@/lib/analysis/taxonomy";
import { getDb, schema, type Database } from "@/lib/db";
import { quizDraft } from "./fixtures/quiz";

// The real routes on an in-memory database. Only the session is faked, and the request to Groq where there is one.

const session = vi.hoisted(() => ({ user: { id: "", name: "Priya Sharma" } }));
vi.mock("@/lib/auth/session", () => ({ requireApiUser: async () => session.user }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh() {} }) }));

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
    start: (skill: string, level: string | null = "beginner") => start.POST(post({ skill, level: level ?? undefined }), undefined),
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

  it.each(ASSESSMENT_SKILLS)("%s: always choosing the same position fails, and nothing sent before submitting has the key", async (skill) => {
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
    const right = new Map(quizHeuristically("SQL")!.map((q) => [q.question, q.correct]));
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
    expect(row.provider).toBe("groq-primary");
    row.questions.forEach((q, i) => expect(q.options[q.answer]).toBe(`Right ${i + 1}`));
  });

  it("gives the assessments page no questions, also while a test is open", async () => {
    await signIn();
    const { start } = await load();
    await start("SQL");
    const { assessmentHistory } = await import("@/lib/data");
    const history = await assessmentHistory(session.user.id);
    expect(history.map((h) => Object.keys(h).sort())).toEqual([["certificateId", "createdAt", "id", "level", "provider", "score", "skill", "status"]]);
  });
});

describe("the subject of an assessment", { timeout: 60_000 }, () => {
  const mine = () => db.select().from(schema.assessments).where(eq(schema.assessments.userId, session.user.id));
  const bankTexts = (skill: string) => quizHeuristically(skill)!.map((q) => q.question);
  const groq = (reply: () => Response) => vi.spyOn(globalThis, "fetch").mockImplementation(async () => reply());
  const completion = (content: string) => Response.json({ id: "x", created: 1, model: "m", choices: [{ index: 0, message: { role: "assistant", content }, finish_reason: "stop" }] });

  it.each(["Cooking", "C+", "Reactive", "SQL injection for Priya", "React, SQL", "..."])("%j is not a subject, so there is no test, with or without AI", async (typed) => {
    for (const vars of [undefined, { GROQ_API_KEY: "gsk_test" }]) {
      await signIn();
      const asked = groq(() => completion(JSON.stringify(quizDraft())));
      const res = await (await load(vars)).start(typed);
      expect([res.status, (await res.json()).error.code]).toEqual([400, "unknown_subject"]);
      expect(asked).not.toHaveBeenCalled();
      expect(await mine()).toEqual([]);
    }
  });

  it("a subject without a bank gets no test while the chain is offline", async () => {
    const { start } = await load();
    const without = SKILLS.filter((s) => !ASSESSMENT_SKILLS.includes(s.name));
    expect(without.length + 7).toBe(SKILLS.length);
    await signIn();
    for (const { name } of without) {
      const res = await start(name);
      expect([name, res.status, (await res.json()).error.code]).toEqual([name, 409, "subject_unavailable"]);
      expect(quizHeuristically(name)).toBeNull();
    }
    expect(await mine()).toEqual([]);
  });

  it("nor when every model fails, while one with a bank falls back to its own questions", async () => {
    await signIn();
    vi.spyOn(console, "error").mockImplementation(() => {});
    const { start } = await load({ GROQ_API_KEY: "gsk_test" });
    groq(() => Response.json({}, { status: 503 }));
    const res = await start("Kubernetes");
    expect([res.status, (await res.json()).error.code]).toEqual([503, "questions_unavailable"]);
    expect(await mine()).toEqual([]);
    // Nothing answered, so no answer of the offline engine is recorded either.
    const calls = await db.select().from(schema.llmCalls).where(eq(schema.llmCalls.userId, session.user.id));
    expect(calls.map((c) => c.provider)).toEqual(["groq-primary", "groq-secondary"]);

    expect((await start("SQL")).status).toBe(201);
    const [row] = await mine();
    expect(row).toMatchObject({ skill: "SQL", provider: "offline" });
    expect(bankTexts("SQL")).toEqual(expect.arrayContaining(row!.questions.map((q) => q.question)));
  });

  it("nor when the model behind the chain is gone", async () => {
    await signIn();
    vi.spyOn(console, "error").mockImplementation(() => {});
    const { start } = await load({ NVIDIA_API_KEY: "nvapi-test", NIM_MODEL: `vendor/${crypto.randomUUID()}` });
    const asked = groq(() => Response.json({}, { status: 410 }));
    expect((await start("Kubernetes")).status).toBe(503);
    expect((await start("Kubernetes")).status).toBe(409);
    expect(asked).toHaveBeenCalledTimes(1);
  });

  it.each([...ASSESSMENT_SKILLS.map((s) => [s, s]), ["JS", "JavaScript"], ["react js", "React"], ["ReactJS", "React"], ["  dsa ", "Problem Solving"], ["ML", "Machine Learning"]])("a pass in %j gives a %s certificate for questions about it", async (typed, subject) => {
    await signIn();
    const { start, submit } = await load();
    const started = await (await start(typed)).json();
    expect(started.skill).toBe(subject);
    const row = await stored(started.id);
    expect(bankTexts(subject)).toEqual(expect.arrayContaining(row.questions.map((q) => q.question)));

    const result = await (await submit(row.id, row.questions.map((q) => q.answer))).json();
    expect(result).toMatchObject({ passed: true, subject, source: "bank", level: null, certificate: { title: subject, assessmentId: row.id } });
    // The level that was sent along is not one these questions have.
    expect([started.level, row.level]).toEqual(["mixed", "mixed"]);
    const { assessmentHistory } = await import("@/lib/data");
    expect(await assessmentHistory(session.user.id)).toMatchObject([{ skill: subject, provider: "offline", certificateId: result.certificate.id }]);
  });

  it("a model is asked about the subject the certificate then names", async () => {
    await signIn();
    const { start, submit } = await load({ GROQ_API_KEY: "gsk_test" });
    const asked = groq(() => completion(JSON.stringify(quizDraft())));
    const { id, skill } = await (await start("k8s")).json();
    expect(skill).toBe("Kubernetes");
    expect(String(asked.mock.calls[0]![1]!.body)).toContain("knowledge of Kubernetes,");
    const row = await stored(id);
    expect(row).toMatchObject({ skill: "Kubernetes", provider: "groq-primary" });
    expect(await (await submit(id, row.questions.map((q) => q.answer))).json()).toMatchObject({ subject: "Kubernetes", level: "Beginner", source: "ai", certificate: { title: "Kubernetes — Beginner" } });
  });

  it.each(["beginner", "intermediate", "advanced"])("a model writes for the %s level", async (level) => {
    await signIn();
    const { start } = await load({ GROQ_API_KEY: "gsk_test" });
    const asked = groq(() => completion(JSON.stringify(quizDraft())));
    const { id } = await (await start("SQL", level)).json();
    expect(String(asked.mock.calls[0]![1]!.body)).toContain(`assessing ${level}-level knowledge of SQL,`);
    expect(await stored(id)).toMatchObject({ level, provider: "groq-primary" });
  });

  it("needs a level for a model, and none for a bank", async () => {
    await signIn();
    const asked = groq(() => completion(JSON.stringify(quizDraft())));
    const res = await (await load({ GROQ_API_KEY: "gsk_test" })).start("SQL", null);
    expect([res.status, (await res.json()).error.code]).toEqual([400, "level_required"]);
    expect(asked).not.toHaveBeenCalled();
    expect((await (await load()).start("SQL", null)).status).toBe(201);
  });

  it("a bank that stands in for a failed model gives no level", async () => {
    await signIn();
    vi.spyOn(console, "error").mockImplementation(() => {});
    const { start, submit } = await load({ GROQ_API_KEY: "gsk_test" });
    groq(() => Response.json({}, { status: 503 }));
    const started = await (await start("Git", "advanced")).json();
    expect(started.level).toBe("mixed");
    const row = await stored(started.id);
    expect(await (await submit(row.id, row.questions.map((q) => q.answer))).json()).toMatchObject({ level: null, certificate: { title: "Git" } });
  });

  it("an older bank test or certificate shows no level, whatever was saved", async () => {
    await signIn();
    const test = { skill: "SQL", level: "advanced", provider: "offline" };
    expect([testLevel(test), certificateTitle(test)]).toEqual([null, "SQL"]);
    expect([testLevel({ ...test, provider: "nim" }), certificateTitle({ ...test, provider: "nim" })]).toEqual(["Advanced", "SQL — Advanced"]);

    const { id: userId } = session.user;
    const [row] = await db.insert(schema.assessments).values({ ...test, userId, questions: arrangeQuiz(quizDraft().questions) }).returning();
    const [old] = await db.insert(schema.certificates).values({ userId, title: "SQL — Advanced", issuer: "PlaceMetric Assessments", source: "assessment", assessmentId: row!.id }).returning();
    await db.insert(schema.certificates).values({ userId, title: "AWS — Advanced", issuer: "Amazon", source: "external" });
    const { certificatesFor } = await import("@/lib/data");
    expect((await certificatesFor(userId)).map((c) => c.title).sort()).toEqual(["AWS — Advanced", "SQL"]);
    expect((await certificatesFor(userId, old!.id)).map((c) => c.title)).toEqual(["SQL"]);
    await signIn();
    expect(await certificatesFor(session.user.id, old!.id)).toEqual([]);
  });

  it("an attempt from before, with general questions under a typed name, earns no certificate", async () => {
    await signIn();
    const { submit } = await load();
    for (const skill of ["C++", "JS"]) {
      const [row] = await db.insert(schema.assessments).values({ userId: session.user.id, skill, level: "beginner", provider: "offline", questions: arrangeQuiz(quizDraft().questions) }).returning();
      const right = row!.questions.map((q) => q.answer);
      for (let i = 0; i < 2; i++) expect(await (await submit(row!.id, right)).json()).toMatchObject({ score: 100, source: "general", certificate: null });
    }
    expect(await db.select().from(schema.certificates).where(eq(schema.certificates.userId, session.user.id))).toEqual([]);
  });
});

describe("the list of subjects", () => {
  it("has every skill of the taxonomy, with 8 questions at a chosen level while a model writes them", () => {
    expect(assessmentSubjects(true).map((s) => [s.name, s.category, s.test])).toEqual(SKILLS.map((s) => [s.name, s.category, { questions: 8, mixedLevel: false }]));
  });

  it("has the real number of questions of each bank, and no other test, while the chain is offline", () => {
    const tests = Object.fromEntries(assessmentSubjects(false).flatMap((s) => (s.test ? [[s.name, s.test]] : [])));
    expect(tests).toEqual(Object.fromEntries(ASSESSMENT_SKILLS.map((s) => [s, { questions: quizHeuristically(s)!.length, mixedLevel: true }])));
    expect([tests.Git!.questions, tests["Machine Learning"]!.questions, tests.SQL!.questions]).toEqual([6, 6, 8]);
  });

  it("offers C only while a model can write its questions", () => {
    const c = (live: boolean) => findSubject("C language", assessmentSubjects(live));
    expect([c(false)?.name, c(false)?.test, c(true)?.test]).toEqual(["C", null, { questions: 8, mixedLevel: false }]);
  });

  it.each([["JS", "JavaScript"], ["js ", "JavaScript"], ["ReactJS", "React"], ["React.js", "React"], ["react native", "React Native"], ["node js", "Node.js"], ["c", "C"], ["c programming", "C"], ["c#", "C#"], ["C++", "C++"], ["K8S", "Kubernetes"], ["golang", "Go"], ["scikit learn", "scikit-learn"]])("%j is %s", (typed, name) => {
    expect(findSubject(typed, SKILLS)?.name).toBe(name);
  });

  it("has no name or alias that could mean two subjects", () => {
    for (const s of SKILLS) for (const n of [s.name, ...(s.aliases ?? [])]) expect(findSubject(n, SKILLS)?.name, n).toBe(s.name);
  });

  it("finds subjects by part of a name or an alias", () => {
    expect(searchSubjects("js", SKILLS).map((s) => s.name)).toEqual(expect.arrayContaining(["JavaScript", "Next.js", "Node.js"]));
    expect(searchSubjects("kube", SKILLS).map((s) => s.name)).toEqual(["Kubernetes"]);
    expect(searchSubjects("", SKILLS)).toHaveLength(SKILLS.length);
    expect(searchSubjects("cooking", SKILLS)).toEqual([]);
  });
});

describe("the start form", async () => {
  const { Assessment } = await import("@/features/assessment");
  const { createElement } = await import("react");
  const { renderToStaticMarkup } = await import("react-dom/server");
  const form = (live: boolean, name: string) => renderToStaticMarkup(createElement(Assessment, { subjects: assessmentSubjects(live).filter((s) => s.name === name) }));

  it("shows the real number of questions and no level choice for a bank", () => {
    expect(form(false, "Git")).toContain("6 questions, 7.5 minutes.");
    expect(form(false, "SQL")).toContain("8 questions, 10 minutes.");
    expect(form(false, "SQL")).toContain("Mixed level");
    expect(form(false, "SQL")).not.toContain("<select");
  });

  it("lets you choose the level when a model writes the questions", () => {
    expect(form(true, "Git")).toContain("8 questions, 10 minutes.");
    expect(form(true, "Git")).toContain("<select");
    expect(form(true, "Git")).not.toContain("Mixed level");
  });
});

describe("the result page", async () => {
  const { AssessmentResult } = await import("@/features/assessment");
  const { createElement } = await import("react");
  const { renderToStaticMarkup } = await import("react-dom/server");
  const page = (change: object) => renderToStaticMarkup(createElement(AssessmentResult, { onAgain() {}, result: { subject: "SQL", level: null, source: "bank", score: 100, passed: true, passMark: PASS_MARK, review: [], certificate: { id: "abc" }, ...change } }));

  it("links to the certificate when there is one", () => {
    expect(page({})).toMatch(/<a [^>]*href="\/certificates\/abc"[^>]*>View certificate<\/a>/);
    expect(page({ passed: false, certificate: null })).not.toContain("ertificate");
  });

  it("says where the questions came from", () => {
    expect(page({})).toContain("Questions from the PlaceMetric question bank");
    expect(page({})).not.toContain("level");
    expect(page({ source: "ai", level: "Advanced" })).toContain("Questions written by an AI model · Advanced level");
    expect(page({ source: "general", certificate: null })).toContain("You passed the general questions");
  });
});

describe("the length of the options", () => {
  const byLength = { longest: 0, "second longest": 1, "third longest": 2, shortest: 3 };

  describe.each(ASSESSMENT_SKILLS)("%s", (skill) => {
    it.each(Object.entries(byLength))("always choosing the %s fails, even when every tie goes the right way", (_, rank) => {
      const questions = arrangeQuiz(quizHeuristically(skill)!);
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
