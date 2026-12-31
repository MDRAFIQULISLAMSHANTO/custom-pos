# Cash shifts, opening sign-off and missing units

Approved by the owner on 30 December 2026. Source: the Faiyaz prototype journeys "Start a shift", "Get ready to open" and "Settle missing units".

## Why

- A short drawer cannot be explained when nobody knows what was in it at the start, or who was using it.
- A shop that starts from wrong opening figures carries the error for ever.
- A short delivery is closed today with two buttons, for the full quantity and with no reason.

## Approaches considered

- **Rewrite `create_sale` and `record_customer_payment` to check the shift.** Two large functions would be copied again for one check each.
- **Guard triggers on `sales` and `customer_payments` (chosen).** The check runs in the same transaction for every path that creates a sale, and the large functions stay as they are.
- **Extend `cash_closes`.** It allows one close per person per day, which a handover breaks. Shifts get their own table; old closes stay readable.

## 1. Cash shifts

- Rules: `cash_shift_required` (default `false`, per shop) and `cash_drawers` (default `1`, per shop).
- One open shift per drawer, and one per person. The database enforces both.
- With the rule on, a sale or a due payment without an open shift fails with `SHIFT_REQUIRED`.
- Expected cash = opening cash + cash sales + cash dues collected − cash refunds, for that shift. Only admins see it.
- A cash refund comes out of the requester's open drawer, else the deciding admin's, else any open drawer in the shop.
- Handover: both sellers count together. The count closes the old shift and opens the new one. A shop admin's PIN is needed, unless the shop admin takes over. Five wrong PINs in ten minutes lock it, as for wholesale.
- A shop admin can close any shift in the shop.

## 2. Opening sign-off

- `create_shop` marks a new shop as needing sign-off when the rule `opening_signoff_required` is on (default `true`). Shops that already exist are not affected.
- Lines: products in stock, pieces in stock, customer dues, supplier dues (depot and own business), due to the depot (shops), dues from shops (depot), cash in hand.
- The admin types the old figure. Faiyaz supplies its own figure, except cash, which is counted. A difference needs a reason.
- Sign-off happens once, by that shop's own admin. It fails when a line is missing or its figure changed after the check.
- Before sign-off the shop cannot sell or take due payments. After it, opening stock and opening balances are locked.
- The depot sees which shops have signed. It cannot sign for them. The depot has its own checklist, which blocks nothing.
- Imported opening stock is posted at import, not at sign-off. This differs from the prototype.
- New: a shop admin can record a customer's old due, so the customer line can match.

## 3. Missing units

- **Found:** a new delivery linked to the first, at the same price and cost. The shop owes when it confirms.
- **Lost:** closed as lost on the way or broken on the way. The shop's due does not change.
- **Back to depot stock:** as today.
- **Still checking:** stays open with a reason and who acts next.
- Part quantities split the open row, so existing reports keep working.

## Not included

- Admin review notes on a cash difference. Cash expenses do not change the expected cash.
