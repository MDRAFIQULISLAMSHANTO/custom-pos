import { describe, expect, it } from "vitest";
import { parseError } from "./errors";

describe("parseError", () => {
  it("reads the code and key=value detail", () => {
    const e = parseError({ message: "INSUFFICIENT_STOCK: available=99 product=abc" });
    expect(e.code).toBe("INSUFFICIENT_STOCK");
    expect(e.params).toEqual({ available: "99", product: "abc" });
  });

  it("handles codes without detail and unknown messages", () => {
    expect(parseError({ message: "SHOP_EXPIRED" }).code).toBe("SHOP_EXPIRED");
    expect(parseError(new Error("something odd")).code).toBe("UNKNOWN");
    expect(parseError("TypeError: Failed to fetch").code).toBe("NETWORK");
  });
});
