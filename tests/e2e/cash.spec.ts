import { expect, test } from "@playwright/test";
import { loginStaff, noHorizontalScroll, shown, signIn } from "./helpers";

// CL1: the staff screen must never show the expected figure. The server computes
// it; only an admin sees it on the report.
test("staff count cash without ever seeing the expected figure", async ({ page }) => {
  await loginStaff(page, "sonapur", "karim", "234567");
  await page.waitForURL(/\/sell$/);
  await page.goto("/cash");
  await expect(page.getByText("Count the cash in your drawer")).toBeVisible();
  await expect(page.getByLabel("Counted cash")).toBeVisible();
  await expect(page.getByText("Expected")).toHaveCount(0);
  await expect(page.getByText("Difference")).toHaveCount(0);
  await noHorizontalScroll(page);

  // The staff member may not open the admin tabs of this screen either.
  await page.goto("/cash?tab=report");
  await expect(page.getByText("Expected")).toHaveCount(0);
});

test("an admin sees expected, counted and the difference per staff member", async ({ page }) => {
  await signIn(page, "sonapur");
  await page.goto("/cash?tab=report");
  // The report is the only place the expected figure appears.
  await expect(shown(page, /Expected/)).toBeVisible();
  await expect(shown(page, "Rahim")).toBeVisible();
  await noHorizontalScroll(page);
});

test("the statement check compares the app total with the bank statement", async ({ page }) => {
  await signIn(page, "sonapur");
  await page.goto("/cash?tab=statement");
  await expect(page.getByText("Mobile money and bank check")).toBeVisible();
  const field = page.getByLabel("Statement").first();
  await field.fill("200");
  await page.getByRole("button", { name: "Save" }).first().click();
  await expect(page.getByText("Saved").first()).toBeVisible();
});
