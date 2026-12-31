import { expect, test, type Page } from "@playwright/test";
import { ADMIN_PASSWORD, loginAdmin, loginStaff, noHorizontalScroll, openDialog, shown, signIn } from "./helpers";
import { newShop } from "./new-shop";

/** Opens one checklist line and enters the old figure, `by` away from what Faiyaz has. */
async function compare(page: Page, item: string, by = 0, reason?: string) {
  const old = page.getByLabel("Old records", { exact: true });
  await openDialog(page, `Compare ${item}`, old);
  const dialog = page.getByRole("dialog");
  const text = await dialog.getByText("In Faiyaz").locator("xpath=following-sibling::span").innerText();
  await old.fill(String(Number(text.replace(/[^\d.]/g, "")) + by));
  if (reason) {
    await expect(dialog.getByRole("button", { name: "Save check" })).toBeDisabled();
    await page.getByLabel("Why is it different?").fill(reason);
  }
  await dialog.getByRole("button", { name: "Save check" }).click();
  await expect(dialog).toBeHidden();
}

test("a new shop signs off its figures, then sells in a counted shift", async ({ page }) => {
  test.setTimeout(240_000);
  const shop = await newShop(6);

  // Nothing can be sold before the figures are signed off.
  await loginAdmin(page, shop.adminEmail, ADMIN_PASSWORD);
  await page.waitForURL(/\/dashboard$/);
  await page.goto("/sell");
  await expect(page.getByText("The counter is not open yet")).toBeVisible();
  await page.getByRole("link", { name: "Opening checklist" }).last().click();
  await page.waitForURL(/\/opening$/);
  await expect(page.getByRole("button", { name: "Sign off" })).toBeDisabled();
  await noHorizontalScroll(page);

  await compare(page, "Products in stock");
  await compare(page, "Pieces in stock", 1, "One piece missing from the delivery");
  await compare(page, "Customers owe you");
  await compare(page, "You owe suppliers");
  await compare(page, "You owe the depot");
  const old = page.getByLabel("Old records", { exact: true });
  await openDialog(page, "Compare Cash in hand", old);
  await old.fill("500");
  await page.getByLabel("Counted now").fill("500");
  await page.getByRole("button", { name: "Save check" }).click();

  await expect(page.getByText("Every line is checked.")).toBeVisible();
  await page.getByRole("button", { name: "Sign off" }).click();
  await page.getByRole("checkbox").check();
  await page.getByRole("dialog").getByRole("button", { name: "Sign off" }).click();
  await expect(page.getByText(/Signed off by/)).toBeVisible();
  await expect(page.getByRole("button", { name: /^Compare / })).toHaveCount(0);

  // With shifts on, the seller counts the drawer before the first bill.
  await shop.requireShifts();
  await loginStaff(page, shop.code, shop.seller.username, shop.seller.pin);
  await page.waitForURL(/\/sell$/);
  await page.waitForLoadState("networkidle");
  await expect(page.getByLabel("Barcode")).toHaveCount(0);
  await page.getByLabel("Cash in the drawer at the start").fill("500");
  await noHorizontalScroll(page);
  await page.getByRole("button", { name: "Start shift" }).click();

  const scan = page.getByLabel("Barcode");
  await scan.waitFor();
  await page.waitForLoadState("networkidle");
  await scan.fill(shop.barcode);
  await scan.press("Enter");
  await page.getByRole("button", { name: /Charge ৳100\.00/ }).first().click();
  await page.getByLabel("Cash received").fill("100");
  await page.getByRole("button", { name: "Complete sale" }).click();
  await expect(page.getByText(/Bill #\d+ saved/)).toBeVisible();

  await page.goto("/cash");
  await page.waitForLoadState("networkidle");
  await page.getByLabel("Counted cash").fill("590");
  await expect(page.getByText("Expected")).toHaveCount(0);
  await noHorizontalScroll(page);
  await page.getByRole("button", { name: "Close shift" }).click();
  await page.getByRole("alertdialog").getByRole("button", { name: "Close shift" }).click();
  await expect(page.getByText("Start your shift")).toBeVisible();

  // Opening ৳500 + sale ৳100 = ৳600 expected; ৳590 counted is ৳10 short.
  await loginAdmin(page, shop.adminEmail, ADMIN_PASSWORD);
  await page.waitForURL(/\/dashboard$/);
  await page.goto("/cash?tab=report");
  await expect(shown(page, "৳600.00")).toBeVisible();
  await expect(shown(page, /[-−]৳10\.00/)).toBeVisible();
  await noHorizontalScroll(page);

  // The depot closes the piece that never arrived; what the shop owes stays.
  await signIn(page, "depot");
  await page.goto(`/invoices/${shop.invoiceId}`);
  await page.waitForLoadState("networkidle");
  await openDialog(page, "Settle", page.getByLabel("What happened to the missing pieces?"));
  await page.getByLabel("What happened to the missing pieces?").selectOption({ label: "Lost" });
  await expect(page.getByRole("button", { name: "Close as lost" })).toBeDisabled();
  await page.getByLabel("Reason").selectOption({ label: "Lost on the way" });
  await page.getByRole("button", { name: "Close as lost" }).click();
  await expect(shown(page, "Written off")).toBeVisible();
  await expect(page.getByRole("button", { name: "Settle" })).toHaveCount(0);
  await noHorizontalScroll(page);
});
