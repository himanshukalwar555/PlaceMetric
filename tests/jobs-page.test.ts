import { withNuqsTestingAdapter } from "nuqs/adapters/testing";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeAll, expect, it, vi } from "vitest";
import { getDb, schema, type Database } from "@/lib/db";

const MODEL = "@cf/test/model";
const session = vi.hoisted(() => ({ user: { id: "", name: "Asha Rao" } }));
vi.mock("@/lib/auth/session", () => ({ requireUser: async () => session.user }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh() {} }) }));

const vector = (axis: number) => Array.from({ length: schema.EMBEDDING_DIMENSIONS }, (_, i) => (i === axis ? 1 : 0));
let db: Database;
beforeAll(async () => {
  db = await getDb();
  await db.delete(schema.jobs);
  const [u] = await db.insert(schema.user).values({ name: "Asha Rao", email: "asha@example.com" }).returning();
  session.user.id = u!.id;
  const [resume] = await db.insert(schema.resumes).values({ userId: u!.id, content: "Java developer" }).returning();
  await db.insert(schema.resumeEmbeddings).values({ resumeId: resume!.id, embedding: vector(0), embeddingModel: MODEL });
  // By skills the first two are equal and the newer one leads; by the text of the resume the older one does.
  for (const [title, skills, age, axis] of [["Newer, far", ["Java"], 1, 1], ["Older, close", ["Java"], 2, 0]] as const) {
    const [job] = await db.insert(schema.jobs).values({
      source: "greenhouse", sourceId: title, dedupeKey: title, title, company: "Acme", role: "Backend Engineer", city: "Pune", location: "Pune", type: "full_time", skills: [...skills],
      description: "Work", publisher: "Acme", redirectUrl: "https://acme.example/1", postedAt: new Date(Date.now() - age * 86_400_000),
    }).returning();
    await db.insert(schema.jobEmbeddings).values({ jobId: job!.id, hash: "x", embedding: vector(axis), embeddingModel: MODEL });
  }
}, 60_000);
afterEach(() => vi.unstubAllEnvs());

async function page(off: string) {
  vi.resetModules();
  for (const [name, value] of Object.entries({ EMBEDDING_MODEL: MODEL, EMBEDDINGS_DISABLED: off, CLOUDFLARE_ACCOUNT_ID: "", CLOUDFLARE_API_TOKEN: "" })) vi.stubEnv(name, value);
  const { default: JobsPage } = await import("@/app/(app)/jobs/page");
  const html = renderToStaticMarkup(createElement(withNuqsTestingAdapter({ searchParams: "?sort=match" }), null, await JobsPage({ searchParams: Promise.resolve({ sort: "match" }) })));
  return { html, first: html.indexOf("Newer, far") < html.indexOf("Older, close") ? "newer" : "older" };
}

it("sorts by the stored vector of the resume, also without keys", async () => {
  const { html, first } = await page("false");
  expect(first).toBe("older");
  expect(html).toContain("how close each listing is to the text of your resume");
});

it("sorts by skills only while embeddings are switched off, although a vector is stored, and says so", async () => {
  const { html, first } = await page("true");
  expect(first).toBe("newer");
  expect(html).toContain("Sorted by your skills only.");
  expect(html).not.toContain("how close each listing");
});
