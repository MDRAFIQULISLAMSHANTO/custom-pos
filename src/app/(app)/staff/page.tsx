import { getTranslations } from "next-intl/server";
import { requireRole } from "@/lib/session";
import { db } from "@/lib/data";
import { pick, searchTerm, type SearchParams } from "@/lib/params";
import { PageHeader } from "@/components/app/page-header";
import { FilterBar, SelectFilter } from "@/components/app/filters";
import { UsersPanel } from "@/components/app/users-panel";
import { withSignInNames } from "@/lib/sign-in-names";

const ROLES = ["shop_admin", "staff"];

export default async function StaffPage({ searchParams }: { searchParams: SearchParams }) {
  const ctx = await requireRole("shop_admin");
  const t = await getTranslations("users");
  const supabase = await db();
  const { data } = await supabase.from("profiles").select("user_id, display_name, username, role, is_active").eq("shop_id", ctx.shop.id).order("role").order("display_name");
  const tc = await getTranslations("common");
  const ts = await getTranslations("status");
  const sp = await searchParams;
  const q = searchTerm(sp).toLowerCase();
  const role = pick(sp, "role", ROLES);
  const status = pick(sp, "status", ["active", "inactive"]);
  const users = (await withSignInNames(data ?? [])).filter((u) =>
    (!q || u.display_name.toLowerCase().includes(q) || u.username.toLowerCase().includes(q))
    && (!role || u.role === role)
    && (!status || u.is_active === (status === "active")));
  return (
    <>
      <PageHeader title={t("title")} description={t("description")} />
      <FilterBar search={t("searchPlaceholder")} keys={["role", "status"]} meta={tc("rows", { count: users.length })}>
        <SelectFilter label={t("role")} paramName="role" value={role} allLabel={tc("all")}
          options={ROLES.map((v) => ({ value: v, label: tc(`role.${v}` as never) }))} />
        <SelectFilter label={tc("status")} paramName="status" value={status} allLabel={tc("all")}
          options={[{ value: "active", label: ts("active") }, { value: "inactive", label: ts("inactive") }]} />
      </FilterBar>
      <UsersPanel shopId={ctx.shop.id} shopName={ctx.shop.name} shopCode={ctx.shop.code} users={users} roles={["shop_admin", "staff"]} />
    </>
  );
}
