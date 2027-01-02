-- Applied once the app that uses svc_set_approval_pin is live: the old way in, which
-- any signed-in admin's browser could call without the password, is closed.
revoke execute on function public.set_approval_pin(text) from public, anon, authenticated;
