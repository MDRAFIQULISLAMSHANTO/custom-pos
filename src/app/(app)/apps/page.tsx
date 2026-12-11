import { getTranslations } from "next-intl/server";
import { requireRole } from "@/lib/session";
import { navFor } from "@/lib/nav";
import { PageHeader } from "@/components/app/page-header";
import { AppLauncher } from "@/components/app/app-launcher";

export async function generateMetadata() {
  const t = await getTranslations("nav");
  return { title: t("apps") };
}

export default async function AppsPage() {
  const ctx = await requireRole();
  const t = await getTranslations("nav");
  return (
    <>
      <PageHeader title={t("apps")} description={t("appsDescription")} />
      <AppLauncher items={navFor(ctx).filter((i) => i.key !== "apps")} />
    </>
  );
}
