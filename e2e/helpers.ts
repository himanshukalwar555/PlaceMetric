import { randomInt } from "node:crypto";
import { test as base, expect, type Page } from "@playwright/test";
import { APP, STAND_IN } from "./settings";

export { expect };

/** Every test comes from its own address, because sign-up is limited to 3 a minute for each. */
export const test = base.extend({
  extraHTTPHeaders: async ({}, provide) => provide({ "x-forwarded-for": `10.${randomInt(256)}.${randomInt(256)}.${randomInt(1, 255)}` }),
});

export type Person = { name: string; email: string; password: string };
export const newPerson = (email = `asha.${crypto.randomUUID().slice(0, 8)}@example.com`): Person => ({ name: "Asha Ledgerwala", email, password: "correct horse battery" });

type Sent = { host: string; body: { to?: string | string[]; subject?: string; text?: string } };
/** What the app sent to a service since the start, as the stand-ins received it. */
export async function sentTo(host: "api.groq.com" | "api.resend.com"): Promise<Sent[]> {
  const all = (await (await fetch(`${STAND_IN}/sent`)).json()) as Sent[];
  return all.filter((s) => s.host === host);
}

/** The link in the newest email to an address. Emails go out after the response, so it waits for one. */
export async function linkInEmail(email: string) {
  let link = "";
  await expect(async () => {
    const mail = (await sentTo("api.resend.com")).filter((s) => [s.body.to].flat().includes(email)).at(-1);
    link = /https?:\/\/\S+/.exec(mail?.body.text ?? "")?.[0] ?? "";
    expect(link).toContain(APP);
  }).toPass({ timeout: 10_000 });
  return link;
}

/** Signs up through the app's own API with the link from the email, and finishes onboarding. The browser is then signed in. */
export async function signedIn(page: Page, { person = newPerson(), role = "Backend Engineer" } = {}) {
  const headers = { origin: APP };
  const signUp = await page.request.post("/api/auth/sign-up/email", { headers, data: { ...person, ageConfirmed: true, callbackURL: "/verify-email" } });
  expect(signUp.ok(), await signUp.text()).toBe(true);
  await page.request.get(await linkInEmail(person.email));
  for (const [i, data] of [{ status: "student" }, { college: "Deccan Valley College", degree: "B.Tech", graduationYear: String(new Date().getFullYear() + 1) }, { targetRoles: [role], preferredLocations: ["Pune"] }].entries()) {
    const saved = await page.request.post("/api/account/onboarding", { headers, data: { step: i + 1, data } });
    expect(saved.ok(), await saved.text()).toBe(true);
  }
  return person;
}

export const resume = (person: Person, employer = "Ledgerbird") => `${person.name}
${person.email} | +91 98765 43210 | Pune

EXPERIENCE
Software Intern, ${employer}, June 2026 to August 2026
- Built a payments service in Java and Spring Boot, cutting p95 latency by 40%
- Automated invoice checks in Python for a team of 6 people
- Wrote SQL reports on PostgreSQL that the finance team reads every week

EDUCATION
B.Tech in Computer Engineering, 2027

SKILLS
Java, Spring Boot, SQL, PostgreSQL, Python, Git, Docker`;

export async function analyse(page: Page, text: string) {
  await page.goto("/resume");
  await page.getByRole("tab", { name: "Paste text" }).click();
  await page.getByLabel("Resume text").fill(text);
  await page.getByRole("button", { name: "Analyse resume" }).click();
  await expect(page.getByText("Resume analysed")).toBeVisible({ timeout: 20_000 });
}

/** The page must not be wider than the screen. */
export const fits = (page: Page) => expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
