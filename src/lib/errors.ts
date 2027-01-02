/** Stable error codes raised by the database RPCs (BUILD_PLAN.md §3.4). */
export const ERROR_CODES = [
  "NOT_PERMITTED", "NOT_FOUND", "SHOP_EXPIRED", "SHOP_INACTIVE", "INSUFFICIENT_STOCK",
  "DUE_LIMIT_EXCEEDED", "FLYING_CUSTOMER_NO_DUE", "PAYMENT_MISMATCH", "DUPLICATE_METHOD",
  "INVALID_METHOD", "INVALID_AMOUNT", "INVALID_QTY", "CASH_SHORT", "NO_ITEMS", "APPROVAL_REQUIRED",
  "INVALID_PIN", "PIN_LOCKED", "DUPLICATE_BARCODE", "DUPLICATE_BILL", "DUPLICATE_CODE", "DUPLICATE_USERNAME",
  "DUPLICATE_PHONE", "INVALID_PHONE", "PRICE_LOCKED", "ALREADY_RECEIVED", "ALREADY_RESOLVED",
  "INVALID_RESOLUTION", "INVALID_CONDITION", "ALREADY_INSPECTED", "ALREADY_VOIDED", "OVERPAYMENT",
  "REFUND_EXCEEDS_DUE", "ALREADY_DECIDED", "ALREADY_CLOSED", "COUNT_IN_PROGRESS", "COUNT_CLOSED",
  "COUNT_NOT_SUBMITTED", "INVALID_PLAN", "ALREADY_PAUSED", "NOT_PAUSED", "SHOP_PAUSED", "SESSION_CLOSED", "IMMUTABLE", "LOGIN_FAILED",
  "LOGIN_LOCKED", "INVALID_EMAIL", "DEMO_MODE_OFF", "DEMO_NOT_EMPTY", "DEMO_PASSWORD_IN_USE", "INVALID_NAME", "DUPLICATE_NAME",
  "INVALID_DATE", "CUSTOMER_REQUIRED", "ACCOUNT_PAYMENT_WITH_DUE", "INSUFFICIENT_CREDIT", "VOUCHER_NOT_FOUND", "VOUCHER_USED",
  "VOUCHER_VOID", "VOUCHER_EXPIRED", "VOUCHER_AMOUNT", "REFUND_EXCEEDS_PAID", "MISSING_NAME", "PRODUCT_NOT_FOUND",
  "UNKNOWN_CATEGORY", "UNKNOWN_COMPANY", "UNKNOWN_UNIT", "UNIT_INACTIVE", "ROUNDED_BARCODE", "PROMO_NOT_FOUND", "PROMO_PAUSED", "PROMO_NOT_STARTED",
  "PROMO_EXPIRED", "PROMO_USED_UP", "PROMO_ALREADY_USED", "PROMO_RETAIL_ONLY", "PROMO_MIN_BILL", "PROMO_NOT_APPLICABLE",
  "PROMO_CODE_TAKEN", "PROMO_CODE_INVALID", "PROMO_NO_SHOPS",
  "SUPPLIER_REQUIRED", "BILL_NO_REQUIRED", "INVOICE_CANCELLED",
  "SHIFT_REQUIRED", "SHIFT_OPEN", "SHIFT_CLOSED", "DRAWER_TAKEN", "OPENING_REQUIRED", "OPENING_LOCKED", "OPENING_NOT_READY", "REASON_REQUIRED",
  "NETWORK", "UNKNOWN",
] as const;

export type ErrorCode = (typeof ERROR_CODES)[number];

export type AppError = {
  code: ErrorCode;
  /** key=value pairs from the detail, e.g. `available=99` → `{ available: "99" }`. */
  params: Record<string, string>;
  raw: string;
};

const known = new Set<string>(ERROR_CODES);

export function parseError(error: unknown): AppError {
  const raw =
    typeof error === "string"
      ? error
      : error && typeof error === "object" && "message" in error && typeof error.message === "string"
        ? error.message
        : String(error);
  const match = /^([A-Z_]+)(?::\s*(.*))?$/s.exec(raw.trim());
  const params: Record<string, string> = {};
  if (match?.[2]) {
    for (const part of match[2].split(/\s+/)) {
      const [k, ...rest] = part.split("=");
      if (k && rest.length) params[k] = rest.join("=");
    }
  }
  if (/fetch|network/i.test(raw) && !match) {
    return { code: "NETWORK", params, raw };
  }
  const code = match && known.has(match[1] ?? "") ? (match[1] as ErrorCode) : "UNKNOWN";
  return { code, params, raw };
}

/**
 * Whether a failed context lookup means the person really is signed out: the
 * database refused them (account switched off, session ended) or the token is
 * missing or expired. Anything else, such as a dropped connection or a slow
 * database, is worth retrying and must not be reported as a sign-out.
 */
export function meansSignedOut(error: { code?: string; message?: string } | null | undefined): boolean {
  if (!error) return false;
  if (parseError(error).code === "NOT_PERMITTED") return true;
  return /^PGRST30[1-3]$/.test(error.code ?? "") || /\bJWT\b/.test(error.message ?? "");
}
