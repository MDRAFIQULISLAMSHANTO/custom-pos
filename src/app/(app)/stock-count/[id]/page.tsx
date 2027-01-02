import { getTranslations } from "next-intl/server";
import { notFound } from "next/navigation";
import { requireRole } from "@/lib/session";
import { db, getBalances, getProducts, getProfilesMap, rpc } from "@/lib/data";
import { docNo } from "@/lib/doc-no";
import { getDates } from "@/lib/server-dates";
import { type SearchParams } from "@/lib/params";
import { PageHeader } from "@/components/app/page-header";
import { DataList } from "@/components/app/data-list";
import { Money } from "@/components/app/money";
import { Notice } from "@/components/app/notice";
import { Section } from "@/components/app/card-section";
import { StatusBadge } from "@/components/app/status-badge";
import { Sums } from "@/components/app/sums";
import { CountSheet } from "./count-sheet";
import { DecideCount } from "./decide-count";
import { COUNT_REASONS } from "./reasons";

type ReportRow = {
  product_id: string; product_name: string; received_qty: number; returned_qty: number; sold_qty: number; other_qty: number;
  expected_qty: number; counted_qty: number | null; missing_qty: number | null; unit_cost_paisa: number; missing_value_paisa: number | null;
};
type DutyRow = { user_id: string; display_name: string; sessions: number; hours: number };

export default async function StockCountPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: SearchParams }) {
  const ctx = await requireRole("depot_admin", "shop_admin");
  const t = await getTranslations("stockCount");
  const { formatDateTime } = await getDates();
  const tc = await getTranslations("common");
  const { id } = await params;
  const supabase = await db();
  const { data: count } = await supabase.from("stock_counts").select("*, shops(name, type)").eq("id", id).maybeSingle();
  if (!count) notFound();
  const shop = count.shops as unknown as { name: string; type: string };
  const canRun = ctx.role === "depot_admin" || shop.type === "own_business";
  const no = docNo("count", count.ref_no);

  if (count.status === "open") {
    const owners = [...new Set([ctx.depot.id, count.shop_id as string])];
    const [{ data: items }, products, balances, { data: last }] = await Promise.all([
      supabase.from("stock_count_items").select("product_id, counted_qty").eq("count_id", id),
      getProducts(owners),
      getBalances(count.shop_id),
      supabase.from("stock_counts").select("note, status, ref_no").eq("shop_id", count.shop_id).lt("ref_no", count.ref_no).order("ref_no", { ascending: false }).limit(1).maybeSingle(),
    ]);
    return (
      <>
        <PageHeader title={t("countTitle")} description={`${no} · ${shop.name}`} backHref="/stock-count" backLabel={t("title")} />
        {last?.status === "rejected" && last.note && <Notice tone="warning" className="mb-4">{t("askedAgain", { no: docNo("count", last.ref_no), reason: last.note })}</Notice>}
        <CountSheet
          countId={id}
          canEdit={canRun}
          products={products.map((p) => ({ id: p.id, name: p.name, barcode: p.barcode, stocked: Number(balances.get(p.id)?.saleable_qty ?? 0) !== 0 }))}
          initial={Object.fromEntries(((items ?? []) as { product_id: string; counted_qty: number | null }[]).flatMap((i) => (i.counted_qty === null ? [] : [[i.product_id, i.counted_qty]])))}
          owners={owners}
        />
      </>
    );
  }

  const sp = await searchParams;
  const [report, duty, people] = await Promise.all([
    rpc<ReportRow[]>("stock_count_report", { p_count_id: id }),
    rpc<DutyRow[]>("stock_count_staff", { p_count_id: id }),
    getProfilesMap(),
  ]);
  const rows = report ?? [];
  const short = rows.reduce((a, r) => a + Math.max(0, r.missing_qty ?? 0), 0);
  const over = rows.reduce((a, r) => a + Math.max(0, -(r.missing_qty ?? 0)), 0);
  const notCounted = rows.filter((r) => r.counted_qty === null).length;
  const value = rows.reduce((a, r) => a + Number(r.missing_value_paisa ?? 0), 0);
  const waiting = count.status === "submitted";
  const note = (COUNT_REASONS as readonly string[]).includes(count.note) || count.note === "match" ? t(`reasons.${count.note}` as never) : count.note;
  /** How the books came to the expected number, in the order it happened. */
  const story = (r: ReportRow) => {
    const start = r.expected_qty - r.received_qty + r.returned_qty + r.sold_qty - r.other_qty;
    return [
      t("story.start", { count: start }),
      r.received_qty > 0 && `+ ${t("story.received", { count: r.received_qty })}`,
      r.sold_qty !== 0 && `− ${t("story.out", { count: r.sold_qty })}`,
      r.returned_qty > 0 && `− ${t("story.returned", { count: r.returned_qty })}`,
      r.other_qty !== 0 && `${r.other_qty > 0 ? "+" : "−"} ${t("story.other", { count: Math.abs(r.other_qty) })}`,
    ].filter(Boolean).join(" ");
  };
  const gap = (r: ReportRow) => r.missing_qty === null ? "–"
    : r.missing_qty > 0 ? <span className="text-danger-text">{t("shortBy", { count: r.missing_qty })}</span>
      : r.missing_qty < 0 ? t("overBy", { count: -r.missing_qty }) : 0;

  return (
    <>
      <PageHeader
        title={t("checkTitle", { no })}
        description={t("countedAt", { shop: shop.name, date: formatDateTime(count.submitted_at ?? count.created_at) })}
        backHref="/stock-count"
        backLabel={t("title")}
        actions={waiting ? undefined : <StatusBadge status={count.status === "rejected" ? "recount" : count.status} />}
      />
      <div className="grid items-start gap-4 xl:grid-cols-[minmax(0,1fr)_320px]">
        <DataList
          sp={sp}
          rows={rows}
          rowKey={(r) => r.product_id}
          mobile={(r) => ({
            title: r.product_name,
            subtitle: `${t("expected")} ${r.expected_qty} · ${r.counted_qty === null ? t("notCounted") : `${t("counted")} ${r.counted_qty}`}`,
            right: gap(r),
            rightSub: r.missing_value_paisa ? <Money paisa={Number(r.missing_value_paisa)} /> : undefined,
          })}
          columns={[
            { key: "name", header: tc("product"), sort: (r) => r.product_name, cell: (r) => <><span className="font-display font-medium">{r.product_name}</span><span className="block text-sm text-muted-foreground">{story(r)}</span></> },
            { key: "exp", header: t("expected"), align: "right", sort: (r) => r.expected_qty, cell: (r) => r.expected_qty },
            { key: "cnt", header: t("counted"), align: "right", sort: (r) => r.counted_qty, className: "whitespace-nowrap", cell: (r) => r.counted_qty ?? t("notCounted") },
            { key: "miss", header: tc("difference"), align: "right", sort: (r) => r.missing_qty, className: "whitespace-nowrap", cell: gap },
            { key: "val", header: t("missingValue"), align: "right", sort: (r) => Number(r.missing_value_paisa ?? 0), cell: (r) => (r.missing_value_paisa ? <Money paisa={Number(r.missing_value_paisa)} /> : "–") },
          ]}
        />
        <Section title={waiting && canRun ? t("decision") : t("result")} className="xl:sticky xl:top-20">
          <div className="flex flex-col gap-5">
            <Sums items={[
              { label: t("short"), value: short, strong: true },
              { label: t("over"), value: over },
              { label: t("productsNotCounted"), value: notCounted },
              { label: t("totalMissing"), value: <Money paisa={value} /> },
              { label: t("countedBy"), value: people.get(count.submitted_by ?? count.started_by) ?? "—" },
              ...(duty?.length ? [{ label: t("onDuty"), value: duty.map((d) => d.display_name).join(", ") }] : []),
              ...(!waiting && note ? [{ label: t("reason"), value: note }] : []),
              ...(!waiting && count.decided_by ? [{ label: t("decidedBy"), value: people.get(count.decided_by) ?? "—" }] : []),
            ]} />
            {waiting && canRun && <DecideCount countId={id} differs={short + over > 0} />}
            {waiting && !canRun && <p className="text-sm text-muted-foreground">{t("waitingDepot")}</p>}
          </div>
        </Section>
      </div>
    </>
  );
}
