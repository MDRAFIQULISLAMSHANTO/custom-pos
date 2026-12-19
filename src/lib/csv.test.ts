import { describe, expect, it } from "vitest";
import Papa from "papaparse";
import { asText, toCsv } from "./csv";

describe("toCsv", () => {
  it("starts with a byte order mark so Excel reads Bangla, and ends every line", () => {
    expect(toCsv([["name", "stock"], ["চাল", 5]])).toBe("\uFEFFname,stock\r\nচাল,5\r\n");
  });

  it("quotes commas, quotes and line breaks", () => {
    expect(toCsv([['Rice, "fine"', "a\nb"]])).toBe('\uFEFF"Rice, ""fine""","a\nb"\r\n');
  });

  it("never lets a cell start a formula, but leaves numbers alone", () => {
    expect(toCsv([["=1+1", "+880", "-5", "@x", -5, null]])).toBe("\uFEFF'=1+1,'+880,'-5,'@x,-5,\r\n");
  });

  it("keeps a long barcode as text, and the import reads it back unchanged", () => {
    const csv = toCsv([["name", "barcode"], ["Soybean Oil 1L", asText("8901000000011")]]);
    const row = Papa.parse<Record<string, string>>(csv, { header: true, skipEmptyLines: true }).data[0]!;
    expect(row.name).toBe("Soybean Oil 1L");
    expect(row.barcode).toBe("\t8901000000011");
    expect(row.barcode!.trim()).toBe("8901000000011");
  });
});
