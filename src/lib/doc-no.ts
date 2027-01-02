/**
 * How a record is named everywhere: INV-2044, PUR-0318, RT-0063. Returns and counts are numbered
 * per shop in the books, so they show the system-wide `ref_no` instead.
 */
const PREFIX = { invoice: "INV", purchase: "PUR", return: "RT", count: "SC", damaged: "DM", payment: "PAY" } as const;

export function docNo(kind: keyof typeof PREFIX, no: number | string | null | undefined): string {
  return no === null || no === undefined ? "—" : `${PREFIX[kind]}-${String(no).padStart(4, "0")}`;
}

/** The books keep notes such as "Invoice #525"; on screen the record has its usual name. */
export function docNote(note: string, returnNo?: number): string {
  return note
    .replace(/\bInvoice #(\d+)/g, (_, no: string) => docNo("invoice", no))
    .replace(/\bPurchase #(\d+)/g, (_, no: string) => docNo("purchase", no))
    .replace(/\bReturn #\d+/g, (all) => (returnNo === undefined ? all : docNo("return", returnNo)));
}

/** The number in what someone typed: "INV-0012", "#12" and "12" are the same record. */
export function docNumber(kind: keyof typeof PREFIX, term: string): number | null {
  const m = new RegExp(`^(?:${PREFIX[kind]}-?|#)?0*(\\d{1,15})$`, "i").exec(term.trim());
  return m ? Number(m[1]) : null;
}
