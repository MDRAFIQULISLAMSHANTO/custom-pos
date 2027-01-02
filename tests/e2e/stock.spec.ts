import { expect, test } from "@playwright/test";
import { noHorizontalScroll, shown, signIn } from "./helpers";

// MN3: three buckets per product, each a sum of its movements. The phone layout
// folds returned and damaged into the row subtitle, so assert on that rather
// than on the table headers, which only exist from the tablet breakpoint up.
test("the stock screen reports all three buckets and a total at cost", async ({ page }) => {
  await signIn(page, "depot");
  await page.goto("/stock");
  // The phone layout folds the buckets into a row subtitle; the tablet layout
  // gives each its own column. Both spell the bucket names out.
  for (const bucket of [/Saleable/, /Returned/, /Damaged/]) {
    await expect(shown(page, bucket)).toBeVisible();
  }
  await expect(shown(page, "Total saleable value")).toBeVisible();
  await noHorizontalScroll(page);
});

test("a product's movement history names the movements behind its balance", async ({ page }) => {
  await signIn(page, "depot");
  await page.goto("/stock?q=8901000000011");
  await page.getByRole("link").filter({ hasText: "Soybean Oil 1L" }).filter({ visible: true }).first().click();
  await page.waitForURL(/\/stock\/[0-9a-f-]{36}/);
  await expect(page.getByText("Movements")).toBeVisible();
  await expect(shown(page, "Company purchase")).toBeVisible();
  await expect(shown(page, "Invoice to shop")).toBeVisible();
  await noHorizontalScroll(page);
});

// DP2: the reorder alert is what the depot acts on. Milk Powder is seeded below
// its level of 90; Laundry Soap is far above its level.
test("the low-stock filter lists only products at or below their reorder level", async ({ page }) => {
  await signIn(page, "depot");
  await page.goto("/stock?view=low");
  await expect(shown(page, "Milk Powder 500g")).toBeVisible();
  await expect(page.getByText("Laundry Soap")).toHaveCount(0);
});
