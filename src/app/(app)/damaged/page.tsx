import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { requireRole } from "@/lib/session";
import { db, getShops } from "@/lib/data";
import { formatDate, formatDateTime } from "@/lib/dates";
import { param, type SearchParams } from "@/lib/params";
import { PageHeader } from "@/components/app/page-header";
import { DataList } from "@/components/app/data-list";
import { EmptyState } from "@/components/app/empty-state";
import { Money } from "@/components/app/money";
import { Section, Toolbar } from "@/components/app/card-section";
import { ShopFilter, TabFilter } from "@/components/app/filters";
import { ResolveShortage } from "../invoices/[id]/resolve-shortage";
import { CompanyReturnForm, MarkDamagedForm } from "./forms";

type Mark = { id: string; qty: number; unit_cost_paisa: number; note: string | null; created_at: string; products: { name: string } | null };
type CompanyReturn = { id: string; return_no: number; supplier_name: string | null; total_cost_paisa: number; created_at: string };
type Shortage = { id: string; qty: number; created_at: string; products: { name: string } | null; depot_invoices: { id: string; invoice_no: number } | null; shops: { name: string } | null };

export default async function DamagedPage({ searchParams }: { searchParams: SearchParams }) {
  const ctx = await requireRole("depot_admin", "shop_admin");
  const t = await getTranslations("damaged");
  const tc = await getTranslations("common");
  const sp = await searchParams;
  const isDepot = ctx.role === "depot_admin";
  const tabParam = param(sp, "tab");
  const tab = isDepot && (tabParam === "company" || tabParam === "shortages") ? tabParam : "damaged";
  const supabase = await db();
  const shops = isDepot ? await getShops() : [];
  const shopId = isDepot ? (param(sp, "shop") ?? ctx.depot.id) : ctx.shop.id;

  const tabs = isDepot ? (
    <TabFilter value={tab} options={[
        { value: "damaged", label: t("tabDamaged") },
        { value: "company", label: t("tabCompany") },
        { value: "shortages", label: t("tabShortages") },
      ]} />
  ) : null;

  if (tab === "company") {
    const { data } = await supabase.from("company_returns").select("id, return_no, supplier_name, total_cost_paisa, created_at").order("created_at", { ascending: false }).limit(100);
    const rows = (data ?? []) as CompanyReturn[];
    return (
      <>
        <PageHeader title={t("title")} />
        {tabs}
        <Section title={t("companyTitle")} className="mb-4">
          <p className="mb-3 text-sm text-muted-foreground">{t("companyBody")}</p>
          <CompanyReturnForm depotId={ctx.depot.id} />
        </Section>
        <DataList
          rows={rows}
          rowKey={(r) => r.id}
          empty={<EmptyState title={t("companyEmpty")} />}
          mobile={(r) => ({ title: t("companyNumber", { no: r.return_no }), subtitle: `${formatDate(r.created_at)} · ${r.supplier_name ?? "—"}`, right: <Money paisa={r.total_cost_paisa} /> })}
          columns={[
            { key: "no", header: "#", cell: (r) => r.return_no },
            { key: "date", header: tc("date"), cell: (r) => formatDate(r.created_at) },
            { key: "supplier", header: t("supplier"), cell: (r) => r.supplier_name ?? "—" },
            { key: "cost", header: tc("cost"), align: "right", cell: (r) => <Money paisa={r.total_cost_paisa} /> },
          ]}
        />
      </>
    );
  }

  if (tab === "shortages") {
    const { data } = await supabase.from("invoice_shortages")
      .select("id, qty, created_at, products(name), depot_invoices(id, invoice_no), shops(name)")
      .is("resolution", null).order("created_at");
    const rows = (data ?? []) as unknown as Shortage[];
    return (
      <>
        <PageHeader title={t("title")} />
        {tabs}
        {rows.length === 0 ? <EmptyState title={t("shortagesEmpty")} /> : (
          <Section bodyClassName="p-0">
            <ul className="divide-y">
              {rows.map((s) => (
                <li key={s.id} className="flex flex-col gap-2 px-4 py-3 md:flex-row md:items-center md:justify-between md:px-5">
                  <div className="flex flex-col">
                    <span className="text-sm font-medium">{s.products?.name} · {s.qty}</span>
                    <span className="text-xs text-muted-foreground">
                      {s.shops?.name} · <Link className="underline" href={`/invoices/${s.depot_invoices?.id}`}>{t("invoice", { no: s.depot_invoices?.invoice_no ?? 0 })}</Link> · {formatDate(s.created_at)}
                    </span>
                  </div>
                  <ResolveShortage shortageId={s.id} />
                </li>
              ))}
            </ul>
          </Section>
        )}
      </>
    );
  }

  const { data } = await supabase.from("damage_marks").select("id, qty, unit_cost_paisa, note, created_at, products(name)")
    .eq("shop_id", shopId).order("created_at", { ascending: false }).limit(100);
  const marks = (data ?? []) as unknown as Mark[];
  return (
    <>
      <PageHeader title={t("title")} />
      {tabs}
      {isDepot && (
        <Toolbar>
          <ShopFilter shops={shops} value={shopId} allowAll={false} />
        </Toolbar>
      )}
      <Section title={t("markTitle")} className="mb-4">
        <p className="mb-3 text-sm text-muted-foreground">{t("markBody")}</p>
        <MarkDamagedForm shopId={shopId} owners={[ctx.depot.id, shopId]} />
      </Section>
      <Section title={t("recent")} bodyClassName="p-0">
        {marks.length === 0 ? <p className="px-4 py-6 text-sm text-muted-foreground md:px-5">{t("empty")}</p> : (
          <ul className="divide-y">
            {marks.map((m) => (
              <li key={m.id} className="flex items-center justify-between gap-3 px-4 py-2.5 md:px-5">
                <div className="flex flex-col">
                  <span className="text-sm font-medium">{m.products?.name} × {m.qty}</span>
                  <span className="text-xs text-muted-foreground">{formatDateTime(m.created_at)}{m.note ? ` · ${m.note}` : ""}</span>
                </div>
                <Money paisa={m.unit_cost_paisa * m.qty} className="text-sm" />
              </li>
            ))}
          </ul>
        )}
      </Section>
    </>
  );
}
