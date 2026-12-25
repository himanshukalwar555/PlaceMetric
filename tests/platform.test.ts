import { sql } from "drizzle-orm";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { gradeAssessment } from "@/lib/analysis/grading";
import { getDb, schema } from "@/lib/db";
import { ApiError, route } from "@/lib/http";
import { errorForLog } from "@/lib/logger";
import { __resetRateLimit, rateLimit } from "@/lib/rate-limit";

describe("assessment grading", () => {
  const qs = [0, 1, 2, 3].map((answer) => ({ question: "q", options: ["a", "b", "c", "d"], answer, explanation: "e" }));
  it("scores as a percentage and treats skipped answers as wrong", () => {
    expect(gradeAssessment(qs, [0, 1, 2, 3]).score).toBe(100);
    expect(gradeAssessment(qs, [0, 1, -1, 0]).score).toBe(50);
  });
});

describe("rate limiting", () => {
  beforeEach(() => __resetRateLimit());
  it("allows up to the limit, then throws 429", () => {
    for (let i = 0; i < 3; i++) rateLimit("k", 3);
    try {
      rateLimit("k", 3);
      expect.unreachable();
    } catch (e) {
      expect(e).toBeInstanceOf(ApiError);
      expect((e as ApiError).status).toBe(429);
    }
  });
  it("tracks keys independently", () => {
    rateLimit("a", 1);
    expect(() => rateLimit("b", 1)).not.toThrow();
  });
});

describe("errors in logs", () => {
  beforeAll(async () => void (await getDb()), 60_000);
  afterEach(() => vi.restoreAllMocks());

  it("show a failed query without its values, which can be a whole resume", async () => {
    const printed = vi.spyOn(console, "error").mockImplementation(() => {});
    const handler = route(async () => {
      const db = await getDb();
      await db.insert(schema.resumes).values({ userId: "00000000-0000-4000-8000-000000000000", fileName: "cv.pdf", content: "Priya Sharma, priya@example.com" });
      return new Response();
    });
    const res = await handler(new Request("http://localhost/api/resume", { method: "POST" }), undefined);
    expect(res.status).toBe(500);
    const [line] = printed.mock.calls.map(String);
    expect(line).toContain('Failed query: insert into \\"resumes\\"');
    expect(line).toContain('"code":"23503"');
    for (const text of [line, await res.text()]) expect(text).not.toMatch(/priya/i);
  });

  it("show the message of any other error", async () => {
    expect(errorForLog(new Error("Resend is down"))).toEqual({ error: "Resend is down" });
    expect(errorForLog("text")).toEqual({ error: "text" });
    const db = await getDb();
    expect(await db.execute(sql`select ${"Priya"}::int`).then(() => null, errorForLog)).toEqual({ error: "Failed query: select $1::int", code: "22P02" });
  });
});
