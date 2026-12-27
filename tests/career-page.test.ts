import { renderToStaticMarkup } from "react-dom/server";
import { expect, it, vi } from "vitest";
import CareerPage from "@/app/(app)/career/page";
import { careerInsightsHeuristically } from "@/lib/analysis/market";

const saved = vi.hoisted(() => ({ result: null as unknown }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh() {} }) }));
vi.mock("@/lib/auth/session", () => ({ requireUser: async () => ({ id: "u1" }) }));
vi.mock("@/lib/data", () => ({
  latestResume: async () => ({ createdAt: new Date("2026-12-01") }),
  latestInsights: async () => saved.result && { createdAt: new Date("2026-12-02"), result: saved.result },
}));

const PAY = /₹|LPA|CTC|lakh|salar/i;

it("shows no salaries, which have no source, also not from a report saved when reports had them", async () => {
  const insights = careerInsightsHeuristically("Java, Spring Boot and Docker", "Backend Engineer");
  saved.result = { ...insights, paths: insights.paths.map((p) => ({ ...p, salaryRangeLpa: { entry: 6, mid: 16, senior: 35 } })) };
  const html = renderToStaticMarkup(await CareerPage());
  expect(html).toContain(insights.paths[0]!.title);
  expect(html).not.toMatch(PAY);
});

it("promises none before the first report", async () => {
  saved.result = null;
  const html = renderToStaticMarkup(await CareerPage());
  expect(html).toContain("Generate insights");
  expect(html).not.toMatch(PAY);
});
