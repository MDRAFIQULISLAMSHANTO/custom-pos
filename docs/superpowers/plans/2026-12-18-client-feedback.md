# Client feedback round 1 (notes pages 6–7): design and plan

> For agentic workers: executed inline (superpowers:executing-plans). Ledger:
> `.superpowers/sdd/2026-12-18-client-feedback/progress.md`.

**Goal:** close the gaps in the client's handwritten notes (pages 6–7, scanned 17 Dec 2026).

**Source of truth:** the client's notes, plus the user's answers on 18 Dec 2026:
- Credit/gift: all three, which are taking old due at Sell, store credit, and gift with purchase.
- Companies: add a company to every product, from a list the depot admin edits.
- Gift vouchers: a fixed amount, usable once.

## What the notes ask, and where it lands

| Note | State before | Work |
|---|---|---|
| Stock shows product quantity | Done (Stock, Products) | none |
| Partnership: invoices add to the shop's due, payments reduce it, balance shown | Done (dashboard "Due to depot", Ledger) | none |
| Sales and purchase reports: daily, monthly, yearly, date to date, printable | Done (Reports → Sales/Purchases, Daily/Monthly/Yearly, custom dates, Print) | none |
| Receipt names the staff member | Name printed | add the username as the staff code |
| Customer credit adjust / gift, credit never counted twice | Gift with purchase exists; due can only be collected from the customer page | take old due at Sell, store credit, make gifts easy to find |
| Every customer's shopping history; best customer of the month | History on the customer page; Reports → Customers | add a "Best customers this month" card on Customers |
| Stock and total value by company; companies: Unani, Genuine ___, Genuine Herbal | No company on products | companies, plus stock by company |
| Sales report per staff member | Done (Reports → Staff) | none |
| Shop opening date and expiry date | Expiry shown | show the opening date |
| Gift voucher code | None | gift vouchers |

## Decisions (mine unless marked as the user's)

1. **Companies** (user: yes).
   - A global table, `public.companies`, which the depot admin manages in Settings. `products.company_id` is optional.
   - It starts with the client's three companies: "Unani Company", "Genuine Chemical Company" and "Genuine Herbal Company". The second name is my reading of the handwriting and can be renamed.
   - Companies are master data: they survive demo reset and go-live (`demo_wipe` skips them). Demo depot products are spread across them.
   - Stock gets a Company filter and a "By company" summary: products, saleable pieces, and value at cost, with a grand total.
2. **Customer account.** A positive balance is due; a negative balance is credit. One ledger, so credit can never be counted twice.
3. **Taking old due at Sell** (user: yes). `public.checkout(...)` is `create_sale` plus an optional `p_account_payment {method, amount_paisa, reference}`, in one transaction.
   - The account payment clears old due first; any remainder becomes credit.
   - It needs a saved customer, and cannot be combined with a `due` line in the same bill (`ACCOUNT_PAYMENT_WITH_DUE`).
   - `customer_payments.sale_id` links the payment to its bill for the receipt.
   - A standalone "Collect due" button sits beside the customer at Sell.
4. **Store credit** (user: yes). Credit comes from three sources:
   - Over-paying an account payment (`record_customer_payment(..., p_allow_credit => true)`; the default still raises `OVERPAYMENT`).
   - "Keep change as credit" at Sell: the change becomes a cash account payment.
   - A return refunded to the account above the due (`REFUND_EXCEEDS_DUE` is dropped).

   Spending it uses the new payment method `credit`, capped by the available credit (`INSUFFICIENT_CREDIT: available=`).
5. **Gift with purchase** (user: yes). It already works through incentives; it only needs to be easy to find at Sell.
6. **Gift vouchers** (user: fixed amount, one use).
   - `public.vouchers` holds the shop, an 8-character code (no 0/O/1/I), the amount, an optional expiry, and status `issued`, `redeemed` or `void`.
   - A shop admin issues and voids vouchers for their own shop, and can print them at 80mm.
   - At Sell, the new payment method `voucher` takes the code as its reference. The amount is at most the voucher's value, and the whole voucher is used up. Errors: `VOUCHER_NOT_FOUND`, `VOUCHER_USED`, `VOUCHER_EXPIRED`, `VOUCHER_AMOUNT: value=`.
   - Vouchers are a promotion, not money. Accounting's "where the money is" leaves `credit` and `voucher` out. Profit and loss shows a "Gift vouchers" cost line before net profit.
7. **Receipt.**
   - The cashier is shown as name plus username.
   - For a saved customer: previous balance, paid to account, and new balance.
   - Credit and voucher lines carry their own labels.
8. **Shop opening date.** It is `shops.created_at`, shown on the shop page and in the shop list. The demo backdates its shops.
9. **i18n.** Every new key goes in en and bn (enforced by `src/lib/messages.test.ts`).

## Tasks

1. **Database tests first:** `tests/db/p16-client-feedback.test.ts` covers companies, checkout with old due, credit, vouchers, accounting and P&L. They must fail before any migration exists.
2. **Migrations:**
   - `20261218000100_payment_methods.sql`: the enum values `credit` and `voucher`.
   - `20261218000200_client_feedback.sql`:
     - companies, plus `upsert_product` gaining `p_company_id`
     - `customer_payments.sale_id`
     - `record_customer_payment`, `decide_customer_return`, `create_sale`, `checkout`
     - vouchers and their RPCs
     - accounting and P&L changes
     - `demo_wipe`, and the demo seed wrapper
3. Apply to the hosted DB, regenerate types, and make the db tests green with the full db suite also green.
4. UI:
   - Sell: payment sheet account panel, credit, vouchers, collect due
   - receipt
   - customers: credit display, best customers this month, vouchers tab, voucher print
   - Settings → Companies; product form company field; Stock by company
   - shop opening date
5. i18n (en and bn), plus the error codes in `ERROR_CODES` and `errors.json`.
6. e2e: Sell takes old due; voucher redemption; stock by company. Then the full suites, push, check the deploy, demo reset.
