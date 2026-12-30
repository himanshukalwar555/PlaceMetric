import { expect, fits, newPerson, signedIn, test } from "./helpers";
import { ADMINS } from "./settings";

test("the admin page does not exist for anybody but an admin", async ({ page }) => {
  const missing = async () => {
    const response = await page.goto("/admin");
    expect(response!.status()).toBe(404);
    await expect(page).toHaveURL(/\/admin$/);
    await expect(page.getByRole("heading", { name: "Page not found" })).toBeVisible();
    expect(await page.title()).not.toContain("Admin");
  };
  await missing();
  await signedIn(page);
  await missing();
  await page.goto("/dashboard");
  await page.getByRole("button", { name: "Account menu" }).click();
  await expect(page.getByRole("menuitem", { name: "Settings" })).toBeVisible();
  await expect(page.getByRole("menuitem", { name: "Admin" })).toHaveCount(0);
});

test("an admin opens it from the account menu and changes the period", async ({ page }, { repeatEachIndex }) => {
  const person = await signedIn(page, { person: newPerson(ADMINS[repeatEachIndex]) });
  await page.goto("/dashboard");
  await page.getByRole("button", { name: "Account menu" }).click();
  await page.getByRole("menuitem", { name: "Admin" }).click();
  await expect(page.getByRole("heading", { name: "Admin", level: 1 })).toBeVisible();
  const warning = page.getByRole("alert").filter({ hasText: "No complete job sync in the last 24 hours" });
  await expect(warning).toContainText("Lever: last one");
  await expect(warning).not.toContainText("Greenhouse");
  await page.getByRole("link", { name: "30 days" }).click();
  await expect(page).toHaveURL(/days=30/);
  await expect(page.getByRole("link", { name: "30 days" })).toHaveAttribute("aria-current", "page");
  for (const personal of [person.email, "past@example.com", "Past Person"]) await expect(page.locator("main")).not.toContainText(personal);
  await page.setViewportSize({ width: 375, height: 740 });
  await fits(page);
});
