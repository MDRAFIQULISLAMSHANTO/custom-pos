import { expect, test } from "@playwright/test";
import { noHorizontalScroll, openCounter } from "./helpers";

// The quick-add shelf lists product names as well, so anything about what is on
// the bill has to be asked of the cart itself.
const cart = (page: import("@playwright/test").Page) => page.getByRole("list", { name: "Bill items" });

const BATH_SOAP = "8901000000110"; // seeded at ৳55 retail, ৳50 wholesale; plenty in stock
// Sold on every run, so it is the best-stocked seeded product at Sonapur.
const TEA_400G = "8901000000080"; // seeded at ৳220 retail

test("scan twice → one line of 2; cash ৳1,000 → change; bill saved", async ({ page }) => {
  await openCounter(page, "sonapur", "karim", "234567");
  const scan = page.getByLabel("Barcode");
  await scan.fill(TEA_400G);
  await scan.press("Enter");
  await scan.fill(TEA_400G);
  await scan.press("Enter");

  await expect(cart(page).getByText("Tea Leaves 400g")).toHaveCount(1);
  await expect(page.locator(`input[aria-label="Quantity"]`).first()).toHaveValue("2");
  await noHorizontalScroll(page);

  await page.getByRole("button", { name: /Charge ৳440\.00/ }).first().click();
  await page.getByLabel("Cash received").fill("1000");
  await expect(page.getByText("৳560.00")).toBeVisible();
  await page.getByRole("button", { name: "Complete sale" }).click();
  await expect(page.getByText(/Bill #\d+ saved/)).toBeVisible();
  await expect(page.getByText("Change to give: ৳560.00")).toBeVisible();
  await page.getByRole("button", { name: "New sale" }).click();
  await expect(page.getByText("Scan a product to start a bill.")).toBeVisible();
});

test("an unknown barcode shows an error and keeps the cart", async ({ page }) => {
  await openCounter(page, "sonapur", "karim", "234567");
  const scan = page.getByLabel("Barcode");
  await scan.fill(BATH_SOAP);
  await scan.press("Enter");
  await scan.fill("0000000000000");
  await scan.press("Enter");
  await expect(page.getByText("No product with barcode 0000000000000")).toBeVisible();
  await expect(cart(page).getByText("Bath Soap 100g")).toBeVisible();
});

test("after a wrong wholesale PIN the right one can be typed straight away", async ({ page }) => {
  await openCounter(page, "sonapur", "karim", "234567");
  const scan = page.getByLabel("Barcode");
  await scan.fill(BATH_SOAP);
  await scan.press("Enter");
  await page.getByRole("radio", { name: "Wholesale" }).click();
  await expect(page.getByText("Admin PIN for wholesale price")).toBeVisible();
  await page.keyboard.type("987654");
  await expect(page.getByText("Wrong PIN.")).toBeVisible();
  await page.keyboard.type("222222");
  await expect(page.getByRole("button", { name: /Charge ৳50\.00/ }).first()).toBeVisible();
});

test("a whole bill can be cleared in one go, after a confirmation", async ({ page }) => {
  await openCounter(page, "sonapur", "karim", "234567");
  const scan = page.getByLabel("Barcode");
  for (const code of [BATH_SOAP, "8901000000103"]) {
    await scan.fill(code);
    await scan.press("Enter");
  }
  await expect(cart(page).getByRole("listitem")).toHaveCount(2);
  await page.getByRole("button", { name: "Clear bill" }).filter({ visible: true }).click();
  const confirm = page.getByRole("alertdialog");
  await expect(confirm.getByText("Clear this bill?")).toBeVisible();
  await confirm.getByRole("button", { name: "Clear bill" }).click();
  await expect(page.getByText("Scan a product to start a bill.")).toBeVisible();
});

test("there is no way to edit a unit price at the counter", async ({ page }) => {
  await openCounter(page, "sonapur", "karim", "234567");
  const scan = page.getByLabel("Barcode");
  await scan.fill(BATH_SOAP);
  await scan.press("Enter");
  await expect(page.locator(`input[aria-label*="price" i]`)).toHaveCount(0);
});

test("on a tablet the product grid sits beside the order and a tap adds a line", async ({ page }, info) => {
  test.skip(info.project.name !== "tablet-10in", "tablet layout");
  await openCounter(page, "sonapur", "rahim", "123456");
  const order = page.getByRole("region", { name: "Order" });
  const grid = page.getByRole("region", { name: "Products" });
  await expect(grid).toBeVisible();
  const o = await order.boundingBox();
  const g = await grid.boundingBox();
  expect(o && g && o.x < g.x, "order panel sits left of the product grid").toBe(true);
  await grid.getByRole("button").filter({ hasText: "৳" }).first().click();
  await expect(cart(page).getByRole("listitem")).toHaveCount(1);
  await noHorizontalScroll(page);
});

test("on a tablet the payment step is a wide panel with payment methods as tiles", async ({ page }, info) => {
  test.skip(info.project.name !== "tablet-10in", "tablet layout");
  await openCounter(page, "sonapur", "rahim", "123456");
  const scan = page.getByLabel("Barcode");
  await scan.fill(BATH_SOAP);
  await scan.press("Enter");
  await page.getByRole("button", { name: /Charge ৳/ }).first().click();
  const panel = page.getByRole("dialog");
  const methods = panel.getByRole("group", { name: "Payment methods" });
  await expect(methods.getByRole("button", { name: "bKash" })).toBeVisible();
  const box = await panel.boundingBox();
  expect(box && box.width >= 700, "payment panel is wide on a tablet").toBe(true);
  await methods.getByRole("button", { name: "bKash" }).click();
  await expect(panel.getByLabel("Reference")).toBeVisible();
});

test("on a phone the scan box is the first thing under the app bar", async ({ page }, info) => {
  test.skip(info.project.name !== "phone-360", "phone layout");
  await openCounter(page, "sonapur", "rahim", "123456");
  const box = await page.getByLabel("Barcode").boundingBox();
  expect(box && box.y < 120, `scan box top at ${box?.y}px`).toBe(true);
});
