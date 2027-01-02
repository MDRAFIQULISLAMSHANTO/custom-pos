import { describe, expect, it } from "vitest";
import { docNo, docNote, docNumber } from "./doc-no";

describe("document numbers", () => {
  it("names a record by kind and number", () => {
    expect(docNo("invoice", 12)).toBe("INV-0012");
    expect(docNo("return", 12345)).toBe("RT-12345");
    expect(docNo("purchase", null)).toBe("—");
  });
  it("reads the number back however it is typed", () => {
    expect(docNumber("invoice", "inv-0012")).toBe(12);
    expect(docNumber("invoice", "#12")).toBe(12);
    expect(docNumber("invoice", "12")).toBe(12);
    expect(docNumber("invoice", "PUR-0012")).toBeNull();
    expect(docNumber("invoice", "Sonapur")).toBeNull();
  });

  it("gives the record in a ledger note its usual name", () => {
    expect(docNote("Invoice #525")).toBe("INV-0525");
    expect(docNote("Return #28, not accepted", 93)).toBe("RT-0093, not accepted");
    expect(docNote("TX-9 by hand")).toBe("TX-9 by hand");
  });
});
