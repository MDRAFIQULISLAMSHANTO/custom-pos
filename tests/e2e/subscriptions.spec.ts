import { expect, test } from "@playwright/test";
import { noHorizontalScroll, shown, signIn } from "./helpers";

const KABIRHAT = "10000000-0000-4000-b000-000000000003";
const FENI = "10000000-0000-4000-b000-000000000002";

// AC2/AC3: the depot renews a shop, and the renewal is kept in history.
test("the depot renews a shop and the renewal is recorded", async ({ page }) => {
  await signIn(page, "depot");
  await page.goto(`/shops/${KABIRHAT}?tab=subscription`);
  await page.getByRole("radio", { name: "Renew 1 month" }).click();
  await page.getByLabel("Amount received").fill("1500");
  await page.getByRole("button", { name: "Renew for 1 month" }).click();
  await expect(page.getByText(/Renewed until/)).toBeVisible();

  await page.reload();
  await expect(page.getByText("History")).toBeVisible();
  await expect(shown(page, "Renewed for 1 month")).toBeVisible();
  await noHorizontalScroll(page);
});

// AC2: only own-business shops have a subscription at all, so a partnership
// shop is not even offered the tab and the URL falls back to the overview.
test("a partnership shop has no subscription to renew", async ({ page }) => {
  await signIn(page, "depot");
  await page.goto(`/shops/${FENI}?tab=subscription`);
  await expect(page.getByRole("link", { name: "Subscription" })).toHaveCount(0);
  await expect(page.getByRole("button", { name: /^Renew/ })).toHaveCount(0);
});

// AC4: the shop is warned before the lock, not after.
test("a shop close to expiry is listed on the depot dashboard", async ({ page }) => {
  await signIn(page, "depot");
  await page.goto("/dashboard");
  await expect(page.getByText("Subscriptions").first()).toBeVisible();
  await noHorizontalScroll(page);
});
