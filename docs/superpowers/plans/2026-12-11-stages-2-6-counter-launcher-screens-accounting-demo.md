# Stages 2–6: Counter, Launcher, Screens, Accounting, Demo Data — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans (owner chose inline execution, no review stops between stages). Steps use checkbox (`- [ ]`) syntax.

**Goal:** Finish the redesign: an Odoo-style counter on tablet, an app launcher, every screen checked against the new palette at 360px and 1280px, a plain-words Accounting app over existing money tables, and a Settings demo-data manager with a much richer demo world.

**Architecture:** Same stack and rules as stage 1. All money and stock writes stay in existing RPCs. Accounting is read-only SQL functions (`security invoker`, so RLS is the access boundary). Demo data lives in one SQL function (`private.demo_seed`) that the seed files and the Settings buttons both call.

**Tech Stack:** Next.js 16, React 19, Supabase (hosted, project `rijqoutninqhnlevtbty`, migrations applied by `scripts`-free node `pg` runner over the session pooler), Tailwind v4, shadcn/ui, next-intl, Vitest (`unit`, `db`), Playwright.

**Spec:** `docs/superpowers/specs/2026-12-11-pos-redesign-design.md`. Stage 1 plan: `docs/superpowers/plans/2026-12-11-stage-1-palette-and-tokens.md`.

## Global Constraints

- CLAUDE.md rules 1–10 hold. Money is integer paisa; all UI text via i18n (`messages/en/*.json`, `npm run messages` after adding a namespace); 360px works, counter one-handed on phone.
- Palette per DESIGN.md §1 (guarded by `src/lib/design-tokens.test.ts`): accent `--primary` `#0B63CE`, solid blue = the one in force, soft blue = selected, never a solid blue pill.
- Never edit an applied migration. New migrations: `supabase/migrations/20261211000100_accounting.sql`, `supabase/migrations/20261211000200_demo_data.sql`. After each: apply to the hosted DB, then regenerate types (`supabase gen types` is unavailable without the CLI: run `npx supabase gen types typescript --db-url "<pooler url>" > src/lib/database.types.ts`).
- New RPC errors go in `ERROR_CODES` (`src/lib/errors.ts`) and `messages/en/errors.json`.
- Existing e2e selectors (labels, button names) on `/sell` must keep working: `sell.spec.ts` is the counter's contract.

## Review Focus

1. **Demo reset run on live data.** Once the owner turns demo mode off ("Go live"), every demo function must refuse forever. Pinned in Task 6.1 (`DEMO_MODE_OFF` test).
2. **Shop admin or staff reaching demo tools.** Only `depot_admin` may call them. Pinned in Task 6.1 (`FORBIDDEN` tests for shop admin and staff).
3. **Accounting leaks another shop's money.** `money_book` must return nothing for a shop the caller cannot read. Pinned in Task 5.1 (RLS test with a real Feni session reading Sonapur).
4. **A "due" sale counted as money in.** A sale put on due is not cash received. Pinned in Task 5.1 (`due` excluded test).
5. **Counter at 360px gains horizontal scroll from the new grid.** Pinned by `noHorizontalScroll` in Task 2.1's e2e test.

## Rulings carried from planning

- **Demo data is the whole demo world, not tagged rows.** The seed uses the client's real shop names, and demo stock, ledgers and sales interleave with anything typed into those shops, so per-row tags cannot be removed without breaking balances. Instead: a global `demo_mode` rule. While it is on, depot admin can Load, Reset (wipe + load) or Remove (wipe) all business data. The depot shop and the depot admin login always survive. "Go live" wipes demo data and turns `demo_mode` off permanently; after that every demo function fails `DEMO_MODE_OFF`. The wipe uses `TRUNCATE` (row triggers that make movements and ledgers immutable do not fire), so CLAUDE.md rule 2 still holds for every real row. **Cost if wrong:** someone presses Reset before going live and loses test entries they meant to keep; mitigated by a typed confirmation.
- **Backdated demo sales.** RPCs stamp today; the seed then moves `sales.business_date/created_at` and `sale_payments.business_date/created_at` back across 30 days. Stock movements and ledger rows keep today's timestamp (immutable). Reports by business date show 30 days of history.
- **Expenses are cash.** `expenses` has no payment method; the accounting book counts every non-voided expense as cash out.
- **No product categories.** The schema has none; the counter grid filters by name or barcode instead of category chips.

---

## Stage 2 — Counter

### Task 2.1: Tablet counter — order panel left, product grid right

**Files:**
- Modify: `src/app/(app)/sell/register.tsx` (layout at md+)
- Modify: `src/app/(app)/sell/quick-picks.tsx` (add `layout: "shelf" | "grid"` prop)
- Modify: `messages/en/sell.json` (any new label)
- Test: `tests/e2e/sell.spec.ts` (new test)

**Interfaces:**
- Produces: `QuickPicks({ products, priceType, inCart, onPick, disabled, layout })`. `"shelf"` is today's phone behavior (below the cart). `"grid"` shows every in-stock product as tiles, 3–4 per row, with its own filter box, filling the right panel height with its own scroll.

- [ ] **Step 1: Write the failing e2e test** in `tests/e2e/sell.spec.ts`:

```ts
test("on a tablet the product grid sits beside the order and a tap adds a line", async ({ page }, info) => {
  test.skip(info.project.name !== "tablet-10in");
  await loginStaff(page, "sonapur", "rahim", "123456");
  const grid = page.getByRole("region", { name: "Products" });
  const order = page.getByRole("region", { name: "Order" });
  await expect(grid).toBeVisible();
  const gBox = (await grid.boundingBox())!; const oBox = (await order.boundingBox())!;
  expect(oBox.x).toBeLessThan(gBox.x);           // order on the left, Odoo-style
  await grid.getByRole("button").filter({ hasText: "৳" }).first().click();
  await expect(order.getByRole("listitem")).toHaveCount(1);
  await noHorizontalScroll(page);
});
```

- [ ] **Step 2: Run it — expect FAIL** (`no region named "Products"`).
Run: `npx playwright test tests/e2e/sell.spec.ts --project tablet-10in -g "product grid"`

- [ ] **Step 3: Implement.** At md+, register becomes `grid-cols-[minmax(0,2fr)_minmax(0,3fr)]`, full viewport height below the app bar. Left: `<section aria-label={t("orderPanel")}>` containing summary (customer, retail/wholesale), cart list, totals, Charge button, Clear. Right: `<section aria-label={t("productsPanel")}>` with the scan bar on top and `QuickPicks layout="grid"`. Phone (<md) keeps today's order: scan bar, summary, cart, shelf, sticky charge bar. Labels "Order" and "Products" go in `sell.json`.

- [ ] **Step 4: Run the whole counter contract** — `npx playwright test tests/e2e/sell.spec.ts` → all PASS in both projects.

- [ ] **Step 5: Commit** — `feat(sell): Odoo-style tablet counter, order left, product grid right`.

### Task 2.2: Payment step fills the screen on tablet

**Files:** Modify `src/app/(app)/sell/payment-sheet.tsx`.

- [ ] **Step 1:** At md+, the payment container becomes a full-height panel (Sheet `side="right"` at `w-full max-w-3xl`, or a full-screen Dialog), with payment methods as large tiles on the left (56px, ChoiceChips style) and the amount entry with total, received and change on the right. Same component, same labels, same `onComplete` contract. Phone unchanged.
- [ ] **Step 2:** `npx playwright test tests/e2e/sell.spec.ts` → all PASS (the "cash ৳1,000 → change" test is the contract).
- [ ] **Step 3: Commit** — `feat(sell): full-height payment step on tablet`.

## Stage 3 — Launcher

### Task 3.1: App launcher

**Files:**
- Create: `src/app/(app)/apps/page.tsx`
- Create: `src/components/app/app-launcher.tsx`
- Modify: `src/lib/nav.ts` (add `apps` NavKey; `groupLabel`), `src/components/app/app-shell.tsx` (phone "More" sheet renders the launcher grid; app bar gets an "Apps" icon button)
- Modify: `messages/en/nav.json`
- Test: `tests/e2e/launcher.spec.ts`

**Interfaces:**
- Produces: `AppLauncher({ items }: { items: NavItem[] })`. Tiles grouped by `NavGroup`, 3 per row on phone, 6 on tablet. Each tile is a 56px rounded square in `--primary-soft` with the icon in `--primary`, plus the label below.

- [ ] **Step 1: Failing e2e** `tests/e2e/launcher.spec.ts`:
  - `"a shop admin's launcher shows the apps of an own-business shop"`: sign in sonapur, go to `/apps`, expect links "Sell", "Purchases", "Suppliers", "Settings" visible, and "Shops" absent. Then `noHorizontalScroll`.
  - `"a partnership admin has no Purchases app"`: feni → "Purchases" absent.
  - `"staff see only counter apps"`: rahim → "Sell", "Sales", "Customers", "Cash" present; "Settings" absent.
- [ ] **Step 2:** Run → FAIL (404).
- [ ] **Step 3:** Implement the page (server component, `requireRole` any signed-in user, `navFor(ctx)` minus `apps`) and the component.
- [ ] **Step 4:** `npx playwright test tests/e2e/launcher.spec.ts` → PASS both projects.
- [ ] **Step 5: Commit** — `feat(nav): app launcher`.

## Stage 4 — Every screen

### Task 4.1: Screen audit and fixes

**Files:**
- Create: `.superpowers/sdd/<plan>/audit.spec.ts` (not committed: workspace tooling)
- Modify: whatever screens the audit flags

- [ ] **Step 1:** The audit visits every `(app)` route reachable from `navFor` for depot admin, sonapur admin, feni admin and rahim, at 360 and 1280. For each it records a screenshot, horizontal overflow, and any role=button name that appears twice and visibly.
- [ ] **Step 2:** Fix each flagged issue in the screen that owns it. The known one: duplicate visible primary actions on phone (`Add customer`, `Add product`, `Add expense`), which break `customers`, `products` and `expenses` e2e with a strict-mode violation. Exactly one primary action must be visible per width. The phone uses the full-width button; the tablet uses the header button.
- [ ] **Step 3:** Run `npx playwright test tests/e2e/customers.spec.ts tests/e2e/products.spec.ts tests/e2e/expenses.spec.ts` → strict-mode failures gone.
- [ ] **Step 4: Commit** — `fix(ui): one visible primary action per screen width`.

## Stage 5 — Accounting

### Task 5.1: Money book SQL

**Files:**
- Create: `supabase/migrations/20261211000100_accounting.sql`
- Test: `tests/db/p11-accounting.test.ts`

**Interfaces:**
- Produces RPCs (both `language sql stable security invoker set search_path = ''`):
  - `public.money_book(p_shop_id uuid, p_from date, p_to date) returns table(happened_at timestamptz, business_date date, journal text, direction text, amount_paisa bigint, kind text, ref text, party text)`. `journal` ∈ `cash|bkash|nagad|rocket|bank`, `direction` ∈ `in|out`, `kind` ∈ `sale|due_collected|depot_payment_received|paid_to_depot|paid_to_supplier|expense`.
  - `public.money_position(p_shop_id uuid) returns table(journal text, money_in bigint, money_out bigint, balance bigint)`: all-time totals per journal; every journal row is present even at 0.
- Sources: `sale_payments` (method ≠ `due`, `card_bank`→`bank`, in), `customer_payments` (in), `shop_payments` (for the depot: in, `depot_payment_received`; for the paying shop: out, `paid_to_depot`), `supplier_payments` (out), `expenses` where `voided_at is null` (out, `cash`).

- [ ] **Step 1: Failing db tests** (helpers per CLAUDE.md, fixtures via `newShop`/`stockShop`, amounts to the paisa):
  - `"a cash sale of ৳500 is ৳500 cash in"`: sell 1 item at ৳500 paid cash → the `money_book` row is `{journal:"cash", direction:"in", amount_paisa:50000, kind:"sale"}`.
  - `"a sale put on due is not money in"`: a due sale adds no row.
  - `"an expense of ৳200 is cash out"`: row `{journal:"cash", direction:"out", amount_paisa:20000, kind:"expense"}`.
  - `"a shop's bKash payment to the depot is out for the shop and in for the depot"`.
  - `"money_position balances in minus out per journal, all five journals listed"`.
  - `"a shop cannot read another shop's book"`: `as("feniAdmin")` reading the sonapur shop id → 0 rows.
- [ ] **Step 2:** `npx vitest run --project db tests/db/p11-accounting.test.ts` → FAIL (function does not exist).
- [ ] **Step 3:** Write the migration, apply it to the hosted DB, regenerate types.
- [ ] **Step 4:** Rerun → PASS.
- [ ] **Step 5: Commit** — `feat(accounting): money book and position functions`.

### Task 5.2: Accounting app

**Files:**
- Create: `src/app/(app)/accounting/page.tsx`, `src/app/(app)/accounting/day-book/page.tsx`
- Create: `messages/en/accounting.json` (then `npm run messages`)
- Modify: `src/lib/nav.ts` (`accounting` key, group `money`, roles `depot_admin, shop_admin`, icon `Landmark`)
- Test: `tests/e2e/accounting.spec.ts`

Plain-word copy (fixed): page title "Accounting". Sections: "Where the money is" (one card per journal: Cash, bKash, Nagad, Rocket, Bank, each with the balance and "in ৳x · out ৳y this month"), "Money in and out this month", "Who owes whom" (links to Ledger for shop↔depot, Customers with due, Suppliers), "Profit" (link to Reports). Day book: title "Day book", subtitle "Everything that moved money, day by day", a date filter (default today), and rows with time, what happened, journal, and amount (`+৳` in success text, `−৳` in danger text, sign always shown).

- [ ] **Step 1: Failing e2e:**
  - `"a shop admin sees where the money is, by journal"`: sonapur → `/accounting` shows the five journal names.
  - `"the day book lists today's cash sale"`: sell as rahim, then sonapur admin's `/accounting/day-book` lists the bill.
  - `"staff have no accounting app"`: rahim → `/accounting` redirects or forbidden.
  - `noHorizontalScroll` on both pages.
- [ ] **Step 2:** Run → FAIL.
- [ ] **Step 3:** Implement (server components reading `rpc("money_position")` and `rpc("money_book")`, `requireRole("depot_admin","shop_admin")`; depot admin gets a shop switcher via the existing `filters.tsx`).
- [ ] **Step 4:** Run → PASS.
- [ ] **Step 5: Commit** — `feat(accounting): plain-words accounting app and day book`.

## Stage 6 — Demo data

### Task 6.1: Demo functions and the richer demo world

**Files:**
- Create: `supabase/migrations/20261211000200_demo_data.sql`
- Modify: `supabase/seed/01_auth.sql`, `02_data.sql`, `03_states.sql` → their bodies move into `private.demo_seed()`. `01_auth.sql` becomes `select private.demo_seed();` and the other two become comments pointing there.
- Modify: `src/lib/errors.ts`, `messages/en/errors.json` (`DEMO_MODE_OFF`)
- Test: `tests/db/p12-demo.test.ts`

**Interfaces:**
- `private.demo_wipe()`: `TRUNCATE` every business table (all public tables except `shops`, `profiles`, `business_rules`; plus `private.doc_counters`, `private.stock_locks`) `restart identity cascade`. Then delete non-depot `business_rules`, `profiles`, `shops`, and their `auth.users`/`auth.identities`. The depot shop and depot admin remain.
- `private.demo_seed()`: everything the three seed files did, plus the richer data: ≥ 60 products (depot catalogue across 6 product families, realistic Bangladeshi FMCG names, units `pcs|kg|ltr|box`), ≥ 25 customers across the 4 shops (some permanent with dues), sales on each of the last 30 days for Sonapur, Feni and Kabirhat (backdated per the ruling), purchases, invoices, returns, damaged marks, expenses, shop payments in all 5 methods, and supplier dues.
- `public.demo_status() returns jsonb` → `{demo_mode: bool, shops: int, products: int, sales: int}` (depot admin only).
- `public.demo_load()`, `public.demo_reset()`, `public.demo_remove()`, `public.go_live()`: `security definer`, `private.require_role('depot_admin')` (or the existing equivalent), `private.rule('demo_mode') = 'true'` else `private.fail('DEMO_MODE_OFF')`, then `private.audit(...)`. `demo_load` refuses with `DEMO_NOT_EMPTY` if any non-depot shop exists. `go_live` = wipe + set `demo_mode` to `false`.
- `public.svc_set_demo_mode(p_on boolean)`: service role only, for tests.

- [ ] **Step 1: Failing db tests:**
  - `"shop admin and staff cannot reset demo data"`: `fails(as("sonapurAdmin").rpc("demo_reset"), "FORBIDDEN")`, and the same for staff.
  - `"demo reset rebuilds a rich demo world"`: depot admin `demo_reset` → products ≥ 60, customers ≥ 25, distinct `sales.business_date` over the last 30 days ≥ 25, seeded logins still sign in (`as("rahim")` works).
  - `"demo remove leaves only the depot and its admin"`: shops = 1 (type depot), profiles = 1; then `demo_load` restores.
  - `"after go-live every demo tool refuses"`: `go_live` → `demo_reset` fails `DEMO_MODE_OFF`; cleanup with `svc_set_demo_mode(true)` + `demo_load` in `afterAll`.
- [ ] **Step 2:** Run → FAIL.
- [ ] **Step 3:** Write the migration and apply it. Run `select public.demo_reset()` as depot admin to rebuild the hosted demo world. Regenerate types.
- [ ] **Step 4:** Rerun → PASS. Then `npx vitest run --project db` (whole db suite, since the reset rebuilt the seed).
- [ ] **Step 5: Commit** — `feat(demo): demo data load, reset, remove and go-live`.

### Task 6.2: Settings "Demo data" card

**Files:**
- Create: `src/app/(app)/settings/demo-data.tsx`
- Modify: `src/app/(app)/settings/page.tsx` (render it for `depot_admin` only), `messages/en/settings.json`
- Test: `tests/e2e/settings.spec.ts`

Copy (fixed): title "Demo data". A status line, either "Demo mode is on: the system holds sample shops, products and sales." or "Live: demo tools are off." Buttons: "Load demo data" (only when empty), "Reset demo data", "Remove demo data", and "Go live". Each opens an AlertDialog whose confirm button is enabled only after typing `RESET`, `REMOVE` or `GO LIVE`. "Go live" explains: "This removes all demo data and turns the demo tools off for good."

- [ ] **Step 1: Failing e2e:** `"the depot admin sees the demo data card"`, `"a shop admin does not"`, and `"reset asks for a typed confirmation"`. The last one checks only that the button is disabled until `RESET` is typed; it does not confirm.
- [ ] **Step 2:** Run → FAIL. **Step 3:** Implement via `useRpc()`. **Step 4:** Run → PASS.
- [ ] **Step 5: Commit** — `feat(settings): demo data manager`.

## Final

- [ ] `npm run typecheck; npm run lint; npm run test; npx vitest run --project db; npx playwright test`. Ledger the results, with the pre-existing hosted-DB timeouts listed separately against the baseline run.
- [ ] Update `TESTING.md` (hosted setup, demo tools) and BUILD_PLAN §6 if it tracks phases.
- [ ] Push the branch and tell the owner it is ready for the Vercel deploy. The env vars needed are `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` and `SUPABASE_SECRET_KEY`.

## Stage 7: Admin dashboard (added by the user mid-run)

Request: "a dynamic, smart, advanced, connected dashboard for admin, like an Odoo ERP dashboard. Can perform actions from there easily. Make the graphs, KPIs and all things standard."

Design (ruled inline; the user asked for the whole system without review stops):
- **Dynamic:** one filter strip drives everything below it — period (presets incl. new "Last 30 days", the default) and, for the depot, shop. URL params `from`, `to`, `shop`, so a view is linkable.
- **KPI row:** six linked tiles, each with change against the previous period of equal length. Depot: sales to shops, collected from shops, shop counter sales, counter gross profit, due from shops (now, with the over-60-days part), depot stock value. Shop admin: sales, bills, gross profit, customer dues, due to depot, expenses.
- **Charts (dataviz method; `--chart-1…5` replaced with the validated reference categorical slots 1–5):** sales by day (one series, one axis, hover tooltip, table for screen readers; months past 62 days); sales by shop and top products as ranked bars (one hue, value labels, each row a link); payment methods as `SplitBar` (legend carries amounts, so the contrast WARN has its relief).
- **Connected:** every tile, bar and row opens the screen behind it (report tab, shop, stock card, invoice).
- **Actions:** a quick-actions row of large buttons (new invoice, new purchase, add product, shops/payments, day book; shop admin: sell, receive invoice, expense, customer), plus the existing needs-attention panel whose items are links.
- **Data:** reuse `depot_overview`, `report_sales`, `report_shop_ranking`, `report_product_movement`, `shop_dues_ageing`. One DB change: `report_payments(p_shop_id => null)` means every shop the caller can read (RLS bounds it). Test: `tests/db/p15-dashboard.test.ts`. E2E: `tests/e2e/dashboard.spec.ts`.
