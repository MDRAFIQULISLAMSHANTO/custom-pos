import { expect, test } from "@playwright/test";
import { noHorizontalScroll, openCounter, signIn } from "./helpers";

const SOYBEAN_1L = "8901000000011";

test("a shop admin sees where the money is, by journal", async ({ page }) => {
  await signIn(page, "sonapur");
  await page.goto("/accounting");
  const where = page.getByRole("region", { name: "Where the money is" });
  for (const j of ["Cash", "bKash", "Nagad", "Rocket", "Bank"]) {
    await expect(where.getByText(j, { exact: true })).toBeVisible();
  }
  await expect(page.getByRole("link", { name: /Day book/ })).toBeVisible();
  await noHorizontalScroll(page);
});

test("the day book lists today's cash sale", async ({ page, browser }) => {
  await openCounter(page, "sonapur", "rahim", "123456");
  const scan = page.getByLabel("Barcode");
  await scan.fill(SOYBEAN_1L);
  await scan.press("Enter");
  await page.getByRole("button", { name: /Charge ৳/ }).first().click();
  await page.getByLabel("Cash received").fill("200");
  await page.getByRole("button", { name: "Complete sale" }).click();
  const saved = await page.getByText(/Bill #\d+ saved/).textContent();
  const bill = saved!.match(/#(\d+)/)![1];

  // Close it when done: a context left open keeps the admin's session
  // heartbeating into later tests that sign the same admin in.
  const context = await browser.newContext();
  try {
    const admin = await context.newPage();
    await signIn(admin, "sonapur");
    await admin.goto("/accounting/day-book");
    await expect(admin.getByText(`Sale · Bill #${bill}`).filter({ visible: true })).toBeVisible();
    await noHorizontalScroll(admin);
  } finally {
    await context.close();
  }
});

test("staff have no accounting app", async ({ page }) => {
  await openCounter(page, "sonapur", "rahim", "123456");
  await page.goto("/accounting");
  await expect(page).not.toHaveURL(/\/accounting/);
});
