import { analyse, expect, resume, sentTo, signedIn, test } from "./helpers";
import { MODEL_HEADLINE, OUTAGE } from "./settings";

test("a resume gets the model's report, and the model gets no personal details", async ({ page }) => {
  const person = await signedIn(page);
  // A word of its own finds this request among those of other tests.
  const employer = `Ledgerbird${person.email.slice(5, 13)}`;
  await analyse(page, resume(person, employer));
  await expect(page.getByRole("heading", { name: MODEL_HEADLINE })).toBeVisible();

  const prompts = (await sentTo("api.groq.com")).map((s) => JSON.stringify(s.body)).filter((b) => b.includes(employer));
  expect(prompts).toHaveLength(1);
  for (const detail of [person.email, "Asha", "Ledgerwala", "98765"]) expect(prompts[0]).not.toContain(detail);
});

test("with both models down the report still comes, and so do the skill analysis and the learning path", async ({ page }) => {
  const person = await signedIn(page);
  await analyse(page, resume(person, OUTAGE));
  await expect(page.getByText("Score history")).toBeVisible();
  await expect(page.getByRole("heading", { name: MODEL_HEADLINE })).toHaveCount(0);

  await page.goto("/skills");
  await expect(page.getByLabel("Target role")).toHaveValue("Backend Engineer");
  await page.getByRole("button", { name: "Analyse skills" }).click();
  await expect(page.getByRole("heading", { name: "Readiness for Backend Engineer" })).toBeVisible({ timeout: 20_000 });
  await page.getByRole("link", { name: "Open your learning path" }).click();
  await expect(page).toHaveURL(/\/learning/);
  // Resources come from the knowledge base, so each has a real address.
  const source = page.locator('main a[href^="https://"]').first();
  await expect(source).toBeVisible();
  const goal = page.getByRole("checkbox").first();
  await goal.check();
  await expect(goal).toBeChecked();
  await page.waitForLoadState("networkidle");
  await page.reload();
  await expect(page.getByRole("checkbox").first()).toBeChecked();
});
