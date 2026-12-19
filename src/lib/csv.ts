export type CsvCell = string | number | null | undefined;

const BOM = "\uFEFF";

/**
 * A number that is a name, such as a barcode. Excel turns 13 digits into
 * 8.901E+12 and saves that back; a leading tab keeps the cell text, and the
 * import trims it off again.
 */
export function asText(value: string | null | undefined): string {
  return value ? `\t${value}` : "";
}

function cell(value: CsvCell): string {
  if (value === null || value === undefined) return "";
  if (typeof value === "number") return String(value);
  // A name typed as "=…" would run as a formula on the computer that opens the file.
  const safe = /^[=+\-@\r]/.test(value) ? `'${value}` : value;
  return /[",\r\n]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
}

/** CSV text that opens in Excel with Bangla intact. */
export function toCsv(rows: CsvCell[][]): string {
  return BOM + rows.map((r) => `${r.map(cell).join(",")}\r\n`).join("");
}
