"use client";

import { useEffect, useState } from "react";
import { supabaseBrowser } from "@/lib/supabase/client";
import type { Category, Product } from "@/lib/types";

export type PickedProduct = Product & { stock: number | null };
export type Bucket = "saleable" | "returned" | "damaged";

const PAGE = 1000; // The most rows the API returns at once.

/** The products that can be picked, with the stock held at `stockShopId`. `null` while loading. */
export function useCatalogue({ enabled = true, owners, stockShopId, bucket = "saleable" }: {
  enabled?: boolean;
  owners: string[];
  stockShopId?: string;
  bucket?: Bucket;
}) {
  const [products, setProducts] = useState<PickedProduct[] | null>(null);
  const [categories, setCategories] = useState<Category[]>([]);
  const ownersKey = owners.join(",");

  useEffect(() => {
    if (!enabled) return;
    let cancelled = false;
    (async () => {
      const supabase = supabaseBrowser();
      const all = async <T,>(page: (from: number, to: number) => PromiseLike<{ data: unknown }>) => {
        const rows: T[] = [];
        for (let from = 0; ; from += PAGE) {
          const { data } = await page(from, from + PAGE - 1);
          const got = (data ?? []) as T[];
          rows.push(...got);
          if (got.length < PAGE) return rows;
        }
      };
      const [rows, { data: named }, balances] = await Promise.all([
        all<Product>((a, b) => supabase.from("products").select("*").in("owner_shop_id", ownersKey.split(",")).eq("is_active", true).order("name").order("id").range(a, b)),
        supabase.from("categories").select("id, name, is_active").order("created_at"),
        stockShopId
          ? all<Record<string, string | number>>((a, b) => supabase.from("stock_balances").select("product_id, saleable_qty, returned_qty, damaged_qty").eq("shop_id", stockShopId).order("product_id").range(a, b))
          : [],
      ]);
      if (cancelled) return;
      const stock = new Map(balances.map((b) => [b.product_id as string, Number(b[`${bucket}_qty`])]));
      setCategories((named ?? []) as Category[]);
      setProducts(rows.map((p) => ({ ...p, stock: stockShopId ? (stock.get(p.id) ?? 0) : null })));
    })();
    return () => { cancelled = true; };
  }, [enabled, ownersKey, stockShopId, bucket]);

  return { products, categories };
}
