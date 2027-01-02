import { getRequestConfig } from "next-intl/server";
import { cookies } from "next/headers";
import en from "../../messages/en";
import bn from "../../messages/bn";
import { deepMerge } from "./merge";

export const LOCALES = ["en", "bn"] as const;
export type Locale = (typeof LOCALES)[number];

export default getRequestConfig(async () => {
  const store = await cookies();
  const requested = store.get("locale")?.value;
  const locale: Locale = requested === "bn" ? "bn" : "en";
  // Bangla falls back to English for any key not translated yet.
  const messages = locale === "bn" ? deepMerge(en, bn) : en;
  // Counts inside Bangla sentences keep English digits, like every amount.
  return { locale: (locale === "bn" ? "bn-u-nu-latn" : "en") as Locale, messages, timeZone: "Asia/Dhaka" };
});
