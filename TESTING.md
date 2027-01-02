# Testing Moon Star's Traders POS locally

## 1. Start everything

You need Docker Desktop (or OrbStack) running, and Node 24+.

```
npm install
npm run db:start      # first run downloads the Supabase images (a few minutes)
npm run db:reset      # creates the schema and the demo data
npm run db:env        # writes .env.local with the local keys
npm run dev           # http://localhost:3000
```

To start again from clean demo data at any time: `npm run db:reset`.

On a tablet or phone on the same Wi-Fi, open `http://<your-mac's-IP>:3000`.

### Against a hosted Supabase project instead of Docker

Put the project's keys in `.env.local` (never commit it):

```
NEXT_PUBLIC_SUPABASE_URL=https://<project-ref>.supabase.co
NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY=sb_publishable_...
SUPABASE_SECRET_KEY=sb_secret_...
```

Apply every file in `supabase/migrations/` in order (`npx supabase db push`
with the project linked, or `psql` against the session pooler), then run
`select private.demo_seed();` once (it also creates the depot admin). After
that the depot admin can remove, reload or reset it from **Settings → Demo
data**. `npm run dev` then works as above.

A hosted project allows about 30 sign-ins per 5 minutes from one address.
The test helpers reuse sessions and wait out the limit, so a full
`test:db` or `test:e2e` run is slower against a hosted project, not
flaky. Run the two one after the other, never at the same time.

## 2. Logins

Every admin password is `Admin@1234`. Every staff PIN is `123456`, except
Karim's and Kamal's, which are `234567` — two shops with two different PINs, so
switching counter staff can be tried. The depot admin sees the same list in
**Settings → Practice copy** while the demo is loaded (`src/lib/demo-logins.ts`).

### Shops you can work in

| Shop | Code | State | Admin email | Staff | Approval PIN |
| --- | --- | --- | --- | --- | --- |
| Moon Star's Traders | `depot` | The depot | `admin@moonstar.test` | — | `111111` |
| Sonapur Store | `sonapur` | Active, own business | `sonapur.admin@moonstar.test` | `rahim`, `karim` | `222222` |
| Feni Traders | `feni` | Active, partnership, 40% to the depot | `feni.admin@moonstar.test` | `jamal`, `kamal` | `333333` |
| Kabirhat Store | `kabirhat` | Active, expires in 5 days | `kabirhat.admin@moonstar.test` | `nasir` | `444444` |
| Companiganj Traders | `companiganj` | Active, partnership, share not set | `companiganj.admin@moonstar.test` | `babul` | `555555` |

### Shops that are shut

Each keeps a working login, because the point of them is the screen you get
instead of the app.

| Shop | Code | State | Admin email | Staff | Approval PIN |
| --- | --- | --- | --- | --- | --- |
| Begumganj Store | `begumganj` | **Read-only** — expired yesterday, inside the 3-day grace | `begumganj.admin@moonstar.test` | `shiuli` | `666666` |
| Chatkhil Store | `chatkhil` | **Locked** — expired 10 days ago | `chatkhil.admin@moonstar.test` | `mizan` | `777777` |
| Senbag Store | `senbag` | **Paused** by the depot, days credited back on resume | `senbag.admin@moonstar.test` | `shahin` | `888888` |
| Hatiya Store | `hatiya` | **Closed for good** — the Active switch is off | `hatiya.admin@moonstar.test` | `rupali` | `999999` |

Begumganj and Chatkhil were stocked before they lapsed, so the shut-out
screens sit on top of a real shop rather than an empty one.

### What the demo data holds

12 depot products (barcodes `8901000000011` … `8901000000127`), three of
Sonapur's own, a company purchase, and one of everything that waits on
somebody:

| State | Where |
| --- | --- |
| Invoice waiting to be received | Kabirhat |
| Invoice received short, shortage still open | Sonapur, 4 boxes of tea |
| Shortage settled (written off) | Feni, 3 bags of sugar |
| Customer return waiting, allowed, turned down | Sonapur, one of each |
| Return to the depot waiting for inspection | Sonapur, 2 sacks of rice |
| Return inspected into saleable and damaged | Sonapur, 3 bottles of oil → 2 good, 1 damaged |
| Return on to the company | Depot, the damaged bottle |
| Damaged stock written off at the shop | Sonapur, oil and salt |
| Stock count being counted | Sonapur |
| Stock count submitted, waiting on the depot | Feni |
| Stock count approved | Feni |
| Drawer still uncounted | Sonapur, Karim |
| Cash closed 50 taka short | Sonapur, Rahim |
| Shift open right now | Sonapur, Rahim |
| Statement that does not agree with the books | Sonapur, bKash, yesterday |
| Customer inside the credit limit, and one over it | Sonapur: Abdul Hamid, Jashim Mia |
| Supplier bill not due, one overdue, one paid | Sonapur: Noakhali Wholesale, Bazar Fresh Supply, Hossain Brothers |
| Depot dues aged into every bucket | Sonapur 75 days, Feni 40, Kabirhat 12 |
| Six months of renewal history | Sonapur |
| One product at its reorder level | Sonapur, Gift Mug 19 of 20 |

Each shop is given a reorder level of 20 of its own. The global default is
100, which is the depot's number — it holds hundreds of each line — and left
unchanged it makes every product a shop stocks read as low.

All of it is one function, `private.demo_seed()` (migration
`20261211000200_demo_data.sql`), which `supabase/seed/demo.sql` calls. On top
of the states above it adds the full depot catalogue (61 lines from three
companies), seven regular customers at each working shop, and 30 days of
sales in every payment method, so charts and the day book have a month to
show. The depot admin can reload, remove or reset it from **Settings → Demo
data** until they press **Go live**.

## 3. Journeys to try

**Depot (admin@moonstar.test)**
0. Dashboard: key figures against the period before, sales by day (arrow keys walk the bars), payment methods, top products, what each shop owes, and what needs attention. Change the period or the shop at the top; every figure links to the screen behind it.
1. Products: add a product, edit prices, import a CSV (Products → Import → download the template), print barcode labels.
   - Settings → Product categories: add a category, then give a product that category. Products → Filters → Category shows only its products.
   - Print & export: print the list, or export it to Excel (CSV) with the filters you set. Re-importing that file keeps each product's category and details.
   - Print barcode labels: choose Normal printer (A4 sheet) or Label printer (roll), the label size, the barcode type, and what each label shows; check the preview.
   - Every list (sales, invoices, purchases, returns, damaged, customers, expenses, ledger, stock) has Filters; a filtered list says when nothing matches.
2. Purchases → New purchase: buy stock from the company with its bill number, what is paid now and when the rest is due. Stock → check saleable went up; open a product to see every movement.
3. Invoices → New invoice: send stock to Sonapur. Try more than the depot has: it is blocked. Until the shop confirms it, the invoice can be cancelled with a reason; View challan prints the delivery note.
4. Shops → Sonapur → Overview: record a bKash payment with a reference; Ledger tab shows running balances; print it.
5. Returns: inspect a return from a shop (good, damaged, not accepted). Damaged → mark damaged, return to company, resolve shortages.
6. Shops → Kabirhat → Subscription: renew monthly or yearly. Begumganj, Chatkhil, Senbag and Hatiya are already seeded read-only, locked, paused and closed — sign in as each one's staff to see what they are told. Senbag → Subscription → Resume credits the paused days back.
7. Shops → any shop → People: add a shop admin or staff, reset a PIN, revoke someone (they are signed out on their next action).
8. Shops → Feni → Rules: other rules for one shop; its Profit share tab sets the split. Settings: global rules D1–D11 and your approval PIN.
9. Reports: Overview compares shops; then sales, products, profit and loss, profit share (pick Feni) and staff. More reports has the rest.
10. Stock count: start a count at any shop, scan items, review, submit, then approve with a reason or ask for a recount. A product left empty is not counted and keeps its stock.
11. Promotions → New offer: name, code (for example `EID10`), 10% off at most ৳20, Chosen shops → Sonapur Store. Optional: a minimum bill, some categories only, start and end dates, a total number of uses, once per saved customer. Pause and resume it from the list; Used and Discount given fill in as bills use it.

**Shop admin (sonapur.admin@moonstar.test)**
1. Dashboard → invoices to receive. Kabirhat's admin has one waiting: confirm and change a quantity to report a shortage.
2. Sell: scan `8901000000011` twice (one line, qty 2), switch to Wholesale (admins approve themselves), add a free gift, charge with cash + bKash. The category chips above the quick-add shelf narrow it to one category. Clear bill empties the bill after asking.
3. Customers: add one with a due limit, sell on Due, take a payment, print the statement.
4. Returns → Return to depot (good + damaged); Customer returns tab: approve a return a staff member requested.
5. Products → Our products (own business only): add your own product and buy it under Purchases.
6. Expenses, Ledger (same numbers as the depot sees), Staff, Cash → Cash report and Statement check, Reports → P&L (sales before discounts, then Promo discounts).
7. Promotions: the depot's campaigns for Sonapur show as "From the depot" (read only). New offer makes one for this shop only.

**New shop: opening checklist**
1. As the depot, open a new shop and add its admin. Sign in as that admin: Sell says the counter is not open yet.
2. Opening checklist: compare each line with the old records. A difference needs a reason. Cash is counted by hand. If a figure changes later, its line must be checked again.
3. Sign off. The figures lock, and Sell opens. Shops that were already running skip this.

**Cash shifts (off until switched on)**
1. As the depot, open Shops → a shop → Rules and turn on "Start a shift before selling".
2. As staff, Sell asks for the cash in the drawer (0 is allowed) before the first bill.
3. Sign in as a second seller: the drawer is taken. Taking over needs a count together and the shop admin's PIN.
4. Cash: count and close the shift. Staff never see the expected amount. The shop admin sees it in Cash → Cash report: opening cash + cash sales + cash dues collected − cash refunds − expenses paid from the drawer.
5. To pay expenses from the drawer, turn on "Cash expenses can be paid from the drawer" in Settings → Rules. New expense then has a tick for it while a shift is open.

**Missing pieces (depot)**
1. Open an invoice with a shortage, or Damaged → Shortages, and press Settle.
2. Found, send again: makes a new delivery; the shop owes for it only after confirming it. Lost: needs a reason; the due does not change. Still checking: stays open and says who acts next. Fewer pieces than are missing leaves the rest open.

**Staff (sonapur / karim / 234567)**
1. Sell with the USB scanner or by typing a barcode and pressing Enter. Use the search button for items without a barcode.
2. Switch to Wholesale: needs the admin PIN `222222`. After a wrong PIN, type the right one straight away; no extra tap is needed.
3. Walk-in vs saved customer; Due is only allowed for saved customers and within their limit.
4. Complete a sale, print the receipt (pick 58mm or 80mm under Receipt paper), start a new one.
5. Sales: today's bills; open one to request a customer return.
6. Cash: count the drawer and submit (the expected amount is never shown to staff).
7. Leave the screen alone for 10 minutes (or user menu → Lock screen): unlock with your PIN.
8. Promo code: Charge → Add promo code → type the code → Apply. The discount shows under the code and the amount to pay drops; the receipt shows Subtotal, Promo and Total. Codes work on retail bills only and never discount a free gift; a code from another shop, a paused or ended one, or a used-up one is refused with the reason. A return gives back what the line cost after the discount.

**Partnership (feni.admin@moonstar.test)**: stock arrives only by confirming depot invoices, and what arrives is added to what the shop owes the depot (D2, on arrival); purchases and stock edits are not
available; Reports → Profit & loss shows the 40% split, identical to the depot's view. Companiganj shows "Share not set".
Promotions shows only the depot's campaigns that run at Feni; a partnership shop can't make its own.

## 4. Automated tests

```
npm run test        # unit: money, Dhaka dates, error parsing
npm run test:db     # every phase's acceptance examples + RLS, as real signed-in users
npm run test:e2e    # browser tests at 360px phone and 10" tablet sizes
```

`npm run test:db` and `npm run test:e2e` need the stack running with fresh seed data (`npm run db:reset`).

## 5. Printing

Receipts open in a new tab sized for 58mm or 80mm thermal paper (the Receipt paper choice is remembered on each device) and call print automatically. On the Android tablet, use Chrome's
print dialog with the thermal printer's print service. Invoices, ledgers, statements and reports print on A4 or save as PDF.

## 6. Deploying and going live

The app deploys to Vercel from `main`. The Vercel project needs three
environment variables: `NEXT_PUBLIC_SUPABASE_URL`,
`NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` and `SUPABASE_SECRET_KEY`.

While the demo is loaded, anyone who reads this file can sign in. Before the
client uses it for real:

1. Sign in as `admin@moonstar.test` → **Settings → Change password**. Go live
   refuses while the demo password `Admin@1234` is still set.
2. **Settings → Go live** (type `GO LIVE`). This removes every demo
   shop, user, product and sale, signs every depot admin out, clears the
   approval PIN, and turns the demo tools off for good.
3. Sign in again with the new password, set a new approval PIN in Settings,
   then open the real shops under **Shops**.
