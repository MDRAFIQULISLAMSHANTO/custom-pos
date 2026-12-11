import { expect, test, type Page } from "@playwright/test";
import { noHorizontalScroll, signIn } from "./helpers";

// The admin dashboard: one filter strip drives the figures, every figure opens
// the screen behind it, and the common jobs start from here.

const region = (page: Page, name: string) => page.getByRole("region", { name, exact: true });

test("the depot dashboard has key figures, charts and actions, all linked", async ({ page }) => {
  await signIn(page, "depot");
  const kpis = region(page, "Key figures");
  for (const name of ["Sales to shops", "Collected from shops", "Shop sales", "Gross profit", "Due from shops", "Depot stock value"]) {
    await expect(kpis.getByRole("link", { name: new RegExp(name) })).toBeVisible();
  }
  const actions = region(page, "Quick actions");
  for (const name of ["New invoice", "New purchase", "Add product", "Open a shop", "Day book"]) {
    await expect(actions.getByRole(["Add product", "Open a shop"].includes(name) ? "button" : "link", { name, exact: true })).toBeVisible();
  }
  await expect(region(page, "Sales by shop").getByRole("link", { name: /Feni Traders/ })).toBeVisible();
  await expect(region(page, "Payment methods").getByText("Cash", { exact: true })).toBeVisible();
  await expect(region(page, "Top products").getByRole("link").first()).toBeVisible();
  await expect(region(page, "Shops at a glance").getByRole("button", { name: "Record payment" }).first()).toBeVisible();
  await noHorizontalScroll(page);
});

test("the period filter drives the dashboard", async ({ page }) => {
  await signIn(page, "depot");
  const period = page.getByRole("combobox", { name: "Period" });
  await expect(period).toHaveValue("last30");
  await period.selectOption("today");
  await expect(page).toHaveURL(/from=\d{4}-\d{2}-\d{2}&to=\d{4}-\d{2}-\d{2}/);
  await expect(region(page, "Key figures")).toBeVisible();
});

test("a bar in sales by shop opens that shop", async ({ page }) => {
  await signIn(page, "depot");
  await region(page, "Sales by shop").getByRole("link", { name: /Feni Traders/ }).click();
  await expect(page).toHaveURL(/\/shops\/[0-9a-f-]{36}/);
});

test("the sales chart reads out the day under focus", async ({ page }) => {
  await signIn(page, "depot");
  const chart = page.getByRole("group", { name: /Sales by day/ });
  await chart.focus();
  await page.keyboard.press("ArrowLeft");
  await expect(chart.getByRole("status")).toContainText("৳");
});

test("a shop admin's dashboard has its own figures and actions", async ({ page }) => {
  await signIn(page, "sonapur");
  const kpis = region(page, "Key figures");
  for (const name of ["Sales", "Gross profit", "Customer dues", "Due to depot"]) {
    await expect(kpis.getByRole("link", { name: new RegExp(`^${name}`) })).toBeVisible();
  }
  await expect(region(page, "Quick actions").getByRole("link", { name: "Sell", exact: true })).toBeVisible();
  await expect(region(page, "Quick actions").getByRole("button", { name: "Add expense" })).toBeVisible();
  await expect(region(page, "Top products")).toBeVisible();
  await expect(region(page, "Sales by shop")).toHaveCount(0);
  await noHorizontalScroll(page);
});
