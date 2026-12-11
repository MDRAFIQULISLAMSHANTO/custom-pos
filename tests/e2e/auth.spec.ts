import { expect, test } from "@playwright/test";
import { loginAdmin, loginStaff, noHorizontalScroll } from "./helpers";

test("staff signs in with shop code + username + PIN and lands on the selling screen", async ({ page }) => {
  await loginStaff(page, "sonapur", "karim", "234567");
  await expect(page).toHaveURL(/\/sell$/);
  await expect(page.getByLabel("Barcode")).toBeVisible();
  await noHorizontalScroll(page);
});

test("wrong PIN is refused", async ({ page }) => {
  await loginStaff(page, "sonapur", "karim", "000000");
  await expect(page.getByRole("alert")).toBeVisible();
  await expect(page).toHaveURL(/\/login/);
});

test("staff cannot open admin screens (no Staff page, redirected)", async ({ page }) => {
  await loginStaff(page, "sonapur", "karim", "234567");
  // Wait for the sign-in to land. Navigating straight away cancels the in-flight
  // server action and the next request arrives with no session.
  await page.waitForURL(/\/sell$/);
  await page.goto("/staff");
  await expect(page).toHaveURL(/\/sell$/);
  await page.goto("/products");
  await expect(page).toHaveURL(/\/sell$/);
});

test("depot admin signs in to the dashboard", async ({ page }) => {
  await loginAdmin(page, "admin@moonstar.test", "Admin@1234");
  await expect(page).toHaveURL(/\/dashboard$/);
  await expect(page.getByRole("heading", { name: /Good (morning|afternoon|evening), / })).toBeVisible();
  await noHorizontalScroll(page);
});
