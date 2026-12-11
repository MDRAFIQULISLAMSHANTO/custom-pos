# Gap analysis: stories, app, and Hishab

Written 6 Dec 2026. Two questions answered separately:

1. **Is every story in `BUILD_PLAN.md` actually reflected in the app?** (§1)
2. **What does hishab.com.bd do that we don't?** (§2)

Evidence is a test name, a migration, or a route — not an opinion.

---

## 1. Story validation

### 1.1 What is built

Counts as first written (6 Dec 2026), and after the work in §3.

| Layer | As audited | Now |
| --- | --- | --- |
| Migrations | 8 | 10 |
| Tables | 36 public + 2 private | 41 public + 2 private |
| Public RPCs | 66 | 78 |
| App routes | 34 screens + 5 print routes | 36 screens + 5 print routes |
| Tests | 19 unit, 45 db, 14 e2e | 19 unit, 64 db, 92 e2e |

**Every RPC except two test-only helpers (`svc_shop_scoped_tables`,
`svc_tables_without_rls`) is called from a screen.** There is no backend
capability stranded without UI. Phases 0–10 are implemented, so §6 of
BUILD_PLAN is out of date: it shows every phase unticked.

### 1.2 Acceptance examples: 38 of 40 covered by a test

Each BUILD_PLAN acceptance example has a db or e2e test, named after the
example almost verbatim. Spot-checked all 40. Two are **implemented but
untested**:

| Phase | Acceptance example | State |
| --- | --- | --- |
| 7 | "A second cash close for the same staff and day → rejected" | Guard exists (`cash_closes` unique `(shop_id, staff_id, business_date)` → `ALREADY_CLOSED`), no test |
| 7 | "bKash app total ৳4,000 vs statement ৳3,800 → −৳200 flagged" | `statement_checks` + `statement_report` exist, no test |

Also unverified: `expiry_grace_days` and `default_reorder_level` are read from
`business_rules` at runtime but no test changes the rule and asserts the
behaviour follows. The rule plumbing is tested; the *defaults being
configurable* is not.

### 1.3 The two real gaps — both now closed

Both were closed on 6 Dec 2026 (§3). What follows is the audit as written, kept
because it is the evidence the work was scoped from.

**(a) Bangla is 5% done.** *(Now 1,127 of 1,127 keys in both locales, enforced by `src/lib/messages.test.ts`.)* This is the largest single gap between the stories
and the app.

| Locale | Keys | Namespaces |
| --- | --- | --- |
| `en` | 833 | 24 |
| `bn` | 42 | 3 (`auth`, `common`, `nav`) |

21 of 24 namespaces have no Bangla file at all: `sell`, `products`,
`invoices`, `reports`, `cash`, `customers`, `ledger`, `stock`, `stockCount`,
`returns`, `purchases`, `sales`, `shops`, `settings`, `users`, `expenses`,
`damaged`, `dashboard`, `errors`, `print`, `status`. The deep-merge fallback
means a Bangla user sees English on every screen except login and navigation.
Counter staff are the people least likely to read English.

**(b) The app side of the stories is barely e2e-tested.** *(Now 92 tests across
15 spec files, one per journey, on both viewports.)* 14 e2e tests cover
two files: `auth.spec.ts` and `sell.spec.ts`. There is no e2e test for
invoices, receipts, returns, the ledger, cash close, reports, stock count,
customers, expenses, staff management or subscriptions. The *rules* are well
tested at the database; the *screens* are not. A screen can be wired to the
wrong RPC argument and every db test still passes.

---

## 2. Hishab comparison

Hishab (Taenite Ltd) is a Bangladeshi SaaS POS at ৳499–1,999/month. It is a
multi-tenant product for shops, Facebook sellers and traders; we are a single
business's depot plus four shops. Much of its surface is therefore irrelevant
to us, and some is a direct miss.

### 2.1 Already equal or ahead

Keyboard-wedge scanning, split payments across Cash/bKash/Nagad/Rocket/bank
with reference, 80mm receipts and A4 invoices from the browser, per-shop
sequential bill numbers, returns inspected item by item with only sellable
stock restocked, cash register close with over/short, role-based access per
shop, permanent audit history, CSV product import with dry run, barcode label
printing, reorder alerts, stock buckets, weighted-average cost, Bangla/English
switch, lakh grouping, Dhaka business dates.

Ahead of Hishab: depot→shop invoice flow with per-item receipt confirmation,
shortage reporting and resolution; partnership shared P&L; a retail↔wholesale
switch gated on an admin PIN; subscription expiry with a grace period;
server-computed expected cash that staff never see.

### 2.2 Real gaps worth closing

Ordered by value to a depot that sells on credit by the carton.

Each row's rationale is as written on 6 Dec 2026, before any of it was built;
the status column says what has since changed (§3).

| # | Gap | Why it matters here | Size | Status |
| --- | --- | --- | --- | --- |
| G1 | **Dues ageing** — not yet due / 1–30 / 31–60 / 61–90 / 90+ | We show a running balance only. No invoice due date, no payment terms, so "who do I chase" is unanswerable. The single most-used screen for a wholesaler. | M | Done |
| G2 | **Payment allocation to invoices** | `record_shop_payment` adds a ledger line. It never says which invoices it cleared. Hishab applies oldest-first or ticked. Without it, "৳15,000 left on INV-342" can't be shown. | M | Done |
| G3 | **Suppliers as entities** | `purchases.supplier_name` is free text. No supplier ledger, no supplier dues, no "bills due this week", no duplicate-bill guard. The depot buys on credit; this half of the books is missing. | L | Done |
| G4 | **Carton ↔ piece** | A trader buys 100 cartons of 24 and sells pieces. We have `unit` as a label only, no pack size, so purchase and sale quantities can't be in different units. | M | Open |
| G5 | **Landed cost** | Van fare and C&F go into product cost at Hishab. Our `unit_cost_paisa` is the bill price only, so margins are overstated by transport. | M | Open |
| G6 | **Opening balances** | No way to carry over an existing paper khata for shops or customers at go-live. The pilot gate needs this. | S | Done |
| G7 | **Where your money is** | We record payment *methods* but hold no account balances. Cash in hand per shop, bKash, Nagad, Rocket, bank — each with a balance and statement. | M | Done — Accounting: balance per journal (cash, bKash, Nagad, Rocket, bank) and the day book |
| G8 | **CSV / Excel export** | Reports print to A4 and PDF. Nothing downloads as data. | S | Open |
| G9 | **Reorder by selling pace** | Our alert is a fixed level per product. Hishab uses 30-day pace × lead time + safety stock, and says how much to order. | S | Open |
| G10 | **Dead stock report** | Money tied up in what hasn't sold. We have fast/slow products but not value-at-rest. | S | Open |
| G11 | **Batch and expiry** | Relevant for the FMCG we carry (milk powder, saline, formula). Earliest-expiry-first, block expired, write-off. Touches the stock ledger, so it is a schema change to a finished phase. | L | Open |
| G12 | **Needs-attention feed** | One ranked list on the dashboard: overdue dues, expiring batches, unconfirmed invoices, open shortages. We scatter these across screens. | S | Done — "Needs attention" on both dashboards, most urgent first |
| G13 | **Tap-to-call** | `tel:` links on dues lists. Trivial, and it is how collection actually happens. | XS | Done |
| G14 | **Quotations and delivery challans** | Partial deliveries to shops have no challan; there is no quote → invoice path. | M | Open |
| G15 | **Attachments** | Photo or PDF of the supplier's bill against a purchase. | S | Open |

### 2.3 Deliberately out of scope

Not gaps — they belong to Hishab's market, not ours:

Courier booking (Pathao/Steadfast/RedX), COD reconciliation, Facebook/WhatsApp
order intake, CRM leads and deals, payroll and attendance, projects and
timesheets, SMS campaigns and credits, IMEI/serial tracking, full double-entry
books with trial balance, VAT/BIN and Mushak returns, self-serve signup and
card billing, multi-business tenancy, per-seat roles marketplace.

Two are worth a second look later, not now: a VAT summary (only if the client
registers a BIN) and double-entry books (our ledgers are purpose-built and
reconcile; a general ledger would be rework, not new capability).

---

## 3. What was built on 6 Dec 2026

The client picked three tranches. All are done; typecheck, lint, 19 unit, 64 db
and 92 e2e tests pass, and the e2e suite is idempotent across consecutive runs.

**Bangla.** 28 namespaces, 1,127 of 1,127 keys in both locales, zero missing or
extra. Terminology unified against the pre-existing stubs: ক্রেতা, চালান, নগদ,
হিসাব. Money formatting, digits and dates stay as R8 pins them (`৳1,00,000.00`,
Western digits) — switching to Bangla digits would contradict R8 and is a client
decision, not a translation one.

**E2E per journey** (14 → 92 tests across both viewports). One spec per journey:
auth, sell, invoices, ledger, cash, reports, products, customers, expenses,
stock, stock-count, returns, subscriptions, dues, suppliers. `shown()` in
`tests/e2e/helpers.ts` exists because `DataList` renders both a mobile list and
a desktop table and hides one with CSS, so a plain `.first()` picks the hidden
copy on whichever viewport it is not meant for.

**Collections slice (G1, G2, G6, G13)** —
`supabase/migrations/20261206000100_dues_ageing.sql`, 11 db tests in
`tests/db/p12-dues-ageing.test.ts`. New rule `payment_terms_days` (D12),
snapshotted onto each invoice like `billing_mode`. Due dates and oldest-first
allocation are triggers on `shop_ledger_entries`, so every path that already
writes the ledger — `confirm_invoice_receipt`, `record_shop_payment`,
`create_shop_return`, `record_ledger_adjustment` — gained the behaviour without
being rewritten. `allocate_shop_payment` aims a payment at ticked charges;
`record_opening_balance` carries the paper khata over, aged from its own date.
Screens: `/reports?tab=dues` (five buckets, tap-to-call), open charges on the
shop ledger tab, and the depot dashboard's dues card now warns on money over
60 days old.

**Suppliers (G3)** — `supabase/migrations/20261206000200_suppliers.sql`, 9 db
tests in `tests/db/p13-suppliers.test.ts`, 4 e2e. New rule
`supplier_terms_days` (D13); a supplier's own terms override it. Same
non-invasive approach: `create_purchase` and `void_purchase` are untouched, and
a BEFORE INSERT trigger turns the free-text `supplier_name` into a real
supplier, dates the bill, and refuses a duplicate bill number
(`DUPLICATE_BILL`); two AFTER UPDATE triggers hook the updates those RPCs
already make to keep the supplier ledger in step. Reads: `suppliers_list`,
`supplier_ledger_view`, `supplier_dues_ageing` (same five buckets, credits
applied oldest-first on the fly — nothing on the supplier side to aim a payment
at, so no allocation table), `supplier_bills_due` (the week's cash plan).
Screens: `/suppliers` with an overview and a bills tab, `/suppliers/[id]` with
the ledger, payments and an opening balance, and the new-purchase form now
offers the names already on the books. D11 holds: an own-business shop's
supplier books stay its own unless `depot_visibility_own_business` says
otherwise.

Not built, and not asked for: G4, G5, G8–G11, G14, G15. Customer-side dues
ageing is also still open — only the shop side and the supplier side were built.

---

## 4. Remaining order

1. ~~Bangla~~, ~~e2e per journey~~, ~~collections slice~~, ~~suppliers~~ — done.
2. **G4 + G5 (cartons, landed cost)** — makes margins true.
3. **G7 + G8 + G9 + G10 + G12 (accounts, exports, smarter alerts)**
4. **G11 (batch and expiry)** — last, because it reshapes `stock_movements`.

The remaining steps change the schema of finished phases, so each one needs the client's
go-ahead per CLAUDE.md before it starts.
