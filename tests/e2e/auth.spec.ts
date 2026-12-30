import { expect, test } from "@playwright/test";
import { ADMIN_PASSWORD, loginAdmin, loginStaff, noHorizontalScroll, SHOP_ADMIN } from "./helpers";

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
  // Only the PIN has to be typed again.
  await expect(page.getByLabel("Shop code")).toHaveValue("sonapur");
  await expect(page.getByLabel("Username")).toHaveValue("karim");
  await expect(page.locator("#pin")).toHaveValue("");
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

// Signing in on a second device closes the first one's session; the first
// device is then signed out on its next heartbeat. That sign-out must end
// only its own session: a global sign-out ended the new device's too, so
// signing in on a second phone logged out both.
test("signing in on a second device leaves that device signed in", async ({ browser }, info) => {
  test.setTimeout(120_000);
  const options = { baseURL: info.project.use.baseURL, viewport: info.project.use.viewport };
  const first = await browser.newContext(options);
  const second = await browser.newContext(options);
  try {
    const a = await first.newPage();
    const b = await second.newPage();
    await loginAdmin(a, SHOP_ADMIN.feni, ADMIN_PASSWORD);
    await a.waitForURL(/\/dashboard$/);
    await loginAdmin(b, SHOP_ADMIN.feni, ADMIN_PASSWORD);
    await b.waitForURL(/\/dashboard$/);

    // The first device's heartbeat finds its session replaced.
    await a.reload();
    await a.waitForURL(/\/login\?reason=revoked/);

    // The second device carries on.
    await b.reload();
    await expect(b).toHaveURL(/\/dashboard$/);
    await expect(b.getByRole("heading", { name: /Good (morning|afternoon|evening), / })).toBeVisible();
  } finally {
    await first.close();
    await second.close();
  }
});

test("a locked screen opens only with the PIN: not by refresh, /login or a new tab", async ({ page, context }) => {
  await loginStaff(page, "sonapur", "karim", "234567");
  await page.waitForURL(/\/sell$/);
  await page.evaluate(() => window.dispatchEvent(new Event("pos:lock")));
  const lock = (p: typeof page) => p.getByRole("dialog", { name: "Locked" });
  await expect(lock(page)).toBeVisible();
  await page.reload();
  await expect(lock(page)).toBeVisible();
  await page.goto("/login");
  await page.goto("/sell");
  await expect(lock(page)).toBeVisible();
  const other = await context.newPage();
  await other.goto("/sell");
  await expect(lock(other)).toBeVisible();

  await page.keyboard.type("234567");
  await expect(lock(page)).toBeHidden();
  await expect(lock(other)).toBeHidden();

  // Someone else signing in after a lock starts unlocked.
  await page.evaluate(() => window.dispatchEvent(new Event("pos:lock")));
  await page.getByRole("button", { name: "Sign out / switch user" }).click();
  await page.waitForURL(/\/login/);
  await loginStaff(page, "sonapur", "rahim", "123456");
  await page.waitForURL(/\/sell$/);
  await expect(page.getByLabel("Barcode")).toBeVisible();
  await expect(lock(page)).toBeHidden();

  // The tab left open by the person before follows the new sign-in and its lock.
  await page.evaluate(() => window.dispatchEvent(new Event("pos:lock")));
  await expect(lock(page).getByText("Rahim")).toBeVisible();
  await expect(lock(other).getByText("Rahim")).toBeVisible();
});
