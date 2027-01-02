import { expect, test } from "@playwright/test";
import { addItem, loginAdmin, noHorizontalScroll, signIn, ADMIN_PASSWORD, SHOP_ADMIN } from "./helpers";

// SD3/R2: the shop sends goods back, the depot credits every piece in full and
// then splits the return into restocked and damaged.
test("a shop returns goods and the depot inspects them into saleable and damaged", async ({ page }) => {
  test.setTimeout(120_000);
  await signIn(page, "sonapur");
  await page.goto("/returns/new");
  // Each run sends three pieces away for good, so take a product the shop holds plenty of.
  await addItem(page, "Candles", 3);
  await noHorizontalScroll(page);
  await page.getByRole("button", { name: "Send to the depot" }).click();
  await page.waitForURL(/\/returns\/[0-9a-f-]{36}$/);
  const returnUrl = page.url();
  await expect(page.getByRole("heading", { level: 1, name: /^RT-\d+$/ })).toBeVisible();

  await loginAdmin(page, SHOP_ADMIN.depot, ADMIN_PASSWORD);
  await page.waitForURL(/\/dashboard$/);
  await page.goto(returnUrl);
  await expect(page.getByRole("heading", { level: 1, name: /^Inspect RT-\d+$/ })).toBeVisible();
  // Keep 2 saleable; the third is written to the damaged bucket.
  await page.waitForLoadState("networkidle");
  await page.getByLabel(/^Good, /).fill("2");
  await page.getByLabel(/^Damaged, /).fill("1");
  await noHorizontalScroll(page);
  await page.getByRole("button", { name: /^Confirm and credit ৳/ }).click();
  await expect(page.getByText("Inspection saved")).toBeVisible();
});

test("the depot sees returns waiting to be inspected", async ({ page }) => {
  await signIn(page, "depot");
  await page.goto("/returns");
  await expect(page.getByRole("heading", { level: 1, name: "Returns" })).toBeVisible();
  await noHorizontalScroll(page);
});
