import {
  BadgePercent, BarChart3, BookOpen, Landmark, LayoutGrid, Boxes, CircleCheck, ClipboardCheck, LayoutDashboard, Package, PackageX,
  ReceiptText, Settings, ShoppingBag, ShoppingCart, Store, Ticket, Truck, Undo2, UserCog, Users, UsersPair, Cash, Banknote,
  type Icon,
} from "@/components/icons";
import type { AppContext, Role, ShopType } from "./types";

export type NavKey =
  | "apps" | "dashboard" | "sell" | "sales" | "customers" | "cash" | "products" | "purchases" | "stock"
  | "invoices" | "returns" | "damaged" | "stockCount" | "ledger" | "expenses" | "staff" | "shops"
  | "suppliers" | "vouchers" | "promotions"
  | "accounting" | "reports" | "opening" | "settings";

/**
 * How the Apps page and the phone menu group the screens. The sidebar has no
 * groups: it holds only the daily screens (`DAILY`), the rest are in Apps.
 */
export type NavGroup = "home" | "counter" | "stock" | "deliveries" | "buying" | "money" | "manage" | "admin";

export type NavItem = {
  href: string;
  key: NavKey;
  icon: Icon;
  group: NavGroup;
  roles: Role[];
  shopTypes?: ShopType[];
};

const ITEMS: NavItem[] = [
  { href: "/dashboard", key: "dashboard", icon: LayoutDashboard, group: "home", roles: ["depot_admin", "shop_admin"] },

  { href: "/apps", key: "apps", icon: LayoutGrid, group: "home", roles: ["depot_admin", "shop_admin", "staff"] },

  { href: "/sell", key: "sell", icon: ShoppingCart, group: "counter", roles: ["shop_admin", "staff"] },
  { href: "/sales", key: "sales", icon: ReceiptText, group: "counter", roles: ["shop_admin", "staff"] },
  { href: "/customers", key: "customers", icon: Users, group: "counter", roles: ["shop_admin", "staff"] },
  { href: "/cash", key: "cash", icon: Cash, group: "counter", roles: ["shop_admin", "staff"] },

  { href: "/products", key: "products", icon: Package, group: "stock", roles: ["depot_admin", "shop_admin"] },
  { href: "/stock", key: "stock", icon: Boxes, group: "stock", roles: ["depot_admin", "shop_admin"] },
  { href: "/stock-count", key: "stockCount", icon: ClipboardCheck, group: "stock", roles: ["depot_admin", "shop_admin"] },
  { href: "/damaged", key: "damaged", icon: PackageX, group: "stock", roles: ["depot_admin", "shop_admin"], shopTypes: ["depot", "own_business"] },

  { href: "/invoices", key: "invoices", icon: Truck, group: "deliveries", roles: ["depot_admin", "shop_admin"] },
  { href: "/returns", key: "returns", icon: Undo2, group: "deliveries", roles: ["depot_admin", "shop_admin"] },

  { href: "/purchases", key: "purchases", icon: ShoppingBag, group: "buying", roles: ["depot_admin", "shop_admin"], shopTypes: ["depot", "own_business"] },
  { href: "/suppliers", key: "suppliers", icon: UsersPair, group: "buying", roles: ["depot_admin", "shop_admin"], shopTypes: ["depot", "own_business"] },

  { href: "/ledger", key: "ledger", icon: BookOpen, group: "money", roles: ["shop_admin"] },
  { href: "/expenses", key: "expenses", icon: Banknote, group: "money", roles: ["shop_admin"] },
  { href: "/accounting", key: "accounting", icon: Landmark, group: "money", roles: ["depot_admin", "shop_admin"] },
  { href: "/reports", key: "reports", icon: BarChart3, group: "money", roles: ["depot_admin", "shop_admin"] },

  { href: "/shops", key: "shops", icon: Store, group: "manage", roles: ["depot_admin"] },
  { href: "/staff", key: "staff", icon: UserCog, group: "manage", roles: ["shop_admin"] },
  { href: "/vouchers", key: "vouchers", icon: Ticket, group: "manage", roles: ["shop_admin"] },
  { href: "/promotions", key: "promotions", icon: BadgePercent, group: "manage", roles: ["depot_admin", "shop_admin"] },

  { href: "/opening", key: "opening", icon: CircleCheck, group: "admin", roles: ["depot_admin", "shop_admin"] },
  { href: "/settings", key: "settings", icon: Settings, group: "admin", roles: ["depot_admin", "shop_admin"] },
];

/** The sidebar: what a role opens every day. Everything else is one step away, in Apps. */
const DAILY: Record<Role, NavKey[]> = {
  depot_admin: ["dashboard", "apps", "shops", "invoices", "returns", "products", "stock", "reports"],
  shop_admin: ["dashboard", "apps", "sell", "sales", "customers", "cash", "products", "invoices"],
  staff: ["apps", "sell", "sales", "customers", "cash"],
};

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

const inOrder = (items: NavItem[], keys: NavKey[]) =>
  keys.map((key) => items.find((i) => i.key === key)).filter((i): i is NavItem => Boolean(i));

export function sidebarFor(ctx: Pick<AppContext, "role" | "shop">): NavItem[] {
  return inOrder(navFor(ctx), DAILY[ctx.role]);
}

export function mobileTabsFor(ctx: Pick<AppContext, "role" | "shop">): NavItem[] {
  return inOrder(navFor(ctx), MOBILE_TABS[ctx.role]);
}
