export type Role = "depot_admin" | "shop_admin" | "staff";
export type ShopType = "depot" | "own_business" | "partnership";
/** `paused` is the depot stopping a shop for a while; `locked` is expiry or a shop closed for good. */
export type ShopStatus = "active" | "grace" | "paused" | "locked";
export type PriceType = "retail" | "wholesale";
export type SalePaymentMethod = "cash" | "bkash" | "nagad" | "rocket" | "card_bank" | "due" | "credit" | "voucher";
export type CollectMethod = "cash" | "bkash" | "nagad" | "rocket" | "card_bank";
export type ShopPaymentMethod = "cash" | "bkash" | "nagad" | "rocket" | "bank";

export type AppContext = {
  userId: string;
  role: Role;
  displayName: string;
  username: string;
  hasApprovalPin: boolean;
  shop: {
    id: string;
    type: ShopType;
    name: string;
    code: string;
    expiresAt: string | null;
    isActive: boolean;
    status: ShopStatus;
    graceDays: number;
  };
  depot: { id: string; name: string; phone: string | null; address: string | null };
  idleLockMinutes: number;
  /** Whole days until expiry (own business), and grace days left once expired. */
  expiresInDays: number | null;
  graceDaysLeft: number;
};

export type Shop = {
  id: string;
  type: ShopType;
  name: string;
  code: string;
  address: string | null;
  phone: string | null;
  expires_at: string | null;
  paused_at: string | null;
  is_active: boolean;
  /** A new shop signs off its opening figures before it can sell. */
  needs_opening: boolean;
  opening_signed_at: string | null;
  /** When the shop was opened in the system: its opening date. */
  created_at: string;
};

/** What the counter may know about a drawer. The expected cash is never here. */
export type Drawer = {
  drawer_no: number;
  shift_id: string | null;
  staff_name: string | null;
  opened_at: string | null;
  mine: boolean;
  opening_cash_paisa: number | null;
};
export type CashDrawers = { required: boolean; drawers: Drawer[] };

export type OpeningItem = "products" | "stock" | "customer_due" | "supplier_due" | "depot_due" | "shops_due" | "cash";
export type OpeningStatus = {
  needs_opening: boolean;
  signed_at: string | null;
  signed_by: string | null;
  /** `value` is Faiyaz's own figure now, null where only a count can tell. */
  items: { item: OpeningItem; value: number | null; old_value: number | null; now_value: number | null; reason: string | null }[];
};

export type Product = {
  id: string;
  owner_shop_id: string;
  name: string;
  barcode: string | null;
  unit: string;
  purchase_price_paisa: number;
  wholesale_price_paisa: number;
  retail_price_paisa: number;
  reorder_level: number | null;
  is_active: boolean;
  company_id: string | null;
  category_id: string | null;
};

export type Company = { id: string; name: string; is_active: boolean };
export type Category = { id: string; name: string; is_active: boolean };

export type Unit = { id: string; name: string; is_active: boolean };

export type StockBalance = {
  shop_id: string;
  product_id: string;
  saleable_qty: number;
  returned_qty: number;
  damaged_qty: number;
  saleable_value_paisa: number;
};

export type Customer = {
  id: string;
  shop_id: string;
  name: string;
  phone: string;
  address: string | null;
  due_limit_paisa: number | null;
  is_active: boolean;
};
