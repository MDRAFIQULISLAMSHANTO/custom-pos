import { z } from "zod";

const Bill = z.object({
  lines: z.array(z.object({ key: z.string(), productId: z.string(), qty: z.number().int().positive(), gift: z.boolean() })).min(1),
  customerId: z.string().nullable(),
  /** The request number of the save: kept, so a retry after a refresh cannot make a second bill. */
  clientRef: z.string(),
  /** What was sent when the connection dropped, if it did. */
  tried: z.string().nullable(),
});
export type OpenBill = z.infer<typeof Bill>;
export type BillLine = OpenBill["lines"][number];

export function parseBill(raw: string | null): OpenBill | null {
  if (!raw) return null;
  try {
    return Bill.safeParse(JSON.parse(raw)).data ?? null;
  } catch {
    return null;
  }
}

/** A kept bill meets today's stock: lines are cut to what is left, and what ran out goes. */
export function restoreLines(lines: BillLine[], stock: Map<string, number>): { lines: BillLine[]; changed: boolean } {
  const left = new Map(stock);
  let changed = false;
  const kept: BillLine[] = [];
  for (const l of lines) {
    const available = Math.max(0, left.get(l.productId) ?? 0);
    const qty = Math.min(l.qty, available);
    left.set(l.productId, available - qty);
    if (qty !== l.qty) changed = true;
    if (qty > 0) kept.push(qty === l.qty ? l : { ...l, qty });
  }
  return { lines: kept, changed };
}

/**
 * The bill on the counter, kept in this tab per person, so a refresh, a visit
 * to another screen or the idle lock does not throw it away. A wholesale
 * approval is not kept: it has to be given again.
 */
const key = (userId: string, shopId: string) => `pos:bill:${shopId}:${userId}`;

export const openBill = {
  read(userId: string, shopId: string): OpenBill | null {
    try { return parseBill(window.sessionStorage.getItem(key(userId, shopId))); } catch { return null; }
  },
  write(userId: string, shopId: string, bill: OpenBill | null) {
    try {
      if (bill) window.sessionStorage.setItem(key(userId, shopId), JSON.stringify(bill));
      else window.sessionStorage.removeItem(key(userId, shopId));
    } catch { /* Storage is blocked: the bill lives as long as the page. */ }
  },
};
