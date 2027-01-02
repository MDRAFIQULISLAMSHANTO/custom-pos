import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { notFound } from "next/navigation";
import { requireRole } from "@/lib/session";
import { db } from "@/lib/data";
import { formatBDT } from "@/lib/money";
import { getDates } from "@/lib/server-dates";
import type { Customer } from "@/lib/types";
import { PageHeader } from "@/components/app/page-header";
import { Section } from "@/components/app/card-section";
import { StatCard } from "@/components/app/stat-card";
import { Money } from "@/components/app/money";
import { PrintButton } from "@/components/app/print-button";
import { EditCustomerButton, OldDueButton, TakePaymentButton } from "../customer-actions";

type Entry = { id: string; type: string; amount_paisa: number; method: string | null; note: string | null; created_at: string; ref_table: string | null; ref_id: string | null };
type Bill = { id: string; bill_no: number; total_paisa: number; created_at: string };

export default async function CustomerPage({ params }: { params: Promise<{ id: string }> }) {
  const ctx = await requireRole("shop_admin", "staff");
  const t = await getTranslations("customers");
  const { formatDateTime } = await getDates();
  const tc = await getTranslations("common");
  const { id } = await params;
  const supabase = await db();
  const [{ data: c }, { data: entries }, { data: bills }, { data: opening }] = await Promise.all([
    supabase.from("customers").select("*").eq("id", id).maybeSingle(),
    supabase.from("customer_ledger_entries").select("id, type, amount_paisa, method, note, created_at, ref_table, ref_id").eq("customer_id", id).order("seq", { ascending: false }),
    supabase.from("sales").select("id, bill_no, total_paisa, created_at").eq("customer_id", id).order("created_at", { ascending: false }).limit(50),
    supabase.from("shops").select("needs_opening, opening_signed_at").eq("id", ctx.shop.id).maybeSingle(),
  ]);
  if (!c) notFound();
  const customer = c as Customer;
  const list = (entries ?? []) as Entry[];
  const due = list.reduce((a, e) => a + e.amount_paisa, 0);
  // Newest first: the balance after each entry is the due minus everything newer.
  const withBalance = list.map((e, i) => ({
    ...e,
    balance: due - list.slice(0, i).reduce((a, x) => a + x.amount_paisa, 0),
  }));

  return (
    <>
      <PageHeader
        title={customer.name}
        description={`${customer.phone}${customer.address ? ` · ${customer.address}` : ""}`}
        backHref="/customers"
        backLabel={t("title")}
        actions={<><PrintButton href={`/print/customer/${id}`} label={t("statement")} /><EditCustomerButton customer={customer} />{ctx.role === "shop_admin" && opening?.needs_opening && !opening.opening_signed_at && <OldDueButton customerId={id} />}<TakePaymentButton customerId={id} due={due} /></>}
      />
      <div className="mb-4 grid grid-cols-2 gap-3 md:w-2/3">
        {due < 0
          ? <StatCard label={t("credit")} value={formatBDT(-due)} tone="success" />
          : <StatCard label={t("due")} value={formatBDT(due)} tone={due > 0 ? "warning" : undefined} />}
        <StatCard label={t("dueLimit")} value={customer.due_limit_paisa === null ? t("noLimit") : formatBDT(customer.due_limit_paisa)} />
      </div>
      <div className="grid gap-4 md:grid-cols-2">
        <Section title={t("ledger")} bodyClassName="p-0">
          {withBalance.length === 0 ? <p className="px-4 py-6 text-sm text-muted-foreground md:px-6">{t("noEntries")}</p> : (
            <ul className="divide-y">
              {withBalance.map((e) => (
                <li key={e.id} className="flex items-center justify-between gap-3 px-4 py-2.5 md:px-6">
                  <div className="flex flex-col">
                    <span className="text-sm font-medium">{t(`entry.${e.type === "sale_due" && e.note?.endsWith("· credit") ? "credit_used" : e.type}` as never)}{e.method ? ` · ${tc(`paymentMethod.${e.method}` as never)}` : ""}{e.note ? ` · ${e.note}` : ""}</span>
                    <span className="text-xs text-muted-foreground">{formatDateTime(e.created_at)}</span>
                  </div>
                  <div className="flex flex-col items-end">
                    <Money paisa={e.amount_paisa} signed className="text-sm font-semibold" />
                    <span className="text-xs text-muted-foreground">{tc("balance")} <Money paisa={e.balance} /></span>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </Section>
        <Section title={t("bills")} bodyClassName="p-0">
          <ul className="divide-y">
            {((bills ?? []) as Bill[]).map((b) => (
              <li key={b.id}>
                <Link href={`/sales/${b.id}`} className="flex justify-between px-4 py-2.5 text-sm hover:bg-surface md:px-6">
                  <span>#{b.bill_no} · {formatDateTime(b.created_at)}</span>
                  <Money paisa={b.total_paisa} />
                </Link>
              </li>
            ))}
          </ul>
        </Section>
      </div>
    </>
  );
}
