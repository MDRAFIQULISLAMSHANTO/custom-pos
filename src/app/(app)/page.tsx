import { redirect } from "next/navigation";
import { getContext, homePath } from "@/lib/session";

export default async function Home() {
  redirect(homePath(await getContext()));
}
