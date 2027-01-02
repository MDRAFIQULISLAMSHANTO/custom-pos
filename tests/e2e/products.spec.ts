import { expect, test } from "@playwright/test";
import { noHorizontalScroll, openDialog, signIn, unique } from "./helpers";

// DP1/DP3: the depot owns the catalogue and a barcode is unique per owner.
test("the depot adds a product and the duplicate barcode is refused", async ({ page }) => {
  await signIn(page, "depot");
  await page.goto("/products");
  const barcode = unique("99");

  await openDialog(page, "New product", page.getByLabel("Product name"));
  await page.getByLabel("Product name").fill(`Test Item ${barcode}`);
  await page.getByLabel("Barcode", { exact: true }).fill(barcode);
  await page.getByLabel("Purchase price").fill("100");
  await page.getByLabel("Wholesale price").fill("110");
  await page.getByLabel("Retail price").fill("120");
  await page.getByRole("button", { name: "Save product" }).click();
  await expect(page.getByText("Product saved")).toBeVisible();

  // DP3: the same barcode again, under the same owner, must be rejected.
  await openDialog(page, "New product", page.getByLabel("Product name"));
  await page.getByLabel("Product name").fill("Clash");
  await page.getByLabel("Barcode", { exact: true }).fill(barcode);
  await page.getByLabel("Purchase price").fill("100");
  await page.getByLabel("Wholesale price").fill("110");
  await page.getByLabel("Retail price").fill("120");
  await page.getByRole("button", { name: "Save product" }).click();
  await expect(page.getByText("Another product already uses this barcode.")).toBeVisible();
});

// D5: depot prices are locked for shops, whatever the shop's own rule says.
test("a shop cannot change depot prices and is told why", async ({ page }) => {
  await signIn(page, "sonapur");
  await page.goto("/products");
  await expect(page.getByText("Depot prices are set by the depot.")).toBeVisible();
  await noHorizontalScroll(page);
});

test("the barcode label sheet renders for printing", async ({ page }) => {
  await signIn(page, "depot");
  await page.goto("/products/labels");
  await expect(page.getByRole("heading", { name: "Barcode labels" })).toBeVisible();
  await noHorizontalScroll(page);
});

test("the CSV import screen explains the columns and offers a template", async ({ page }) => {
  await signIn(page, "depot");
  await page.goto("/products/import");
  await expect(page.getByText(/Upload a CSV with columns/)).toBeVisible();
  await expect(page.getByRole("link", { name: "Download template" }).or(page.getByRole("button", { name: "Download template" }))).toBeVisible();
});
