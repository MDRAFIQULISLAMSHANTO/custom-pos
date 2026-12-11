/**
 * Money is integer paisa everywhere (CLAUDE.md rule 1). Convert to taka only
 * for display or when reading a typed-in amount.
 */
export type Paisa = number;

export class MoneyError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "MoneyError";
  }
}

const MINUS = "−";
const groupFormatter = new Intl.NumberFormat("en-IN", { maximumFractionDigits: 0 });

export function assertPaisa(value: unknown): asserts value is Paisa {
  if (typeof value !== "number" || !Number.isSafeInteger(value)) {
    throw new MoneyError(`Not an integer paisa amount: ${String(value)}`);
  }
}

/** `10000000` → `৳1,00,000.00`; negatives as `−৳300.00`. */
export function formatBDT(paisa: Paisa, options: { signed?: boolean } = {}): string {
  assertPaisa(paisa);
  const negative = paisa < 0;
  const abs = Math.abs(paisa);
  const whole = Math.trunc(abs / 100);
  const fraction = String(abs % 100).padStart(2, "0");
  const sign = negative ? MINUS : options.signed && paisa > 0 ? "+" : "";
  return `${sign}৳${groupFormatter.format(whole)}.${fraction}`;
}

/**
 * Stat-card form (DESIGN.md §8): drops `.00` on whole taka so six- and
 * seven-figure amounts fit a two-up card grid at 360px. Keeps paisa when there
 * are any, and keeps the sign rules of `formatBDT`.
 */
export function formatBDTCompact(paisa: Paisa, options: { signed?: boolean } = {}): string {
  const full = formatBDT(paisa, options);
  return paisa % 100 === 0 ? full.slice(0, -3) : full;
}

/** Parses a typed taka amount (`"12.50"`, `"1,00,000"`, `"৳ 400"`) into paisa. */
export function taka(input: string): Paisa {
  if (typeof input !== "string") {
    throw new MoneyError("Taka amounts must be strings, never floats");
  }
  const cleaned = input.replace(/[৳,\s]/g, "");
  const match = /^(-?)(\d+)(?:\.(\d{1,2}))?$/.exec(cleaned);
  if (!match) {
    throw new MoneyError(`Not a taka amount: "${input}"`);
  }
  const [, sign, whole, fraction = ""] = match;
  const paisa = Number(whole) * 100 + Number(fraction.padEnd(2, "0"));
  assertPaisa(paisa);
  return sign === "-" ? -paisa : paisa;
}

/** Safe parse for form fields: returns null instead of throwing. */
export function tryTaka(input: string): Paisa | null {
  try {
    return taka(input);
  } catch {
    return null;
  }
}

/** `1250` → `"12.50"`, `40000` → `"400"`: a value for an input field. */
export function toTakaInput(paisa: Paisa): string {
  assertPaisa(paisa);
  const negative = paisa < 0;
  const abs = Math.abs(paisa);
  const whole = Math.trunc(abs / 100);
  const fraction = abs % 100;
  const body = fraction === 0 ? String(whole) : `${whole}.${String(fraction).padStart(2, "0")}`;
  return negative ? `-${body}` : body;
}

export function lineTotal(unitPaisa: Paisa, qty: number): Paisa {
  assertPaisa(unitPaisa);
  if (!Number.isSafeInteger(qty)) {
    throw new MoneyError(`Quantity must be a whole number: ${qty}`);
  }
  const total = unitPaisa * qty;
  assertPaisa(total);
  return total;
}

export function sumPaisa(values: readonly Paisa[]): Paisa {
  let total = 0;
  for (const v of values) {
    assertPaisa(v);
    total += v;
  }
  assertPaisa(total);
  return total;
}
