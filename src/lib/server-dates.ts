import "server-only";
import { getLocale } from "next-intl/server";
import { datesFor } from "./dates";

/** Dates in the reader's language, for server components. Client components use `useDates()`. */
export async function getDates() {
  return datesFor(await getLocale());
}
