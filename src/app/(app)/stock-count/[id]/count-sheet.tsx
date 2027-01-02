"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useTranslations } from "next-intl";
import { useRpc } from "@/hooks/use-rpc";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Section } from "@/components/app/card-section";
import { ProductSearch } from "@/components/app/product-search";
import { SaveButton } from "@/components/app/save-button";
import { Sums } from "@/components/app/sums";

type P = { id: string; name: string; barcode: string | null; stocked: boolean };

const SHOWN = 50;
const ROW = "flex flex-wrap items-center gap-x-3 gap-y-2 py-3 md:grid md:grid-cols-[minmax(0,1fr)_112px_160px] md:px-3";

/** The same map with one product taken out. */
function without<V>(map: Record<string, V>, id: string): Record<string, V> {
  return Object.fromEntries(Object.entries(map).filter(([k]) => k !== id));
}

/**
 * A count is blind: the sheet never says how many there should be. An empty box is
 * "not counted", which is not zero, and the stock of such a product is left alone.
 */
export function CountSheet({ countId, canEdit, products, initial, owners }: {
  countId: string; canEdit: boolean; products: P[]; initial: Record<string, number>; owners: string[];
}) {
  const t = useTranslations("stockCount");
  const tc = useTranslations("common");
  const { run } = useRpc();
  const [counts, setCounts] = useState<Record<string, number>>(initial);
  const [typed, setTyped] = useState<Record<string, string>>({});
  const [extra, setExtra] = useState<P[]>([]);
  const [latest, setLatest] = useState<string | null>(null);
  const [shown, setShown] = useState(SHOWN);
  const [review, setReview] = useState(false);
  const [busy, setBusy] = useState(false);
  const sending = useRef<Promise<unknown>>(Promise.resolve());

  const all = useMemo(() => {
    const known = new Set(products.map((p) => p.id));
    return [...products, ...extra.filter((p) => !known.has(p.id))];
  }, [products, extra]);
  // One added by hand stays on the sheet when its box is cleared, so it can be typed again.
  const added = new Set(extra.map((p) => p.id));
  const listed = all.filter((p) => p.stocked || added.has(p.id) || p.id in counts || p.id in typed);
  const counted = listed.filter((p) => p.id in counts);
  const open = listed.filter((p) => !(p.id in counts));
  // The one just scanned leads, so its number can be checked without looking for it.
  const rows = latest ? [...listed.filter((p) => p.id === latest), ...listed.filter((p) => p.id !== latest)] : listed;

  /** Saved one after another: two quick scans of one product must both count. */
  const save = (productId: string, qty: number | null, add = false) => {
    const job = sending.current.then(async () => {
      const { data, error } = await run<number | null>("set_count_item", { p_count_id: countId, p_product_id: productId, p_qty: qty, p_add: add }, { refresh: false });
      if (error) return;
      setCounts((c) => (typeof data === "number" ? { ...c, [productId]: data } : without(c, productId)));
    });
    sending.current = job;
    return job;
  };
  const commit = (productId: string) => {
    const text = typed[productId];
    if (text === undefined) return;
    const qty = text === "" ? null : Number(text);
    void save(productId, qty).then(() => setTyped((c) => without(c, productId)));
  };

  const leaving = Object.keys(typed).length > 0;
  useEffect(() => {
    if (!leaving) return;
    const warn = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [leaving]);

  const status = (p: P) => {
    const qty = counts[p.id];
    if (qty === undefined) return <Badge variant="muted">{t("notCounted")}</Badge>;
    return qty === 0 ? <Badge variant="warning">{t("noneLeft")}</Badge> : <Badge variant="success">{t("counted")}</Badge>;
  };
  const zero = counted.filter((p) => counts[p.id] === 0).length;
  const units = counted.reduce((a, p) => a + (counts[p.id] ?? 0), 0);
  const list = review ? [...counted, ...open] : rows;

  return (
    <div data-form className="grid items-start gap-4 xl:grid-cols-[minmax(0,1fr)_320px]">
      <Section>
        {canEdit && !review && (
          <div className="mb-4">
            <ProductSearch
              owners={owners}
              label={t("scanLabel")}
              onPick={(p) => {
                setExtra((x) => (x.some((e) => e.id === p.id) ? x : [...x, { id: p.id, name: p.name, barcode: p.barcode, stocked: false }]));
                setLatest(p.id);
                void save(p.id, 1, true);
              }}
            />
          </div>
        )}
        <div className={`hidden rounded-lg bg-surface font-display text-sm font-medium text-muted-foreground ${ROW.replace("flex flex-wrap", "")}`} aria-hidden>
          <span>{tc("product")}</span><span>{t("counted")}</span><span>{tc("status")}</span>
        </div>
        {list.length === 0 ? <p className="py-6 text-sm text-muted-foreground">{t("noItems")}</p> : (
          <ul className="divide-y" aria-label={tc("products")}>
            {list.slice(0, shown).map((p) => (
              <li key={p.id} className={ROW}>
                <span className="flex w-full min-w-0 flex-col md:w-auto">
                  <span className="font-display text-sm font-medium wrap-break-word">{p.name}</span>
                  <span className="text-sm text-muted-foreground">{p.barcode ?? "—"}</span>
                </span>
                {canEdit && !review ? (
                  <Input
                    inputMode="numeric"
                    autoComplete="off"
                    aria-label={t("countOf", { name: p.name })}
                    value={typed[p.id] ?? (p.id in counts ? String(counts[p.id]) : "")}
                    onFocus={(e) => e.currentTarget.select()}
                    onChange={(e) => setTyped((s) => ({ ...s, [p.id]: e.target.value.replace(/\D/g, "").slice(0, 6) }))}
                    onBlur={() => commit(p.id)}
                    onKeyDown={(e) => { if (e.key === "Enter") e.currentTarget.blur(); }}
                    className="money w-28 font-medium md:w-full"
                  />
                ) : <span className="money w-10 text-sm font-medium">{counts[p.id] ?? "–"}</span>}
                <span>{status(p)}</span>
              </li>
            ))}
          </ul>
        )}
        {list.length > shown && (
          <Button variant="outline" className="mt-4 w-full" onClick={() => setShown((n) => n + SHOWN)}>{t("showMore", { count: list.length - shown })}</Button>
        )}
      </Section>

      {review ? (
        <Section title={t("sendTitle")} className="xl:sticky xl:top-20">
          <div className="flex flex-col gap-5">
            <Sums items={[
              { label: t("counted"), value: counted.length, strong: true },
              { label: t("asZero"), value: zero },
              { label: t("notCounted"), value: open.length },
            ]} />
            <div className="flex flex-col gap-3 text-sm text-muted-foreground">
              {open.length > 0 && <p>{t("leftAlone", { count: open.length })}</p>}
              <p>{t("lockedAfter")}</p>
            </div>
            <div className="flex flex-col gap-3">
              <Button size="lg" disabled={busy} onClick={async () => {
                setBusy(true);
                await sending.current;
                await run("submit_stock_count", { p_count_id: countId }, { success: t("submitted") });
                setBusy(false);
              }}>{busy ? tc("saving") : t("submit")}</Button>
              <Button size="lg" variant="outline" onClick={() => setReview(false)}>{t("keepCounting")}</Button>
            </div>
          </div>
        </Section>
      ) : (
        <Section title={t("soFar")} className="xl:sticky xl:top-20">
          <div className="flex flex-col gap-5">
            <Sums items={[
              { label: t("counted"), value: counted.length, strong: true },
              { label: t("notCounted"), value: open.length },
              { label: t("units"), value: units },
            ]} />
            {canEdit && (
              <>
                <p className="text-sm text-muted-foreground">{t("countHint")}</p>
                <SaveButton size="lg" ready={counted.length > 0 || Object.values(typed).some(Boolean)} reason={t("noItems")} onClick={async () => { await sending.current; setReview(true); setShown(SHOWN); window.scrollTo({ top: 0 }); }}>{t("review")}</SaveButton>
              </>
            )}
          </div>
        </Section>
      )}
    </div>
  );
}
