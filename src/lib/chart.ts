/**
 * The next round number at or above `value`, for an axis ceiling. A scale
 * topped by the tallest bar's own exact amount reads as a data point, not as a
 * scale, and tells the reader nothing they cannot already see.
 */
export function niceMax(value: number): number {
  if (value <= 0) return 1;
  const magnitude = 10 ** Math.floor(Math.log10(value));
  const step = [1, 2, 2.5, 5, 10].find((m) => value <= m * magnitude) ?? 10;
  return step * magnitude;
}

/** "40k", or "2.5L" from one lakh on. */
export function shortTaka(paisa: number): string {
  const taka = paisa / 100;
  if (taka >= 100_000) return `${Number((taka / 100_000).toFixed(2))}L`;
  return taka >= 1000 ? `${Number((taka / 1000).toFixed(1))}k` : String(Math.round(taka));
}

/** The value axis of a chart in paisa, from its top down to zero. */
export function chartScale(values: number[]) {
  const top = niceMax(Math.max(...values, 100));
  return [4, 3, 2, 1, 0].map((i) => ({ value: (top * i) / 4, label: shortTaka((top * i) / 4) }));
}
