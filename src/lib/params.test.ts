import { describe, expect, it } from "vitest";
import { previousPeriod } from "./params";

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
