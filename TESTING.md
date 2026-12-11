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

## 2. Logins

Every admin password is `Admin@1234`. Every staff PIN is `123456`, except
Karim's, which is `234567` — one shop with two different PINs, so switching
counter staff can be tried.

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
1. Products: add a product, edit prices, import a CSV (Products → Import CSV → download the template), print barcode labels.
2. Purchases → New purchase: buy stock from the company. Stock → check saleable went up; open a product to see every movement.
3. Invoices → New invoice: send stock to Sonapur. Try more than the depot has: it is blocked.
4. Shops → Sonapur → Overview: record a bKash payment with a reference; Ledger tab shows running balances; print it.
5. Returns: inspect a return from a shop (restock vs damaged). Damaged → mark damaged, return to company, resolve shortages.
6. Shops → Kabirhat → Subscription: renew monthly or yearly. Begumganj, Chatkhil, Senbag and Hatiya are already seeded read-only, locked, paused and closed — sign in as each one's staff to see what they are told. Senbag → Subscription → Resume credits the paused days back.
7. Shops → any shop → People: add a shop admin or staff, reset a PIN, revoke someone (they are signed out on their next action).
8. Shops → Feni → Rules: change the profit share; Settings: global rules D1–D11 and your approval PIN.
9. Reports: Depot overview, shop ranking, sales by shop, fast/slow products, partnership P&L (pick Feni).
10. Stock count: start a count at any shop, scan items, submit, read the missing-stock report, approve.

**Shop admin (sonapur.admin@moonstar.test)**
1. Dashboard → invoices to receive. Kabirhat's admin has one waiting: confirm and change a quantity to report a shortage.
2. Sell: scan `8901000000011` twice (one line, qty 2), switch to Wholesale (admins approve themselves), add a free gift, charge with cash + bKash.
3. Customers: add one with a due limit, sell on Due, take a payment, print the statement.
4. Returns → Return to depot (good + damaged); Customer returns tab: approve a return a staff member requested.
5. Products → Our products (own business only): add your own product and buy it under Purchases.
6. Expenses, Ledger (same numbers as the depot sees), Staff, Cash → Cash report and Statement check, Reports → P&L.

**Staff (sonapur / karim / 234567)**
1. Sell with the USB scanner or by typing a barcode and pressing Enter. Use the search button for items without a barcode.
2. Switch to Wholesale: needs the admin PIN `222222`.
3. Walk-in vs saved customer; Due is only allowed for saved customers and within their limit.
4. Complete a sale, print the 80mm receipt, start a new one.
5. Sales: today's bills; open one to request a customer return.
6. Cash: count the drawer and submit (the expected amount is never shown to staff).
7. Leave the screen alone for 10 minutes (or user menu → Lock screen): unlock with your PIN.

**Partnership (feni.admin@moonstar.test)**: stock arrives only by confirming depot invoices; purchases and stock edits are not
available; Reports → Profit & loss shows the 40% split, identical to the depot's view. Companiganj shows "Share not set".

## 4. Automated tests

```
npm run test        # unit: money, Dhaka dates, error parsing
npm run test:db     # every phase's acceptance examples + RLS, as real signed-in users
npm run test:e2e    # browser tests at 360px phone and 10" tablet sizes
```

`npm run test:db` and `npm run test:e2e` need the stack running with fresh seed data (`npm run db:reset`).

## 5. Printing

Receipts open in a new tab sized for 80mm thermal paper and call print automatically. On the Android tablet, use Chrome's
print dialog with the thermal printer's print service. Invoices, ledgers, statements and reports print on A4 or save as PDF.
