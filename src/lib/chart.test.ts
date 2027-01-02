import { describe, expect, it } from "vitest";
import { chartScale, niceMax, shortTaka } from "./chart";

describe("chart scale", () => {
  it("rounds the ceiling up to a round number", () => {
    expect(niceMax(0)).toBe(1);
    expect(niceMax(95_450)).toBe(100_000);
    expect(niceMax(2_100)).toBe(2_500);
  });
  it("writes thousands and lakhs short", () => {
    expect(shortTaka(4_000_000)).toBe("40k");
    expect(shortTaka(25_000_000)).toBe("2.5L");
    expect(shortTaka(50_000)).toBe("500");
  });
  it("runs from the ceiling down to zero in five steps", () => {
    expect(chartScale([9_500_000]).map((s) => s.label)).toEqual(["1L", "75k", "50k", "25k", "0"]);
  });
});
