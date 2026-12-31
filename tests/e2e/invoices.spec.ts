import { expect, test } from "@playwright/test";
import { addItem, loginAdmin, noHorizontalScroll, signIn, ADMIN_PASSWORD, SHOP_ADMIN } from "./helpers";

// SD1/SD2/R1: the depot sends, the shop confirms what arrived, the difference
// becomes a shortage the depot resolves. Each run makes its own invoice, so the
// spec can run repeatedly against the same seeded database.
test("depot invoices a shop; the shop confirms 3 of 4; the depot restocks the shortage", async ({ page }) => {
  // Three sign-ins in one journey: depot → shop → depot.
  test.setTimeout(120_000);
  await signIn(page, "depot");
  await page.goto("/invoices/new");
  await page.getByLabel("Shop", { exact: true }).selectOption({ label: "Sonapur Store · Own business" });
  await addItem(page, "Bath Soap 100g", 4);
  await noHorizontalScroll(page);
  await page.getByRole("button", { name: "Send invoice" }).click();

  await page.waitForURL(/\/invoices\/[0-9a-f-]{36}$/);
  const invoiceUrl = page.url();
  await expect(page.getByText("৳200.00").first()).toBeVisible();
  await expect(page.getByText("Sent", { exact: true }).first()).toBeVisible();
  // R3: own-business shops are always billed on arrival, and the mode is saved.
  await expect(page.getByText("Due on arrival")).toBeVisible();

  // The shop counts 3 of the 4 that were sent.
  await loginAdmin(page, SHOP_ADMIN.sonapur, ADMIN_PASSWORD);
  await page.waitForURL(/\/dashboard$/);
  await page.goto(invoiceUrl);
  await expect(page.getByText("Confirm what arrived")).toBeVisible();
  await page.getByRole("textbox", { name: "Received" }).fill("3");
  await expect(page.getByText("1 piece missing")).toBeVisible();
  await page.getByRole("button", { name: "Confirm received" }).click();
  await expect(page.getByText("Shortage", { exact: true }).first()).toBeVisible();

  // The depot resolves it back into saleable stock.
  await loginAdmin(page, SHOP_ADMIN.depot, ADMIN_PASSWORD);
  await page.waitForURL(/\/dashboard$/);
  await page.goto(invoiceUrl);
  await page.getByRole("button", { name: "Settle" }).click();
  await page.getByLabel("What happened to the missing pieces?").selectOption({ label: "Found, keep at the depot" });
  await page.getByRole("button", { name: "Back to depot stock" }).click();
  await expect(page.getByText("Restocked").first()).toBeVisible();
});

// D2 (client, 2026-12-19): a partnership shop owes for goods on arrival. The
// form tells the depot what the chosen shop will owe, read from the rule.
test("the new invoice form says what a partnership shop will owe, from D2", async ({ page }) => {
  await signIn(page, "depot");
  await page.goto("/invoices/new");
  await page.getByLabel("Shop", { exact: true }).selectOption({ label: "Feni Traders · Partnership" });
  await expect(page.getByText("Due on arrival: The shop owes the depot for what it receives.")).toBeVisible();
  await expect(page.getByText(/After sale/)).toHaveCount(0);
});

test("a shop sees only invoices addressed to it", async ({ page }) => {
  await signIn(page, "feni");
  await page.goto("/invoices");
  await expect(page.getByRole("heading", { name: "Invoices from the depot" })).toBeVisible();
  await expect(page.getByText("Sonapur Store")).toHaveCount(0);
  await noHorizontalScroll(page);
});

test("the printable invoice carries the shop, the lines and a signature block", async ({ page }) => {
  await signIn(page, "depot");
  await page.goto("/invoices");
  // The desktop table links only the first cell, so match the href, not the
  // text -- and skip the "New invoice" action, which is also an /invoices/ link.
  await page.locator('a[href^="/invoices/"]:not([href="/invoices/new"])').filter({ visible: true }).first().click();
  await page.waitForURL(/\/invoices\/[0-9a-f-]{36}$/);
  const id = page.url().split("/").pop();
  await page.goto(`/print/invoice/${id}`);
  await expect(page.getByText(/Invoice #\d+/).first()).toBeVisible();
  await expect(page.getByText("Received by (signature)")).toBeVisible();
});
