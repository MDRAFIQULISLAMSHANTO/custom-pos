import { expect, test, type Page } from "@playwright/test";
import { noHorizontalScroll, shown, signIn } from "./helpers";

// The admin dashboard: one period drives the figures, and every figure opens
// the screen behind it.

const region = (page: Page, name: string) => page.getByRole("region", { name, exact: true });

test("the depot dashboard has key figures, what needs attention and balances, all linked", async ({ page }) => {
  await signIn(page, "depot");
  for (const name of ["Shop sales", "Paid to depot", "Shops owe the depot", "Need attention"]) {
    await expect(region(page, "Key figures").getByRole("link", { name: new RegExp(name) })).toBeVisible();
  }
  await expect(region(page, "Payment methods").getByText("Cash", { exact: true })).toBeVisible();
  await expect(region(page, "Top products").getByRole("link").first()).toBeVisible();
  await expect(region(page, "Shop balances").getByRole("link", { name: /^Open ledger/ }).filter({ visible: true }).first()).toBeVisible();
  await noHorizontalScroll(page);
});

test("the period filter drives the dashboard", async ({ page }) => {
  await signIn(page, "depot");
  await page.getByRole("radio", { name: /30/ }).click();
  await expect(page).toHaveURL(/days=30/);
  await expect(region(page, "Key figures")).toBeVisible();
});

test("a shop's balance opens its ledger", async ({ page }) => {
  await signIn(page, "depot");
  await region(page, "Shop balances").getByRole("link", { name: /^Open ledger/ }).filter({ visible: true }).first().click();
  await expect(page).toHaveURL(/\/shops\/[0-9a-f-]{36}\?tab=ledger/);
});

test("the sales chart reads out the day under focus", async ({ page }) => {
  await signIn(page, "depot");
  const chart = page.getByRole("group", { name: "Shop sales" });
  await chart.focus();
  await page.keyboard.press("ArrowLeft");
  await expect(chart.getByRole("status")).toContainText("৳");
});

test("a shop admin's dashboard has its own figures", async ({ page }) => {
  await signIn(page, "sonapur");
  for (const name of ["Sales today", "Customers owe us", /We owe the depot|Our advance with the depot/]) {
    await expect(shown(page, name)).toBeVisible();
  }
  await expect(region(page, "Top products")).toBeVisible();
  await expect(region(page, "Shop balances")).toHaveCount(0);
  await noHorizontalScroll(page);
});
