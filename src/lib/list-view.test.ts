import { describe, expect, it } from "vitest";
import { pageOf, pageWindow, sortRows, withParam } from "./list-view";

describe("sortRows", () => {
  const rows = [{ n: "INV-10", v: 5 }, { n: "INV-9", v: null }, { n: "INV-100", v: -2 }];
  const columns = [{ key: "n", sort: (r: (typeof rows)[number]) => r.n }, { key: "v", sort: (r: (typeof rows)[number]) => r.v }, { key: "x" }];
  it("keeps the order when nothing, or a column that can't sort, is asked", () => {
    expect(sortRows(rows, columns, {}).rows).toBe(rows);
    expect(sortRows(rows, columns, { sort: "x" }).active).toBeNull();
  });
  it("sorts numbers in text by value", () => {
    expect(sortRows(rows, columns, { sort: "n" }).rows.map((r) => r.n)).toEqual(["INV-9", "INV-10", "INV-100"]);
  });
  it("puts empty values last in both directions", () => {
    expect(sortRows(rows, columns, { sort: "v" }).rows.map((r) => r.v)).toEqual([-2, 5, null]);
    expect(sortRows(rows, columns, { sort: "-v" }).rows.map((r) => r.v)).toEqual([5, -2, null]);
  });
});

describe("pages", () => {
  it("clamps the page to what exists", () => {
    expect(pageOf(60, { page: "9" })).toEqual({ page: 3, pages: 3, start: 50, end: 60 });
    expect(pageOf(0, { page: "x" })).toEqual({ page: 1, pages: 1, start: 0, end: 0 });
  });
  it("shows the ends, the neighbours and gaps", () => {
    expect(pageWindow(1, 1)).toEqual([1]);
    expect(pageWindow(3, 5)).toEqual([1, 2, 3, 4, 5]);
    expect(pageWindow(10, 24)).toEqual([1, null, 9, 10, 11, null, 24]);
  });
  it("changes one param and keeps the rest", () => {
    expect(withParam({ q: "bath", page: "2" }, { page: null, sort: "-due" })).toBe("?q=bath&sort=-due");
  });
});
