import { expect, test } from "@playwright/test";
import { addItem, loginAdmin, noHorizontalScroll, shown, signIn, ADMIN_PASSWORD, SHOP_ADMIN } from "./helpers";

// SD3/R2: the shop sends goods back, the depot credits every piece in full and
// then splits the return into restocked and damaged.
test("a shop returns goods and the depot inspects them into saleable and damaged", async ({ page }) => {
  test.setTimeout(120_000);
  await signIn(page, "sonapur");
  await page.goto("/returns/new");
  // Each run sends three pieces away for good, so take a product the shop holds plenty of.
  await addItem(page, "Candles", 3);
  await noHorizontalScroll(page);
  await page.getByRole("button", { name: "Send return" }).click();
  await page.waitForURL(/\/returns\/[0-9a-f-]{36}$/);
  const returnUrl = page.url();
  await expect(shown(page, /Return #\d+/)).toBeVisible();

  await loginAdmin(page, SHOP_ADMIN.depot, ADMIN_PASSWORD);
  await page.waitForURL(/\/dashboard$/);
  await page.goto(returnUrl);
  await expect(page.getByText("Inspect returned goods")).toBeVisible();
  // Keep 2 saleable; the third is written to the damaged bucket.
  await page.getByRole("textbox", { name: "Quantity" }).first().fill("2");
  await expect(page.getByText("Damaged 1")).toBeVisible();
  await page.getByRole("button", { name: "Save inspection" }).click();
  await expect(page.getByText("Inspection saved")).toBeVisible();
});

test("the depot sees returns waiting to be inspected", async ({ page }) => {
  await signIn(page, "depot");
  await page.goto("/returns");
  await expect(page.getByRole("heading", { name: "Returns from shops" })).toBeVisible();
  await noHorizontalScroll(page);
});
