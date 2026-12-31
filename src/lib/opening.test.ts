import { describe, expect, it } from "vitest";
import { openingState } from "./opening";

const line = (value: number | null, old_value: number | null, now_value: number | null) => ({ item: "stock" as const, value, old_value, now_value, reason: null });

describe("openingState", () => {
  it("is unchecked until both figures are saved", () => expect(openingState(line(10, null, null))).toBe("unchecked"));
  it("matches when the old record and Faiyaz agree", () => expect(openingState(line(10, 10, 10))).toBe("matches"));
  it("is explained when they differ and were saved", () => expect(openingState(line(10, 12, 10))).toBe("explained"));
  it("is changed when Faiyaz's figure moved after the check", () => expect(openingState(line(11, 10, 10))).toBe("changed"));
  it("has no figure of its own to move for cash", () => expect(openingState(line(null, 500, 500))).toBe("matches"));
});
