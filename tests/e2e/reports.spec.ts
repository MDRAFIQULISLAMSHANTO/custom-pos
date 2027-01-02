import { expect, test } from "@playwright/test";
import { noHorizontalScroll, shown, signIn } from "./helpers";

const FENI = "10000000-0000-4000-b000-000000000002";
const COMPANIGANJ = "10000000-0000-4000-b000-000000000004";

// MN1/MN2: the depot's own overview.
test("the depot overview reports purchases, invoices, dues and stock value", async ({ page }) => {
  await signIn(page, "depot");
  await page.goto("/reports?tab=depot");
  for (const label of ["Company purchases", "Invoiced to shops", "Dues from shops", "Depot stock value"]) {
    await expect(page.getByText(label, { exact: true })).toBeVisible();
  }
  await noHorizontalScroll(page);
});

// PT2: the shared P&L splits at partnership_profit_share_pct, and says so plainly
// when the share has not been set. Feni is seeded at 40%; Companiganj is not set.
test("a partnership P&L splits the profit when the share is set", async ({ page }) => {
  await signIn(page, "depot");
  await page.goto(`/reports?tab=share&shop=${FENI}`);
  await expect(shown(page, "Gross profit")).toBeVisible();
  await expect(shown(page, "40%")).toBeVisible();
  await expect(shown(page, "Profit to share")).toBeVisible();
  await noHorizontalScroll(page);
});

test("a partnership with no share set says so instead of guessing a split", async ({ page }) => {
  await signIn(page, "depot");
  await page.goto(`/reports?tab=share&shop=${COMPANIGANJ}`);
  await expect(page.getByText(/Share not set/)).toBeVisible();
  await expect(page.getByText(/^\d+%$/)).toHaveCount(0);
});

test("the partner sees exactly the report the depot sees", async ({ page }) => {
  await signIn(page, "feni");
  await page.goto("/reports?tab=share");
  await expect(shown(page, "40%")).toBeVisible();
  await expect(page.getByText(/The depot and the partner see exactly this report/)).toBeVisible();
});

test("staff sales and hours are reported per person", async ({ page }) => {
  await signIn(page, "sonapur");
  await page.goto("/reports?tab=staff");
  await expect(page.getByText("By seller")).toBeVisible();
  await expect(shown(page, "Rahim")).toBeVisible();
});
