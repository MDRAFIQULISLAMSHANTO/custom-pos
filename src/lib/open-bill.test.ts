import { describe, expect, it } from "vitest";
import { parseBill, restoreLines } from "./open-bill";

const line = (productId: string, qty: number, gift = false) => ({ key: `${productId}-${gift ? "g" : "s"}`, productId, qty, gift });

describe("restoreLines", () => {
  it("keeps a bill that still fits the stock", () => {
    const lines = [line("a", 2), line("b", 1)];
    expect(restoreLines(lines, new Map([["a", 5], ["b", 1]]))).toEqual({ lines, changed: false });
  });

  it("cuts a line to what is left and drops what has run out or is gone", () => {
    const r = restoreLines([line("a", 4), line("b", 1), line("gone", 1)], new Map([["a", 3], ["b", 0]]));
    expect(r).toEqual({ lines: [line("a", 3)], changed: true });
  });

  it("counts a gift and a sale of one product against the same stock", () => {
    const r = restoreLines([line("a", 2), line("a", 2, true)], new Map([["a", 3]]));
    expect(r).toEqual({ lines: [line("a", 2), line("a", 1, true)], changed: true });
  });
});

describe("parseBill", () => {
  const bill = { lines: [line("a", 1)], customerId: null, clientRef: "ref", tried: null };
  it("reads back what was stored", () => expect(parseBill(JSON.stringify(bill))).toEqual(bill));
  it("ignores anything broken or empty", () => {
    for (const raw of [null, "", "{", "{}", JSON.stringify({ ...bill, lines: [] }), JSON.stringify({ ...bill, lines: [{ key: "a", productId: "a", qty: 1.5, gift: false }] })]) {
      expect(parseBill(raw)).toBeNull();
    }
  });
});
