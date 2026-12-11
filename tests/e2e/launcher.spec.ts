import { expect, test, type Page } from "@playwright/test";
import { noHorizontalScroll, openCounter, signIn } from "./helpers";

const apps = (page: Page) => page.getByRole("main").getByRole("navigation", { name: "Apps" });

test("a shop admin's launcher shows the apps of an own-business shop", async ({ page }) => {
  await signIn(page, "sonapur");
  await page.goto("/apps");
  for (const name of ["Sell", "Purchases", "Suppliers", "Settings"]) {
    await expect(apps(page).getByRole("link", { name, exact: true })).toBeVisible();
  }
  await expect(apps(page).getByRole("link", { name: "Shops", exact: true })).toHaveCount(0);
  await noHorizontalScroll(page);
});

test("a partnership admin has no Purchases app", async ({ page }) => {
  await signIn(page, "feni");
  await page.goto("/apps");
  await expect(apps(page).getByRole("link", { name: "Stock", exact: true })).toBeVisible();
  await expect(apps(page).getByRole("link", { name: "Purchases", exact: true })).toHaveCount(0);
});

test("staff see only counter apps", async ({ page }) => {
  await openCounter(page, "sonapur", "rahim", "123456");
  await page.goto("/apps");
  for (const name of ["Sell", "Sales", "Customers", "Cash"]) {
    await expect(apps(page).getByRole("link", { name, exact: true })).toBeVisible();
  }
  await expect(apps(page).getByRole("link", { name: "Settings", exact: true })).toHaveCount(0);
});

test("a launcher tile opens its app", async ({ page }) => {
  await signIn(page, "sonapur");
  await page.goto("/apps");
  await apps(page).getByRole("link", { name: "Stock", exact: true }).click();
  await expect(page).toHaveURL(/\/stock$/);
});
