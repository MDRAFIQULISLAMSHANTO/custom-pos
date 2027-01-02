import { redirect } from "next/navigation";
import { getContext, isShutOut } from "@/lib/session";
import { AppProvider } from "@/components/app/context";
import { AppShell } from "@/components/app/app-shell";
import { SessionGuard } from "@/components/app/session-guard";
import { getSessionId } from "@/app/actions/auth";

export const dynamic = "force-dynamic";

export default async function AppLayout({ children }: LayoutProps<"/">) {
  const ctx = await getContext();
  if (ctx.role !== "depot_admin" && isShutOut(ctx.shop.status)) redirect("/locked");
  const sessionId = await getSessionId();
  return (
    <AppProvider value={ctx}>
      <SessionGuard sessionId={sessionId}>
        <AppShell>{children}</AppShell>
      </SessionGuard>
    </AppProvider>
  );
}
