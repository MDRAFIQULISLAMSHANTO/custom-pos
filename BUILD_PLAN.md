# Moon Star's Traders POS: build plan

Source of scope: the approved user stories (43 stories, 11 journeys) and the client's handwritten notes of 2 Dec 2026. Story IDs (DP1, SL4…) match the approval document. If an approval comes back as "Change needed", update the story here before building it.

Read `CLAUDE.md` first. Visual design lives in `DESIGN.md`.

---

## 1. Context

### Business flow

```
Company ──purchase──▶ DEPOT (Moon Star's Traders)
                        │  invoice (sale)          ▲ payments: Cash / bKash / Nagad / Rocket / Bank
                        ▼                          │ returns (good → restock, bad → damaged)
          ┌─────────────┴─────────────┐
   OWN BUSINESS shops          PARTNERSHIP shops
   (Sonapur, Kabirhat)         (Feni, Companiganj)
   own purchases, expenses     view-only stock, shared P&L
   subscription + expiry
          │                           │
          └──── POS sale ─────────────┘
                 ▼
     Customers: permanent (due allowed) / flying (walk-in)
```

### Roles

| Role | Scope | Can | Cannot |
| --- | --- | --- | --- |
| `depot_admin` | All shops | Products and prices, company purchases, invoices to shops, payments, returns, damaged goods, open shops, set expiry, all reports (own-business visibility per D11) | — |
| `shop_admin` (own business) | Own shop | Own products and purchases, edit own records, expenses, staff, customers, sell, reports | Change depot product prices (D5); write after expiry |
| `shop_admin` (partnership) | Own shop | Sell, staff, customers, expenses, view stock and purchases, see shared P&L | Add or change purchases or stock |
| `staff` | One shop | Sell, add customers, take customer due payments, close own cash | Products, purchases, accounts, other shops |

Staff log in with **shop code + username + 6-digit PIN**. Implement this as a Supabase Auth user with a synthetic email (`<username>@<shopcode>.pos.local`) and the PIN as the password. Admins use a real email and password.

---

## 2. Open decisions → `business_rules` defaults

The client hasn't answered these yet. Store each one in `business_rules` (global, with optional per-shop override) and read it at runtime. **Never hard-code these.**

| Key | Decision | Default until answered |
| --- | --- | --- |
| `partnership_profit_share_pct` | D1: depot's share of partnership profit | `null`: PT2 shows "share not set" until set per shop |
| `partnership_billing_mode` | D2: partnership owes depot on arrival or after sale | **Answered 2026-12-19: `on_arrival`** (migration `20261219000300`); a shop can still be set apart under Shops → Rules |
| `subscription_plans` | D3: monthly/yearly price | both plans enabled, price `null` (entered by hand at renewal) |
| `expiry_grace_days` | D4: read-only days after expiry | `3` |
| `own_business_prices_own_products` | D5: own business sets prices of products it adds | `true`; depot product prices are always locked for shops |
| `default_reorder_level` | D6: stock alert level | `100` (per-product override allowed) |
| `due_permanent_only` | D7: only permanent customers buy on due | `true`, plus `due_limit_paisa` per customer |
| `incentive_mode` | D8: what an incentive is | `free_item` (sale line at ৳0, cost tracked) |
| `customer_returns_enabled` / `staff_discount_enabled` | D9 | `true` (admin approval) / `false` |
| `offline_mode` | D10: sell while internet is down | `false` (Phase 11 is optional) |
| `depot_visibility_own_business` | D11: what the depot sees of own-business shops | `depot_products_only` |
| `cash_shift_required` | Staff count the opening cash and start a shift before the first sale | `false` (per-shop override) |
| `cash_drawers` | How many cash drawers a shop has; one seller per drawer | `1` (per-shop override) |
| `expenses_from_drawer` | A cash expense can be paid from the open drawer and lowers the cash the shift should hold (client, 1 Jan 2027). Needs `cash_shift_required` | `false` (per-shop override) |
| `opening_signoff_required` | A new shop signs off its opening figures before it can sell | `true`; applies to shops added from now on |

### 2.1 Rules answered by the client (5 Dec 2026)

| # | Rule |
| --- | --- |
| R1 | **Due follows what is received.** A depot invoice adds due to the shop ledger only when the shop confirms receipt, and only for the received quantity (on-arrival shops). A shortage never creates due, so the depot and shop ledgers always agree. Resolving a shortage moves stock back to depot saleable or writes it off at the depot's cost. |
| R2 | **The depot bears damaged returns.** A shop return credits the shop in full for every returned piece, good or damaged, at the unit price of the invoice it came from (latest received invoice price for that product; current wholesale price if none). |
| R3 | **Billing mode is saved on every invoice** (`depot_invoices.billing_mode`), so a later change to D2 never rewrites history. |
| R4 | **Partnership stock arrives only by accepting depot invoices.** Partnership shops never add products or stock themselves. No automatic settlement: every payment from a shop is entered by hand with its method (Cash / bKash / Nagad / Rocket / Bank) and amount. |
| R5 | **Retail ↔ wholesale switch at the counter needs an admin PIN.** Each shop admin and depot admin sets a 6-digit approval PIN; the switch is logged with the staff member and the approving admin. |
| R6 | **Due limit:** `due_limit_paisa = null` means no limit; `0` means no due allowed. |
| R7 | **Partnership profit share** lives only in `business_rules` (`partnership_profit_share_pct`, per-shop override). There is no `shops.profit_share_pct` column. |
| R8 | **Money display:** `formatBDT()` shows paisa only when there are any (`৳1,00,000`, `৳99.50`), as in the Figma file. |
| R9 | **Hardware:** standard Android tablet (Chrome) + standard 80mm thermal printer, USB keyboard-wedge barcode scanner. |

Still open (defaults used): D1–D11 above; cash close is per staff member (each staff member closes their own takings).

---

## 3. Architecture

### 3.1 Data model (Postgres)

All money is `bigint` paisa. All quantities are `integer` pieces. Every table has `id uuid`, `created_at timestamptz`, `created_by uuid`.

**Tenancy and people**
- `shops`: `type` (`depot` | `own_business` | `partnership`), `name`, `code`, `address`, `phone`, `expires_at` (own business only), `is_active`
- `profiles`: `user_id`, `shop_id`, `role`, `display_name`, `username`, `is_active`, `approval_pin_hash` (admins, R5)
- `staff_sessions`: `user_id`, `shop_id`, `login_at`, `last_seen_at`, `logout_at` (closed on logout, revoke or idle timeout)
- `subscription_renewals`: `shop_id`, `plan` (`monthly` | `yearly`), `amount_paisa`, `from`, `to`, `renewed_by`
- `business_rules`: `key`, `shop_id` (null = global), `value jsonb`
- `audit_log`: `actor`, `shop_id`, `action`, `entity`, `entity_id`, `before jsonb`, `after jsonb`

**Products**
- `products`: `owner_shop_id` (depot id for depot products, own shop id for own-business products), `name`, `barcode` (unique per owner), `unit`, `purchase_price_paisa`, `wholesale_price_paisa`, `retail_price_paisa`, `reorder_level` (null → rule default), `is_active`
- `product_price_history`: price changes with `effective_from` (sales snapshot prices anyway)

**Stock: the single source of truth**
- `stock_movements`: `shop_id`, `product_id`, `bucket` (`saleable` | `returned` | `damaged`), `qty` (signed), `unit_cost_paisa`, `type`, `ref_table`, `ref_id`
- View `stock_balances` (`security_invoker = true`): sum of `qty` by shop, product and bucket. Add a materialized or cached version only if it's measured as slow.

Movement types:

| Type | Effect |
| --- | --- |
| `opening_stock` | + saleable at a shop (data import, go-live) |
| `company_purchase` | + saleable at depot |
| `own_purchase` | + saleable at own-business shop |
| `invoice_out` | − saleable at depot, when invoice is created |
| `invoice_receive` | + saleable at shop, when receipt is confirmed (received qty) |
| `shortage_resolve` | + saleable back at depot, or write-off, when depot resolves a reported shortage |
| `shop_return_out` | − saleable at shop |
| `shop_return_in` | + returned at depot |
| `return_inspect` | returned → saleable (restock) or returned → damaged |
| `mark_damaged` | saleable → damaged (any shop) |
| `company_return` | − damaged at depot |
| `sale` | − saleable at shop |
| `incentive` | − saleable at shop (sale line at ৳0) |
| `customer_return` | + returned at shop, then `return_inspect` |
| `count_adjustment` | ± saleable, only after admin approves a stock count |

**Depot ↔ shop documents**
- `purchases` + `purchase_items` (company purchases and own-business purchases; `supplier_name`, `supplier_invoice_no`)
- `depot_invoices` + `depot_invoice_items` (`unit_price_paisa` = wholesale snapshot), `status` (`sent` | `received` | `received_with_shortage`), `billing_mode` (R3)
- `invoice_shortages`: `invoice_item_id`, `qty`, `note`, `resolution`
- `shop_returns` + `shop_return_items` (`condition`: `good` | `damaged`)
- `company_returns` + `company_return_items`
- `shop_ledger_entries`: `shop_id`, `type` (`invoice` | `return` | `payment` | `adjustment`), `amount_paisa` (+ owed, − paid), `ref_id`. Balance due = sum.
- `shop_payments`: `shop_id`, `method` (`cash` | `bkash` | `nagad` | `rocket` | `bank`), `amount_paisa`, `reference`, `received_at`

**Counter**
- `customers`: `shop_id`, `name`, `phone` (unique per shop), `address`, `due_limit_paisa`
- `sales` + `sale_items`: `price_type` (`retail` | `wholesale`), `customer_id` (null = flying), `staff_id`, `bill_no` (per shop, sequential), item snapshots of `unit_price_paisa` and `unit_cost_paisa`, `is_incentive`
- `sale_payments`: `method` (`cash` | `bkash` | `nagad` | `rocket` | `card_bank` | `due`), `amount_paisa`, `cash_received_paisa`, `change_paisa`
- `customer_ledger_entries`: due added on sale, payments, returns
- `customer_returns` + items (when D9 allows)
- `expenses`: `shop_id`, `category`, `amount_paisa`, `spent_on`, `note`

**Controls**
- `cash_closes`: `shop_id`, `staff_id`, `business_date`, `counted_cash_paisa`, `expected_cash_paisa` (computed by the server at submit, never sent by the client), `submitted_at`
- `statement_checks`: `shop_id`, `business_date`, `method`, `statement_total_paisa`, `app_total_paisa`
- `stock_counts` + `stock_count_items`: `counted_qty`, `expected_qty`, approval status

### 3.2 Cost of goods

Each inbound movement stores `unit_cost_paisa`:
- Depot: company purchase price
- Shop: the invoice's wholesale price, or its own purchase price

At sale time, compute the **weighted average cost** for that shop and product, and save it on `sale_items.unit_cost_paisa`. All profit reports use the saved snapshots, never current prices.

### 3.3 Permissions

| Action | depot_admin | shop_admin (own) | shop_admin (partner) | staff |
| --- | --- | --- | --- | --- |
| Depot products, prices | ✔ | — | — | — |
| Own products, own purchases | — | ✔ | ✘ | ✘ |
| Company purchase, invoice, returns in, damaged, company return | ✔ | — | — | — |
| Confirm invoice receipt, send return to depot | — | ✔ | ✔ | ✘ |
| Record shop payment (depot side) | ✔ | — | — | — |
| Sell, customers, take customer payment | — | ✔ | ✔ | ✔ |
| Customer return approval, expenses | — | ✔ | ✔ | ✘ |
| Staff accounts | — | ✔ | ✔ | ✘ |
| Cash close (own) | — | ✔ | ✔ | ✔ |
| Stock count, approve adjustment | ✔ (any shop) | ✔ | view only | ✘ |
| Open shops, renew expiry | ✔ | — | — | — |
| Read reports | all (D11) | own shop | own shop + shared P&L | own sales today |

### 3.4 Server rules

- Every write RPC first calls `assert_can_write(shop_id)`. It fails if the shop is expired past grace (read-only during grace), inactive, or the user is revoked.
- Every RPC that removes saleable stock locks the balance rows (`SELECT … FOR UPDATE` on a per-shop-product lock row) and fails with `INSUFFICIENT_STOCK: available=<n>` if the quantity isn't there.
- Error codes are stable strings (`INSUFFICIENT_STOCK`, `SHOP_EXPIRED`, `DUE_LIMIT_EXCEEDED`, `NOT_PERMITTED`, `FLYING_CUSTOMER_NO_DUE`, `SUPPLIER_REQUIRED`, `BILL_NO_REQUIRED`, `INVOICE_CANCELLED`). The UI maps them to i18n messages.

### 3.5 Hardware and printing

- **Barcode scanners** are USB keyboard-wedge devices. The selling screen keeps a focused scan input; Enter submits a code. Phone camera scanning is a fallback.
- **Receipts:** 80mm thermal. Make a print route with `@page { size: 80mm auto }`. **First task of Phase 5:** test printing from the target Android tablet to the target printer. If browser printing fails, evaluate an Android ESC/POS print-service app, and stop to ask before building around it.
- **Barcode labels:** a print page for a chosen label size, using a barcode library (e.g. bwip-js or JsBarcode; ask before adding).
- **Reports:** A4 print stylesheet plus "Save as PDF" through the browser.

---

## 4. Phases

Each phase lists its stories, what to build, the acceptance examples (write these as tests first), and when it's done. Numbers are in taka; store them as paisa.

### Phase 0: Foundation

**Build**
- Next.js + TypeScript strict, Tailwind, component library per DESIGN.md, ESLint, Prettier
- Supabase local dev, migrations folder, generated types, seed script
- Vitest + Playwright, GitHub Actions running typecheck, lint, unit and e2e
- `lib/money.ts`: paisa ↔ taka, `formatBDT()` with lakh grouping (Intl `en-IN` grouping, `৳` prefix)
- `lib/dates.ts`: Asia/Dhaka business-day boundaries
- i18n scaffold (`en` complete, `bn` file present)
- App shell per DESIGN.md: navigation by role, 360px-first layout
- Fill in the Commands section of CLAUDE.md

**Acceptance**
- `formatBDT(10000000)` → `৳1,00,000.00`. `taka("12.50")` → `1250` paisa. Floats are rejected.
- 23:30 Dhaka time on 3 Dec counts as business date 3 Dec. 00:30 Dhaka time on 4 Dec counts as 4 Dec.
- CI is green on an empty app.

### Phase 1: Shops, users, roles, RLS
Stories: **AC1, ST1, ST4, AC5** (baseline)

**Build**
- Tables: `shops`, `profiles`, `staff_sessions`, `business_rules` (with §2 defaults), `audit_log`
- Admin login (email) and staff login (shop code + username + PIN)
- Depot admin can create shops (type chosen at creation, cannot be changed later)
- Shop admin can create and revoke staff. Revoking signs the user out everywhere and closes their session row.
- Idle lock after N minutes (setting); PIN to unlock
- RLS policies for every table, plus a test helper that runs queries as each role
- Seed: depot, Sonapur (own business), Feni (partnership), one admin and two staff each

**Acceptance**
- Feni staff querying Sonapur's rows gets 0 rows, for every table.
- A revoked staff member's next request fails, and their `staff_sessions.logout_at` is set.
- Staff cannot create users (RLS test plus UI test).

### Phase 2: Products and depot stock
Stories: **DP1, DP2, DP3**, plus the stock ledger foundation for **MN3**

**Build**
- `products`, `product_price_history`, `stock_movements`, `stock_balances` view, `purchases` + items
- RPC `create_purchase` (company purchase at depot)
- Product list and form; barcode label print page
- Reorder alert: products where depot saleable stock ≤ reorder level, shown on the depot dashboard
- Stock screen with the three buckets (saleable / returned / damaged)
- CSV import for products and opening stock (`opening_stock` movement), with a dry-run preview

**Acceptance**
- Product P at 0; purchase 150 at ৳100 → depot saleable 150. The movement stores cost ৳100.
- Reorder level 100: stock 101 → no alert; after removing 2 → 99 → alert.
- Duplicate barcode for the same owner → rejected.
- Shop users cannot create depot products (RLS).

### Phase 3: Depot sells to shops, returns, damaged
Stories: **SD1, SD2, SD3, SD4, DP4**

**Build**
- RPCs: `create_depot_invoice`, `confirm_invoice_receipt` (with per-item received qty), `resolve_shortage`, `create_shop_return`, `inspect_return`, `mark_damaged`, `create_company_return`
- `shop_ledger_entries`: an invoice adds due **only when** the invoice's billing mode is `on_arrival`, at receipt, for the received quantity (R1, R3). Own business is always `on_arrival`; partnership reads D2.
- Printable invoice (A4)
- Shop sees incoming invoices with a "Confirm received" flow

**Acceptance**
- Invoice 30 × P at wholesale ৳120 → depot −30. Sonapur confirms all 30 → Sonapur +30, due +৳3,600.
- Invoice 200 when depot has 99 → `INSUFFICIENT_STOCK: available=99`, nothing written.
- Sonapur confirms 28 of 30 → shop +28, due +৳3,360, shortage of 2 recorded, depot alerted. Depot resolves it: 2 back to depot saleable.
- Return 5 (3 good, 2 damaged) → shop −5, depot returned +5. Inspect → saleable +3, damaged +2. Due −৳600 (R2: full credit, damaged included).
- Mark 4 damaged then return them to the company → damaged −4 at depot.
- Two invoices sent at the same moment for the last 10 units → exactly one succeeds (concurrency test).

### Phase 4: Shop payments and ledger
Stories: **PY1, PY2, PY3**

**Build**
- RPC `record_shop_payment` (Cash / bKash / Nagad / Rocket / Bank + reference)
- Ledger screen per shop: running balance, date filter, print. The shop sees the same ledger read-only.
- Payment receipt print

**Acceptance**
- Due ৳3,000; bKash payment ৳2,000, reference `TX123` → due ৳1,000; the ledger shows three lines with running balances.
- The shop's ledger view matches the depot's view to the paisa.

### Phase 5: Selling at the counter ← core of the pilot
Stories: **SL1, SL2, SL3, SL4, SL5**, **CU1** (tagging only)

**Build**
- **First:** the printing check from §3.5. Report the result before building anything else.
- Selling screen: scan input always focused, cart, quantity edit, retail/wholesale switch (needs admin PIN, logged with staff and approver; R5), customer picker (search by phone) or flying
- Payment sheet: one or more of Cash (received → change), bKash, Nagad, Rocket, Card/Bank, Due (the Due rules come in Phase 6; until then Due is disabled)
- RPC `create_sale`: checks stock per line, snapshots price and average cost, writes movements, sale, payments and audit in one transaction. Bill numbers are sequential per shop.
- 80mm receipt print route
- Works on a 360px phone and a 10" tablet

**Acceptance**
- 2 × ৳400 retail = ৳800; cash received ৳1,000 → change ৳200 on screen and on the receipt.
- Scanning the same barcode twice → quantity 2, not two lines.
- Selling an item with 0 stock → blocked with `INSUFFICIENT_STOCK`; the cart keeps its other lines.
- Staff cannot edit a unit price (the UI has no control, and the RPC ignores any price the client sends).
- Wholesale switch: needs a valid admin PIN; the bill uses wholesale prices, and the sale records who switched and who approved.
- Split payment: ৳500 cash + ৳300 bKash on an ৳800 bill → accepted. Payments totalling ৳700 → rejected.

### Phase 6: Customers, dues, incentives, customer returns
Stories: **CU2, CU3, CU4, SL6**, Due in **SL4**

**Build**
- Customer list and profile with due ledger; RPC `record_customer_payment`
- Due payment method enabled under the D7 rules and `due_limit_paisa` (R6)
- Incentive line: pick a free item at ৳0, stock reduced, cost tracked; incentive report
- Top customers report
- Customer returns (if `customer_returns_enabled`): admin approval, `customer_return` movement, refund or due reduction

**Acceptance**
- Flying customer with Due → `FLYING_CUSTOMER_NO_DUE`.
- Limit ৳5,000, current due ৳4,500, new due ৳800 → `DUE_LIMIT_EXCEEDED`.
- Due ৳800 then a cash payment of ৳500 → due ৳300; the statement prints.
- Incentive: 1 free gift item → stock −1, sale line ৳0, incentive report shows quantity 1 and its cost.

### Phase 7: Staff tracking and cash close
Stories: **ST2, ST3, CL1, CL2**

**Build**
- Login/logout log and hours per day and month
- Sales per staff per day, split by payment method
- Cash close: staff enter counted cash **without seeing the expected amount**. The server computes expected cash (cash sales − change + cash due collected − cash refunds). Locked once submitted.
- Statement check: admin enters the bKash / Nagad / Rocket / bank totals for the day; the app shows the difference per method

**Acceptance**
- Expected ৳12,300, counted ৳12,000 → admin sees −৳300; staff never see the expected figure (API test: the field is absent from staff responses).
- A second cash close for the same staff and day → rejected.
- bKash app total ৳4,000 vs statement ৳3,800 → −৳200 flagged.

### Phase 8: Own-business and partnership rules
Stories: **OB1, OB2, OB3, PT1, PT2**

**Build**
- Own business: own products (`owner_shop_id` = shop), own purchases (`own_purchase`), edit own records with full audit; cannot edit depot product prices
- Expenses for both shop types; net profit = gross profit − expenses
- Partnership: stock and purchase screens are read-only; every write RPC rejects partnership shops where the plan says so
- Shared P&L for a partnership, the same report for depot and partner: sales, COGS, expenses, profit, and each side's share at `partnership_profit_share_pct`. If the share isn't set → "Share not set" banner, no split shown.
- **Do not build automatic partnership settlement.** It waits for D1. Since D2 = on arrival, a partnership shop's received goods are on its depot ledger like any shop's; payments go through the Phase 4 ledger by hand (R4).

**Acceptance**
- Partnership admin calls `create_purchase` → `NOT_PERMITTED`.
- Own business adds its own product → visible only in that shop; the depot sees it only if D11 = `everything`.
- Partnership month: sales ৳50,000, COGS ৳40,000, expenses ৳2,000 → profit ৳8,000. At a 40% depot share → depot ৳3,200, partner ৳4,800. The depot and partner screens are identical.

### ── PILOT GATE ──

Phases 0–8 are enough to run the 2-week pilot (one own-business shop, one partnership shop). Before the pilot:
- Import products and count opening stock at the depot and both pilot shops (`opening_stock`)
- Deploy to Vercel + Supabase on paid plans; turn on database backups
- Train one admin and the staff at each pilot shop
- Subscriptions (Phase 9) are not needed for the pilot: pilot shops get a far-off `expires_at`

### Phase 9: Subscriptions and expiry
Stories: **AC2, AC3, AC4**

**Build**
- Depot screen to renew a shop (monthly or yearly, amount, from–to); renewal history
- `assert_can_write` enforces expiry: read-only during `expiry_grace_days`, locked after
- Notice 7 days before expiry on the depot and shop dashboards
- The expired lock screen shows the expiry date and the depot's contact

**Acceptance**
- Expired yesterday with grace 3 → reports work, `create_sale` → `SHOP_EXPIRED`.
- 4 days after expiry → only the lock screen; data is untouched (row counts unchanged).
- Yearly renewal on an account that expires on 10 Jan 2027 → new expiry 10 Jan 2028.

### Phase 10: Reports, monitoring, stock counts
Stories: **MN1, MN2, MN3, MN4, MN5, CL3**

**Build**
- Depot: all shops' purchases, sales and stock (filter by shop and period, D11 respected); depot's own purchases, sales to shops, stock, dues and profit
- Stock, returned and damaged balances per product, for the depot and each shop
- Fast and slow products across shops; shops ranked by purchases and sales
- Shop reports: purchase, sales, stock and expenses, daily / monthly / yearly, with A4 print
- Stock count: scan items on the shelf → count; missing-stock report (received − returned − sold − counted) with the staff on duty in that period; admin approves → `count_adjustment`

**Acceptance**
- Received 100, returned 5, sold 80, counted 12 → missing 3, valued at average cost.
- A monthly report for November uses Dhaka month boundaries (a sale at 00:30 Dhaka time on 1 Dec is in December).
- A report total equals the sum of its source rows (a property test on random data).

### Phase 11 (optional): Offline selling
Only if D10 = sell offline. Estimate: about 1 week.

**Build**
- PWA. Cache the product list and the stock snapshot. Queue sales in IndexedDB with client-made UUIDs. Sync the queue in order when back online; the server re-checks stock.
- Conflict rule: if stock ran out while offline, the sale is kept and flagged for admin review (it's the only exception to the 0-stock rule, and it needs the client's OK).

**Acceptance**
- Sell 3 bills offline → reconnect → 3 sales on the server once each (idempotent on UUID).

### Promo campaigns (client request, 19 Dec 2026)
The depot admin runs a campaign for chosen shops or all shops; an own-business shop admin runs one for their own shop. A partnership shop gets campaigns from the depot only.

**Build** (`20261219000400_promo_campaigns.sql`, `/promotions`, Sell → Payment → Add promo code)
- `promo_campaigns` (one globally unique code, upper case, 3–20 letters or numbers), `promo_campaign_shops`, `promo_campaign_categories`; RLS: admins of the owner side, and shop admins for depot campaigns that run at their shop. Staff use a code only through `check_promo`.
- Discount: a percent (optional cap) or a fixed amount, off the whole bill or off the items of chosen categories; never off a free gift; retail bills only. Limits: start/end dates (Dhaka), a minimum bill (counted on what the campaign applies to), a total number of uses, once per saved customer (walk-ins are not counted).
- `create_sale` / `checkout` take `p_promo_code`, lock the campaign (so a use limit is never overshot) and spread the discount over the discounted lines by value to the paisa (floor, then the leftover paisa to the largest remainders). `sale_items.line_total_paisa` is after the discount, so every report that adds line totals shows what the shop took; `sales.discount_paisa` and `promo_code` keep the record.
- Returns give back the line's share after the discount (`customer_return_items.refund_paisa`; the last units take what is left). A return does not give a use back.
- P&L: sales before discounts, then Promo discounts, then returns; net sales unchanged.

**Acceptance** (`tests/db/p18-promo-campaigns.test.ts`, `tests/e2e/promotions.spec.ts`)
- 10% at most ৳20 on 2 × ৳150 → ৳20 off, bill ৳280; ৳10 off ৳150 + ৳100 + ৳35 → 526 + 351 + 123 paisa.
- Minimum bill, categories, retail only, not started / ended / paused, used up, once per customer, who may run a campaign and who reads it, returns 1 then 2 of 3 × ৳150 at ৳20 off → ৳143.33 + ৳286.67.

### Backlog: client request of 20 Dec 2026 (on hold, not started)
The client sent five feature groups. On hold by the owner's call; nothing below is built yet.

| Group | Already built | Still missing |
| --- | --- | --- |
| Loyalty | Saved customers, store credit, gift vouchers, promo codes | Lifetime member with a barcode ID card (scan at Sell), member % off, monthly purchase reward |
| Installments | Buy on due, due collection, dues ageing | Everything (skipped for now) |
| Category & receipts | Categories, category stock/sales report with print | A receipt that changes with the product type |
| Staff | Name, username, PIN, login/logout log, hours, sales per staff, cash close | Profile details (phone, address, NID, joining date); attendance punches (arrive, lunch out, lunch back, leave); monthly working days; per-staff activity report |
| Agents | — | Everything |

Answers already given (use these when the work starts):
- Agents are tagged on a bill at the counter by the cashier; an agent gets a login that shows only their own sales and commission.
- Commission is by monthly sales slabs set per agent (e.g. up to ৳50,000 = 2%, above = 3%).
- Members get all three: an automatic % off retail bills, monthly cashback to store credit when a spend target is met, and a gift voucher when a target is met.
- SMS to customers: skipped for now (needs a paid SMS gateway account).
- Installments: skipped for now. If revived, the chosen pricing was down payment + markup % per plan (3/6/12 months).

Defaults proposed, not yet confirmed: staff punch their own attendance and an admin can correct with a reason; the receipt "by product type" is a note per category printed on the receipt.

Conflicts in the older story set (owner + 10 outlets, consignment) that came with it: C4 (a 0-stock sale goes through and is flagged) conflicts with rule 10 (blocked), and D7 (no discounts) predates promo codes. The current rules stand until the client says otherwise.

---

## 5. Order of risk

The things most likely to go wrong, in order:
1. **Stock and money correctness** (Phases 2–5): concurrency tests, totals to the paisa, no float maths
2. **RLS leaks** between shops (Phase 1, then re-tested every phase)
3. **Receipt printing on Android** (Phase 5, first task)
4. **Partnership money rules** (D1 unanswered; D2 answered: on arrival): keep the profit split as a report until the client decides D1

---

## 6. Progress

Tick each line when its phase is done (tests green, committed).

- [ ] Phase 0: Foundation
- [ ] Phase 1: Shops, users, roles, RLS (AC1, ST1, ST4, AC5)
- [ ] Phase 2: Products and depot stock (DP1–DP3)
- [ ] Phase 3: Invoices, returns, damaged (SD1–SD4, DP4)
- [ ] Phase 4: Shop payments and ledger (PY1–PY3)
- [ ] Phase 5: Selling (SL1–SL5, CU1)
- [ ] Phase 6: Customers, dues, incentives, returns (CU2–CU4, SL6)
- [ ] Phase 7: Staff tracking, cash close (ST2, ST3, CL1, CL2)
- [ ] Phase 8: Own business and partnership (OB1–OB3, PT1, PT2)
- [ ] Pilot gate
- [ ] Phase 9: Subscriptions (AC2–AC4)
- [ ] Phase 10: Reports and stock counts (MN1–MN5, CL3)
- [ ] Phase 11: Offline (only if D10)
- [x] Promo campaigns (client request, 19 Dec 2026)
- [x] QA report of Dec 2026: cancel an invoice, pay with a purchase, accept part of a return, leave products off a count, expenses from the drawer, profit and loss over all shops

Decisions answered (update §2 when each comes back): D1 ☐ D2 ☑ D3 ☐ D4 ☐ D5 ☐ D6 ☐ D7 ☐ D8 ☐ D9 ☐ D10 ☐ D11 ☐

---

## 7. Session kickoff prompt

Paste this at the start of each Claude Code session, changing the phase number:

```
Read CLAUDE.md, BUILD_PLAN.md and DESIGN.md.
We are building Phase N of BUILD_PLAN.md.
In plan mode:
1. Restate the phase's stories and acceptance examples.
2. List the migrations, RPCs, routes, components and tests you will create.
3. Flag anything unclear or in conflict with CLAUDE.md rules.
Wait for my approval. Then write the acceptance tests first, make them pass,
run typecheck, lint, unit and e2e tests, tick the phase in §6, and commit.
```
