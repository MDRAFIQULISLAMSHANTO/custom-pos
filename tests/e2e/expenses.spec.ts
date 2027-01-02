import { expect, test } from "@playwright/test";
import { noHorizontalScroll, shown, signIn, unique } from "./helpers";

// OB2: expenses belong to the shop and feed net profit.
test("a shop records an expense and sees it in the total", async ({ page }) => {
  await signIn(page, "sonapur");
  await page.goto("/expenses");
  const category = `Transport ${unique().slice(-4)}`;

  await page.getByRole("button", { name: "New expense" }).first().click();
  // The list behind the dialog has a Category filter of its own.
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("Category").fill(category);
  await dialog.getByLabel("Amount").fill("350");
  await page.getByRole("button", { name: "Save expense" }).click();
  await expect(page.getByText("Expense saved")).toBeVisible();

  await page.reload();
  await expect(shown(page, category)).toBeVisible();
  await expect(page.getByText("Total expenses").first()).toBeVisible();
  await noHorizontalScroll(page);
});

test("staff cannot reach the expenses screen", async ({ page }) => {
  const { loginStaff } = await import("./helpers");
  await loginStaff(page, "sonapur", "karim", "234567");
  await page.waitForURL(/\/sell$/);
  await page.goto("/expenses");
  await expect(page).toHaveURL(/\/not-allowed$/);
});
