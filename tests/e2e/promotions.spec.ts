import { expect, test } from "@playwright/test";
import { noHorizontalScroll, openCounter, openDialog, shown, signIn, unique } from "./helpers";

// Promo campaigns: the depot makes a code for Sonapur; Sonapur's cashier types
// it at Sell and the bill comes down by the discount.

// The best-stocked seeded product at Sonapur: every run sells some of it.
const TEA_400G = "8901000000080"; // seeded at ৳220 retail

test.describe.configure({ mode: "serial" });

let code = "";

test("the depot creates a 10% campaign, at most ৳20, for Sonapur", async ({ page }, info) => {
  code = `E2E${info.project.name === "phone-360" ? "P" : "T"}${unique()}`;
  await signIn(page, "depot");
  await page.goto("/promotions");
  await expect(page.getByRole("heading", { name: "Promotions" })).toBeVisible();
  await noHorizontalScroll(page);

  const name = page.getByLabel("Campaign name");
  await openDialog(page, "New campaign", name);
  await name.fill(`E2E offer ${code}`);
  await page.getByLabel("Code", { exact: true }).fill(code.toLowerCase());
  await page.getByLabel("Percent (%)").fill("10");
  await page.getByLabel("At most").fill("20");
  await page.getByRole("radio", { name: "Chosen shops" }).click();
  await page.getByRole("checkbox", { name: "Sonapur Store" }).click();
  await noHorizontalScroll(page);
  await page.getByRole("button", { name: "Create campaign" }).click();

  await expect(page.getByText("Campaign created")).toBeVisible();
  await expect(shown(page, code)).toBeVisible();
  await expect(shown(page, "10% off · up to ৳20.00")).toBeVisible();
});

test("the campaign form ends at its buttons, however long the shop list is", async ({ page }) => {
  await signIn(page, "depot");
  await page.goto("/promotions");
  await openDialog(page, "New campaign", page.getByLabel("Campaign name"));
  await page.getByRole("radio", { name: "Chosen shops" }).click();
  await expect(page.getByRole("checkbox", { name: "Sonapur Store" })).toBeVisible();
  // The checkboxes' hidden form inputs must stay inside the shop list's own scroll
  // box; outside it they stretch the dialog far below the Save button.
  const below = await page.locator('[data-slot="dialog-content"]').evaluate((el) => {
    const footer = el.querySelector('[data-slot="dialog-footer"]')!;
    const end = footer.getBoundingClientRect().bottom - el.getBoundingClientRect().top + el.scrollTop;
    return el.scrollHeight - end;
  });
  expect(below).toBeLessThan(48);
});

test("Sonapur's cashier applies the code at Sell and the bill is ৳20 less", async ({ page }) => {
  test.skip(!code, "needs the campaign from the test before");
  await openCounter(page, "sonapur", "karim", "234567");
  const scan = page.getByLabel("Barcode");
  await scan.fill(TEA_400G);
  await scan.press("Enter");
  await scan.fill(TEA_400G);
  await scan.press("Enter");
  await page.getByRole("button", { name: /Charge ৳440\.00/ }).first().click();

  const sheet = page.getByRole("dialog");
  await sheet.getByRole("button", { name: "Add promo code" }).click();
  await sheet.getByRole("textbox", { name: "Promo code" }).fill(` ${code.toLowerCase()} `);
  await sheet.getByRole("button", { name: "Apply" }).click();
  const applied = page.getByTestId("promo-applied");
  await expect(applied.getByText(code, { exact: true })).toBeVisible();
  await expect(applied.getByText("−৳20.00")).toBeVisible();
  await expect(sheet.getByText("৳420.00").first()).toBeVisible();
  await noHorizontalScroll(page);

  await sheet.getByLabel("Cash received").fill("500");
  await page.getByRole("button", { name: "Complete sale" }).click();
  await expect(page.getByText(/Bill #\d+ saved/)).toBeVisible();
  await expect(page.getByText("Change to give: ৳80.00")).toBeVisible();
});

test("a code that does not run at this shop is refused at Sell", async ({ page }) => {
  await openCounter(page, "sonapur", "karim", "234567");
  const scan = page.getByLabel("Barcode");
  await scan.fill(TEA_400G);
  await scan.press("Enter");
  await page.getByRole("button", { name: /Charge ৳220\.00/ }).first().click();
  const sheet = page.getByRole("dialog");
  await sheet.getByRole("button", { name: "Add promo code" }).click();
  await sheet.getByRole("textbox", { name: "Promo code" }).fill("NOSUCHCODE");
  await sheet.getByRole("button", { name: "Apply" }).click();
  await expect(sheet.getByRole("alert")).toHaveText("No promo code like this runs at this shop.");
  await expect(sheet.getByText("৳220.00").first()).toBeVisible();
});
