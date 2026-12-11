import { describe, expect, it } from "vitest";
import { careerInsightsPrompt } from "@/lib/ai/prompts/career-insights";
import type { User } from "@/lib/db/schema";

// A complete user row, as the insights route loads it from the database.
const user: User = {
  id: "5b1f8f3e-2c4d-4e7a-9b61-3f0c2a9d7e14",
  email: "priya.sharma@example.com",
  name: "Priya Sharma",
  emailVerified: true,
  image: "https://lh3.googleusercontent.com/a/private-photo-id",
  role: "admin",
  targetRole: "Backend Engineer",
  experience: "student",
  college: "VIT Vellore",
  graduationYear: 2026,
  createdAt: new Date("2026-01-01T00:00:00Z"),
  updatedAt: new Date("2026-01-02T00:00:00Z"),
};

describe("career insights prompt", () => {
  const prompt = careerInsightsPrompt("Built REST APIs in Java and Spring Boot.", user);

  it("never contains the user's email, id, photo or role", () => {
    expect(prompt).not.toContain(user.email);
    expect(prompt).not.toContain(user.id);
    expect(prompt).not.toContain(user.image);
    expect(prompt).not.toContain("admin");
  });

  it("includes only the allowed profile fields", () => {
    const profile = JSON.parse(/^Profile: (.*)$/m.exec(prompt)?.[1] ?? "null");
    expect(profile).toEqual({ targetRole: "Backend Engineer", experience: "student", graduationYear: 2026 });
  });
});
