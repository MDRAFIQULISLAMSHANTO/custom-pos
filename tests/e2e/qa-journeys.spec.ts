import { expect, test } from "@playwright/test";
import { addItem, expectNotReady, loginAdmin, loginStaff, noHorizontalScroll, openCounter, shown, signIn, unique, ADMIN_PASSWORD } from "./helpers";
import { newShop } from "./new-shop";

// Journeys from the December 2026 QA report that no other spec covers.

test("a sent invoice has a challan, and can be cancelled with a reason", async ({ page }) => {
  test.setTimeout(90_000);
  await signIn(page, "depot");
  await page.goto("/invoices/new", { waitUntil: "networkidle" });
  await page.getByLabel("Send to").selectOption({ label: "Sonapur Store · Own business" });
  await addItem(page, "Bath Soap 100g", 2);
  await page.getByRole("button", { name: "Send invoice" }).click();
  await page.waitForURL(/\/invoices\/[0-9a-f-]{36}$/);
  await page.waitForLoadState("networkidle");
  const url = page.url();

  await page.getByRole("button", { name: "View challan" }).click();
  await expect(page.getByRole("dialog").getByRole("link", { name: "Print challan" })).toBeVisible();
  await noHorizontalScroll(page);
  await page.keyboard.press("Escape");

  await page.getByRole("button", { name: "Cancel invoice" }).click();
  const dialog = page.getByRole("dialog");
  await expectNotReady(page, dialog.getByRole("button", { name: "Cancel invoice" }));
  await dialog.getByLabel("Reason").selectOption({ label: "Wrong shop" });
  await dialog.getByRole("button", { name: "Cancel invoice" }).click();
  await expect(page.getByText(/INV-\d+ cancelled/)).toBeVisible();
  await page.goto(url);
  await expect(shown(page, /^Cancelled .+ by /)).toBeVisible();
  await expect(page.getByRole("button", { name: "Cancel invoice" })).toHaveCount(0);

  await page.goto(url.replace("/invoices/", "/print/challan/"));
  await expect(page.getByText("Carried by")).toBeVisible();
});

test("a purchase keeps its bill, what was paid now and when the rest is due", async ({ page }) => {
  test.setTimeout(90_000);
  await signIn(page, "depot");
  await page.goto("/purchases/new", { waitUntil: "networkidle" });
  await expectNotReady(page, page.getByRole("button", { name: "Save purchase" }));
  await page.getByLabel("Supplier", { exact: false }).first().fill(unique("Paid part "));
  await page.getByLabel("Supplier bill number").fill(unique("B-"));
  await addItem(page, "Bath Soap 100g", 2);
  await page.getByLabel("Paid now").fill("999999");
  await expect(page.getByRole("alert").filter({ hasText: "Paid now cannot be more" })).toBeVisible();
  await page.getByLabel("Paid now").fill("40");
  await page.getByLabel("Paid from").selectOption({ label: "Cash" });
  await expect(page.getByLabel("Pay the rest by")).toBeVisible();
  await noHorizontalScroll(page);
  await page.getByRole("button", { name: "Save purchase" }).click();
  await page.waitForURL(/\/purchases\/[0-9a-f-]{36}$/);
  await expect(shown(page, "Paid on this bill")).toBeVisible();
  await expect(shown(page, "৳50")).toBeVisible();
});

test("a product opens beside the list, with its barcode, prices and history", async ({ page }) => {
  await signIn(page, "depot");
  await page.goto("/products?q=8901000000011", { waitUntil: "networkidle" });
  await page.getByRole("link").filter({ hasText: "Soybean Oil 1L" }).filter({ visible: true }).first().click();
  const panel = page.getByRole("dialog");
  for (const text of ["Prices now", "Price history"]) await expect(panel.getByText(text)).toBeVisible();
  await expect(panel.getByRole("link", { name: "Print label" })).toBeVisible();
  await panel.getByRole("button", { name: "Edit product" }).click();
  await expect(page.getByLabel("Product name")).toHaveValue("Soybean Oil 1L");
});

test("typed work is still there after the screen lock, and a wrong password does not open it", async ({ page }) => {
  await signIn(page, "depot");
  await page.goto("/purchases/new", { waitUntil: "networkidle" });
  await page.getByLabel("Supplier bill number").fill("KEPT-1");
  await page.evaluate(() => window.dispatchEvent(new Event("pos:lock")));
  const lock = page.getByRole("dialog", { name: "Screen locked" });
  await expect(lock).toBeVisible();
  await expect(page.getByLabel("Supplier bill number")).toHaveCount(0);
  await lock.getByLabel("Your password").fill("not-the-password");
  await lock.getByRole("button", { name: "Unlock" }).click();
  await expect(lock.getByText("That password is not right. Try again.")).toBeVisible();
  await lock.getByLabel("Your password").fill(ADMIN_PASSWORD);
  await lock.getByRole("button", { name: "Unlock" }).click();
  await expect(lock).toBeHidden();
  await expect(page.getByLabel("Supplier bill number")).toHaveValue("KEPT-1");
});

test("a cash expense paid from the drawer lowers the cash the shift should hold", async ({ page }) => {
  test.setTimeout(150_000);
  const shop = await newShop(3);
  await shop.signOff();
  await shop.requireShifts();
  await shop.drawerExpenses();

  await loginStaff(page, shop.code, shop.seller.username, shop.seller.pin);
  await page.waitForURL(/\/sell$/);
  await page.waitForLoadState("networkidle");
  await page.getByLabel("Cash in the drawer at the start").fill("500");
  await page.getByRole("button", { name: "Start shift" }).click();
  await page.getByLabel("Barcode").waitFor();

  await loginAdmin(page, shop.adminEmail, ADMIN_PASSWORD);
  await page.waitForURL(/\/dashboard$/);
  await page.goto("/expenses", { waitUntil: "networkidle" });
  await page.getByRole("button", { name: "New expense" }).first().click();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("Amount").fill("120");
  await dialog.getByLabel("Category").fill("Tea");
  await dialog.getByLabel("Paid from the cash drawer").click();
  await noHorizontalScroll(page);
  await dialog.getByRole("button", { name: "Save expense" }).click();
  await expect(page.getByText("Expense saved")).toBeVisible();
  await page.goto("/cash?tab=report");
  await expect(shown(page, "৳380")).toBeVisible();
  await expect(shown(page, "৳120")).toBeVisible();
  await noHorizontalScroll(page);
});

test("a subscription pauses and starts again from the same place", async ({ page }) => {
  test.setTimeout(90_000);
  const shop = await newShop(2);
  await signIn(page, "depot");
  await page.goto(`/shops/${shop.id}?tab=subscription`, { waitUntil: "networkidle" });
  await page.getByRole("radio", { name: "Pause" }).click();
  await page.getByRole("button", { name: "Pause subscription" }).click();
  await expect(shown(page, /Paused since/)).toBeVisible();
  await page.getByRole("button", { name: "Resume" }).click();
  await expect(page.getByRole("radio", { name: "Renew 1 month" })).toBeVisible();
  await noHorizontalScroll(page);
});

test("the counter says so when the connection drops, and keeps the bill", async ({ page, context }) => {
  await openCounter(page, "sonapur", "rahim", "123456");
  const scan = page.getByLabel("Barcode");
  await scan.fill("8901000000110");
  await scan.press("Enter");
  await page.getByRole("button", { name: /Charge ৳/ }).first().click();
  await page.getByLabel("Cash received").fill("100");
  await context.setOffline(true);
  await page.getByRole("button", { name: "Complete sale" }).click();
  await expect(page.getByText(/connection|internet|server/i).filter({ visible: true }).first()).toBeVisible();
  await expect(page.getByText(/Bill #\d+ saved/)).toHaveCount(0);
  await context.setOffline(false);
  await page.keyboard.press("Escape");
  await expect(shown(page, "Bath Soap 100g")).toBeVisible();
});

test("Bangla: main screens have no English sentences left", async ({ page, context, baseURL }) => {
  test.setTimeout(90_000);
  await signIn(page, "sonapur");
  await context.addCookies([{ name: "locale", value: "bn", url: baseURL! }]);
  for (const path of ["/dashboard", "/sales", "/expenses", "/vouchers", "/ledger", "/damaged", "/stock-count", "/reports?tab=pnl", "/settings"]) {
    await page.goto(path);
    await expect(page.getByRole("heading", { level: 1 })).toHaveText(/[\u0980-\u09FF]/);
    const english = (await page.locator("main").innerText()).split("\n").filter((l) => /^[A-Z][a-z]+( [a-z]+){2,}[.?]?$/.test(l));
    expect(english, path).toEqual([]);
    await noHorizontalScroll(page);
  }
});
