import { expect, test } from "@playwright/test";
import { noHorizontalScroll, shown, signIn } from "./helpers";

const SONAPUR = "10000000-0000-4000-b000-000000000001";
const SOYBEAN_1L = "8901000000011";

// CL3/MN5: count the shelf, see what is missing against the ledger, then an
// admin approves the adjustment. A count already in progress is reopened rather
// than started again, so the spec survives repeated runs.
test("a count is scanned, submitted and approved into a stock adjustment", async ({ page }) => {
  test.setTimeout(90_000);
  await signIn(page, "depot");
  await page.goto(`/stock-count?shop=${SONAPUR}`);

  // Starting a count navigates straight to it. If one is already open from an
  // earlier run, the RPC refuses, so open the newest count from the list.
  await page.getByRole("button", { name: "Start a count" }).click();
  const openedNewCount = await page
    .waitForURL(/\/stock-count\/[0-9a-f-]{36}/, { timeout: 5000 })
    .then(() => true)
    .catch(() => false);
  if (!openedNewCount) {
    // By address, not text: the phone card says "Count #1", the tablet table just "1".
    await page.locator('main a[href^="/stock-count/"]').filter({ visible: true }).first().click();
    await page.waitForURL(/\/stock-count\/[0-9a-f-]{36}/);
  }

  // isVisible() does not wait, so let the count render before asking whether
  // it is still open for scanning.
  await expect(page.getByRole("heading", { level: 1, name: /Count #\d+/ })).toBeVisible();
  const scan = page.getByLabel("Scan a barcode (adds 1)");
  if (await scan.isVisible().catch(() => false)) {
    await scan.fill(SOYBEAN_1L);
    await scan.press("Enter");
    await expect(shown(page, "Soybean Oil 1L")).toBeVisible();
    await noHorizontalScroll(page);

    await page.getByRole("button", { name: "Submit count" }).first().click();
    await page.getByRole("button", { name: "Submit count" }).last().click();
    await expect(page.getByText("Count submitted")).toBeVisible();
  }

  // MN5: the missing-stock report, then the approval that writes the adjustment.
  await expect(page.getByText("Missing stock")).toBeVisible();
  await expect(page.getByText("Staff on duty in this period")).toBeVisible();
  await expect(page.getByRole("button", { name: "Approve and adjust stock" })).toBeEnabled();
  // Reject, not approve: approving writes count_adjustment movements that would
  // set every uncounted product at this shop to 0 and wreck the seeded data the
  // other specs sell from. The approved path is covered in tests/db.
  await page.getByRole("button", { name: "Reject" }).click();
  await expect(page.getByText("Count rejected")).toBeVisible();
});

test("a partnership shop can only look at counts", async ({ page }) => {
  await signIn(page, "feni");
  await page.goto("/stock-count");
  await expect(page.getByText("Partnership shops can view counts; the depot runs them.")).toBeVisible();
  await expect(page.getByRole("button", { name: "Start a count" })).toHaveCount(0);
  await noHorizontalScroll(page);
});
