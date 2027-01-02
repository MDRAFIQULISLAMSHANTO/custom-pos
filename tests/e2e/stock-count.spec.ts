import { expect, test } from "@playwright/test";
import { expectNotReady, noHorizontalScroll, shown, signIn } from "./helpers";

const SONAPUR = "10000000-0000-4000-b000-000000000001";
const SOYBEAN_1L = "8901000000011";

// CL3/MN5: count the shelf, see what is missing against the ledger, then an admin decides.
test("a count is scanned, reviewed and submitted, and the depot asks for a recount", async ({ page }) => {
  test.setTimeout(90_000);
  await signIn(page, "depot");
  await page.goto(`/stock-count?shop=${SONAPUR}`);

  // One count per shop at a time: an earlier run may have left one open, or waiting.
  const open = page.locator('main a[href^="/stock-count/"]').filter({ visible: true });
  await page.waitForLoadState("networkidle");
  await page.getByRole("button", { name: "Count stock" }).first().click();
  const dialog = page.getByRole("dialog");
  await dialog.getByRole("button", { name: "Start counting" }).click();
  const countUrl = /\/stock-count\/[0-9a-f-]{36}/;
  const outcome = await Promise.race([
    page.waitForURL(countUrl, { timeout: 30_000 }).then(() => "opened" as const, () => null),
    page.getByText("A stock count is already in progress for this shop.").waitFor({ timeout: 30_000 }).then(() => "refused" as const, () => null),
  ]);
  expect(outcome).not.toBeNull();
  if (outcome === "refused") {
    // The count in progress is the newest, so it is the first in the list.
    await page.reload();
    await open.first().click();
    await page.waitForURL(countUrl);
  }
  await page.waitForLoadState("networkidle");

  const scan = page.getByRole("combobox", { name: /^Scan or type a product/ });
  if (await scan.isVisible()) {
    await scan.fill(SOYBEAN_1L);
    await expect(page.getByRole("option", { name: /Soybean Oil 1L/ })).toBeVisible();
    await scan.press("Enter");
    const box = page.getByLabel("Counted, Soybean Oil 1L");
    await expect(box).not.toHaveValue("");
    // An empty box is "not counted", which is not the same as none left.
    await box.fill("0");
    await box.press("Tab");
    await expect(shown(page, "Counted, none left")).toBeVisible();
    await box.fill("");
    await box.press("Tab");
    await expect(shown(page, "Counted, none left")).toHaveCount(0);
    await box.fill("1");
    await box.press("Tab");
    await noHorizontalScroll(page);
    await page.getByRole("button", { name: "Review count" }).click();
    await expect(page.getByText("Submit this count")).toBeVisible();
    await page.getByRole("button", { name: "Submit count" }).click();
    await expect(page.getByText("Count submitted")).toBeVisible();
  }

  // Approving needs a reason when the count differs. It is not approved here: that would
  // change seeded stock the other specs sell from. tests/db covers the approval.
  await expectNotReady(page, page.getByRole("button", { name: "Approve and correct stock" }));
  await noHorizontalScroll(page);
  await page.getByRole("button", { name: "Ask for a recount" }).click();
  await dialog.getByLabel("Reason").fill("Count the top shelf too");
  await dialog.getByRole("button", { name: "Ask for a recount" }).click();
  await expect(page.getByText("Recount requested")).toBeVisible();
});

test("a partnership shop can only look at counts", async ({ page }) => {
  await signIn(page, "feni");
  await page.goto("/stock-count");
  await expect(page.getByText("Partnership shops can view counts; the depot runs them.")).toBeVisible();
  await expect(page.getByRole("button", { name: "Count stock" })).toHaveCount(0);
  await noHorizontalScroll(page);
});
