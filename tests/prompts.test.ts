import { describe, expect, it } from "vitest";
import { careerInsightsPrompt } from "@/lib/ai/prompts/career-insights";
import type { Profile, User } from "@/lib/db/schema";

// Complete rows, as the insights route could load them from the database.
const user: User = {
  id: "5b1f8f3e-2c4d-4e7a-9b61-3f0c2a9d7e14",
  email: "priya.sharma@example.com",
  name: "Priya Sharma",
  emailVerified: true,
  image: "https://lh3.googleusercontent.com/a/private-photo-id",
  role: "admin",
  createdAt: new Date("2026-01-01T00:00:00Z"),
  updatedAt: new Date("2026-01-02T00:00:00Z"),
};

const profile: Profile = {
  userId: user.id,
  status: "student",
  college: "VIT Vellore",
  degree: "B.Tech Computer Science",
  graduationYear: 2026,
  currentTitle: null,
  yearsExperience: null,
  targetRoles: ["Backend Engineer", "DevOps Engineer"],
  preferredLocations: ["Pune", "Remote"],
  onboardingStep: 3,
  onboardingCompletedAt: new Date("2026-01-03T00:00:00Z"),
  createdAt: new Date("2026-01-01T00:00:00Z"),
  updatedAt: new Date("2026-01-02T00:00:00Z"),
};

const profileLine = (prompt: string) => JSON.parse(/^Profile: (.*)$/m.exec(prompt)?.[1] ?? "null");

describe("career insights prompt", () => {
  // A caller that mistakenly spreads the user row into the profile must still leak nothing.
  const prompt = careerInsightsPrompt("Built REST APIs in Java and Spring Boot.", { ...user, ...profile } as Profile);

  it("never contains the user's email, name, id, photo or role", () => {
    for (const value of [user.email, user.name, user.id, user.image!, "admin"]) expect(prompt).not.toContain(value);
  });

  it("never contains college, degree or locations", () => {
    for (const value of ["VIT Vellore", "B.Tech", "Pune", "Remote"]) expect(prompt).not.toContain(value);
  });

  it("includes only the allowed profile fields", () => {
    expect(profileLine(prompt)).toEqual({ status: "student", yearsExperience: null, graduationYear: 2026, targetRoles: ["Backend Engineer", "DevOps Engineer"] });
  });

  it("drops a stale graduation year for a professional", () => {
    const p = careerInsightsPrompt("x", { ...profile, status: "professional", yearsExperience: 4 });
    expect(profileLine(p)).toEqual({ status: "professional", yearsExperience: 4, graduationYear: null, targetRoles: ["Backend Engineer", "DevOps Engineer"] });
  });

  it("works with no profile", () => {
    expect(profileLine(careerInsightsPrompt("x", null))).toEqual({ status: null, yearsExperience: null, graduationYear: null, targetRoles: [] });
  });
});
