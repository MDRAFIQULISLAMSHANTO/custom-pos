import { expect, test } from "@playwright/test";
import { addItem, noHorizontalScroll, shown, signIn, unique } from "./helpers";
import { addDaysToDate, formatDate, todayDhaka } from "../../src/lib/dates";

// G3: the name typed on a purchase becomes a supplier with a ledger, and the
// same bill cannot be entered twice.
test("a company purchase creates its supplier, with a dated bill on the ledger", async ({ page }) => {
  test.setTimeout(90_000);
  await signIn(page, "depot");
  const supplier = unique("Supplier ");
  const bill = unique("BILL-");

  await page.goto("/purchases/new");
  await page.getByLabel("Supplier", { exact: true }).fill(supplier);
  await page.getByLabel("Supplier bill number").fill(bill);
  await addItem(page, "Bath Soap 100g", 4);
  await page.getByLabel("Paid now").fill("0");
  await page.getByRole("button", { name: "Save purchase" }).click();
  await page.waitForURL(/\/purchases\/[0-9a-f-]{36}$/);

  // The supplier now exists, owed what the purchase came to.
  await page.goto(`/suppliers?q=${encodeURIComponent(supplier)}`);
  await expect(shown(page, supplier)).toBeVisible();
  await noHorizontalScroll(page);

  await page.getByRole("link").filter({ hasText: supplier }).filter({ visible: true }).first().click();
  await page.waitForURL(/\/suppliers\/[0-9a-f-]{36}/);
  await expect(page.getByRole("heading", { name: supplier })).toBeVisible();
  await expect(shown(page, bill)).toBeVisible();
  // 30-day terms, so it is owed but not yet due.
  await expect(shown(page, "Not yet due")).toBeVisible();

  // Paying lowers what is owed and lands on the same ledger.
  await page.getByRole("button", { name: "Record payment" }).click();
  await page.getByLabel("Amount").fill("100");
  await page.getByLabel("Paid from").selectOption("Cash");
  await page.getByLabel("Reference").fill("CH-1");
  await page.getByRole("dialog").getByRole("button", { name: "Record payment" }).click();
  await expect(page.getByRole("dialog", { name: "Payment recorded" })).toBeVisible();
  await page.reload();
  await expect(shown(page, "Payment · Cash CH-1")).toBeVisible();
  await noHorizontalScroll(page);
});

test("the same bill number from the same supplier is refused", async ({ page }) => {
  test.setTimeout(90_000);
  await signIn(page, "depot");
  const supplier = unique("Supplier ");
  const bill = unique("BILL-");

  for (const attempt of [1, 2]) {
    await page.goto("/purchases/new");
    await page.getByLabel("Supplier", { exact: true }).fill(supplier);
    await page.getByLabel("Supplier bill number").fill(bill);
    await addItem(page, "Bath Soap 100g", 1);
    await page.getByLabel("Paid now").fill("0");
    await page.getByRole("button", { name: "Save purchase" }).click();
    if (attempt === 1) {
      await page.waitForURL(/\/purchases\/[0-9a-f-]{36}$/);
    } else {
      // The guard is what stops a bill being paid and stocked twice.
      // It names the purchase already saved, and links to it.
      await expect(page.getByText(/was saved as PUR-\d+ .*Nothing new has been saved/)).toBeVisible();
      await expect(page.getByRole("link", { name: "Open it" })).toBeVisible();
      await expect(page).toHaveURL(/\/purchases\/new$/);
    }
  }
});

test("an opening balance ages the supplier's old dues, and the list says when the next bill is due", async ({ page }) => {
  test.setTimeout(90_000);
  await signIn(page, "depot");
  const supplier = unique("Supplier ");

  await page.goto("/suppliers");
  await page.getByRole("button", { name: "New supplier" }).click();
  await page.getByLabel("Name", { exact: true }).fill(supplier);
  await page.getByLabel("Payment terms (days)").fill("3");
  await page.getByRole("button", { name: "Save" }).click();
  await expect(page.getByText("Supplier saved")).toBeVisible();

  await page.goto(`/suppliers?q=${encodeURIComponent(supplier)}`);
  await page.getByRole("link").filter({ hasText: supplier }).filter({ visible: true }).first().click();
  await page.waitForURL(/\/suppliers\/[0-9a-f-]{36}/);
  await page.getByRole("button", { name: "Opening balance" }).click();
  await expect(page.getByText("The balance from the paper books")).toBeVisible();
  await page.getByLabel("Amount").fill("2500");
  await page.getByLabel("As of").fill("2026-06-01");
  await page.getByLabel("Note").fill("Old books");
  await page.getByRole("button", { name: "Save" }).click();
  await expect(page.getByText("Opening balance saved")).toBeVisible();

  // Dated well over 90 days back, it lands in the oldest bucket.
  await page.reload();
  await expect(shown(page, "Over 90 days")).toBeVisible();
  await expect(shown(page, "৳2,500")).toBeVisible();
  await noHorizontalScroll(page);

  // With 3-day terms, a purchase from this supplier falls due inside the week.
  await page.goto("/purchases/new");
  await page.getByLabel("Supplier", { exact: true }).fill(supplier);
  await page.getByLabel("Supplier bill number").fill(unique("BILL-"));
  await addItem(page, "Bath Soap 100g", 2);
  await page.getByLabel("Paid now").fill("0");
  await page.getByRole("button", { name: "Save purchase" }).click();
  await page.waitForURL(/\/purchases\/[0-9a-f-]{36}$/);

  // The list says when the next bill is to be paid: three days from today.
  await page.goto(`/suppliers?q=${encodeURIComponent(supplier)}`);
  await expect(shown(page, supplier)).toBeVisible();
  await expect(shown(page, formatDate(addDaysToDate(todayDhaka(), 3)))).toBeVisible();
  await noHorizontalScroll(page);
});

test("a partnership shop has no suppliers screen", async ({ page }) => {
  await signIn(page, "feni");
  await page.goto("/suppliers");
  // It is stocked by the depot, so it never buys and keeps no supplier books.
  await expect(page).toHaveURL(/\/not-allowed$/);
});
