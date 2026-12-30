import { expect, fits, linkInEmail, newPerson, signedIn, test } from "./helpers";

test("a new person signs up, confirms the email, finishes onboarding and reaches the dashboard", async ({ page }) => {
  const person = newPerson();
  await page.goto("/register");
  await page.getByLabel("Full name").fill(person.name);
  await page.getByLabel("Email", { exact: true }).fill(person.email);
  await page.getByLabel("Password").fill(person.password);
  const create = page.getByRole("button", { name: "Create account" });
  await create.click();
  await expect(page.getByText("Confirm that you're 18 or older")).toBeVisible();
  await page.getByLabel("I'm 18 or older").check();
  await create.click();
  await expect(page.getByRole("heading", { name: "Check your inbox" })).toBeVisible();

  // No session before the address is confirmed.
  await page.goto("/dashboard");
  await expect(page).toHaveURL(/\/login/);

  await page.goto(await linkInEmail(person.email));
  await expect(page).toHaveURL(/\/onboarding/);
  await fits(page);
  await page.getByLabel("Student").check();
  await page.getByRole("button", { name: "Continue" }).click();
  await page.getByLabel("College or university").fill("Deccan Valley College");
  await page.getByLabel("Degree").fill("B.Tech Computer Science");
  await page.getByLabel("Graduation year").selectOption(String(new Date().getFullYear() + 1));

  // Left halfway, it goes on at the same step.
  await page.getByRole("button", { name: "Continue" }).click();
  await expect(page.getByRole("heading", { name: "What are you aiming for?" })).toBeVisible();
  await page.goto("/dashboard");
  await expect(page).toHaveURL(/\/onboarding/);
  await expect(page.getByRole("heading", { name: "What are you aiming for?" })).toBeVisible();

  await page.getByLabel("Backend Engineer").check();
  await page.getByLabel("Pune").check();
  await page.getByRole("button", { name: "Finish" }).click();
  await expect(page).toHaveURL(/\/resume/);
  await page.goto("/dashboard");
  await expect(page).toHaveURL(/\/dashboard/);
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  await fits(page);
});

test("a wrong password does not sign in, the right one does", async ({ page, browser }) => {
  const person = await signedIn(page);
  const other = await (await browser.newContext()).newPage();
  await other.goto("/login?next=/progress");
  await other.getByLabel("Email").fill(person.email);
  await other.getByLabel("Password").fill("not the password");
  await other.getByRole("button", { name: "Sign in", exact: true }).click();
  await expect(other.getByRole("alert").filter({ hasText: /\w/ })).toBeVisible();
  await other.getByLabel("Password").fill(person.password);
  await other.getByRole("button", { name: "Sign in", exact: true }).click();
  await expect(other).toHaveURL(/\/progress/);
  await other.context().close();
});
