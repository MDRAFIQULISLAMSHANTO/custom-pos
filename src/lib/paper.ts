import "server-only";
import { cookies } from "next/headers";

export type Paper = 80 | 58;

/** The receipt printer's paper width on this device. Chosen on the receipt itself. */
export async function getPaper(): Promise<Paper> {
  return (await cookies()).get("paper")?.value === "58" ? 58 : 80;
}
