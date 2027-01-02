import { describe, expect, it } from "vitest";
import { businessDate, dayRange, daysBetween, monthRange, yearRange, addMonthsToDate } from "./dates";

describe("businessDate", () => {
  it("counts 23:30 Dhaka on 3 Dec as 3 Dec", () => {
    // 23:30 at UTC+6 = 17:30 UTC
    expect(businessDate(new Date("2026-12-03T17:30:00Z"))).toBe("2026-12-03");
  });

  it("counts 00:30 Dhaka on 4 Dec as 4 Dec", () => {
    // 00:30 at UTC+6 on 4 Dec = 18:30 UTC on 3 Dec
    expect(businessDate(new Date("2026-12-03T18:30:00Z"))).toBe("2026-12-04");
  });
});

describe("ranges", () => {
  it("gives a Dhaka day as a half-open UTC range", () => {
    const r = dayRange("2026-12-04");
    expect(r.from.toISOString()).toBe("2026-12-03T18:00:00.000Z");
    expect(r.to.toISOString()).toBe("2026-12-04T18:00:00.000Z");
  });

  it("puts 00:30 Dhaka on 1 Dec in December, not November", () => {
    const nov = monthRange("2026-11");
    const sale = new Date("2026-11-30T18:30:00Z"); // 00:30 Dhaka, 1 Dec
    expect(sale >= nov.from && sale < nov.to).toBe(false);
    const dec = monthRange("2026-12");
    expect(sale >= dec.from && sale < dec.to).toBe(true);
  });

  it("handles year ranges", () => {
    const r = yearRange(2027);
    expect(r.from.toISOString()).toBe("2026-12-31T18:00:00.000Z");
    expect(r.to.toISOString()).toBe("2027-12-31T18:00:00.000Z");
  });

  it("adds calendar months", () => {
    expect(addMonthsToDate("2027-01-10", 12)).toBe("2028-01-10");
    expect(addMonthsToDate("2027-01-31", 1)).toBe("2027-02-28");
  });
});

describe("daysBetween", () => {
  it("counts whole Dhaka days, and nothing within one day", () => {
    expect(daysBetween("2026-12-07", "2026-12-09")).toBe(2);
    expect(daysBetween("2026-12-09", "2026-12-09")).toBe(0);
  });

  it("crosses months and leap years", () => {
    expect(daysBetween("2026-12-28", "2027-01-03")).toBe(6);
    expect(daysBetween("2028-02-27", "2028-03-01")).toBe(3);
  });

  it("is negative when the range runs backwards", () => {
    expect(daysBetween("2026-12-09", "2026-12-07")).toBe(-2);
  });
});

describe("formatMonth", () => {
  it("names a YYYY-MM month in Dhaka", async () => {
    const { formatMonth } = await import("./dates");
    expect(formatMonth("2026-12")).toBe("Dec 2026");
    expect(formatMonth("2027-01")).toBe("Jan 2027");
  });
});

describe("chart labels", () => {
  it("are a weekday for a week and a short month past that, with no year", async () => {
    const { datesFor } = await import("./dates");
    expect(datesFor("en").formatTick("2026-12-27", 7)).toBe("Sun 27");
    expect(datesFor("bn").formatTick("2026-12-29", 7)).toBe("মঙ্গল 29");
    expect(datesFor("en").formatTick("2026-12-27", 30)).toBe("27 Dec");
    expect(datesFor("bn").formatTick("2026-12-27", 30)).toBe("27 ডিসে");
  });
});
