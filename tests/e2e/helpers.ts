import fs from "node:fs";
import path from "node:path";
import { expect, type BrowserContext, type Locator, type Page } from "@playwright/test";

// --- Session reuse -----------------------------------------------------------
// A hosted Supabase project allows about 30 sign-ins per 5 minutes from one
// address, and the suite signs in well over a hundred times. signIn and
// openCounter therefore reuse each seeded user's browser session. A saved
// session is dropped once it has been idle 20 minutes (the app closes a
// session silent for 30) or is 50 minutes old (tokens last an hour), and a
// reused one that lands on /login falls back to the form. loginAdmin and
// loginStaff always use the form, because that is what auth tests exercise,
// and a fresh sign-in replaces the user's earlier session, so they forget it.

type Saved = { cookies: Awaited<ReturnType<BrowserContext["cookies"]>>; created: number; used: number };
const AUTH_DIR = path.join("node_modules", ".cache", "moonstar-e2e-auth");
const file = (id: string) => path.join(AUTH_DIR, `${id.replace(/[^a-z0-9]+/gi, "_")}.json`);

function forget(id: string) {
  fs.rmSync(file(id), { force: true });
}

async function reuse(page: Page, id: string): Promise<boolean> {
  let saved: Saved;
  try { saved = JSON.parse(fs.readFileSync(file(id), "utf8")) as Saved; } catch { return false; }
  const now = Date.now();
  if (now - saved.used > 20 * 60_000 || now - saved.created > 50 * 60_000) { forget(id); return false; }
  await page.context().addCookies(saved.cookies);
  await page.goto("/");
  // A dropped connection shows "Try again", and that is what a person presses.
  const offline = page.getByRole("heading", { name: "Can't reach the server" });
  const landed = /\/(dashboard|sell|login|locked)(\?|$)/;
  for (let attempt = 0; attempt < 3 && !landed.test(page.url()); attempt++) {
    await Promise.race([page.waitForURL(landed), offline.waitFor()]);
    if (await offline.isVisible()) await page.getByRole("button", { name: "Try again" }).click();
  }
  await page.waitForURL(landed);
  if (!/\/(dashboard|sell)$/.test(new URL(page.url()).pathname)) {
    await page.context().clearCookies();
    forget(id);
    return false;
  }
  fs.writeFileSync(file(id), JSON.stringify({ ...saved, used: now }));
  return true;
}

async function remember(page: Page, id: string) {
  fs.mkdirSync(AUTH_DIR, { recursive: true });
  const now = Date.now();
  fs.writeFileSync(file(id), JSON.stringify({ cookies: await page.context().cookies(), created: now, used: now } satisfies Saved));
}

async function staffForm(page: Page, shopCode: string, username: string, pin: string) {
  await page.goto("/login?as=staff");
  await page.getByLabel("Shop code").fill(shopCode);
  await page.getByLabel("Username").fill(username);
  await page.locator("#pin").click();
  await page.keyboard.type(pin);
  await page.getByRole("button", { name: "Sign in" }).click();
}

export async function loginStaff(page: Page, shopCode: string, username: string, pin: string) {
  forget(`staff:${shopCode}:${username}`);
  await staffForm(page, shopCode, username, pin);
}

/**
 * Signs staff in and waits until the counter is interactive. Typing into the
 * barcode box before React hydrates loses the keystrokes (the controlled input
 * is reset), and against a remote database that gap is seconds wide.
 */
export async function openCounter(page: Page, shopCode: string, username: string, pin: string) {
  const id = `staff:${shopCode}:${username}`;
  if (!(await reuse(page, id))) {
    await staffForm(page, shopCode, username, pin);
    await page.waitForURL(/\/sell$/);
    await remember(page, id);
  }
  await page.waitForURL(/\/sell$/);
  await page.waitForLoadState("networkidle");
}

export async function loginAdmin(page: Page, email: string, password: string) {
  forget(`admin:${email}`);
  await adminForm(page, email, password);
}

async function adminForm(page: Page, email: string, password: string) {
  // The form opens on the tab used last, so ask for this one.
  await page.goto("/login?as=admin");
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password").fill(password);
  await page.getByRole("button", { name: "Sign in" }).click();
}

export async function noHorizontalScroll(page: Page) {
  // Look for boxes that run past the right edge of the width the page was laid
  // out for, rather than comparing scrollWidth with the window. Under mobile
  // emulation Chrome zooms out to fit content that overflows, so
  // window.innerWidth grows with the overflow and hides it (Reports' tab strip
  // once pushed a 360px phone page to 722px and passed); and on long pages
  // innerWidth reads 23px wider than the layout viewport anyway. A box inside
  // something that scrolls or clips sideways is that container's business
  // (the container is checked on its own): that is how a tab strip scrolls.
  // Fixed boxes never make the page scroll, so they are left out.
  const width = page.viewportSize()!.width;
  const offenders = await page.evaluate((vw) => {
    const escapes = (el: Element) => {
      const r = el.getBoundingClientRect();
      if (r.width === 0 || r.right <= vw + 1) return false;
      for (let p: Element | null = el; p && p !== document.body; p = p.parentElement) {
        const style = getComputedStyle(p);
        if (style.position === "fixed") return false;
        if (p !== el && style.overflowX !== "visible") return false;
      }
      return true;
    };
    const all = [...document.body.querySelectorAll("*")].filter(escapes);
    // Report the outermost ones only.
    return all
      .filter((el) => !all.includes(el.parentElement as Element))
      .slice(0, 5)
      .map((el) => `<${el.tagName.toLowerCase()} class="${String(el.getAttribute("class") ?? "").slice(0, 80)}"> right=${Math.round(el.getBoundingClientRect().right)}`);
  }, width);
  expect(offenders, `content wider than the ${width}px viewport`).toEqual([]);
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
  const id = `admin:${SHOP_ADMIN[who]}`;
  if (!(await reuse(page, id))) {
    await adminForm(page, SHOP_ADMIN[who], ADMIN_PASSWORD);
    // The form returns on submit; the server action is still in flight, and
    // navigating before it lands cancels it and loses the session.
    await page.waitForURL(/\/(dashboard|sell)$/);
    await remember(page, id);
  }
  // The landing page streams in; tests that look at it need it whole.
  await page.waitForLoadState("networkidle");
}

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
      // An empty list offers the same button a second time.
      await page.getByRole("button", { name: button }).first().click({ timeout: 2_000 });
    }
    await expect(field).toBeVisible({ timeout: 2_000 });
  }).toPass({ timeout: 20_000 });
}

/** Adds a product to an items editor by typing its name. */
export async function addItem(page: Page, productName: string, qty?: number) {
  // Typing before React has attached is lost, so type again until the match is listed.
  const search = page.getByRole("combobox", { name: /^Add (a )?product/ });
  const option = page.getByRole("option").filter({ hasText: productName }).first();
  await expect(async () => {
    await search.fill("");
    await search.fill(productName);
    await expect(option).toBeVisible({ timeout: 4_000 });
  }).toPass({ timeout: 20_000 });
  await option.click();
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

/** Presses a save button on a form that is not ready: it says so and saves nothing. */
export async function expectNotReady(page: Page, button: Locator) {
  await button.click();
  await expect(page.locator("[data-attempted]").first()).toBeAttached();
}
