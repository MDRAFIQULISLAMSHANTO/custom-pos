import { requireRole } from "@/lib/session";

export const dynamic = "force-dynamic";

export default async function PrintLayout({ children }: LayoutProps<"/print">) {
  await requireRole();
  return <div className="min-h-dvh bg-white text-black">{children}</div>;
}
