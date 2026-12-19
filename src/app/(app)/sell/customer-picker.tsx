"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { UserPlus, UserRound, X } from "lucide-react";
import { formatBDT } from "@/lib/money";
import { supabaseBrowser } from "@/lib/supabase/client";
import type { Customer } from "@/lib/types";
import { Button } from "@/components/ui/button";
import { Command, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList } from "@/components/ui/command";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { CustomerForm } from "@/components/app/customer-form";
import { useIsAdmin } from "@/components/app/context";
import type { RegisterCustomer } from "./register";

/** CU1: tag a sale with a saved customer (search by phone) or leave it as a walk-in. */
export function CustomerPicker({
  shopId,
  customers,
  value,
  onChange,
}: {
  shopId: string;
  customers: RegisterCustomer[];
  value: RegisterCustomer | null;
  onChange: (c: RegisterCustomer | null) => void;
}) {
  const t = useTranslations("sell");
  const router = useRouter();
  const isAdmin = useIsAdmin();
  const [open, setOpen] = useState(false);
  const [adding, setAdding] = useState(false);
  const [query, setQuery] = useState("");

  return (
    <>
      <Button variant={value ? "secondary" : "outline"} size="sm" onClick={() => setOpen(true)} className="max-w-full">
        <UserRound /> <span className="truncate">{value ? value.name : t("walkIn")}</span>
      </Button>
      {value && (
        <Button variant="ghost" size="icon-sm" onClick={() => onChange(null)} aria-label={t("walkIn")}><X /></Button>
      )}
      <Dialog open={open} onOpenChange={(o) => { setOpen(o); if (!o) setAdding(false); }}>
        <DialogContent className="p-0 sm:max-w-md">
          <DialogHeader className="px-5 pt-5">
            <DialogTitle>{adding ? t("newCustomer") : t("pickCustomer")}</DialogTitle>
          </DialogHeader>
          {adding ? (
            <div className="px-5 pb-5">
              <CustomerForm
                shopId={shopId}
                isAdmin={isAdmin}
                initialPhone={/^\+?\d+$/.test(query) ? query : ""}
                onCancel={() => setAdding(false)}
                onSaved={async (id) => {
                  const { data } = await supabaseBrowser().from("customers").select("*").eq("id", id).single();
                  if (data) onChange({ ...(data as Customer), due: 0 });
                  setAdding(false);
                  setOpen(false);
                  router.refresh();
                }}
              />
            </div>
          ) : (
            <Command className="rounded-b-3xl">
              <CommandInput placeholder={t("searchCustomer")} value={query} onValueChange={setQuery} />
              <CommandList className="max-h-[50vh]">
                <CommandEmpty>
                  <Button variant="outline" onClick={() => setAdding(true)}><UserPlus /> {t("newCustomer")}</Button>
                </CommandEmpty>
                <CommandGroup>
                  <CommandItem value="__walkin" onSelect={() => { onChange(null); setOpen(false); }}>
                    <UserRound /> {t("walkIn")}
                  </CommandItem>
                  {customers.map((c) => (
                    <CommandItem key={c.id} value={`${c.name} ${c.phone}`} onSelect={() => { onChange(c); setOpen(false); }} className="flex justify-between gap-3 py-2.5">
                      <span className="flex min-w-0 flex-col">
                        <span className="font-medium wrap-break-word">{c.name}</span>
                        <span className="font-mono text-xs text-muted-foreground">{c.phone}</span>
                      </span>
                      {c.due > 0 && <span className="text-xs text-warning-text">{t("customerDue", { amount: formatBDT(c.due) })}</span>}
                      {c.due < 0 && <span className="text-xs text-success-text">{t("customerCredit", { amount: formatBDT(-c.due) })}</span>}
                    </CommandItem>
                  ))}
                </CommandGroup>
              </CommandList>
              <div className="border-t p-3">
                <Button variant="ghost" className="w-full" onClick={() => setAdding(true)}><UserPlus /> {t("newCustomer")}</Button>
              </div>
            </Command>
          )}
        </DialogContent>
      </Dialog>
    </>
  );
}
