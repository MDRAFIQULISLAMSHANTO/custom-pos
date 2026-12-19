import { describe, expect, it } from "vitest";
import { likeTerm, optionalPeriod, pick, previousPeriod, searchTerm } from "./params";

describe("previousPeriod", () => {
  it("is the same number of days, ending the day before", () => {
    expect(previousPeriod("2026-12-01", "2026-12-11")).toEqual({ from: "2026-11-20", to: "2026-11-30", days: 11 });
  });

  it("compares a single day with the day before, across a month end", () => {
    expect(previousPeriod("2026-03-01", "2026-03-01")).toEqual({ from: "2026-02-28", to: "2026-02-28", days: 1 });
  });

  it("knows leap days", () => {
    expect(previousPeriod("2028-03-01", "2028-03-02")).toEqual({ from: "2028-02-28", to: "2028-02-29", days: 2 });
  });
});

describe("list filters in the URL", () => {
  it("an optional period is any time until a valid date is given, and is put in order", () => {
    expect(optionalPeriod({})).toEqual({ from: null, to: null });
    expect(optionalPeriod({ from: "2026-12-01" })).toEqual({ from: "2026-12-01", to: null });
    expect(optionalPeriod({ from: "nonsense", to: "2026-12-05" })).toEqual({ from: null, to: "2026-12-05" });
    expect(optionalPeriod({ from: "2026-12-09", to: "2026-12-01" })).toEqual({ from: "2026-12-01", to: "2026-12-09" });
  });

  it("a search term is trimmed and a repeated parameter uses its first value", () => {
    expect(searchTerm({ q: "  Rice " })).toBe("Rice");
    expect(searchTerm({ q: ["a", "b"] })).toBe("a");
    expect(searchTerm({})).toBe("");
  });

  it("a value outside the list of options counts as no filter", () => {
    expect(pick({ status: "low" }, "status", ["low", "out"])).toBe("low");
    expect(pick({ status: "x" }, "status", ["low", "out"])).toBeNull();
    expect(pick({}, "status", ["low", "out"])).toBeNull();
  });

  it("a search term cannot add conditions to the query it is put in", () => {
    expect(likeTerm("Square")).toBe('"%Square%"');
    expect(likeTerm('a",id.gt.0,(x)\\%*')).toBe('"%a,id.gt.0,(x)%"');
  });
});
