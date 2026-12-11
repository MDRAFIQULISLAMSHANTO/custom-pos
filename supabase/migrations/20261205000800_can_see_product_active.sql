-- Fix: a revoked user could still read the depot catalogue.
--
-- `private.can_see_product` was the only access helper in the schema with no
-- `is_active` gate. Its first branch, `p_owner_shop_id = private.depot_id()`,
-- is true for ANY authenticated caller, because `depot_id()` resolves the depot
-- shop without looking at the caller at all. So revoking a profile closed the
-- staff session and blocked every RPC, yet `products` stayed readable: names,
-- barcodes, and all three price columns including purchase price. The same hole
-- reached `product_price_history`, `stock_movements`, `stock_count_lines` and
-- the depot document lines, which all gate on `can_see_product_id`.
--
-- Branches 2 and 3 already require an active profile (`can_read_shop` and
-- `is_depot_admin` both filter `p.is_active`), so hoisting the check to the
-- front changes nothing for legitimate callers.

create or replace function private.can_see_product(p_owner_shop_id uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select private.my_shop_id() is not null
     and (p_owner_shop_id = private.depot_id()
       or (p_owner_shop_id = private.my_shop_id() and private.can_read_shop(p_owner_shop_id))
       or (private.is_depot_admin() and private.depot_full_view(p_owner_shop_id)))
$$;
