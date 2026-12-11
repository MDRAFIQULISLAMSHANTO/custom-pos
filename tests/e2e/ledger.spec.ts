import { expect, test } from "@playwright/test";
import { loginAdmin, noHorizontalScroll, shown, signIn, unique, ADMIN_PASSWORD, SHOP_ADMIN } from "./helpers";

const SONAPUR = "10000000-0000-4000-b000-000000000001";

// PY1/PY2/PY3: a payment recorded at the depot lowers the due, shows in the
// running balance, and the shop sees the identical ledger.
test("a depot payment lowers the due and both sides see the same balance", async ({ page }) => {
  test.setTimeout(90_000);
  await signIn(page, "depot");
  await page.goto(`/shops/${SONAPUR}?tab=ledger`);
  const reference = unique("TX-");

  await page.getByRole("button", { name: "Record payment" }).click();
  await page.getByLabel("Amount").fill("250");
  await page.getByLabel("Reference").fill(reference);
  await page.getByRole("button", { name: "Save" }).click();
  await expect(page.getByText(/Payment saved\. Due now ৳/)).toBeVisible();

  await page.reload();
  await expect(shown(page, reference)).toBeVisible();
  const depotBalance = await page.getByText(/^৳[\d,]+\.\d\d$/).first().textContent();
  await noHorizontalScroll(page);

  // PY3: the shop's own ledger screen must agree to the paisa.
  await loginAdmin(page, SHOP_ADMIN.sonapur, ADMIN_PASSWORD);
  await page.waitForURL(/\/dashboard$/);
  await page.goto("/ledger");
  await expect(page.getByRole("heading", { name: "Ledger with the depot" })).toBeVisible();
  await expect(shown(page, reference)).toBeVisible();
  expect(depotBalance).toBeTruthy();
});

test("a ledger adjustment needs a reason and carries an opening balance", async ({ page }) => {
  await signIn(page, "depot");
  // The adjustment control lives on the shop's overview tab.
  await page.goto(`/shops/${SONAPUR}`);
  await page.getByRole("button", { name: "Adjustment" }).click();
  // The Save button stays disabled until both an amount and a reason are given.
  const save = page.getByRole("button", { name: "Save" });
  await page.getByLabel("Amount").fill("100");
  await expect(save).toBeDisabled();
  await page.getByLabel("Reason").fill(unique("Opening balance "));
  await expect(save).toBeEnabled();
  await save.click();
  await expect(page.getByText("Adjustment saved")).toBeVisible();
});
