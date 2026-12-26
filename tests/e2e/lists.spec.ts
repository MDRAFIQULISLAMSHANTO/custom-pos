import fs from "node:fs";
import { expect, test, type Page } from "@playwright/test";
import { noHorizontalScroll, openCounter, openDialog, shown, signIn } from "./helpers";

// Categories, filters, printing and export on the list screens. Nothing is saved.

/** On a phone the drop-downs wait behind one button. */
async function openFilters(page: Page) {
  const button = page.getByRole("button", { name: /^Filters/ });
  if (await button.isVisible()) await button.click();
}

test("products filter by category and search, and clear again", async ({ page }) => {
  await signIn(page, "depot");
  await page.goto("/products");
  await openFilters(page);
  await page.getByLabel("Category").selectOption({ label: "Oil & ghee" });
  await page.waitForURL(/category=/);
  await expect(shown(page, "Soybean Oil 1L")).toBeVisible();
  await expect(page.getByText("Miniket Rice 5kg")).toHaveCount(0);

  await page.getByRole("textbox", { name: "Search" }).fill("no such thing");
  await page.waitForURL(/q=no/);
  await expect(page.getByText("Nothing matches these filters.")).toBeVisible();
  await page.getByRole("button", { name: "Clear filters" }).click();
  await expect(page).toHaveURL(/\/products\??$/);
  await expect(shown(page, "Miniket Rice 5kg")).toBeVisible();
  await noHorizontalScroll(page);
});

test("the product list exports what the filter shows, with whole barcodes", async ({ page }) => {
  await signIn(page, "depot");
  await page.goto("/products?q=8901000000011");
  await page.getByRole("button", { name: "Print & export" }).click();
  const [download] = await Promise.all([page.waitForEvent("download"), page.getByRole("menuitem", { name: "Export to Excel (CSV)" }).click()]);
  expect(download.suggestedFilename()).toMatch(/^products-\d{4}-\d{2}-\d{2}\.csv$/);
  const lines = fs.readFileSync(await download.path(), "utf8").trim().split("\r\n");
  expect(lines[0]).toBe("\uFEFFname,barcode,unit,category,company,purchase_price,wholesale_price,retail_price,reorder_level,stock,status".trim());
  expect(lines).toHaveLength(2);
  expect(lines[1]).toContain("Soybean Oil 1L,\t8901000000011,pcs,Oil & ghee,");
});

test("a shop's export leaves out what the depot paid", async ({ page }) => {
  await signIn(page, "feni");
  await page.goto("/products?q=8901000000011");
  await page.getByRole("button", { name: "Print & export" }).click();
  await expect(page.getByRole("menuitem", { name: "Import from Excel (CSV)" })).toHaveCount(0);
  const [download] = await Promise.all([page.waitForEvent("download"), page.getByRole("menuitem", { name: "Export to Excel (CSV)" }).click()]);
  expect(fs.readFileSync(await download.path(), "utf8")).not.toContain("purchase_price");
});

test("a product without a barcode gets one at a press", async ({ page }) => {
  await signIn(page, "depot");
  await page.goto("/products");
  await openDialog(page, "Add product", page.getByLabel("Product name"));
  await page.getByRole("button", { name: "Make a barcode" }).click();
  await expect(page.getByLabel("Barcode", { exact: true })).toHaveValue(/^20\d{11}$/);
  // Closed and opened again, the form is blank: it never carries over the last product.
  await page.getByRole("button", { name: "Cancel" }).click();
  await openDialog(page, "Add product", page.getByLabel("Product name"));
  await expect(page.getByLabel("Barcode", { exact: true })).toHaveValue("");
});

test("labels: one page per label on a label printer, at the label's size", async ({ page }) => {
  await signIn(page, "depot");
  await page.goto("/products/labels");
  await page.getByLabel("Printer").selectOption({ label: "Label printer (roll)" });
  await page.getByLabel("Label size").selectOption("50x30");
  await expect(page.getByText(/paper 50 × 30 mm/)).toBeVisible();
  await page.getByRole("textbox", { name: "Search" }).fill("8901000000011");
  await page.getByRole("textbox", { name: "Labels: Soybean Oil 1L" }).fill("3");
  await expect(page.getByRole("button", { name: "Print labels (3)" })).toBeEnabled();
  const pdf = (await page.pdf({ preferCSSPageSize: true })).toString("latin1");
  expect(pdf.match(/\/Type\s*\/Page\b/g)).toHaveLength(3);
  // 50 × 30 mm in points.
  expect(pdf).toMatch(/\/MediaBox\s*\[0 0 14[12](\.\d+)? 8[45](\.\d+)?\]/);
  // The choice stays on this device.
  await page.reload();
  await expect(page.getByLabel("Label size")).toHaveValue("50x30");
  await noHorizontalScroll(page);
});

test("a product's unit is picked from the units list kept in Settings", async ({ page }) => {
  await signIn(page, "depot");
  await page.goto("/settings");
  const units = page.locator("#units");
  await expect(units.getByRole("heading", { name: "Units of measure" })).toBeVisible();
  await expect(units.getByText("kg", { exact: true })).toBeVisible();
  await noHorizontalScroll(page);

  await page.goto("/products");
  await openDialog(page, "Add product", page.getByLabel("Product name"));
  const unit = page.getByLabel("Unit", { exact: true });
  await expect(unit).toHaveValue("pcs");
  await unit.selectOption("kg");
  await expect(unit).toHaveValue("kg");
  await expect(unit.locator("option", { hasText: "litre" })).toHaveCount(1);
});

test("the counter's shelf shows one category at a time", async ({ page }) => {
  await openCounter(page, "sonapur", "rahim", "123456");
  const shelf = page.getByRole("region", { name: "Products" });
  await page.getByRole("radio", { name: "Oil & ghee" }).click();
  await expect(shelf.getByRole("button", { name: /Soybean Oil 5L/ })).toBeVisible();
  await expect(shelf.getByRole("button", { name: /Miniket Rice/ })).toHaveCount(0);
  await page.getByRole("radio", { name: "All", exact: true }).click();
  await expect(shelf.getByRole("button", { name: /Miniket Rice/ }).first()).toBeVisible();
  await noHorizontalScroll(page);
});

test("the category report opens the products behind a category", async ({ page }) => {
  await signIn(page, "sonapur");
  await page.goto("/reports?tab=categories");
  await page.getByRole("link", { name: "Oil & ghee" }).filter({ visible: true }).first().click();
  await page.waitForURL(/tab=products&category=/);
  await expect(shown(page, "Soybean Oil 1L")).toBeVisible();
  await expect(page.getByText("Miniket Rice 5kg")).toHaveCount(0);
});

test("sales are found by bill number, customer and payment method", async ({ page }) => {
  await signIn(page, "sonapur");
  await page.goto("/sales?from=2026-01-01&to=2026-12-31&q=Rina");
  await expect(shown(page, /Rina Akter/)).toBeVisible();
  await expect(page.getByText("Walk-in")).toHaveCount(0);
  await page.goto("/sales?from=2026-01-01&to=2026-12-31&method=due");
  await expect(page.getByText(/row/).first()).toBeVisible();
  await expect(page.getByText("Walk-in")).toHaveCount(0);
});

// Shop and phone number are two links side by side, never one inside the other.
test("dues report opens without an error and the phone number is its own link", async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await signIn(page, "depot");
  await page.goto("/reports?tab=dues", { waitUntil: "networkidle" });
  expect(await page.locator("a a").count()).toBe(0);
  expect(errors).toEqual([]);
});
