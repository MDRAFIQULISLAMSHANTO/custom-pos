-- D2, answered by the client on 2026-12-19: a partnership shop owes the depot
-- for goods when they arrive, as an own-business shop does.
--
-- Only the global default changes. A shop the depot has set on its own keeps
-- its setting (Shops → shop → Rules), and every invoice already sent keeps the
-- mode saved on it (R3), so no past balance moves. Demo reset and go-live keep
-- global rules, so the answer survives both.
do $$
declare
  v_before jsonb;
begin
  select value into v_before
  from public.business_rules
  where key = 'partnership_billing_mode' and shop_id is null;

  if v_before is distinct from '"on_arrival"'::jsonb then
    update public.business_rules
    set value = '"on_arrival"'::jsonb, updated_at = now()
    where key = 'partnership_billing_mode' and shop_id is null;

    perform private.audit('set_rule', 'business_rule', null, null,
      jsonb_build_object('key', 'partnership_billing_mode', 'value', v_before),
      jsonb_build_object('key', 'partnership_billing_mode', 'value', '"on_arrival"'::jsonb,
                         'reason', 'client decision D2, 2026-12-19'));
  end if;
end $$;
