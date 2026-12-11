import { beforeEach, describe, expect, it } from "vitest";
import { checkEligibility } from "@/lib/analysis/eligibility";
import { gradeAssessment } from "@/lib/analysis/grading";
import { signSession, verifySession } from "@/lib/auth/token";
import { ApiError } from "@/lib/http";
import { __resetRateLimit, rateLimit } from "@/lib/rate-limit";

const drive = { minCgpa: 7.5, eligibleBranches: ["Computer Science"], graduationYears: [2026] };

describe("placement eligibility", () => {
  it("accepts a matching student", () => {
    expect(checkEligibility({ cgpa: 8.1, branch: "Computer Science", graduationYear: 2026 }, drive).eligible).toBe(true);
  });
  it("lists every failed criterion", () => {
    const r = checkEligibility({ cgpa: 7, branch: "Civil", graduationYear: 2025 }, drive);
    expect(r.eligible).toBe(false);
    expect(r.reasons).toHaveLength(3);
  });
  it("asks for missing profile data instead of guessing", () => {
    expect(checkEligibility({ cgpa: null, branch: "Computer Science", graduationYear: 2026 }, drive).reasons[0]).toMatch(/Settings/);
  });
});

describe("assessment grading", () => {
  const qs = [0, 1, 2, 3].map((answer) => ({ question: "q", options: ["a", "b", "c", "d"], answer, explanation: "e" }));
  it("scores as a percentage and treats skipped answers as wrong", () => {
    expect(gradeAssessment(qs, [0, 1, 2, 3]).score).toBe(100);
    expect(gradeAssessment(qs, [0, 1, -1, 0]).score).toBe(50);
  });
});

describe("session tokens", () => {
  const secret = "test-secret-test-secret-test-secret-123";
  it("round-trips a signed session", async () => {
    const t = await signSession({ sub: "u1", email: "a@b.co", name: "A" }, secret);
    expect(await verifySession(t, secret)).toEqual({ sub: "u1", email: "a@b.co", name: "A" });
  });
  it("rejects tampered or foreign tokens", async () => {
    const t = await signSession({ sub: "u1", email: "a@b.co", name: "A" }, secret);
    expect(await verifySession(t, `${secret}-other`)).toBeNull();
    expect(await verifySession(`${t.slice(0, -2)}xx`, secret)).toBeNull();
    expect(await verifySession(undefined, secret)).toBeNull();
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
