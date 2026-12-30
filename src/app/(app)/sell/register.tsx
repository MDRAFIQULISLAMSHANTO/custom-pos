"use client";

import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { toast } from "sonner";
import { Camera, Gift, HandCoins, Keyboard, ScanBarcode, Search, Trash2, X } from "@/components/icons";
import { cn } from "@/lib/utils";
import { formatBDT, lineTotal } from "@/lib/money";
import { parseError } from "@/lib/errors";
import { openBill, restoreLines, type BillLine as Line, type OpenBill } from "@/lib/open-bill";
import { supabaseBrowser } from "@/lib/supabase/client";
import { useErrorMessage } from "@/hooks/use-rpc";
import type { Category, Customer, PriceType } from "@/lib/types";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle, AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import { InputGroup, InputGroupAddon, InputGroupButton, InputGroupInput } from "@/components/ui/input-group";
import { Segmented, SegmentedItem } from "@/components/app/tabs";
import { Money } from "@/components/app/money";
import { QtyStepper } from "@/components/app/qty-stepper";
import { ProductPicker } from "@/components/app/product-picker";
import { useApp } from "@/components/app/context";
import { AccountPaymentDialog, useBalanceText } from "@/components/app/account-payment";
import { CustomerPicker } from "./customer-picker";
import { PaymentSheet, type AccountPayment, type CartItem, type PaymentLine } from "./payment-sheet";
import { WholesaleDialog } from "./wholesale-dialog";
import { CameraScan } from "./camera-scan";
import { QuickPicks } from "./quick-picks";
import { SaleDone } from "./sale-done";

export type RegisterProduct = { id: string; name: string; barcode: string | null; retail: number; wholesale: number; stock: number; categoryId: string | null };
export type RegisterCustomer = Customer & { due: number };
type Approval = { id: string; name: string };
export type Done = {
  id: string; billNo: number; change: number; total: number;
  /** With a saved customer: what went to their account and where it stands now (+ due, − credit). */
  account: { name: string; paid: number; balance: number } | null;
};

function newRef() {
  return crypto.randomUUID();
}

type RegisterProps = {
  shopId: string;
  products: RegisterProduct[];
  customers: RegisterCustomer[];
  categories: Category[];
  incentivesEnabled: boolean;
  readOnly: boolean;
};

const never = () => () => {};

/** Starts the counter with the bill this tab was left with, if there is one. */
export function Register(props: RegisterProps) {
  const { userId } = useApp();
  // The server cannot see the tab's storage, so the kept bill arrives once the page is live.
  const live = useSyncExternalStore(never, () => true, () => false);
  const kept = useMemo(() => (live ? openBill.read(userId, props.shopId) : null), [live, userId, props.shopId]);
  return <Counter key={kept ? "kept" : "new"} {...props} kept={kept} live={live} />;
}

function Counter({
  shopId,
  products: initialProducts,
  customers,
  categories,
  incentivesEnabled,
  readOnly,
  kept,
  live,
}: RegisterProps & { kept: OpenBill | null; live: boolean }) {
  const t = useTranslations("sell");
  const tc = useTranslations("common");
  const ctx = useApp();
  const router = useRouter();
  const errorMessage = useErrorMessage();
  const balanceText = useBalanceText();
  const scanRef = useRef<HTMLInputElement>(null);

  const [products, setProducts] = useState(initialProducts);
  // Fresh stock from the server replaces the local copy (adjusting state during render).
  const [serverProducts, setServerProducts] = useState(initialProducts);
  if (serverProducts !== initialProducts) {
    setServerProducts(initialProducts);
    setProducts(initialProducts);
  }
  const byId = useMemo(() => new Map(products.map((p) => [p.id, p])), [products]);
  const byBarcode = useMemo(() => new Map(products.filter((p) => p.barcode).map((p) => [p.barcode as string, p])), [products]);

  const [restored] = useState(() => kept && restoreLines(kept.lines, new Map(initialProducts.map((p) => [p.id, p.stock]))));
  const [lines, setLines] = useState<Line[]>(restored?.lines ?? []);
  const [code, setCode] = useState("");
  const [typing, setTyping] = useState(false);
  const [priceType, setPriceType] = useState<PriceType>("retail");
  const [approval, setApproval] = useState<Approval | null>(null);
  const [customer, setCustomer] = useState<RegisterCustomer | null>(() => customers.find((c) => c.id === kept?.customerId) ?? null);
  const [problem, setProblem] = useState<string | null>(null);
  const [payOpen, setPayOpen] = useState(false);
  const [payKey, setPayKey] = useState(0);
  const [wholesaleOpen, setWholesaleOpen] = useState(false);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [giftOpen, setGiftOpen] = useState(false);
  const [collectOpen, setCollectOpen] = useState(false);
  const [collectKey, setCollectKey] = useState(0);
  const [cameraOpen, setCameraOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState<Done | null>(null);
  const [clientRef, setClientRef] = useState(() => kept?.clientRef ?? newRef());
  // What was sent when the connection dropped: that bill may or may not be saved.
  const [tried, setTried] = useState<string | null>(kept?.tried ?? null);

  useEffect(() => {
    // Before the page is live the bill is empty only because the kept one is not read yet.
    if (!live) return;
    openBill.write(ctx.userId, shopId, lines.length && !done ? { lines, customerId: customer?.id ?? null, clientRef, tried } : null);
  }, [live, ctx.userId, shopId, lines, done, customer, clientRef, tried]);
  const billCut = restored?.changed ?? false;
  useEffect(() => {
    if (billCut) toast.warning(t("billCut"), { id: "bill-cut", duration: 8000 });
  }, [billCut, t]);

  const focusScan = useCallback(() => {
    requestAnimationFrame(() => scanRef.current?.focus({ preventScroll: true }));
  }, []);

  // Keyboard-wedge scanners type into whatever has focus: send stray keys back to the scan input.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const el = document.activeElement as HTMLElement | null;
      const typingSomewhere = el && (el.tagName === "INPUT" || el.tagName === "TEXTAREA" || el.tagName === "SELECT" || el.isContentEditable);
      const inDialog = el?.closest("[role=dialog]");
      if (!typingSomewhere && !inDialog && e.key.length === 1 && !e.ctrlKey && !e.metaKey && !e.altKey) {
        scanRef.current?.focus();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const unitOf = useCallback(
    (l: Line) => {
      const p = byId.get(l.productId);
      if (!p || l.gift) return 0;
      return priceType === "wholesale" ? p.wholesale : p.retail;
    },
    [byId, priceType],
  );
  const total = lines.reduce((sum, l) => sum + lineTotal(unitOf(l), l.qty), 0);
  const itemCount = lines.reduce((sum, l) => sum + l.qty, 0);
  const giftCount = lines.reduce((sum, l) => sum + (l.gift ? l.qty : 0), 0);
  const cartItems: CartItem[] = lines.map((l) => ({ product_id: l.productId, qty: l.qty, is_incentive: l.gift }));
  const qtyInCart = (productId: string) => lines.filter((l) => l.productId === productId).reduce((s, l) => s + l.qty, 0);

  const addProduct = useCallback(
    (p: RegisterProduct, gift = false) => {
      setProblem(null);
      const inCart = lines.filter((l) => l.productId === p.id).reduce((s, l) => s + l.qty, 0);
      if (p.stock <= 0) {
        toast.error(t("outOfStock", { name: p.name }));
        return;
      }
      if (inCart + 1 > p.stock) {
        toast.warning(t("onlyLeft", { count: p.stock, name: p.name }));
        return;
      }
      setLines((current) => {
        const same = current.find((l) => l.productId === p.id && l.gift === gift);
        if (same) return current.map((l) => (l === same ? { ...l, qty: l.qty + 1 } : l));
        return [{ key: `${p.id}-${gift ? "g" : "s"}`, productId: p.id, qty: 1, gift }, ...current];
      });
    },
    [lines, t],
  );

  const onScan = (raw: string) => {
    const value = raw.trim();
    setCode("");
    if (!value) return;
    const p = byBarcode.get(value);
    if (!p) {
      toast.error(t("notFound", { code: value }));
    } else {
      addProduct(p);
    }
    focusScan();
  };

  const setQty = (key: string, qty: number) => setLines((ls) => ls.map((l) => (l.key === key ? { ...l, qty } : l)));
  const removeLine = (key: string) => {
    setLines((ls) => ls.filter((l) => l.key !== key));
    focusScan();
  };

  const reset = () => {
    setLines([]);
    setCustomer(null);
    setPriceType("retail");
    setApproval(null);
    setProblem(null);
    setDone(null);
    setClientRef(newRef());
    setTried(null);
    focusScan();
  };

  const switchPrice = async (next: PriceType) => {
    if (next === priceType) return;
    if (next === "retail") {
      setPriceType("retail");
      setApproval(null);
      return;
    }
    if (ctx.role === "shop_admin") {
      const { data, error } = await supabaseBrowser().rpc("approve_wholesale", { p_shop_id: shopId, p_pin: null });
      if (error || !data?.ok) {
        toast.error(errorMessage(parseError(error ?? data?.error)));
        return;
      }
      setApproval({ id: data.approval_id, name: data.approved_by_name });
      setPriceType("wholesale");
    } else {
      setWholesaleOpen(true);
    }
  };

  const complete = async (payments: PaymentLine[], account: AccountPayment | null, promoCode: string | null) => {
    setBusy(true);
    const sent = JSON.stringify([customer?.id ?? null, priceType, cartItems, payments, account, promoCode]);
    const { data, error } = await supabaseBrowser().rpc("checkout", {
      p_shop_id: shopId,
      p_customer_id: customer?.id ?? null,
      p_price_type: priceType,
      p_approval_id: approval?.id ?? null,
      p_items: cartItems,
      p_payments: payments,
      p_account_payment: account,
      p_client_ref: clientRef,
      p_note: undefined,
      p_promo_code: promoCode ?? undefined,
    });
    setBusy(false);
    if (error) {
      const parsed = parseError(error);
      toast.error(errorMessage(parsed));
      if (parsed.code === "NETWORK") setTried((first) => first ?? sent);
      if (parsed.code === "INSUFFICIENT_STOCK" && parsed.params.product) {
        setProblem(parsed.params.product);
        const available = Number(parsed.params.available ?? 0);
        setProducts((ps) => ps.map((p) => (p.id === parsed.params.product ? { ...p, stock: available } : p)));
        setPayOpen(false);
      }
      if (parsed.code === "APPROVAL_REQUIRED") {
        setPriceType("retail");
        setApproval(null);
        setPayOpen(false);
      }
      return;
    }
    const sale = data as { duplicate?: boolean; id: string; bill_no: number; total_paisa: number; account_paid_paisa: number; balance_after_paisa: number | null };
    const cash = payments.find((p) => p.method === "cash");
    setPayOpen(false);
    // The first try had been saved after all, and the bill was changed since:
    // the database keeps the first one, so what was changed is not on it.
    const older = !!sale.duplicate && tried !== null && tried !== sent;
    if (older) toast.warning(t("savedEarlier", { bill: sale.bill_no }), { duration: Infinity, closeButton: true });
    setDone({
      id: sale.id,
      billNo: sale.bill_no,
      total: sale.total_paisa,
      change: cash && !older ? (cash.cash_received_paisa ?? cash.amount_paisa) - cash.amount_paisa : 0,
      account: customer && sale.balance_after_paisa !== null
        ? { name: customer.name, paid: Number(sale.account_paid_paisa), balance: Number(sale.balance_after_paisa) }
        : null,
    });
    // Local stock goes down now; the server copy arrives with the refresh.
    setProducts((ps) => ps.map((p) => ({ ...p, stock: p.stock - qtyInCart(p.id) })));
    router.refresh();
  };

  const pickerProducts = (gift: boolean) => (
    <ProductPicker
      owners={[ctx.depot.id, shopId]}
      stockShopId={shopId}
      onlyInStock
      priceField={priceType === "wholesale" ? "wholesale_price_paisa" : "retail_price_paisa"}
      open={gift ? giftOpen : pickerOpen}
      onOpenChange={(o) => {
        if (gift) setGiftOpen(o);
        else setPickerOpen(o);
        if (!o) focusScan();
      }}
      hideTrigger
      onPick={(p) => {
        const local = byId.get(p.id);
        if (local) addProduct(local, gift);
      }}
    />
  );

  const summary = (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center gap-2">
        <CustomerPicker shopId={shopId} customers={customers} value={customer} onChange={(c) => { setCustomer(c); focusScan(); }} />
        <Segmented type="single"
          value={priceType}
          onValueChange={(v) => v && void switchPrice(v as PriceType)}
          aria-label={tc("price")}
        >
          <SegmentedItem value="retail">{t("retail")}</SegmentedItem>
          <SegmentedItem value="wholesale">{t("wholesale")}</SegmentedItem>
        </Segmented>
      </div>
      {approval && <p className="text-sm text-info-text">{t("approvedBy", { name: approval.name })}</p>}
      {customer && (
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="text-sm text-muted-foreground">
            <span className={cn("font-medium", customer.due > 0 && "text-warning-text", customer.due < 0 && "text-success-text")}>
              {balanceText(customer.due)}
            </span>{" "}
            · {customer.due_limit_paisa === null ? t("noLimit") : t("dueLimit", { amount: formatBDT(customer.due_limit_paisa) })}
          </p>
          <Button variant="outline" size="sm" disabled={readOnly} onClick={() => { setCollectKey((k) => k + 1); setCollectOpen(true); }}>
            <HandCoins /> {t("collectDue")}
          </Button>
        </div>
      )}
    </div>
  );

  const pay = () => { setPayKey((k) => k + 1); setPayOpen(true); };
  const canPay = lines.length > 0 && !readOnly && !payOpen && !done;
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "F9" || !canPay || document.querySelector("[role=dialog],[role=alertdialog]")) return;
      e.preventDefault();
      setPayKey((k) => k + 1);
      setPayOpen(true);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [canPay]);

  return (
    // Phone: one column in thumb order (scan, customer, bill, shelf) over a sticky
    // charge bar; the sections dissolve (display: contents) so their children can
    // interleave. Tablet: the shelf on the left, the bill on the right with Charge
    // at the bottom right, each scrolling inside its own panel.
    <div className="flex flex-col gap-3 md:grid md:h-[calc(100dvh-7.5rem)] md:min-h-[560px] md:grid-cols-[280px_minmax(0,1fr)] md:gap-4 xl:grid-cols-[376px_minmax(0,1fr)] xl:gap-6">
      <section aria-label={t("orderPanel")} className="contents md:flex md:min-h-0 md:min-w-0 md:flex-col md:gap-4">
        <h1 className="sr-only">{t("title")}</h1>
        <form
          className="sticky top-14 z-10 order-1 -mx-4 bg-background px-4 pt-1 pb-2 md:static md:order-none md:mx-0 md:p-0"
          onSubmit={(e) => {
            e.preventDefault();
            onScan(code);
          }}
        >
          <InputGroup className="h-12 md:h-14">
            <InputGroupAddon><ScanBarcode /></InputGroupAddon>
            <InputGroupInput
              ref={scanRef}
              autoFocus
              value={code}
              onChange={(e) => setCode(e.target.value)}
              inputMode={typing ? "text" : "none"}
              enterKeyHint="go"
              autoComplete="off"
              placeholder={t("scanPlaceholder")}
              aria-label={t("scanLabel")}
              className="text-base"
              disabled={readOnly}
            />
            <InputGroupAddon align="inline-end">
              <InputGroupButton size="icon-sm" onClick={() => { setTyping((v) => !v); focusScan(); }} aria-label={tc("search")} aria-pressed={typing}>
                <Keyboard />
              </InputGroupButton>
              <InputGroupButton size="icon-sm" onClick={() => setPickerOpen(true)} aria-label={t("search")} disabled={readOnly}>
                <Search />
              </InputGroupButton>
              <InputGroupButton size="icon-sm" onClick={() => setCameraOpen(true)} aria-label={t("camera")} disabled={readOnly}>
                <Camera />
              </InputGroupButton>
            </InputGroupAddon>
          </InputGroup>
        </form>

        <div className="contents md:flex md:min-h-0 md:flex-1 md:flex-col md:overflow-hidden md:card-surface">
          <div className="order-2 md:order-none md:border-b md:px-5 md:py-3">{summary}</div>
          <div className="order-3 md:order-none md:min-h-0 md:flex-1 md:overflow-y-auto">
            {lines.length === 0 ? (
              <div className="flex items-center justify-center gap-3 rounded-2xl border border-dashed border-line-strong px-4 py-5 text-center text-sm text-muted-foreground md:h-full md:flex-col md:rounded-none md:border-0 md:text-base">
                <ScanBarcode className="size-5 shrink-0 md:size-8" />
                {t("emptyCart")}
              </div>
            ) : (
              <ul className="divide-y overflow-hidden rounded-2xl border md:rounded-none md:border-0 md:border-b" aria-live="polite" aria-label={t("cartLabel")}>
                {lines.map((l) => {
                  const p = byId.get(l.productId);
                  if (!p) return null;
                  const unit = unitOf(l);
                  const short = problem === p.id || qtyInCart(p.id) > p.stock;
                  return (
                    <li
                      key={l.key}
                      className={cn(
                        "grid grid-cols-[auto_minmax(0,1fr)_44px] items-center gap-x-3 gap-y-2 py-3 pr-2 pl-4 md:pl-5 xl:grid-cols-[minmax(0,1fr)_auto_minmax(84px,auto)_44px]",
                        short && "bg-danger-soft",
                      )}
                    >
                      <div className="col-span-full flex min-w-0 flex-col gap-0.5 xl:col-span-1">
                        <span className="flex flex-wrap items-center gap-x-2 gap-y-1 font-display text-base leading-5 font-medium">
                          <span className="min-w-0 wrap-break-word">{p.name}</span>
                          {l.gift && <Badge variant="info"><Gift /> {t("gift")}</Badge>}
                        </span>
                        <span className={cn("text-sm text-muted-foreground", short && "text-danger-text")}>
                          <Money paisa={unit} tone="plain" /> · {t("inStock", { count: p.stock })}
                        </span>
                      </div>
                      <QtyStepper value={l.qty} max={Math.max(1, p.stock - (qtyInCart(p.id) - l.qty))} onChange={(v) => setQty(l.key, v)} />
                      <Money paisa={lineTotal(unit, l.qty)} className="text-right text-base" />
                      <Button variant="ghost" size="icon" onClick={() => removeLine(l.key)} aria-label={tc("remove")}>
                        <Trash2 />
                      </Button>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
          {lines.length > 0 && (
            <div className="order-4 flex flex-wrap items-center gap-2 md:order-none md:border-t md:px-5 md:pt-2 md:pb-4">
              {incentivesEnabled && (
                <Button variant="outline" onClick={() => setGiftOpen(true)}>
                  <Gift /> {t("addGift")}
                </Button>
              )}
              <ClearBill onClear={reset} className="ml-auto" />
            </div>
          )}
          <div className="payable hidden items-center justify-between gap-4 p-5 md:flex">
            <div className="flex min-w-0 flex-col gap-1">
              <span className="font-display text-sm font-medium">
                {t("items", { count: itemCount })}
                {giftCount > 0 && <> · {t("giftLines", { count: giftCount })}</>}
              </span>
              <Money paisa={total} className="pos-total text-white" tone="plain" />
            </div>
            <Button size="xl" className="payable-action min-w-40 shrink-0 xl:min-w-[200px]" disabled={!lines.length || readOnly} onClick={pay}>
              {t("charge", { amount: formatBDT(total) })}
            </Button>
          </div>
        </div>
      </section>

      <section aria-label={t("productsPanel")} className="contents md:order-first md:flex md:min-h-0 md:flex-col">
        <div className="order-5 md:flex md:min-h-0 md:flex-1 md:flex-col">
          <QuickPicks
            products={products}
            categories={categories}
            priceType={priceType}
            inCart={qtyInCart}
            onPick={(p) => { addProduct(p); focusScan(); }}
            disabled={readOnly}
          />
        </div>
      </section>

      <div className="fixed inset-x-0 bottom-0 z-30 md:hidden">
        <div className="payable flex items-center justify-between gap-3 px-4 pt-3 pb-[max(env(safe-area-inset-bottom),12px)]">
          <div className="flex min-w-0 flex-col">
            <span className="text-sm">{t("items", { count: itemCount })}</span>
            <Money paisa={total} className="figure-compact text-white" tone="plain" />
          </div>
          <Button size="xl" className="payable-action min-w-0 flex-1 px-4" disabled={!lines.length || readOnly} onClick={pay}>
            {t("charge", { amount: formatBDT(total) })}
          </Button>
        </div>
      </div>
      <div className="order-last h-24 md:hidden" aria-hidden />

      {pickerProducts(false)}
      {pickerProducts(true)}

      <PaymentSheet
        key={payKey}
        open={payOpen}
        onOpenChange={(o) => { setPayOpen(o); if (!o) focusScan(); }}
        shopId={shopId}
        total={total}
        items={cartItems}
        priceType={priceType}
        customer={customer}
        busy={busy}
        onComplete={complete}
      />
      {customer && (
        <AccountPaymentDialog
          key={`${customer.id}-${collectKey}`}
          open={collectOpen}
          onOpenChange={(o) => { setCollectOpen(o); if (!o) focusScan(); }}
          customerId={customer.id}
          balance={customer.due}
          onSaved={(after) => setCustomer({ ...customer, due: after })}
        />
      )}
      <WholesaleDialog
        open={wholesaleOpen}
        onOpenChange={(o) => { setWholesaleOpen(o); if (!o) focusScan(); }}
        shopId={shopId}
        onApproved={(a) => { setApproval(a); setPriceType("wholesale"); }}
      />
      <CameraScan open={cameraOpen} onOpenChange={(o) => { setCameraOpen(o); if (!o) focusScan(); }} onCode={onScan} />
      <SaleDone done={done} onNew={reset} />
    </div>
  );
}

/** Empties the bill after asking, so a stray tap on a long bill loses nothing. */
function ClearBill({ onClear, className }: { onClear: () => void; className?: string }) {
  const t = useTranslations("sell");
  const tc = useTranslations("common");
  return (
    <AlertDialog>
      <AlertDialogTrigger asChild>
        <Button variant="ghost" className={className}><X /> {t("clear")}</Button>
      </AlertDialogTrigger>
      <AlertDialogContent>
        <AlertDialogHeader><AlertDialogTitle>{t("clearTitle")}</AlertDialogTitle></AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>{tc("cancel")}</AlertDialogCancel>
          <AlertDialogAction onClick={onClear}>{t("clear")}</AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
