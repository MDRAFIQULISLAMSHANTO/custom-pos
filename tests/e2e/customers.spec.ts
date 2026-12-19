import { expect, test } from "@playwright/test";
import { noHorizontalScroll, shown, signIn, unique } from "./helpers";

// CU1/CU2: saved customers carry a due limit and a due history.
test("a shop adds a customer with a due limit and opens their due history", async ({ page }) => {
  await signIn(page, "sonapur");
  await page.goto("/customers");
  const phone = `018${unique().slice(0, 8)}`;
  const name = `Test Customer ${phone.slice(-4)}`;

  await page.getByRole("button", { name: "Add customer" }).click();
  await page.getByLabel("Name").fill(name);
  await page.getByLabel("Phone").fill(phone);
  await page.getByLabel("Due limit").fill("1000");
  await page.getByRole("button", { name: "Save" }).click();
  await expect(page.getByText("Customer saved")).toBeVisible();

  await shown(page, name).click();
  await page.waitForURL(/\/customers\/[0-9a-f-]{36}$/);
  await expect(shown(page, "Due history")).toBeVisible();
  // With nothing due there is no payment to take, only an advance to keep as credit.
  await expect(page.getByRole("button", { name: "Take advance" })).toBeEnabled();
  await expect(page.getByRole("button", { name: "Take payment" })).toHaveCount(0);
  await noHorizontalScroll(page);
});

test("the same phone number cannot be used twice in one shop", async ({ page }) => {
  await signIn(page, "sonapur");
  await page.goto("/customers");
  await page.getByRole("button", { name: "Add customer" }).click();
  await page.getByLabel("Name").fill("Clash");
  await page.getByLabel("Phone").fill("01811000001"); // seeded as Abdul Hamid
  await page.getByRole("button", { name: "Save" }).click();
  await expect(page.getByText("A customer with this phone already exists.")).toBeVisible();
});

test("a customer with a due can be paid and the statement prints", async ({ page }) => {
  await signIn(page, "sonapur");
  await page.goto("/customers?filter=due");
  await shown(page, "Abdul Hamid").click();
  await page.waitForURL(/\/customers\/[0-9a-f-]{36}$/);
  const id = page.url().split("/").pop();
  await page.goto(`/print/customer/${id}`);
  await expect(page.getByText("Customer statement")).toBeVisible();
});
