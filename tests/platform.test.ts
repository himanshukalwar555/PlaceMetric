import { beforeEach, describe, expect, it } from "vitest";
import { gradeAssessment } from "@/lib/analysis/grading";
import { ApiError } from "@/lib/http";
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
