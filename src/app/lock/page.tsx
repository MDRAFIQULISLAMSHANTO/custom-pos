import { redirect } from "next/navigation";
import { AppProvider } from "@/components/app/context";
import { SessionGuard } from "@/components/app/session-guard";
import { getSessionId } from "@/app/actions/auth";
import { getContext, homePath } from "@/lib/session";
import { LOCK_COOKIE } from "@/lib/lock-cookie";
import { cookies } from "next/headers";

export const dynamic = "force-dynamic";

/** What the proxy sends in place of any page while the screen is locked. Its address stays, so unlocking opens it. */
export default async function LockPage() {
  const ctx = await getContext();
  const sessionId = await getSessionId();
  if (!sessionId || (await cookies()).get(LOCK_COOKIE)?.value !== sessionId) redirect(homePath(ctx));
  return (
    <AppProvider value={ctx}>
      <SessionGuard sessionId={sessionId} startLocked />
    </AppProvider>
  );
}
