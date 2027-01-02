import { getTranslations } from "next-intl/server";
import { notFound } from "next/navigation";
import { Printer } from "@/components/icons";
import Link from "next/link";
import { requireRole } from "@/lib/session";
import { db, getProfilesMap, getRule } from "@/lib/data";
import { getDates } from "@/lib/server-dates";
import { formatBDT } from "@/lib/money";
import { PageHeader } from "@/components/app/page-header";
import { DataList } from "@/components/app/data-list";
import { Money } from "@/components/app/money";
import { Facts, Section } from "@/components/app/card-section";
import { StatusBadge } from "@/components/app/status-badge";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { ReturnRequest } from "./return-request";

export type SaleItem = { id: string; product_name: string; qty: number; unit_price_paisa: number; line_total_paisa: number; discount_paisa: number; is_incentive: boolean };
type Payment = { id: string; method: string; amount_paisa: number; cash_received_paisa: number | null; change_paisa: number | null; reference: string | null };
type Ret = { id: string; return_no: number; status: string; refund_total_paisa: number; customer_return_items: { sale_item_id: string; qty: number; refund_paisa: number }[] };

export default async function SalePage({ params }: { params: Promise<{ id: string }> }) {
  const ctx = await requireRole("shop_admin", "staff");
  const t = await getTranslations("sales");
  const { formatDateTime } = await getDates();
  const tc = await getTranslations("common");
  const { id } = await params;
  const supabase = await db();
  const [{ data: sale }, { data: items }, { data: payments }, { data: returns }, people, returnsOn] = await Promise.all([
    supabase.from("sales").select("*, customers(name, phone)").eq("id", id).maybeSingle(),
    supabase.from("sale_items").select("id, product_name, qty, unit_price_paisa, line_total_paisa, discount_paisa, is_incentive").eq("sale_id", id).order("created_at"),
    supabase.from("sale_payments").select("id, method, amount_paisa, cash_received_paisa, change_paisa, reference").eq("sale_id", id),
    supabase.from("customer_returns").select("id, return_no, status, refund_total_paisa, customer_return_items(sale_item_id, qty, refund_paisa)").eq("sale_id", id),
    getProfilesMap(),
    getRule<boolean>("customer_returns_enabled", ctx.shop.id),
  ]);
  if (!sale) notFound();
  const customer = sale.customers as unknown as { name: string; phone: string } | null;
  const rows = (items ?? []) as SaleItem[];
  const rets = (returns ?? []) as unknown as Ret[];
  const returned: Record<string, { qty: number; paisa: number }> = {};
  for (const r of rets) {
    if (r.status === "rejected") continue;
    for (const i of r.customer_return_items) {
      const was = returned[i.sale_item_id] ?? { qty: 0, paisa: 0 };
      returned[i.sale_item_id] = { qty: was.qty + i.qty, paisa: was.paisa + Number(i.refund_paisa) };
    }
  }
  const discount = Number(sale.discount_paisa);
  const lineTotalCell = (r: SaleItem) => (
    <span className="flex flex-col items-end">
      <Money paisa={r.line_total_paisa} />
      {Number(r.discount_paisa) > 0 && <span className="text-xs text-success-text">{t("lineDiscount", { amount: formatBDT(Number(r.discount_paisa)) })}</span>}
    </span>
  );

  return (
    <>
      <PageHeader
        title={t("bill", { no: sale.bill_no })}
        description={`${formatDateTime(sale.created_at)} · ${people.get(sale.staff_id) ?? ""}`}
        backHref="/sales"
        backLabel={t("title")}
        actions={<Button variant="outline" asChild><Link href={`/print/receipt/${sale.id}`} target="_blank"><Printer /> {t("reprint")}</Link></Button>}
      />
      <Facts
        items={[
          { label: t("customer"), value: customer ? `${customer.name} · ${customer.phone}` : t("walkIn") },
          { label: t("priceType"), value: tc(`priceType.${sale.price_type}` as never) },
          { label: t("total"), value: <Money paisa={sale.total_paisa} /> },
          ...(discount > 0 ? [{ label: t("promo"), value: <span className="flex flex-wrap items-center gap-2"><span className="font-mono tracking-wider">{sale.promo_code}</span><span className="money text-success-text">{formatBDT(-discount)}</span></span> }] : []),
          ...(sale.approved_by ? [{ label: t("approvedBy", { name: "" }), value: people.get(sale.approved_by) ?? "—" }] : []),
        ]}
      />
      <Section title={t("items")} className="mb-4" bodyClassName="p-0">
        <DataList
          rows={rows}
          rowKey={(r) => r.id}
          mobile={(r) => ({ title: r.product_name, subtitle: `${r.qty} × ${formatBDT(r.unit_price_paisa)}${r.is_incentive ? ` · ${t("gift")}` : ""}`, right: lineTotalCell(r) })}
          columns={[
            { key: "name", header: tc("product"), cell: (r) => <span className="flex items-center gap-2">{r.product_name}{r.is_incentive && <Badge variant="info">{t("gift")}</Badge>}</span> },
            { key: "qty", header: tc("qty"), align: "right", cell: (r) => r.qty },
            { key: "price", header: tc("price"), align: "right", cell: (r) => <Money paisa={r.unit_price_paisa} /> },
            { key: "total", header: tc("total"), align: "right", cell: lineTotalCell },
          ]}
        />
      </Section>
      <Section title={t("payments")} className="mb-4" bodyClassName="p-0">
        <ul className="divide-y">
          {((payments ?? []) as Payment[]).map((p) => (
            <li key={p.id} className="flex justify-between px-4 py-2.5 text-sm md:px-6">
              <span>{tc(`paymentMethod.${p.method}` as never)}{p.reference ? ` · ${p.reference}` : ""}{p.cash_received_paisa !== null ? ` · ${tc("change")} ` : ""}{p.cash_received_paisa !== null && <Money paisa={p.change_paisa ?? 0} />}</span>
              <Money paisa={p.amount_paisa} className="font-semibold" />
            </li>
          ))}
        </ul>
      </Section>
      {rets.length > 0 && (
        <Section title={t("returns")} className="mb-4" bodyClassName="p-0">
          <ul className="divide-y">
            {rets.map((r) => (
              <li key={r.id} className="flex items-center justify-between px-4 py-2.5 text-sm md:px-6">
                <span>#{r.return_no} · <Money paisa={r.refund_total_paisa} /></span>
                <StatusBadge status={r.status} />
              </li>
            ))}
          </ul>
        </Section>
      )}
      {returnsOn === true ? (
        <ReturnRequest saleId={sale.id} items={rows} returned={returned} hasCustomer={Boolean(customer)} />
      ) : (
        <p className="text-sm text-muted-foreground">{t("returnsOff")}</p>
      )}
    </>
  );
}
