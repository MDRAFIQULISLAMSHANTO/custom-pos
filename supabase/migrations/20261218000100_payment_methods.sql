-- Client notes (pages 6–7): two ways to pay that are not money.
--   credit   the customer's store credit (a negative account balance) spent on a bill
--   voucher  a one-use gift voucher issued by the shop
-- On their own so they are committed before any function or check uses them.
alter type public.sale_payment_method add value if not exists 'credit';
alter type public.sale_payment_method add value if not exists 'voucher';
