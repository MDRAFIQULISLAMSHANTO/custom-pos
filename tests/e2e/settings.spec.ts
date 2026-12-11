import { expect, test } from "@playwright/test";
import { noHorizontalScroll, signIn } from "./helpers";

// The demo tools only ever open a dialog here: confirming would wipe the data
// every other test relies on. tests/db/p14-demo.test.ts covers what they do.

test("the depot admin sees the demo data card", async ({ page }) => {
  await signIn(page, "depot");
  await page.goto("/settings");
  const card = page.getByRole("region", { name: "Demo data" });
  await expect(card).toBeVisible();
  await expect(card.getByText("Demo mode is on")).toBeVisible();
  for (const name of ["Reset demo data", "Remove demo data", "Go live"]) {
    await expect(card.getByRole("button", { name })).toBeVisible();
  }
  await noHorizontalScroll(page);
});

test("a shop admin does not", async ({ page }) => {
  await signIn(page, "sonapur");
  await page.goto("/settings");
  await expect(page.getByRole("heading", { name: "Settings" })).toBeVisible();
  await expect(page.getByRole("region", { name: "Demo data" })).toHaveCount(0);
});

test("reset asks for a typed confirmation", async ({ page }) => {
  await signIn(page, "depot");
  await page.goto("/settings");
  await page.getByRole("region", { name: "Demo data" }).getByRole("button", { name: "Reset demo data" }).click();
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
  await page.goto("/settings");
  const card = page.getByRole("region", { name: "Your password" });
  const save = card.getByRole("button", { name: "Change password" });
  await card.getByLabel("New password").fill("short");
  await card.getByLabel("Type it again").fill("short");
  await expect(save).toBeDisabled();
  await card.getByLabel("New password").fill("long-enough-1");
  await card.getByLabel("Type it again").fill("long-enough-2");
  await expect(card.getByText("The two passwords do not match.")).toBeVisible();
  await expect(save).toBeDisabled();
  await card.getByLabel("Type it again").fill("long-enough-1");
  await expect(save).toBeEnabled();
});
