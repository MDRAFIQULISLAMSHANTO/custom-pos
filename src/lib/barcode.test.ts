import { describe, expect, it } from "vitest";
import { barcodeFormat, ean13CheckDigit, inStoreBarcode } from "./barcode";

describe("barcodes", () => {
  it("computes the EAN-13 check digit", () => {
    expect(ean13CheckDigit("400638133393")).toBe(1);
    expect(ean13CheckDigit("890100000001")).toBe(9);
  });

  it("makes in-store numbers: prefix 20, 13 digits, valid check digit", () => {
    const code = inStoreBarcode(() => 0.123456789);
    expect(code).toMatch(/^20\d{11}$/);
    expect(Number(code[12])).toBe(ean13CheckDigit(code.slice(0, 12)));
    expect(inStoreBarcode(() => 0)).toBe("2000000000008");
    expect(inStoreBarcode(() => 0.999999999999)).toMatch(/^209999999999\d$/);
  });

  it("prints EAN-13 only when the number really is one, and CODE128 otherwise", () => {
    expect(barcodeFormat("4006381333931")).toBe("EAN13");
    expect(barcodeFormat("8901000000011")).toBe("CODE128");
    expect(barcodeFormat("CP-12")).toBe("CODE128");
    expect(barcodeFormat("4006381333931", "CODE128")).toBe("CODE128");
  });
});
