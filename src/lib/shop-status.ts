export type ShopMeta = { id: string; expires_at: string | null; paused_at: string | null; is_active: boolean };

/**
 * Why a shop is shut, in the order that decides it: a shop closed for good is
 * not expired, and a paused one has not run out of subscription. `shop_status`
 * reports every one of those as 'locked', which is true of the access and
 * useless on a list, so the two the depot did on purpose are named here.
 * Anything else comes from the server (`expiring_shops`), which owns the grace rule.
 */
export function statusOf(m: ShopMeta | undefined, reported: Map<string, string>) {
  if (!m) return null;
  if (!m.is_active) return "closed";
  if (m.paused_at) return "paused";
  return reported.get(m.id) ?? "active";
}
