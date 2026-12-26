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
  /** When the shop was opened in the system: its opening date. */
  created_at: string;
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
