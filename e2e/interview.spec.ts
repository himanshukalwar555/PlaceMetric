import { expect, signedIn, test } from "./helpers";
import { COACHING } from "./settings";

test("an interview streams the coaching, asks the next question and ends with feedback", async ({ page }) => {
  const crashes: Error[] = [];
  page.on("pageerror", (err) => crashes.push(err));
  await signedIn(page);
  await page.goto("/interview");
  await page.getByRole("button", { name: "Start interview" }).click();
  await expect(page).toHaveURL(/\/interview\/[0-9a-f-]{36}/);
  const answer = page.getByLabel("Your answer");
  await answer.fill("In my last project two people disagreed about the design, so I set up a short call and we compared both options.");
  await page.getByRole("button", { name: "Send answer" }).click();
  await expect(page.getByText(COACHING)).toBeVisible();
  await expect(answer).toBeEnabled();
  await page.getByRole("button", { name: "End & get feedback" }).click();
  await expect(page.getByRole("heading", { name: "Interview feedback" })).toBeVisible({ timeout: 20_000 });
  await expect(page.getByRole("heading", { name: "What strong answers cover" })).toBeVisible();
  expect(crashes).toEqual([]);
});
