import localFont from "next/font/local";
import { Noto_Sans_Bengali } from "next/font/google";

/** Headings, labels, buttons and amounts. */
export const allo = localFont({
  variable: "--font-allo",
  src: [
    { path: "./Allo-Medium.ttf", weight: "500", style: "normal" },
    { path: "./Allo-SemiBold.ttf", weight: "600", style: "normal" },
  ],
});

/** Body text. */
export const urbanist = localFont({ variable: "--font-urbanist", src: "./Urbanist.ttf", weight: "100 900" });

/**
 * Only the ৳ sign, from Allo, so body text shows the same sign as the amounts.
 * No fallback face: it would answer for every other letter before Urbanist does.
 */
export const taka = localFont({
  variable: "--font-taka",
  src: "./Allo-Medium.ttf",
  weight: "100 900",
  adjustFontFallback: false,
  preload: false,
  declarations: [{ prop: "unicode-range", value: "U+09F3" }],
});

export const bengali = Noto_Sans_Bengali({ variable: "--font-bengali", subsets: ["bengali"], weight: ["400", "500", "600", "700"] });
