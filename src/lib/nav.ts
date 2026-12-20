import {
  BadgePercent, BarChart3, BookOpen, Landmark, LayoutGrid, Boxes, ClipboardCheck, FileText, LayoutDashboard, Package, PackageX,
  ReceiptText, ScanBarcode, Settings, ShoppingCart, Store, Ticket, Truck, Undo2, UserCog, Users, Wallet, Banknote,
  type LucideIcon,
} from "lucide-react";
import type { AppContext, Role, ShopType } from "./types";

export type NavKey =
  | "apps" | "dashboard" | "sell" | "sales" | "customers" | "cash" | "products" | "purchases" | "stock"
  | "invoices" | "returns" | "damaged" | "stockCount" | "ledger" | "expenses" | "staff" | "shops"
  | "suppliers" | "vouchers" | "promotions"
  | "accounting" | "reports" | "settings";

/**
 * Six small groups beat four long ones: nothing here is more than four items,
 * so a group is read at a glance rather than scanned. `home` and `admin` are
 * single-purpose rails pinned to the top and bottom of the sidebar.
 */
export type NavGroup = "home" | "counter" | "stock" | "deliveries" | "buying" | "money" | "manage" | "admin";

export type NavItem = {
  href: string;
  key: NavKey;
  icon: LucideIcon;
  group: NavGroup;
  roles: Role[];
  shopTypes?: ShopType[];
};

const ITEMS: NavItem[] = [
  { href: "/dashboard", key: "dashboard", icon: LayoutDashboard, group: "home", roles: ["depot_admin", "shop_admin"] },

  { href: "/apps", key: "apps", icon: LayoutGrid, group: "home", roles: ["depot_admin", "shop_admin", "staff"] },

  { href: "/sell", key: "sell", icon: ScanBarcode, group: "counter", roles: ["shop_admin", "staff"] },
  { href: "/sales", key: "sales", icon: ReceiptText, group: "counter", roles: ["shop_admin", "staff"] },
  { href: "/customers", key: "customers", icon: Users, group: "counter", roles: ["shop_admin", "staff"] },
  { href: "/cash", key: "cash", icon: Wallet, group: "counter", roles: ["shop_admin", "staff"] },

  { href: "/products", key: "products", icon: Package, group: "stock", roles: ["depot_admin", "shop_admin"] },
  { href: "/stock", key: "stock", icon: Boxes, group: "stock", roles: ["depot_admin", "shop_admin"] },
  { href: "/stock-count", key: "stockCount", icon: ClipboardCheck, group: "stock", roles: ["depot_admin", "shop_admin"] },
  { href: "/damaged", key: "damaged", icon: PackageX, group: "stock", roles: ["depot_admin", "shop_admin"], shopTypes: ["depot", "own_business"] },

  { href: "/invoices", key: "invoices", icon: FileText, group: "deliveries", roles: ["depot_admin", "shop_admin"] },
  { href: "/returns", key: "returns", icon: Undo2, group: "deliveries", roles: ["depot_admin", "shop_admin"] },

  { href: "/purchases", key: "purchases", icon: ShoppingCart, group: "buying", roles: ["depot_admin", "shop_admin"], shopTypes: ["depot", "own_business"] },
  { href: "/suppliers", key: "suppliers", icon: Truck, group: "buying", roles: ["depot_admin", "shop_admin"], shopTypes: ["depot", "own_business"] },

  { href: "/ledger", key: "ledger", icon: BookOpen, group: "money", roles: ["shop_admin"] },
  { href: "/expenses", key: "expenses", icon: Banknote, group: "money", roles: ["shop_admin"] },
  { href: "/accounting", key: "accounting", icon: Landmark, group: "money", roles: ["depot_admin", "shop_admin"] },
  { href: "/reports", key: "reports", icon: BarChart3, group: "money", roles: ["depot_admin", "shop_admin"] },

  { href: "/shops", key: "shops", icon: Store, group: "manage", roles: ["depot_admin"] },
  { href: "/staff", key: "staff", icon: UserCog, group: "manage", roles: ["shop_admin"] },
  { href: "/vouchers", key: "vouchers", icon: Ticket, group: "manage", roles: ["shop_admin"] },
  { href: "/promotions", key: "promotions", icon: BadgePercent, group: "manage", roles: ["depot_admin", "shop_admin"] },

  { href: "/settings", key: "settings", icon: Settings, group: "admin", roles: ["depot_admin", "shop_admin"] },
];

const MOBILE_TABS: Record<Role, NavKey[]> = {
  staff: ["sell", "sales", "customers", "cash"],
  shop_admin: ["dashboard", "sell", "customers", "invoices"],
  depot_admin: ["dashboard", "invoices", "stock", "shops"],
};

export function navFor(ctx: Pick<AppContext, "role" | "shop">): NavItem[] {
  return ITEMS.filter(
    (i) => i.roles.includes(ctx.role) && (!i.shopTypes || i.shopTypes.includes(ctx.shop.type)),
  );
}

export function mobileTabsFor(ctx: Pick<AppContext, "role" | "shop">): NavItem[] {
  const items = navFor(ctx);
  return MOBILE_TABS[ctx.role]
    .map((key) => items.find((i) => i.key === key))
    .filter((i): i is NavItem => Boolean(i));
}
