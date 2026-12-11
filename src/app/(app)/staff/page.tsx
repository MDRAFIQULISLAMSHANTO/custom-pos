import { getTranslations } from "next-intl/server";
import { requireRole } from "@/lib/session";
import { db } from "@/lib/data";
import { PageHeader } from "@/components/app/page-header";
import { UsersPanel, type UserRow } from "@/components/app/users-panel";

export default async function StaffPage() {
  const ctx = await requireRole("shop_admin");
  const t = await getTranslations("users");
  const supabase = await db();
  const { data } = await supabase.from("profiles").select("user_id, display_name, username, role, is_active").eq("shop_id", ctx.shop.id).order("role").order("display_name");
  return (
    <>
      <PageHeader title={t("title")} description={t("description")} />
      <UsersPanel shopId={ctx.shop.id} shopCode={ctx.shop.code} users={(data ?? []) as UserRow[]} roles={["shop_admin", "staff"]} />
    </>
  );
}
