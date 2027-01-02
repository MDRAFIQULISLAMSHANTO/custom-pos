import { expect, test } from "@playwright/test";
import { noHorizontalScroll, shown, signIn, unique } from "./helpers";

const KABIRHAT = "10000000-0000-4000-b000-000000000003";

// G1/G13: the depot's collection list -- who owes what, by age, with a number to ring.
test("the dues ageing report buckets every shop's balance and offers a tap-to-call number", async ({ page }) => {
  await signIn(page, "depot");
  await page.goto("/reports?tab=dues");
  await expect(page.getByText("What each shop owes, by how long it has been owed.")).toBeVisible();

  // The five buckets are the report: the ageing is always as of today, so there
  // is deliberately no period filter on this tab.
  for (const bucket of ["Outstanding", "Not yet due", "1–30 days", "31–60 days", "Over 90 days"]) {
    await expect(shown(page, bucket)).toBeVisible();
  }
  await expect(page.getByRole("button", { name: "This month" })).toHaveCount(0);

  // G13: collection happens on the phone, so every owing shop is one tap away.
  const call = page.getByRole("link", { name: /^Call / }).first();
  await expect(call).toBeVisible();
  await expect(call).toHaveAttribute("href", /^tel:\d/);
  await noHorizontalScroll(page);
});

// G6: the paper khata carries over, aged from the date it is really as of.
test("an opening balance carries over from the paper khata and ages from its own date", async ({ page }) => {
  await signIn(page, "depot");
  await page.goto(`/shops/${KABIRHAT}?tab=ledger`);

  await page.getByRole("button", { name: "Opening balance" }).click();
  await expect(page.getByText("The balance from the paper khata")).toBeVisible();
  const note = unique("Khata ");
  await page.getByLabel("Amount").fill("1200");
  await page.getByLabel("As of").fill("2026-09-01");
  await page.getByLabel("Note").fill(note);
  await page.getByRole("button", { name: "Save" }).click();
  await expect(page.getByText("Opening balance saved")).toBeVisible();

  // It lands in the ledger as a charge, and shows up overdue in the open-charges
  // list because it is dated well before today.
  await page.goto(`/shops/${KABIRHAT}?tab=ledger`);
  await expect(shown(page, "Oldest dues first")).toBeVisible();
  await expect(shown(page, note)).toBeVisible();
  await expect(shown(page, /\d+ days overdue/)).toBeVisible();
  await noHorizontalScroll(page);
});

// G2: a payment can be aimed at named charges rather than swallowing the oldest.
test("a payment can be applied to the invoices the shop names", async ({ page }) => {
  await signIn(page, "depot");
  await page.goto(`/shops/${KABIRHAT}?tab=ledger`);

  // This test raises its own charge, dated before anything else on the books,
  // so it does not depend on what earlier runs left outstanding.
  const note = unique("Aimed ");
  await page.getByRole("button", { name: "Opening balance" }).click();
  await page.getByLabel("Amount").fill("1000");
  await page.getByLabel("As of").fill("2026-01-05");
  await page.getByLabel("Note").fill(note);
  await page.getByRole("button", { name: "Save" }).click();
  await expect(page.getByText("Opening balance saved")).toBeVisible();

  await page.getByRole("button", { name: "Record payment" }).click();
  await page.getByLabel("Amount").fill("300");
  // "Oldest dues first" is the default; picking invoices reveals the open charges.
  await page.getByRole("radio", { name: "Pick invoices" }).click();
  // Tick this test's own charge by name. Another viewport's run may well have an
  // older one outstanding, which is exactly what picking invoices overrides.
  const charge = page.locator("li").filter({ hasText: note }).getByRole("checkbox");
  await expect(charge).toBeVisible();
  await charge.check();
  await page.getByRole("dialog").getByRole("button", { name: "Record payment" }).click();
  await expect(page.getByText(/Payment saved\. Due now ৳/)).toBeVisible();

  // ৳300 of its ৳1,000 is cleared, and the rest still stands against that charge.
  await page.goto(`/shops/${KABIRHAT}?tab=ledger`);
  const row = page.locator("li, tr").filter({ hasText: note }).filter({ visible: true }).first();
  await expect(row).toContainText("Partly paid");
  await expect(row).toContainText("৳700");
});
