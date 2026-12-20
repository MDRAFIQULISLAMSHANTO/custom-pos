import { describe, expect, it } from "vitest";
import { formatBDT, formatBDTCompact, lineTotal, returnRefund, sumPaisa, taka, toTakaInput } from "./money";

describe("formatBDT", () => {
  it("uses lakh grouping with two decimals", () => {
    expect(formatBDT(10000000)).toBe("৳1,00,000.00");
    expect(formatBDT(123456789)).toBe("৳12,34,567.89");
    expect(formatBDT(0)).toBe("৳0.00");
    expect(formatBDT(5)).toBe("৳0.05");
  });

  it("shows negatives with a minus sign", () => {
    expect(formatBDT(-30000)).toBe("−৳300.00");
  });

  it("can show an explicit plus sign", () => {
    expect(formatBDT(30000, { signed: true })).toBe("+৳300.00");
  });

  it("rejects floats and unsafe numbers", () => {
    expect(() => formatBDT(12.5)).toThrow();
    expect(() => formatBDT(Number.MAX_SAFE_INTEGER + 2)).toThrow();
    expect(() => formatBDT(Number.NaN)).toThrow();
  });
});

describe("taka", () => {
  it("parses taka strings into paisa", () => {
    expect(taka("12.50")).toBe(1250);
    expect(taka("12.5")).toBe(1250);
    expect(taka("12")).toBe(1200);
    expect(taka("1,00,000")).toBe(10000000);
    expect(taka("৳ 400")).toBe(40000);
    expect(taka("0.05")).toBe(5);
    expect(taka("-3")).toBe(-300);
  });

  it("rejects floats, extra decimals and junk", () => {
    expect(() => taka(12.5 as unknown as string)).toThrow();
    expect(() => taka("12.505")).toThrow();
    expect(() => taka("abc")).toThrow();
    expect(() => taka("")).toThrow();
    expect(() => taka("1e3")).toThrow();
  });
});

describe("helpers", () => {
  it("converts paisa back to an input string", () => {
    expect(toTakaInput(1250)).toBe("12.50");
    expect(toTakaInput(40000)).toBe("400");
    expect(toTakaInput(-5)).toBe("-0.05");
  });

  it("multiplies and sums in integers", () => {
    expect(lineTotal(40000, 2)).toBe(80000);
    expect(sumPaisa([50000, 30000])).toBe(80000);
    expect(() => lineTotal(40000, 1.5)).toThrow();
  });
});

describe("formatBDTCompact", () => {
  it("drops .00 on whole taka", () => {
    expect(formatBDTCompact(10000000)).toBe("৳1,00,000");
    expect(formatBDTCompact(36821000)).toBe("৳3,68,210");
    expect(formatBDTCompact(0)).toBe("৳0");
  });

  it("keeps paisa when there are any", () => {
    expect(formatBDTCompact(123456789)).toBe("৳12,34,567.89");
    expect(formatBDTCompact(5)).toBe("৳0.05");
  });

  it("keeps the sign rules of formatBDT", () => {
    expect(formatBDTCompact(-30000)).toBe("−৳300");
    expect(formatBDTCompact(30000, { signed: true })).toBe("+৳300");
  });
});

describe("returnRefund", () => {
  // 3 × ৳150 with ৳20 off: the line cost ৳430.
  const line = { total: 43000, qty: 3 };
  it("gives back a share of the line after the discount, to the nearest paisa", () => {
    expect(returnRefund(line, { qty: 0, paisa: 0 }, 1)).toBe(14333);
    expect(returnRefund(line, { qty: 0, paisa: 0 }, 2)).toBe(28667);
  });
  it("lets the last units take what is left, so all returns add up to the line", () => {
    expect(returnRefund(line, { qty: 1, paisa: 14333 }, 2)).toBe(28667);
    expect(returnRefund(line, { qty: 2, paisa: 28667 }, 1)).toBe(14333);
  });
  it("is the plain price × qty when there was no discount", () => {
    expect(returnRefund({ total: 45000, qty: 3 }, { qty: 0, paisa: 0 }, 2)).toBe(30000);
  });
  it("never gives back more than is left", () => {
    expect(returnRefund({ total: 100, qty: 3 }, { qty: 1, paisa: 90 }, 1)).toBe(10);
  });
});
