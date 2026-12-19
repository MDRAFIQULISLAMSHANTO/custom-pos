import { describe, expect, it } from "vitest";
import { meansSignedOut, parseError } from "./errors";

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

describe("meansSignedOut", () => {
  it("is true when the database says the user or session is gone", () => {
    expect(meansSignedOut({ message: "NOT_PERMITTED: session ended" })).toBe(true);
    expect(meansSignedOut({ message: "NOT_PERMITTED: inactive user" })).toBe(true);
  });

  it("is true when the token is missing or expired", () => {
    expect(meansSignedOut({ code: "PGRST301", message: "JWT expired" })).toBe(true);
    expect(meansSignedOut({ code: "PGRST303", message: "JWT expired" })).toBe(true);
  });

  it("is false for a network blip or a slow database, which a retry fixes", () => {
    expect(meansSignedOut({ message: "TypeError: fetch failed" })).toBe(false);
    expect(meansSignedOut({ code: "57014", message: "canceling statement due to statement timeout" })).toBe(false);
    expect(meansSignedOut({ code: "", message: "upstream connect error" })).toBe(false);
  });
});
