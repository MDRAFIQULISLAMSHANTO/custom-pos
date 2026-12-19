export type BarcodeType = "auto" | "CODE128";

/** The 13th digit of an EAN-13 number, from its first 12. */
export function ean13CheckDigit(first12: string): number {
  const sum = [...first12].reduce((a, d, i) => a + Number(d) * (i % 2 === 0 ? 1 : 3), 0);
  return (10 - (sum % 10)) % 10;
}

export function isEan13(value: string): boolean {
  return /^\d{13}$/.test(value) && ean13CheckDigit(value.slice(0, 12)) === Number(value[12]);
}

/**
 * A barcode for goods that came without one. Numbers that start with 20 are kept
 * for use inside a shop, so they never clash with a maker's own barcode.
 */
export function inStoreBarcode(random: () => number = Math.random): string {
  const body = `20${String(Math.floor(random() * 1e10)).padStart(10, "0")}`;
  return body + ean13CheckDigit(body);
}

/** EAN-13 only when the check digit is right; every other code prints as CODE128. */
export function barcodeFormat(value: string, type: BarcodeType = "auto"): "EAN13" | "CODE128" {
  return type === "auto" && isEan13(value) ? "EAN13" : "CODE128";
}
