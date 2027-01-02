import { expect, test } from "@playwright/test";
import { expectNotReady, noHorizontalScroll, shown, signIn } from "./helpers";

// The demo tools only ever open a dialog here: confirming would wipe the data
// every other test relies on. tests/db/p14-demo.test.ts covers what they do.

test("the depot admin sees which copy this is, and the demo tools", async ({ page }) => {
  await signIn(page, "depot");
  await page.goto("/settings?tab=practice");
  await expect(shown(page, "Practice copy")).toBeVisible();
  for (const name of ["Reset demo data", "Remove demo data"]) {
    await expect(page.getByRole("button", { name })).toBeVisible();
  }
  await noHorizontalScroll(page);
});

test("a shop admin does not", async ({ page }) => {
  await signIn(page, "sonapur");
  await page.goto("/settings");
  await expect(page.getByRole("heading", { name: "Settings" })).toBeVisible();
  await page.goto("/settings?tab=practice");
  await expect(page.getByRole("button", { name: "Reset demo data" })).toHaveCount(0);
});

test("reset asks for a typed confirmation", async ({ page }) => {
  await signIn(page, "depot");
  await page.goto("/settings?tab=practice", { waitUntil: "networkidle" });
  await page.getByRole("button", { name: "Reset demo data" }).click();
  const dialog = page.getByRole("alertdialog");
  const confirm = dialog.getByRole("button", { name: "Reset demo data" });
  await expect(confirm).toBeDisabled();
  await dialog.getByRole("textbox").fill("reset");
  await expect(confirm).toBeDisabled();
  await dialog.getByRole("textbox").fill("RESET");
  await expect(confirm).toBeEnabled();
  await dialog.getByRole("button", { name: "Cancel" }).click();
  await expect(dialog).toHaveCount(0);
});

test("a new password must be 8 characters and typed twice the same", async ({ page }) => {
  await signIn(page, "sonapur");
  await page.goto("/settings", { waitUntil: "networkidle" });
  await page.getByRole("button", { name: "Change password" }).click();
  const card = page.getByRole("dialog");
  await card.getByLabel(/current password/i).fill("not-sent-anywhere");
  const save = card.getByRole("button", { name: "Change password" });
  await card.getByLabel("New password").fill("short");
  await card.getByLabel("Type it again").fill("short");
  await expectNotReady(page, save);
  await card.getByLabel("New password").fill("long-enough-1");
  await card.getByLabel("Type it again").fill("long-enough-2");
  await expect(card.getByText("The two passwords do not match.")).toBeVisible();
  await expectNotReady(page, save);
  // The good pair is typed but not saved: every other test signs in with the old one.
  await card.getByLabel("Type it again").fill("long-enough-1");
  await expect(card.getByText("The two passwords do not match.")).toHaveCount(0);
});
