import { expect, type Locator, type Page } from "@playwright/test";

export async function loginStaff(page: Page, shopCode: string, username: string, pin: string) {
  await page.goto("/login");
  await page.getByLabel("Shop code").fill(shopCode);
  await page.getByLabel("Username").fill(username);
  await page.locator("#pin").click();
  await page.keyboard.type(pin);
  await page.getByRole("button", { name: "Sign in" }).click();
}

/**
 * Signs staff in and waits until the counter is interactive. Typing into the
 * barcode box before React hydrates loses the keystrokes (the controlled input
 * is reset), and against a remote database that gap is seconds wide.
 */
export async function openCounter(page: Page, shopCode: string, username: string, pin: string) {
  await loginStaff(page, shopCode, username, pin);
  await page.waitForURL(/\/sell$/);
  await page.waitForLoadState("networkidle");
}

export async function loginAdmin(page: Page, email: string, password: string) {
  await page.goto("/login");
  await page.getByRole("tab", { name: "Admin" }).click();
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password").fill(password);
  await page.getByRole("button", { name: "Sign in" }).click();
}

export async function noHorizontalScroll(page: Page) {
  // Measure content against the LAYOUT viewport. Under Playwright's mobile emulation
  // documentElement.clientWidth (360) is narrower than window.innerWidth (383), so
  // comparing scrollWidth to clientWidth reports a phantom 23px on every page long
  // enough to scroll -- it stays even with all fixed elements removed.
  const { overflow, scrollWidth, viewport } = await page.evaluate(() => {
    const viewport = Math.max(window.innerWidth, document.documentElement.clientWidth);
    const scrollWidth = Math.max(document.documentElement.scrollWidth, document.body.scrollWidth);
    return { viewport, scrollWidth, overflow: scrollWidth - viewport };
  });
  expect(overflow, `scrollWidth ${scrollWidth} exceeds viewport ${viewport}`).toBeLessThanOrEqual(1);
}

/** Seeded shop admins all share this password (private.demo_seed, migration 20261211000200_demo_data.sql). */
export const ADMIN_PASSWORD = "Admin@1234";

export const SHOP_ADMIN = {
  depot: "admin@moonstar.test",
  sonapur: "sonapur.admin@moonstar.test",
  feni: "feni.admin@moonstar.test",
  kabirhat: "kabirhat.admin@moonstar.test",
  companiganj: "companiganj.admin@moonstar.test",
} as const;

/** Signs in as one of the seeded admins and waits for the landing page. */
export async function signIn(page: Page, who: keyof typeof SHOP_ADMIN) {
  await loginAdmin(page, SHOP_ADMIN[who], ADMIN_PASSWORD);
  // loginAdmin returns on submit; the server action is still in flight, and
  // navigating before it lands cancels it and loses the session.
  await page.waitForURL(/\/(dashboard|sell)$/);
}

/** Adds a product to an items editor through the picker dialog. */
/**
 * A button clicked before React has attached its handler swallows the click,
 * and Playwright cannot see hydration — all it sees is an enabled button. Under
 * a full suite run the gap is wide enough to lose the click, so retry opening
 * until the dialog's first field is actually there.
 */
export async function openDialog(page: Page, button: string, field: Locator) {
  // A dialog still fading out after the last save leaves its fields on screen,
  // and filling those would type into something about to detach.
  await expect(field).toBeHidden();
  await expect(async () => {
    // Once it is open a second click would only hit the overlay, so click only
    // while it is still shut.
    if (!(await field.isVisible())) {
      await page.getByRole("button", { name: button }).click({ timeout: 2_000 });
    }
    await expect(field).toBeVisible({ timeout: 2_000 });
  }).toPass({ timeout: 20_000 });
}

export async function addItem(page: Page, productName: string, qty?: number) {
  // cmdk renders its input as a combobox whose only name is the placeholder.
  const search = page.getByPlaceholder("Search…");
  await openDialog(page, "Add product", search);
  await search.fill(productName);
  await page.getByRole("option").filter({ hasText: productName }).first().click();
  if (qty !== undefined) {
    await page.getByRole("textbox", { name: "Quantity" }).last().fill(String(qty));
  }
}

/** A value no earlier run has used, so repeated runs never collide. */
export function unique(prefix = ""): string {
  return `${prefix}${Date.now().toString().slice(-9)}`;
}

/**
 * `DataList` renders both layouts and hides one with CSS, so a plain
 * `getByText(...).first()` picks the hidden copy on whichever viewport it is
 * not meant for. Assert against the copy the viewport actually shows.
 */
export function shown(page: Page, text: string | RegExp) {
  return page.getByText(text).filter({ visible: true }).first();
}
