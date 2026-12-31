import { analyse, expect, fits, resume, signedIn, test } from "./helpers";

test("jobs are filtered in the URL, opened, marked as applied and followed in the tracker", async ({ page, context }) => {
  await context.route("https://careers.example/**", (route) => route.fulfill({ contentType: "text/html", body: "<title>Careers</title>" }));
  await signedIn(page);
  await page.goto("/jobs?role=Backend+Engineer&city=Pune");
  await expect(page.getByRole("heading", { name: "Junior Backend Engineer" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Backend Developer" })).toHaveCount(0);
  await expect(page.getByRole("heading", { name: "Data Analyst" })).toHaveCount(0);
  await fits(page);

  // The address does not exist, and browsers differ in what they show for that, so this looks at where they were sent.
  const opened = context.waitForEvent("request", (r) => r.url() === "https://careers.example/ledgerbird" && r.isNavigationRequest());
  await page.getByRole("link", { name: /Apply on Ledgerbird/ }).click();
  await opened;
  await page.getByRole("button", { name: /Mark as applied/ }).click();
  await expect(page.getByText("Marked as applied")).toBeVisible();

  await page.goto("/jobs?status=all");
  await expect(page.getByRole("heading", { name: "Junior Backend Engineer" })).toBeVisible();
  await expect(page.getByRole("combobox", { name: "Status" })).toHaveValue("applied");
  await page.getByRole("textbox", { name: "Notes" }).fill("Call on Monday");
  await page.getByRole("button", { name: "Save notes" }).click();
  await expect(page.getByText("Notes saved")).toBeVisible();
  await page.getByRole("combobox", { name: "Status" }).selectOption("interviewing");
  await expect(page.getByText("Moved to Interviewing")).toBeVisible();
  await page.reload();
  await expect(page.getByRole("textbox", { name: "Notes" })).toHaveValue("Call on Monday");
  await expect(page.getByRole("combobox", { name: "Status" })).toHaveValue("interviewing");
  await fits(page);
});

test("best match needs a resume and then puts the closest job first", async ({ page }) => {
  const person = await signedIn(page);
  await analyse(page, resume(person));
  await page.goto("/jobs?role=any&sort=match");
  await expect(page.getByRole("heading", { level: 3 }).first()).toHaveText("Junior Backend Engineer");
});
