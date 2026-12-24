"use server";

import { revalidatePath } from "next/cache";
import { headers } from "next/headers";
import { z } from "zod";
import { formatProductNameWithAddons } from "@/lib/addons";
import {
  buildFullOrderVoidDraft,
  computePartialVoidTotals,
  diffOrderItemsForVoid,
  type OrderVoidScope,
} from "@/lib/cashier-voids";
import { resolveCashierHistoryDateRange } from "@/lib/datetime";
import {
  calculateCashChange,
  calculateDiscountAmount,
  calculateOrderTotals,
  formatRupiah,
  validateSplitPayment,
  type TaxAndServiceConfig,
} from "@/lib/money";
import {
  canReopenOrderToOpenBill,
  formatOrderDestinationLabel,
  mapSettledStatusToOpenBillKitchenStatus,
  resolveOrderPaymentNextStatus,
  type OpenBillKitchenStatus,
} from "@/lib/order-display";
import { resolveOutletReceiptFooter } from "@/lib/outlets";
import type { PrinterStationView } from "@/lib/printers";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import type {
  CategoryRow,
  OrderItemRow,
  OrderSource,
  OrderStatus,
  OrderType,
  PaymentMethod,
  ProductRow,
  RefundReasonCategory,
  UserRole,
} from "@/lib/types/database";
import { requireStaffRole, type ActionResult } from "@/server/auth";
import { runExpireOverdueOrdersJob } from "@/server/order-expiry";
import {
  getCachedCashierLiteMenuCatalog,
  getCachedCustomerOutletRow,
  getCachedOutletTables,
} from "@/server/outlet-catalog-cache";
import { dispatchSensitiveEventAlert } from "@/server/owner-notifications";
import { getActivePrinterStationsForOutlet } from "@/server/printers";
import { fetchInChunksPaginated } from "@/server/query-helpers";
import { broadcastOutletOrderChange } from "@/server/realtime-broadcast";
import {
  recordOrderPaidInventoryAndAccounting,
  recordOrderRefundInventoryAndAccounting,
  recordPartialVoidInventoryAndAccounting,
} from "@/server/inventory";

// ============================================================================
// ZOD SCHEMAS (Validasi Server sesuai AGENTS.md)
// ============================================================================

const reviseOrderItemsSchema = z.object({
  orderId: z.string().uuid("ID order tidak valid."),
  expectedVersion: z.number().int().min(1),
  reason: z
    .string()
    .trim()
    .min(3, "Alasan revisi minimal 3 karakter.")
    .max(200, "Alasan revisi maksimal 200 karakter."),
  items: z
    .array(
      z.object({
        productId: z.string().uuid("ID produk tidak valid."),
        qty: z.number().int().min(1).max(100),
        note: z.string().trim().max(160).nullable().optional(),
      })
    )
    .min(1, "Order harus memiliki minimal 1 item. Gunakan fitur Batalkan Order jika semua item dibatalkan.")
    .max(40),
});

const applyDiscountSchema = z.object({
  orderId: z.string().uuid("ID order tidak valid."),
  expectedVersion: z.number().int().min(1),
  discountType: z.enum(["none", "amount", "percent"]),
  discountValue: z.number().min(0),
  reason: z.string().trim().max(200),
});

const processPaymentSchema = z.object({
  orderId: z.string().uuid("ID order tidak valid."),
  expectedVersion: z.number().int().min(1),
  method: z.enum(["qris", "cash", "split"]),
  amountReceived: z
    .number()
    .int("Nominal uang diterima harus bilangan bulat Rupiah.")
    .min(0),
  splitCashAmount: z.number().int().min(0).optional(),
  splitCashReceived: z.number().int().min(0).optional(),
  splitQrisAmount: z.number().int().min(0).optional(),
});

const convertToOpenBillSchema = z.object({
  orderId: z.string().uuid("ID order tidak valid."),
  expectedVersion: z.number().int().min(1),
});

const reopenPaidOrderToOpenBillSchema = z.object({
  orderId: z.string().uuid("ID order tidak valid."),
  expectedVersion: z.number().int().min(1),
  reason: z
    .string()
    .trim()
    .min(3, "Alasan membuka Open Bill wajib diisi (minimal 3 karakter).")
    .max(200),
});

const cancelOrderSchema = z.object({
  orderId: z.string().uuid("ID order tidak valid."),
  expectedVersion: z.number().int().min(1),
  reasonCategory: z.enum(["outlet_fault", "other"]),
  reason: z
    .string()
    .trim()
    .min(3, "Alasan pembatalan wajib diisi (minimal 3 karakter).")
    .max(240, "Alasan pembatalan maksimal 240 karakter."),
  outOfStockProductIds: z.array(z.string().uuid()).optional(),
});

const cashierHistoryFilterSchema = z
  .object({
    historyStartDate: z
      .string()
      .trim()
      .regex(/^\d{4}-\d{2}-\d{2}$/)
      .nullable()
      .optional(),
    historyEndDate: z
      .string()
      .trim()
      .regex(/^\d{4}-\d{2}-\d{2}$/)
      .nullable()
      .optional(),
  })
  .optional();

const rebillOrderSchema = z.object({
  orderId: z.string().uuid("ID order tidak valid."),
  expectedVersion: z.number().int().min(1),
  reason: z
    .string()
    .trim()
    .min(3, "Alasan rebilling minimal 3 karakter.")
    .max(240),
  outOfStockProductIds: z.array(z.string().uuid()).default([]),
  alreadyPaidAmount: z.number().int().min(0).default(0),
  settleImmediately: z.boolean().default(true),
  settlementMethod: z.enum(["qris", "cash"]).default("qris"),
  items: z
    .array(
      z.object({
        productId: z.string().uuid("ID produk tidak valid."),
        qty: z.number().int().min(1).max(100),
        note: z.string().trim().max(160).nullable().optional(),
      })
    )
    .min(1, "Pilih minimal 1 menu pengganti untuk Rebilling.")
    .max(40),
});

const markOrderAsEntertainSchema = z.object({
  orderId: z.string().uuid("ID order tidak valid."),
  expectedVersion: z.number().int().min(1),
  reason: z
    .string()
    .trim()
    .min(3, "Alasan / penerima Entertain wajib diisi (minimal 3 karakter).")
    .max(240, "Alasan Entertain maksimal 240 karakter."),
});

const voidPaidOrderItemsSchema = z.object({
  orderId: z.string().uuid("ID order tidak valid."),
  expectedVersion: z.number().int().min(1),
  reasonCategory: z.enum(["outlet_fault", "other"]),
  reason: z
    .string()
    .trim()
    .min(3, "Alasan pembatalan per item wajib diisi (minimal 3 karakter).")
    .max(240, "Alasan pembatalan maksimal 240 karakter."),
  itemsToVoid: z
    .array(
      z.object({
        orderItemId: z.string().uuid("ID item order tidak valid."),
        cancelQty: z.number().int().min(1).max(100),
      })
    )
    .min(1, "Pilih minimal 1 item menu yang ingin dibatalkan."),
  outOfStockProductIds: z.array(z.string().uuid()).optional(),
});

// ============================================================================
// TYPES UNTUK LAYAR KASIR & STRUK
// ============================================================================

export interface CashierOrderItemView {
  id: string;
  productId: string;
  productName: string;
  categoryName?: string | null;
  unitPrice: number;
  qty: number;
  note: string | null;
  lineTotal: number;
  kitchenBatch?: number;
}

export interface CashierOrderCardView {
  id: string;
  orderNo: string;
  source: OrderSource;
  orderType: OrderType;
  tableId: string | null;
  tableNo: number | null;
  tableName: string;
  customerName: string | null;
  isOpenBill: boolean;
  openBillKitchenStatus: OpenBillKitchenStatus | null;
  currentKitchenBatch: number;
  isEntertain: boolean;
  entertainReason: string | null;
  paymentChoice: PaymentMethod;
  customerClaimedPaidAt: string | null;
  status: OrderStatus;
  subtotal: number;
  discount: number;
  discountReason: string | null;
  serviceRate: number | null;
  serviceAmount: number;
  taxRate: number | null;
  taxAmount: number;
  priceIncludesTax: boolean;
  total: number;
  version: number;
  expiresAt: string | null;
  createdAt: string;
  paidAt: string | null;
  readyAt: string | null;
  servedAt: string | null;
  cancelledAt: string | null;
  cancelReason: string | null;
  items: CashierOrderItemView[];
  payment: {
    id: string;
    method: PaymentMethod;
    amountReceived: number;
    changeAmount: number;
    createdAt: string;
    splits?: Array<{
      method: "cash" | "qris";
      amount: number;
      amountReceived: number;
      changeAmount: number;
    }>;
  } | null;
  refund: {
    id: string;
    amount: number;
    reasonCategory: RefundReasonCategory;
    reason: string;
    createdAt: string;
  } | null;
}

export interface CashierWorkspaceData {
  staff: {
    userId: string;
    fullName: string;
    role: UserRole;
    outletId: string;
  };
  outlet: {
    id: string;
    name: string;
    address: string | null;
    receiptFooter: string | null;
    taxConfig: TaxAndServiceConfig;
    maxCashierDiscountPercent: number | null;
    maxCashierDiscountAmount: number | null;
    qrisEnabled?: boolean;
    qrisMerchantName?: string;
    qrisRawPayload?: string | null;
  };
  pendingOrders: CashierOrderCardView[];
  recentOrders: CashierOrderCardView[];
  historyFilter: {
    startDate: string;
    endDate: string;
    label: string;
  };
  categories: CategoryRow[];
  products: ProductRow[];
  printerStations: PrinterStationView[];
}

export interface OrderReceiptDetail {
  orderId: string;
  outletId?: string;
  orderNo: string;
  outletName: string;
  outletAddress: string | null;
  receiptFooter: string | null;
  wifiName?: string | null;
  wifiPassword?: string | null;
  orderType: OrderType;
  tableName: string;
  status: OrderStatus;
  isOpenBill?: boolean;
  currentKitchenBatch?: number;
  isEntertain: boolean;
  entertainReason: string | null;
  cashierName: string;
  paymentMethod: PaymentMethod;
  subtotal: number;
  discount: number;
  discountReason: string | null;
  serviceRate: number | null;
  serviceAmount: number;
  taxRate: number | null;
  taxAmount: number;
  priceIncludesTax: boolean;
  total: number;
  amountReceived: number;
  changeAmount: number;
  createdAt: string;
  paidAt: string | null;
  cancelledAt: string | null;
  cancelReason: string | null;
  refund: {
    amount: number;
    reasonCategory: RefundReasonCategory;
    reason: string;
    createdAt: string;
  } | null;
  items: CashierOrderItemView[];
}

async function applyCashierAuditContext(
  allowedRoles: ReadonlyArray<UserRole>,
  reason: string
) {
  const staff = await requireStaffRole(allowedRoles);
  const hdrs = await headers();
  const forwardedFor = hdrs.get("x-forwarded-for");
  const ip =
    (forwardedFor ? forwardedFor.split(",")[0]?.trim() : null) ??
    hdrs.get("x-real-ip") ??
    "127.0.0.1";
  const device = hdrs.get("user-agent") ?? "cashier-browser";

  const admin = createSupabaseAdminClient();
  await admin.rpc("set_audit_context", {
    p_user_id: staff.userId,
    p_role: staff.role,
    p_device: device,
    p_ip: ip,
    p_reason: reason,
  });

  return { staff, admin, ip, device };
}

const LEGACY_CASHIER_ORDER_SELECT_COLUMNS =
  "id, outlet_id, order_no, source, order_type, table_id, payment_choice, status, subtotal, discount, discount_reason, service_rate, service_amount, tax_rate, tax_amount, price_includes_tax, total, version, expires_at, created_at, paid_at, ready_at, served_at, cancelled_at, cancel_reason";

const OPEN_BILL_CASHIER_ORDER_SELECT_COLUMNS = `${LEGACY_CASHIER_ORDER_SELECT_COLUMNS}, customer_name, is_open_bill, open_bill_kitchen_status, current_kitchen_batch`;

const CASHIER_ORDER_SELECT_COLUMNS = `${OPEN_BILL_CASHIER_ORDER_SELECT_COLUMNS}, is_entertain, entertain_reason`;

function isMissingOptionalOrderColumnError(message?: string | null): boolean {
  if (!message) return false;
  const lower = message.toLowerCase();
  return (
    lower.includes("customer_name") ||
    lower.includes("is_open_bill") ||
    lower.includes("open_bill_kitchen_status") ||
    lower.includes("current_kitchen_batch") ||
    lower.includes("is_entertain") ||
    lower.includes("entertain_reason")
  );
}

async function fetchCashierOrderRowsSafe(
  runQuery: (columns: string) => PromiseLike<{
    data: unknown[] | null;
    error: { message?: string | null } | null;
  }>
): Promise<Array<Record<string, unknown>>> {
  const res = await runQuery(CASHIER_ORDER_SELECT_COLUMNS);
  if (!res.error) {
    return (res.data ?? []) as Array<Record<string, unknown>>;
  }
  if (isMissingOptionalOrderColumnError(res.error.message)) {
    const mid = await runQuery(OPEN_BILL_CASHIER_ORDER_SELECT_COLUMNS);
    if (!mid.error) {
      return (mid.data ?? []) as Array<Record<string, unknown>>;
    }
    const legacy = await runQuery(LEGACY_CASHIER_ORDER_SELECT_COLUMNS);
    return (legacy.data ?? []) as Array<Record<string, unknown>>;
  }
  return (res.data ?? []) as Array<Record<string, unknown>>;
}

/**
 * Mengambil seluruh data yang dibutuhkan Layar Kasir:
 * - Order PENDING (urut dari yang terlama sesuai PRD 5.4)
 * - Order riwayat/status (PAID, READY, SERVED, CANCELLED, EXPIRED) difilter berdasarkan rentang tanggal WIB (default Hari Ini)
 * - Produk aktif (tanpa image_url berat) untuk keperluan revisi item
 * - Batas diskon kasir & konfigurasi pajak outlet
 */
export async function getCashierWorkspaceData(rawOptions?: {
  historyStartDate?: string | null;
  historyEndDate?: string | null;
}): Promise<CashierWorkspaceData> {
  const staff = await requireStaffRole(["owner", "cashier"], "kasir");
  const admin = createSupabaseAdminClient();
  const parsedFilter = cashierHistoryFilterSchema.safeParse(rawOptions);
  const historyRange = resolveCashierHistoryDateRange(
    parsedFilter.success ? parsedFilter.data?.historyStartDate : undefined,
    parsedFilter.success ? parsedFilter.data?.historyEndDate : undefined
  );

  const [
    cachedOutletRow,
    rawPendingRows,
    initialRecentRows,
    cachedTables,
    liteCatalog,
    printerStations,
  ] = await Promise.all([
    getCachedCustomerOutletRow(staff.outletId),
    fetchCashierOrderRowsSafe((cols) =>
      admin
        .from("orders")
        .select(cols)
        .eq("outlet_id", staff.outletId)
        .eq("status", "pending")
        .is("deleted_at", null)
        .order("created_at", { ascending: true })
    ),
    fetchCashierOrderRowsSafe((cols) =>
      admin
        .from("orders")
        .select(cols)
        .eq("outlet_id", staff.outletId)
        .in("status", ["paid", "ready", "served", "cancelled", "expired"])
        .is("deleted_at", null)
        .gte("created_at", historyRange.startIso)
        .lte("created_at", historyRange.endIso)
        .order("created_at", { ascending: false })
        .limit(200)
    ),
    getCachedOutletTables(staff.outletId),
    getCachedCashierLiteMenuCatalog(staff.outletId),
    getActivePrinterStationsForOutlet(staff.outletId),
  ]);
  const catRes = { data: liteCatalog.categories };
  const prodRes = { data: liteCatalog.products };

  const rawOutlet = (cachedOutletRow ?? {}) as Record<string, unknown>;
  const tableMap = new Map<string, { tableNo: number; name: string }>();
  for (const t of cachedTables) {
    tableMap.set(t.id, {
      tableNo: t.table_no,
      name: t.name,
    });
  }

  // Kedaluwarsakan order PENDING hanya jika di hasil query memang ada yang sudah lewat expires_at (bukan Open Bill)
  const nowMs = Date.now();
  let pendingRows = rawPendingRows;
  let recentRows = initialRecentRows;

  const hasOverduePending = rawPendingRows.some((row) => {
    if (Boolean(row.is_open_bill)) return false;
    const exp = row.expires_at ? Date.parse(String(row.expires_at)) : NaN;
    return Number.isFinite(exp) && exp <= nowMs;
  });

  if (hasOverduePending) {
    const expiryResult = await runExpireOverdueOrdersJob();
    if (expiryResult.expiredCount > 0) {
      const expiredSet = new Set(expiryResult.expiredOrderIds);
      pendingRows = rawPendingRows.filter(
        (row) => !expiredSet.has(String(row.id))
      );
      const refreshedRecent = await fetchCashierOrderRowsSafe((cols) =>
        admin
          .from("orders")
          .select(cols)
          .eq("outlet_id", staff.outletId)
          .in("status", ["paid", "ready", "served", "cancelled", "expired"])
          .is("deleted_at", null)
          .gte("created_at", historyRange.startIso)
          .lte("created_at", historyRange.endIso)
          .order("created_at", { ascending: false })
          .limit(200)
      );
      if (refreshedRecent.length > 0) {
        recentRows = refreshedRecent;
      }
    }
  }

  const allRawOrders = [...pendingRows, ...recentRows];
  const allOrderIds = allRawOrders.map((o) => String(o.id));
  const settledOrderIds = allRawOrders
    .filter((o) => {
      const st = String(o.status);
      return st !== "pending" && st !== "expired";
    })
    .map((o) => String(o.id));
  const auditOrderIds = allRawOrders
    .filter((o) => {
      const st = String(o.status);
      if (st === "pending") return true;
      if (st === "paid" || st === "ready" || st === "served") {
        return String(o.payment_choice ?? "") !== "qris";
      }
      return false;
    })
    .map((o) => String(o.id));

  const [itemRows, paymentRows, refundRows, auditRows] = await Promise.all([
    fetchInChunksPaginated<
      Pick<
        OrderItemRow,
        | "id"
        | "order_id"
        | "product_id"
        | "product_name"
        | "unit_price"
        | "qty"
        | "note"
        | "line_total"
      >
    >({
      ids: allOrderIds,
      chunkSize: 80,
      maxConcurrency: 6,
      fetchChunk: (chunk, from, to) =>
        admin
          .from("order_items")
          .select(
            "id, order_id, product_id, product_name, unit_price, qty, note, line_total"
          )
          .in("order_id", chunk)
          .order("created_at", { ascending: true })
          .range(from, to),
    }),
    fetchInChunksPaginated<Record<string, unknown>>({
      ids: settledOrderIds,
      chunkSize: 80,
      maxConcurrency: 6,
      fetchChunk: (chunk, from, to) =>
        admin
          .from("payments")
          .select("id, order_id, method, amount_received, change_amount, created_at")
          .in("order_id", chunk)
          .range(from, to),
    }),
    fetchInChunksPaginated<Record<string, unknown>>({
      ids: settledOrderIds,
      chunkSize: 80,
      maxConcurrency: 6,
      fetchChunk: (chunk, from, to) =>
        admin
          .from("refunds")
          .select("id, order_id, amount, reason_category, reason, created_at")
          .in("order_id", chunk)
          .range(from, to),
    }),
    fetchInChunksPaginated<{
      entity_id: string;
      action: string;
      after: Record<string, unknown> | null;
      created_at: string;
    }>({
      ids: auditOrderIds,
      chunkSize: 80,
      maxConcurrency: 6,
      onError: (err) => {
        console.warn("[cashier] Gagal membaca audit_logs order:", err.message);
        return "ignore";
      },
      fetchChunk: (chunk, from, to) =>
        admin
          .from("audit_logs")
          .select("entity_id, action, after, created_at")
          .eq("entity", "orders")
          .in("entity_id", chunk)
          .in("action", [
            "order.customer_claimed_qris_paid",
            "order.payment_choice_selected",
            "payment.qris_verified",
            "order.reopened_to_open_bill",
          ])
          .order("id", { ascending: false })
          .range(from, to),
    }),
  ]);

  const splitOrderIds = paymentRows
    .filter((p) => String(p.method ?? "") === "split")
    .map((p) => String(p.order_id));

  const splitRows =
    splitOrderIds.length > 0
      ? await fetchInChunksPaginated<Record<string, unknown>>({
          ids: splitOrderIds,
          chunkSize: 80,
          maxConcurrency: 4,
          onError: () => "ignore",
          fetchChunk: (chunk, from, to) =>
            admin
              .from("payment_splits")
              .select("order_id, method, amount, amount_received, change_amount")
              .in("order_id", chunk)
              .range(from, to),
        })
      : [];

  const splitsByOrder = new Map<
    string,
    Array<{
      method: "cash" | "qris";
      amount: number;
      amountReceived: number;
      changeAmount: number;
    }>
  >();
  for (const sr of splitRows) {
    const ordId = String(sr.order_id ?? "");
    const splitMethod = String(sr.method ?? "") === "qris" ? "qris" : "cash";
    if (!ordId) continue;
    const list = splitsByOrder.get(ordId) ?? [];
    list.push({
      method: splitMethod,
      amount: Number(sr.amount ?? 0),
      amountReceived: Number(sr.amount_received ?? 0),
      changeAmount: Number(sr.change_amount ?? 0),
    });
    splitsByOrder.set(ordId, list);
  }

  const itemsByOrder = new Map<string, CashierOrderItemView[]>();
  for (const row of itemRows) {
    const list = itemsByOrder.get(row.order_id) ?? [];
    list.push({
      id: row.id,
      productId: row.product_id,
      productName: formatProductNameWithAddons({
        productName: row.product_name,
        note: row.note,
      }),
      unitPrice: Number(row.unit_price),
      qty: Number(row.qty),
      note: row.note ?? null,
      lineTotal: Number(row.line_total),
    });
    itemsByOrder.set(row.order_id, list);
  }

  const paymentMethodOverrideByOrder = new Map<string, PaymentMethod>();
  const reopenedOrderAuditSeen = new Set<string>();
  const claimedAtByOrder = new Map<string, string>();
  const choiceByOrder = new Map<string, PaymentMethod>();

  for (const a of auditRows) {
    if (
      a.action === "order.reopened_to_open_bill" &&
      !paymentMethodOverrideByOrder.has(a.entity_id)
    ) {
      reopenedOrderAuditSeen.add(a.entity_id);
    }
    if (
      a.action === "order.customer_claimed_qris_paid" &&
      !claimedAtByOrder.has(a.entity_id)
    ) {
      claimedAtByOrder.set(a.entity_id, a.created_at);
    }
    if (
      a.action === "order.payment_choice_selected" &&
      !choiceByOrder.has(a.entity_id)
    ) {
      const ch = a.after?.payment_choice;
      if (ch === "qris" || ch === "cash") {
        choiceByOrder.set(a.entity_id, ch);
      }
    }
    if (
      a.action === "payment.qris_verified" &&
      !reopenedOrderAuditSeen.has(a.entity_id) &&
      !paymentMethodOverrideByOrder.has(a.entity_id)
    ) {
      paymentMethodOverrideByOrder.set(a.entity_id, "qris");
    }
  }

  const paymentByOrder = new Map<
    string,
    CashierOrderCardView["payment"]
  >();
  for (const p of paymentRows) {
    const ordId = String(p.order_id);
    const rawMethod = (p.method as PaymentMethod) ?? "cash";
    const resolvedMethod =
      rawMethod === "cash"
        ? (paymentMethodOverrideByOrder.get(ordId) ?? rawMethod)
        : rawMethod;
    paymentByOrder.set(ordId, {
      id: String(p.id),
      method: resolvedMethod,
      amountReceived: Number(p.amount_received),
      changeAmount: Number(p.change_amount),
      createdAt: String(p.created_at),
      splits: splitsByOrder.get(ordId),
    });
  }

  const refundByOrder = new Map<string, CashierOrderCardView["refund"]>();
  for (const r of refundRows) {
    const ordId = String(r.order_id);
    refundByOrder.set(ordId, {
      id: String(r.id),
      amount: Number(r.amount),
      reasonCategory: (r.reason_category as RefundReasonCategory) ?? "other",
      reason: String(r.reason ?? ""),
      createdAt: String(r.created_at),
    });
  }

  function mapOrderToCardView(
    raw: Record<string, unknown>
  ): CashierOrderCardView {
    const id = String(raw.id);
    const tableId = (raw.table_id as string | null) ?? null;
    const tbl = tableId ? tableMap.get(tableId) : undefined;
    const customerName =
      typeof raw.customer_name === "string" && raw.customer_name.trim().length > 0
        ? raw.customer_name.trim()
        : null;
    const orderType = (raw.order_type as OrderType) ?? "dine_in";
    const paymentChoice =
      (raw.payment_choice as PaymentMethod | undefined) ??
      choiceByOrder.get(id) ??
      "qris";
    const customerClaimedPaidAt =
      (raw.customer_claimed_paid_at as string | null | undefined) ??
      claimedAtByOrder.get(id) ??
      null;

    return {
      id,
      orderNo: String(raw.order_no),
      source: (raw.source as OrderSource) ?? "customer_qr",
      orderType,
      tableId,
      tableNo: tbl?.tableNo ?? null,
      tableName: formatOrderDestinationLabel({
        orderType,
        tableName: tbl?.name ?? null,
        customerName,
      }),
      customerName,
      isOpenBill: Boolean(raw.is_open_bill),
      openBillKitchenStatus:
        (raw.open_bill_kitchen_status as OpenBillKitchenStatus | null | undefined) ??
        null,
      currentKitchenBatch: Number(raw.current_kitchen_batch ?? 1),
      isEntertain: Boolean(raw.is_entertain),
      entertainReason:
        typeof raw.entertain_reason === "string" &&
        raw.entertain_reason.trim().length > 0
          ? raw.entertain_reason.trim()
          : null,
      paymentChoice,
      customerClaimedPaidAt,
      status: raw.status as OrderStatus,
      subtotal: Number(raw.subtotal ?? 0),
      discount: Number(raw.discount ?? 0),
      discountReason: (raw.discount_reason as string | null) ?? null,
      serviceRate:
        raw.service_rate !== null && raw.service_rate !== undefined
          ? Number(raw.service_rate)
          : null,
      serviceAmount: Number(raw.service_amount ?? 0),
      taxRate:
        raw.tax_rate !== null && raw.tax_rate !== undefined
          ? Number(raw.tax_rate)
          : null,
      taxAmount: Number(raw.tax_amount ?? 0),
      priceIncludesTax: Boolean(raw.price_includes_tax),
      total: Number(raw.total ?? 0),
      version: Number(raw.version ?? 1),
      expiresAt: (raw.expires_at as string | null) ?? null,
      createdAt: String(raw.created_at),
      paidAt: (raw.paid_at as string | null) ?? null,
      readyAt: (raw.ready_at as string | null) ?? null,
      servedAt: (raw.served_at as string | null) ?? null,
      cancelledAt: (raw.cancelled_at as string | null) ?? null,
      cancelReason: (raw.cancel_reason as string | null) ?? null,
      items: itemsByOrder.get(id) ?? [],
      payment: paymentByOrder.get(id) ?? null,
      refund: refundByOrder.get(id) ?? null,
    };
  }

  return {
    staff: {
      userId: staff.userId,
      fullName: staff.fullName,
      role: staff.role,
      outletId: staff.outletId,
    },
    outlet: {
      id: String(rawOutlet.id ?? staff.outletId),
      name: String(rawOutlet.name ?? "1621 GROUP"),
      address: (rawOutlet.address as string | null) ?? null,
      receiptFooter: (rawOutlet.receipt_footer as string | null) ?? null,
      taxConfig: {
        taxEnabled: Boolean(rawOutlet.tax_enabled),
        taxPercent:
          rawOutlet.tax_percent !== null && rawOutlet.tax_percent !== undefined
            ? Number(rawOutlet.tax_percent)
            : null,
        serviceEnabled: Boolean(rawOutlet.service_enabled),
        servicePercent:
          rawOutlet.service_percent !== null &&
          rawOutlet.service_percent !== undefined
            ? Number(rawOutlet.service_percent)
            : null,
        priceIncludesTax: Boolean(rawOutlet.price_includes_tax),
      },
      maxCashierDiscountPercent:
        rawOutlet.max_cashier_discount_percent !== null &&
        rawOutlet.max_cashier_discount_percent !== undefined
          ? Number(rawOutlet.max_cashier_discount_percent)
          : null,
      maxCashierDiscountAmount:
        rawOutlet.max_cashier_discount_amount !== null &&
        rawOutlet.max_cashier_discount_amount !== undefined
          ? Number(rawOutlet.max_cashier_discount_amount)
          : null,
      qrisEnabled: Boolean(rawOutlet.qris_enabled ?? false),
      qrisMerchantName: String(
        (rawOutlet.qris_merchant_name as string | null) ??
          rawOutlet.name ??
          "1621 GROUP"
      ),
      qrisRawPayload: (rawOutlet.qris_raw_payload as string | null) ?? null,
    },
    pendingOrders: pendingRows.map(mapOrderToCardView),
    recentOrders: recentRows.map(mapOrderToCardView),
    historyFilter: {
      startDate: historyRange.startDate,
      endDate: historyRange.endDate,
      label: historyRange.label,
    },
    categories: (catRes.data ?? []) as CategoryRow[],
    products: ((prodRes.data ?? []) as Array<Omit<ProductRow, "image_url">>).map(
      (p) => ({
        ...p,
        image_url: null,
      })
    ),
    printerStations,
  };
}

/**
 * Server Action ringan untuk sinkronisasi langsung state Layar Kasir dari klien
 * saat sinyal Realtime tiba atau filter tanggal riwayat berubah, tanpa harus reload / SSR penuh.
 */
export async function syncCashierWorkspaceAction(options?: {
  historyStartDate?: string | null;
  historyEndDate?: string | null;
}): Promise<CashierWorkspaceData> {
  return getCashierWorkspaceData(options);
}

interface InsertOrderVoidRowInput {
  outlet_id: string;
  order_id: string;
  order_no: string;
  table_name: string;
  void_scope: OrderVoidScope;
  order_status_at_void: string;
  product_id: string | null;
  product_name: string;
  qty_before: number;
  qty_after: number;
  qty_cancelled: number;
  unit_price: number;
  void_amount: number;
  reason_category: string;
  reason: string;
  actor_user_id: string;
  actor_name: string;
}

async function resolveTableNameForVoid(
  admin: ReturnType<typeof createSupabaseAdminClient>,
  outletId: string,
  tableId: string | null | undefined,
  orderType: string | null | undefined,
  customerName?: string | null
): Promise<string> {
  if (!tableId) {
    return formatOrderDestinationLabel({
      orderType: orderType ?? "dine_in",
      customerName,
      fallbackNoTable: "-",
    });
  }
  const { data } = await admin
    .from("tables")
    .select("name")
    .eq("outlet_id", outletId)
    .eq("id", tableId)
    .maybeSingle();
  return formatOrderDestinationLabel({
    orderType: orderType ?? "dine_in",
    tableName: data?.name ? String(data.name) : null,
    customerName,
    fallbackNoTable: "-",
  });
}

async function insertOrderVoidRecordsSafe(
  admin: ReturnType<typeof createSupabaseAdminClient>,
  rows: InsertOrderVoidRowInput[],
): Promise<void> {
  if (rows.length === 0) return;
  try {
    const { error } = await admin.from("order_void_records").insert(rows);
    if (error) {
      const msg = error.message.toLowerCase();
      if (msg.includes("order_void_records") || msg.includes("schema cache") || msg.includes("relation")) {
        return;
      }
      console.error("[order_void_records] gagal menyimpan catatan void:", error.message);
    }
  } catch {
    // Abaikan kegagalan pencatatan sekunder agar transaksi utama tetap berjalan
  }
}

/**
 * Server Action: Revisi daftar item pada order berstatus PENDING (Hanya Kasir/Owner).
 * Merekam kondisi daftar item sebelum dan sesudah revisi di audit_logs,
 * serta mengecek version (optimistic locking).
 */
export async function revisePendingOrderItemsAction(rawInput: {
  orderId: string;
  expectedVersion: number;
  reason: string;
  items: Array<{ productId: string; qty: number; note?: string | null }>;
}): Promise<ActionResult> {
  const parsed = reviseOrderItemsSchema.safeParse(rawInput);
  if (!parsed.success) {
    return {
      ok: false,
      message: parsed.error.issues[0]?.message ?? "Data revisi tidak valid.",
    };
  }

  const { orderId, expectedVersion, reason, items } = parsed.data;
  const { staff, admin, ip, device } = await applyCashierAuditContext(
    ["owner", "cashier"],
    `Revisi item order oleh ${staffRoleLabel()}: ${reason}`
  );

  function staffRoleLabel() {
    return "Kasir";
  }

  // 1. Ambil order & pastikan masih PENDING serta version cocok
  const { data: orderRow, error: ordErr } = await admin
    .from("orders")
    .select("*")
    .eq("id", orderId)
    .eq("outlet_id", staff.outletId)
    .is("deleted_at", null)
    .maybeSingle();

  if (ordErr || !orderRow) {
    return { ok: false, message: "Order tidak ditemukan." };
  }

  if (orderRow.status !== "pending") {
    return {
      ok: false,
      message: `Order tidak dapat direvisi karena statusnya sudah ${String(orderRow.status).toUpperCase()}.`,
    };
  }

  if (Number(orderRow.version) !== expectedVersion) {
    return {
      ok: false,
      message:
        "Order ini baru saja diubah atau dibayar oleh perangkat kasir lain. Silakan muat ulang.",
    };
  }

  const { data: beforeItems } = await admin
    .from("order_items")
    .select("product_id, product_name, unit_price, qty, note, line_total")
    .eq("order_id", orderId);

  // 2. Ambil data produk dari DB untuk harga snapshot yang sah
  const productIds = Array.from(new Set(items.map((i) => i.productId)));
  const { data: dbProducts } = await admin
    .from("products")
    .select("id, name, price, is_active, deleted_at")
    .eq("outlet_id", staff.outletId)
    .in("id", productIds);

  const prodMap = new Map<string, { name: string; price: number }>();
  for (const p of dbProducts ?? []) {
    if (p.is_active && p.deleted_at === null) {
      prodMap.set(String(p.id), {
        name: String(p.name),
        price: Number(p.price),
      });
    }
  }

  const nextItems: Array<{
    order_id: string;
    product_id: string;
    product_name: string;
    unit_price: number;
    qty: number;
    note: string | null;
    line_total: number;
  }> = [];

  const existingItemPriceByKey = new Map<string, number>();
  for (const prev of (beforeItems ?? []) as Array<{
    product_id: string;
    note: string | null;
    unit_price: number;
  }>) {
    const key = `${prev.product_id}::${(prev.note ?? "").trim()}`;
    if (!existingItemPriceByKey.has(key)) {
      existingItemPriceByKey.set(key, Number(prev.unit_price));
    }
  }

  for (const item of items) {
    const prod = prodMap.get(item.productId);
    if (!prod) {
      return {
        ok: false,
        message: "Salah satu produk tidak ditemukan atau sudah tidak aktif.",
      };
    }
    const cleanNote = item.note && item.note.length > 0 ? item.note : null;
    const preservedPrice =
      existingItemPriceByKey.get(`${item.productId}::${(cleanNote ?? "").trim()}`) ??
      prod.price;
    nextItems.push({
      order_id: orderId,
      product_id: item.productId,
      product_name: formatProductNameWithAddons({
        productName: prod.name,
        note: cleanNote,
      }),
      unit_price: preservedPrice,
      qty: item.qty,
      note: cleanNote,
      line_total: preservedPrice * item.qty,
    });
  }

  // 3. Hitung ulang total order berdasarkan konfigurasi pajak yang tersimpan di order
  const newSubtotal = nextItems.reduce((sum, i) => sum + i.line_total, 0);
  const cappedDiscount = Math.min(Number(orderRow.discount ?? 0), newSubtotal);

  const orderTaxConfig: TaxAndServiceConfig = {
    taxEnabled: orderRow.tax_rate !== null && Number(orderRow.tax_rate) > 0,
    taxPercent:
      orderRow.tax_rate !== null ? Number(orderRow.tax_rate) : null,
    serviceEnabled:
      orderRow.service_rate !== null && Number(orderRow.service_rate) > 0,
    servicePercent:
      orderRow.service_rate !== null ? Number(orderRow.service_rate) : null,
    priceIncludesTax: Boolean(orderRow.price_includes_tax),
  };

  const existingCustomServiceAmount =
    (orderRow.service_rate === null || orderRow.service_rate === undefined) &&
    Number(orderRow.service_amount ?? 0) > 0
      ? Number(orderRow.service_amount)
      : undefined;

  const totals = calculateOrderTotals({
    items: nextItems.map((i) => ({
      unitPrice: i.unit_price,
      qty: i.qty,
    })),
    discount:
      cappedDiscount > 0
        ? { type: "amount", value: cappedDiscount }
        : { type: "none" },
    customServiceAmount: existingCustomServiceAmount,
    config: orderTaxConfig,
  });

  // 4. Update order dengan pengecekan version (optimistic locking)
  const { data: updatedOrder, error: updErr } = await admin
    .from("orders")
    .update({
      subtotal: totals.subtotal,
      discount: totals.discount,
      discount_reason:
        totals.discount > 0
          ? (orderRow.discount_reason as string | null) ?? reason
          : null,
      service_amount: totals.serviceAmount,
      tax_amount: totals.taxAmount,
      total: totals.total,
    })
    .eq("id", orderId)
    .eq("status", "pending")
    .eq("version", expectedVersion)
    .select("id, version")
    .maybeSingle();

  if (updErr || !updatedOrder) {
    return {
      ok: false,
      message:
        updErr?.message ??
        "Gagal merevisi order karena order sedang diubah oleh kasir lain.",
    };
  }

  // 5. Ganti baris order_items selama status masih pending
  const { error: delItemsErr } = await admin
    .from("order_items")
    .delete()
    .eq("order_id", orderId);

  if (delItemsErr) {
    return {
      ok: false,
      message: `Gagal memperbarui item lama: ${delItemsErr.message}`,
    };
  }

  const { error: insItemsErr } = await admin
    .from("order_items")
    .insert(nextItems);

  if (insItemsErr) {
    return {
      ok: false,
      message: `Gagal menyimpan item hasil revisi: ${insItemsErr.message}`,
    };
  }

  // 6. Catat ringkasan lengkap sebelum & sesudah revisi ke audit_logs
  await admin.from("audit_logs").insert({
    outlet_id: staff.outletId,
    user_id: staff.userId,
    role: staff.role,
    device,
    ip,
    action: "order.revised_by_cashier",
    entity: "orders",
    entity_id: orderId,
    before: {
      subtotal: Number(orderRow.subtotal),
      total: Number(orderRow.total),
      items: beforeItems ?? [],
    },
    after: {
      subtotal: totals.subtotal,
      total: totals.total,
      items: nextItems,
    },
    reason,
    prev_hash: "",
    hash: "",
  });

  const partialVoids = diffOrderItemsForVoid({
    beforeItems: (beforeItems ?? []).map((item) => ({
      productId: item.product_id ? String(item.product_id) : null,
      productName: String(item.product_name),
      unitPrice: Number(item.unit_price),
      qty: Number(item.qty),
      lineTotal: Number(item.line_total),
    })),
    afterItems: nextItems.map((item) => ({
      productId: item.product_id,
      productName: item.product_name,
      unitPrice: item.unit_price,
      qty: item.qty,
      lineTotal: item.line_total,
    })),
  });

  if (partialVoids.length > 0) {
    const tableName = await resolveTableNameForVoid(
      admin,
      staff.outletId,
      orderRow.table_id ? String(orderRow.table_id) : null,
      orderRow.order_type ? String(orderRow.order_type) : null,
      (orderRow as Record<string, unknown>).customer_name as string | null | undefined,
    );
    await insertOrderVoidRecordsSafe(
      admin,
      partialVoids.map((v) => ({
        outlet_id: staff.outletId,
        order_id: orderId,
        order_no: String(orderRow.order_no),
        table_name: tableName,
        void_scope: "partial_item",
        order_status_at_void: "pending",
        product_id: v.productId,
        product_name: v.productName,
        qty_before: v.qtyBefore,
        qty_after: v.qtyAfter,
        qty_cancelled: v.qtyCancelled,
        unit_price: v.unitPrice,
        void_amount: v.voidAmount,
        reason_category: reason.startsWith("Rebilling") ? "outlet_fault" : "other",
        reason,
        actor_user_id: staff.userId,
        actor_name: staff.fullName,
      })),
    );
  }

  await broadcastOutletOrderChange({
    outletId: staff.outletId,
    orderId,
    eventType: "order.updated",
    status: "pending",
  });

  revalidatePath("/kasir");
  revalidatePath("/dapur");
  revalidatePath("/dashboard/transaksi");
  return {
    ok: true,
    message: `Revisi order #${orderRow.order_no} berhasil disimpan (Total baru: ${formatRupiah(totals.total)}).`,
  };
}

/**
 * Server Action: Berikan atau hapus diskon pada order PENDING dengan alasan wajib
 * dan pemeriksaan batas diskon kasir dari pengaturan outlet.
 */
export async function applyOrderDiscountAction(rawInput: {
  orderId: string;
  expectedVersion: number;
  discountType: "none" | "amount" | "percent";
  discountValue: number;
  reason: string;
}): Promise<ActionResult> {
  const parsed = applyDiscountSchema.safeParse(rawInput);
  if (!parsed.success) {
    return {
      ok: false,
      message: parsed.error.issues[0]?.message ?? "Input diskon tidak valid.",
    };
  }

  const { orderId, expectedVersion, discountType, discountValue, reason } =
    parsed.data;

  if (discountType !== "none" && discountValue > 0 && reason.length < 3) {
    return {
      ok: false,
      message: "Alasan pemberian diskon wajib diisi (minimal 3 karakter).",
    };
  }

  const { staff, admin } = await applyCashierAuditContext(
    ["owner", "cashier"],
    discountType === "none" || discountValue === 0
      ? "Penghapusan diskon order"
      : `Pemberian diskon order: ${reason}`
  );

  const [{ data: orderRow }, { data: outletRow }, { data: orderItems }] =
    await Promise.all([
      admin
        .from("orders")
        .select("*")
        .eq("id", orderId)
        .eq("outlet_id", staff.outletId)
        .is("deleted_at", null)
        .maybeSingle(),
      admin
      .from("outlets")
      .select(
        "id, name, address, receipt_footer, tax_enabled, tax_percent, service_enabled, service_percent, price_includes_tax, max_cashier_discount_percent, max_cashier_discount_amount, qris_enabled, qris_merchant_name, qris_raw_payload"
      )
      .eq("id", staff.outletId)
      .single(),
      admin
        .from("order_items")
        .select("unit_price, qty")
        .eq("order_id", orderId),
    ]);

  if (!orderRow) {
    return { ok: false, message: "Order tidak ditemukan." };
  }
  if (orderRow.status !== "pending") {
    return {
      ok: false,
      message: "Diskon hanya dapat diubah sebelum order dibayar (PENDING).",
    };
  }
  if (Number(orderRow.version) !== expectedVersion) {
    return {
      ok: false,
      message:
        "Order telah berubah di perangkat kasir lain. Silakan muat ulang.",
    };
  }

  const subtotal = Number(orderRow.subtotal ?? 0);
  let computedDiscount = 0;
  try {
    computedDiscount = calculateDiscountAmount(
      subtotal,
      discountType === "none"
        ? { type: "none" }
        : { type: discountType, value: discountValue }
    );
  } catch (err) {
    return {
      ok: false,
      message: err instanceof Error ? err.message : "Diskon tidak valid.",
    };
  }

  // Cek batas maksimum diskon untuk role cashier
  if (staff.role === "cashier" && computedDiscount > 0 && outletRow) {
    const rawOutlet = outletRow as Record<string, unknown>;
    const maxPct =
      rawOutlet.max_cashier_discount_percent !== null &&
      rawOutlet.max_cashier_discount_percent !== undefined
        ? Number(rawOutlet.max_cashier_discount_percent)
        : null;
    const maxAmt =
      rawOutlet.max_cashier_discount_amount !== null &&
      rawOutlet.max_cashier_discount_amount !== undefined
        ? Number(rawOutlet.max_cashier_discount_amount)
        : null;

    if (maxAmt !== null && computedDiscount > maxAmt) {
      return {
        ok: false,
        message: `Nominal diskon (${formatRupiah(computedDiscount)}) melebihi batas maksimum Kasir (${formatRupiah(maxAmt)}). Minta persetujuan Owner.`,
      };
    }

    if (maxPct !== null && subtotal > 0) {
      const effectivePct = (computedDiscount / subtotal) * 100;
      if (effectivePct > maxPct + 0.001) {
        return {
          ok: false,
          message: `Persentase diskon (${effectivePct.toFixed(1)}%) melebihi batas maksimum Kasir (${maxPct}%). Minta persetujuan Owner.`,
        };
      }
    }
  }

  const orderTaxConfig: TaxAndServiceConfig = {
    taxEnabled: orderRow.tax_rate !== null && Number(orderRow.tax_rate) > 0,
    taxPercent:
      orderRow.tax_rate !== null ? Number(orderRow.tax_rate) : null,
    serviceEnabled:
      orderRow.service_rate !== null && Number(orderRow.service_rate) > 0,
    servicePercent:
      orderRow.service_rate !== null ? Number(orderRow.service_rate) : null,
    priceIncludesTax: Boolean(orderRow.price_includes_tax),
  };

  const existingCustomServiceAmount =
    (orderRow.service_rate === null || orderRow.service_rate === undefined) &&
    Number(orderRow.service_amount ?? 0) > 0
      ? Number(orderRow.service_amount)
      : undefined;

  const totals = calculateOrderTotals({
    items: ((orderItems ?? []) as Array<{ unit_price: number; qty: number }>).map(
      (i) => ({
        unitPrice: Number(i.unit_price),
        qty: Number(i.qty),
      })
    ),
    discount:
      computedDiscount > 0
        ? { type: "amount", value: computedDiscount }
        : { type: "none" },
    customServiceAmount: existingCustomServiceAmount,
    config: orderTaxConfig,
  });

  const { data: updated, error: updErr } = await admin
    .from("orders")
    .update({
      discount: totals.discount,
      discount_reason: totals.discount > 0 ? reason : null,
      service_amount: totals.serviceAmount,
      tax_amount: totals.taxAmount,
      total: totals.total,
    })
    .eq("id", orderId)
    .eq("status", "pending")
    .eq("version", expectedVersion)
    .select("id")
    .maybeSingle();

  if (updErr || !updated) {
    return {
      ok: false,
      message: updErr?.message ?? "Gagal menyimpan diskon.",
    };
  }

  if (totals.discount > 0) {
    await dispatchSensitiveEventAlert({
      outletId: staff.outletId,
      eventType: "discount",
      subject: `Pemberian Diskon ${formatRupiah(totals.discount)} pada Order #${orderRow.order_no}`,
      summaryText: `Diskon sebesar ${formatRupiah(totals.discount)} diberikan pada Order #${orderRow.order_no} (Total baru: ${formatRupiah(totals.total)}). Alasan: "${reason}"`,
      actorName: `${staff.fullName} (${staff.role})`,
      entityId: orderId,
      details: {
        order_no: orderRow.order_no,
        discount: totals.discount,
        total: totals.total,
        reason,
      },
    });
  }

  await broadcastOutletOrderChange({
    outletId: staff.outletId,
    orderId,
    eventType: "order.updated",
    status: "pending",
  });

  revalidatePath("/kasir");
  return {
    ok: true,
    message:
      totals.discount > 0
        ? `Diskon ${formatRupiah(totals.discount)} berhasil diterapkan. Total baru: ${formatRupiah(totals.total)}.`
        : "Diskon dihapus.",
  };
}

/**
 * Server Action: Terima Pembayaran Order (Verifikasi QRIS "Pembayaran Sesuai" atau Bayar Tunai).
 * Menjamin HANYA SATU pembayaran sah per order (menggunakan pengecekan status = 'pending',
 * version = expectedVersion, dan constraint UNIQUE(order_id) pada tabel payments).
 */
export async function processOrderPaymentAction(rawInput: {
  orderId: string;
  expectedVersion: number;
  method: PaymentMethod;
  amountReceived: number;
  splitCashAmount?: number;
  splitCashReceived?: number;
  splitQrisAmount?: number;
}): Promise<ActionResult & { orderId?: string }> {
  const parsed = processPaymentSchema.safeParse(rawInput);
  if (!parsed.success) {
    return {
      ok: false,
      message:
        parsed.error.issues[0]?.message ?? "Data pembayaran tidak valid.",
    };
  }

  const {
    orderId,
    expectedVersion,
    method,
    amountReceived,
    splitCashAmount,
    splitCashReceived,
    splitQrisAmount,
  } = parsed.data;
  const { staff, admin, ip, device } = await applyCashierAuditContext(
    ["owner", "cashier"],
    method === "split"
      ? "Penerimaan Split Pembayaran (Tunai + QRIS)"
      : method === "qris"
        ? "Verifikasi Pembayaran Sesuai (QRIS)"
        : "Penerimaan Pembayaran Tunai"
  );

  // 1. Ambil order saat ini
  const { data: orderRow } = await admin
    .from("orders")
    .select("*")
    .eq("id", orderId)
    .eq("outlet_id", staff.outletId)
    .is("deleted_at", null)
    .maybeSingle();

  if (!orderRow) {
    return { ok: false, message: "Order tidak ditemukan." };
  }

  if (orderRow.status !== "pending") {
    return {
      ok: false,
      message: `Pembayaran ditolak: Order #${orderRow.order_no} sudah berstatus ${String(orderRow.status).toUpperCase()} (mungkin baru saja dibayar di perangkat kasir lain).`,
    };
  }

  if (
    orderRow.expires_at &&
    new Date(String(orderRow.expires_at)).getTime() <= Date.now()
  ) {
    await admin
      .from("orders")
      .update({ status: "expired" })
      .eq("id", orderId)
      .eq("status", "pending");

    return {
      ok: false,
      message: `Order #${orderRow.order_no} sudah melewati batas waktu 15 menit (EXPIRED).`,
    };
  }

  const total = Number(orderRow.total ?? 0);
  let effectiveReceived = method === "qris" ? total : amountReceived;
  let changeAmount = 0;
  let resolvedSplit: {
    cashAmount: number;
    cashReceived: number;
    qrisAmount: number;
    changeAmount: number;
  } | null = null;

  try {
    if (method === "split") {
      resolvedSplit = validateSplitPayment({
        total,
        cashAmount: splitCashAmount ?? 0,
        cashReceived: splitCashReceived ?? splitCashAmount ?? 0,
        qrisAmount: splitQrisAmount ?? 0,
      });
      effectiveReceived =
        resolvedSplit.cashReceived + resolvedSplit.qrisAmount;
      changeAmount = resolvedSplit.changeAmount;
    } else {
      changeAmount = calculateCashChange(total, effectiveReceived);
    }
  } catch (err) {
    return {
      ok: false,
      message:
        err instanceof Error
          ? err.message
          : "Nominal uang diterima kurang dari total tagihan.",
    };
  }

  // 2. Atomic conditional UPDATE dengan pengecekan status = 'pending' DAN version = expectedVersion.
  //    Jika 5 kasir menekan tombol Bayar bersamaan, hanya 1 request yang berhasil meng-update baris ini!
  //    Untuk Open Bill yang sudah sempat selesai dimasak/diantar, status langsung disesuaikan agar tidak dimasak ulang.
  const paidAtIso = new Date().toISOString();
  const isOpenBillOrder = Boolean(
    (orderRow as Record<string, unknown>).is_open_bill
  );
  const openBillKitchenStatus =
    ((orderRow as Record<string, unknown>).open_bill_kitchen_status as
      | string
      | null
      | undefined) ?? null;
  const nextPaidStatus = resolveOrderPaymentNextStatus({
    isOpenBill: isOpenBillOrder,
    openBillKitchenStatus,
  });

  const paymentUpdatePayload: Record<string, unknown> = {
    status: nextPaidStatus,
    paid_at: paidAtIso,
    paid_by: staff.userId,
  };
  if (nextPaidStatus === "served" && !orderRow.served_at) {
    paymentUpdatePayload.served_at = paidAtIso;
    paymentUpdatePayload.served_by = staff.userId;
  }

  const { data: lockedPaidOrder, error: lockErr } = await admin
    .from("orders")
    .update(paymentUpdatePayload)
    .eq("id", orderId)
    .eq("outlet_id", staff.outletId)
    .eq("status", "pending")
    .eq("version", expectedVersion)
    .select("id, order_no, version")
    .maybeSingle();

  if (lockErr || !lockedPaidOrder) {
    return {
      ok: false,
      message:
        "Pembayaran ganda ditolak: Order ini baru saja diproses atau direvisi oleh perangkat kasir lain.",
    };
  }

  // 3. Catat atau perbarui tabel payments (UNIQUE(order_id), larangan DELETE) & payment_splits
  const { data: existingPayRow } = await admin
    .from("payments")
    .select("id")
    .eq("order_id", orderId)
    .maybeSingle();

  let resolvedPaymentId: string | null = existingPayRow?.id
    ? String(existingPayRow.id)
    : null;
  let payErr: { message: string } | null = null;

  if (existingPayRow?.id) {
    const { error: updErr } = await admin
      .from("payments")
      .update({
        method,
        amount_received: effectiveReceived,
        change_amount: changeAmount,
        created_by: staff.userId,
      })
      .eq("id", existingPayRow.id);
    payErr = updErr;
  } else {
    const { data: insertedPay, error: insErr } = await admin
      .from("payments")
      .insert({
        order_id: orderId,
        method,
        amount_received: effectiveReceived,
        change_amount: changeAmount,
        created_by: staff.userId,
      })
      .select("id")
      .maybeSingle();
    resolvedPaymentId = insertedPay?.id ? String(insertedPay.id) : null;
    payErr = insErr;
  }

  if (payErr) {
    if (
      (method === "qris" || method === "split") &&
      payErr.message.includes("payment_method")
    ) {
      let fallbackPayErr: { message: string } | null = null;
      if (existingPayRow?.id) {
        const { error: fbUpdErr } = await admin
          .from("payments")
          .update({
            method: "cash",
            amount_received: effectiveReceived,
            change_amount: changeAmount,
            created_by: staff.userId,
          })
          .eq("id", existingPayRow.id);
        fallbackPayErr = fbUpdErr;
      } else {
        const { data: fbIns, error: fbInsErr } = await admin
          .from("payments")
          .insert({
            order_id: orderId,
            method: "cash",
            amount_received: effectiveReceived,
            change_amount: changeAmount,
            created_by: staff.userId,
          })
          .select("id")
          .maybeSingle();
        if (fbIns?.id) {
          resolvedPaymentId = String(fbIns.id);
        }
        fallbackPayErr = fbInsErr;
      }

      if (fallbackPayErr) {
        return {
          ok: false,
          message: `Pembayaran ditolak oleh database: ${fallbackPayErr.message}`,
        };
      }
    } else {
      return {
        ok: false,
        message: `Pembayaran ditolak: ${payErr.message}`,
      };
    }
  }

  // Bersihkan split lama (jika hasil reopen Open Bill) sebelum menyimpan split baru
  try {
    await admin.from("payment_splits").delete().eq("order_id", orderId);
  } catch {
    // Abaikan jika tabel payment_splits belum dimigrasi
  }

  if (method === "split" && resolvedSplit) {
    try {
      await admin.from("payment_splits").insert([
        {
          payment_id: resolvedPaymentId,
          order_id: orderId,
          outlet_id: staff.outletId,
          method: "cash",
          amount: resolvedSplit.cashAmount,
          amount_received: resolvedSplit.cashReceived,
          change_amount: resolvedSplit.changeAmount,
          created_by: staff.userId,
        },
        {
          payment_id: resolvedPaymentId,
          order_id: orderId,
          outlet_id: staff.outletId,
          method: "qris",
          amount: resolvedSplit.qrisAmount,
          amount_received: resolvedSplit.qrisAmount,
          change_amount: 0,
          created_by: staff.userId,
        },
      ]);
    } catch {
      // Abaikan jika tabel payment_splits belum dimigrasi; detail tercatat di audit_logs & jurnal
    }
    await admin.from("audit_logs").insert({
      outlet_id: staff.outletId,
      user_id: staff.userId,
      role: staff.role,
      device,
      ip,
      action: "payment.split_recorded",
      entity: "orders",
      entity_id: orderId,
      before: { status: "pending" },
      after: {
        status: "paid",
        payment_method: "split",
        cash_amount: resolvedSplit.cashAmount,
        qris_amount: resolvedSplit.qrisAmount,
        verified_by: staff.fullName,
      },
      reason: `Split pembayaran Order #${orderRow.order_no}: Tunai ${formatRupiah(resolvedSplit.cashAmount)} + QRIS ${formatRupiah(resolvedSplit.qrisAmount)}`,
      prev_hash: "",
      hash: "",
    });
  }

  if (method === "qris") {
    await admin.from("audit_logs").insert({
      outlet_id: staff.outletId,
      user_id: staff.userId,
      role: staff.role,
      device,
      ip,
      action: "payment.qris_verified",
      entity: "orders",
      entity_id: orderId,
      before: { status: "pending" },
      after: {
        status: "paid",
        payment_method: "qris",
        amount_received: effectiveReceived,
        verified_by: staff.fullName,
      },
      reason: `Kasir ${staff.fullName} menekan 'Pembayaran Sesuai' untuk QRIS sebesar ${formatRupiah(total)}`,
      prev_hash: "",
      hash: "",
    });
  }

  // 4. Auto-deduct stok bahan baku (BOM) + catat jurnal penjualan & HPP otomatis
  try {
    await recordOrderPaidInventoryAndAccounting({
      outletId: staff.outletId,
      orderId,
      orderNo: String(orderRow.order_no),
      orderTotal: total,
      paymentMethod: method,
      splitCashAmount: resolvedSplit?.cashAmount,
      splitQrisAmount: resolvedSplit?.qrisAmount,
      actorUserId: staff.userId,
    });
  } catch {
    // Jangan gagalkan transaksi kasir bila pencatatan jurnal sekunder gagal
  }

  await broadcastOutletOrderChange({
    outletId: staff.outletId,
    orderId,
    eventType: "order.paid",
    status: nextPaidStatus,
  });

  revalidatePath("/kasir");
  revalidatePath("/dapur");
  revalidatePath("/antar");
  revalidatePath("/dashboard/inventory");
  revalidatePath("/dashboard/keuangan");
  return {
    ok: true,
    orderId,
    message:
      method === "split" && resolvedSplit
        ? `Split Pembayaran Order #${orderRow.order_no} berhasil (Tunai ${formatRupiah(resolvedSplit.cashAmount)} + QRIS ${formatRupiah(resolvedSplit.qrisAmount)}). Kembalian Tunai: ${formatRupiah(changeAmount)}.`
        : isOpenBillOrder && nextPaidStatus !== "paid"
          ? method === "qris"
            ? `Pembayaran QRIS Open Bill #${orderRow.order_no} (${formatRupiah(total)}) berhasil ditutup!`
            : `Pembayaran Tunai Open Bill #${orderRow.order_no} berhasil ditutup! Kembalian: ${formatRupiah(changeAmount)}.`
          : method === "qris"
            ? `Pembayaran QRIS Order #${orderRow.order_no} (${formatRupiah(total)}) terverifikasi! Pesanan otomatis masuk ke Layar Kitchen.`
            : `Pembayaran Tunai Order #${orderRow.order_no} berhasil! Kembalian: ${formatRupiah(changeAmount)}. Pesanan masuk ke Layar Kitchen.`,
  };
}

/**
 * Server Action: Mengubah order PENDING (mis. pesanan self-order QR dari meja) menjadi Open Bill
 * agar timer kedaluwarsa 15 menit dihapus (`expires_at = null`), pesanan langsung dikirim ke
 * Layar Kitchen (`open_bill_kitchen_status = 'new'`), dan pelanggan bisa membayar nanti di Kasir.
 */
export async function convertPendingOrderToOpenBillAction(rawInput: {
  orderId: string;
  expectedVersion: number;
}): Promise<
  ActionResult & {
    orderId?: string;
    orderNo?: string;
    receiptDetail?: OrderReceiptDetail;
  }
> {
  const parsed = convertToOpenBillSchema.safeParse(rawInput);
  if (!parsed.success) {
    return {
      ok: false,
      message:
        parsed.error.issues[0]?.message ?? "Parameter konversi Open Bill tidak valid.",
    };
  }

  const { orderId, expectedVersion } = parsed.data;
  const { staff, admin, ip, device } = await applyCashierAuditContext(
    ["owner", "cashier"],
    "Konversi pesanan meja PENDING menjadi Open Bill (Bayar Nanti)"
  );

  const { data: orderRow } = await admin
    .from("orders")
    .select("*")
    .eq("id", orderId)
    .eq("outlet_id", staff.outletId)
    .is("deleted_at", null)
    .maybeSingle();

  if (!orderRow) {
    return { ok: false, message: "Order tidak ditemukan." };
  }

  if (orderRow.status !== "pending") {
    return {
      ok: false,
      message: `Tidak bisa dijadikan Open Bill karena order #${orderRow.order_no} sudah berstatus ${String(orderRow.status).toUpperCase()}.`,
    };
  }

  if (Boolean((orderRow as Record<string, unknown>).is_open_bill)) {
    return {
      ok: true,
      orderId,
      orderNo: String(orderRow.order_no),
      message: `Order #${orderRow.order_no} sudah berstatus Open Bill.`,
    };
  }

  if (
    orderRow.expires_at &&
    new Date(String(orderRow.expires_at)).getTime() <= Date.now()
  ) {
    await admin
      .from("orders")
      .update({ status: "expired" })
      .eq("id", orderId)
      .eq("status", "pending");

    return {
      ok: false,
      message: `Order #${orderRow.order_no} sudah melewati batas waktu 15 menit (EXPIRED).`,
    };
  }

  const { data: updatedOrder, error: updErr } = await admin
    .from("orders")
    .update({
      is_open_bill: true,
      open_bill_kitchen_status: "new",
      expires_at: null,
    })
    .eq("id", orderId)
    .eq("outlet_id", staff.outletId)
    .eq("status", "pending")
    .eq("is_open_bill", false)
    .eq("version", expectedVersion)
    .select("id, order_no, version")
    .maybeSingle();

  if (updErr || !updatedOrder) {
    if (updErr) {
      const msgLower = updErr.message.toLowerCase();
      if (
        msgLower.includes("is_open_bill") ||
        msgLower.includes("open_bill_kitchen_status")
      ) {
        return {
          ok: false,
          message:
            "Kolom Open Bill belum tersedia di database. Jalankan migrasi 20261202000018_open_bill_and_customer_name.sql terlebih dahulu.",
        };
      }
      return {
        ok: false,
        message: `Gagal menjadikan Open Bill: ${updErr.message}`,
      };
    }
    return {
      ok: false,
      message:
        "Order ini baru saja diproses atau diubah oleh perangkat kasir lain. Silakan muat ulang.",
    };
  }

  const orderNo = String(updatedOrder.order_no);
  const total = Number(orderRow.total ?? 0);

  const [{ data: outletRow }, { data: tableRow }, { data: itemsData }] =
    await Promise.all([
      admin
        .from("outlets")
        .select("id, name, address, receipt_footer, wifi_name, wifi_password")
        .eq("id", staff.outletId)
        .single(),
      orderRow.table_id
        ? admin
            .from("tables")
            .select("name")
            .eq("id", orderRow.table_id)
            .eq("outlet_id", staff.outletId)
            .maybeSingle()
        : Promise.resolve({ data: null }),
      admin
        .from("order_items")
        .select("*")
        .eq("order_id", orderId)
        .order("created_at", { ascending: true }),
      admin.from("audit_logs").insert({
        outlet_id: staff.outletId,
        user_id: staff.userId,
        role: staff.role,
        device,
        ip,
        action: "order.converted_to_open_bill",
        entity: "orders",
        entity_id: orderId,
        before: {
          is_open_bill: false,
          expires_at: orderRow.expires_at ?? null,
        },
        after: {
          is_open_bill: true,
          open_bill_kitchen_status: "new",
          expires_at: null,
        },
        reason: `Kasir ${staff.fullName} mengubah order meja #${orderNo} (${formatRupiah(total)}) menjadi Open Bill (Bayar Nanti) & mengirim ke Layar Dapur.`,
        prev_hash: "",
        hash: "",
      }),
      broadcastOutletOrderChange({
        outletId: staff.outletId,
        orderId,
        eventType: "order.open_bill_created",
        source: "cashier",
        status: "pending",
      }),
    ]);

  revalidatePath("/kasir");
  revalidatePath("/dapur");
  revalidatePath("/antar");
  revalidatePath("/dashboard/transaksi");

  const resolvedOutletName = String(outletRow?.name ?? "LATTESPACE");
  const cleanReceiptFooter = resolveOutletReceiptFooter(
    resolvedOutletName,
    (outletRow?.receipt_footer as string | null) ?? null
  );
  const destinationLabel = formatOrderDestinationLabel({
    orderType: String(orderRow.order_type ?? "dine_in"),
    tableName: tableRow?.name ? String(tableRow.name) : null,
    customerName:
      ((orderRow as Record<string, unknown>).customer_name as
        | string
        | null
        | undefined) ?? null,
    fallbackNoTable: "-",
  });

  const receiptDetail: OrderReceiptDetail = {
    orderId,
    outletId: staff.outletId,
    orderNo,
    outletName: resolvedOutletName,
    outletAddress: (outletRow?.address as string | null) ?? null,
    receiptFooter: cleanReceiptFooter,
    wifiName:
      typeof outletRow?.wifi_name === "string" &&
      outletRow.wifi_name.trim().length > 0
        ? outletRow.wifi_name.trim()
        : null,
    wifiPassword:
      typeof outletRow?.wifi_password === "string" &&
      outletRow.wifi_password.trim().length > 0
        ? outletRow.wifi_password.trim()
        : null,
    orderType: (orderRow.order_type as OrderType) ?? "dine_in",
    tableName: destinationLabel,
    status: "pending",
    isOpenBill: true,
    currentKitchenBatch: Number(
      (orderRow as Record<string, unknown>).current_kitchen_batch ?? 1
    ),
    isEntertain: false,
    entertainReason: null,
    cashierName: staff.fullName,
    paymentMethod:
      ((orderRow as Record<string, unknown>).payment_choice as
        | PaymentMethod
        | undefined) ?? "cash",
    subtotal: Number(orderRow.subtotal ?? 0),
    discount: Number(orderRow.discount ?? 0),
    discountReason: (orderRow.discount_reason as string | null) ?? null,
    serviceRate:
      orderRow.service_rate !== null && orderRow.service_rate !== undefined
        ? Number(orderRow.service_rate)
        : null,
    serviceAmount: Number(orderRow.service_amount ?? 0),
    taxRate:
      orderRow.tax_rate !== null && orderRow.tax_rate !== undefined
        ? Number(orderRow.tax_rate)
        : null,
    taxAmount: Number(orderRow.tax_amount ?? 0),
    priceIncludesTax: Boolean(orderRow.price_includes_tax),
    total,
    amountReceived: total,
    changeAmount: 0,
    createdAt: String(orderRow.created_at),
    paidAt: null,
    cancelledAt: null,
    cancelReason: null,
    refund: null,
    items: (
      (itemsData ?? []) as Array<OrderItemRow & { kitchen_batch?: number }>
    ).map((i) => ({
      id: i.id,
      productId: i.product_id,
      productName: i.product_name,
      unitPrice: Number(i.unit_price),
      qty: Number(i.qty),
      note: i.note ?? null,
      lineTotal: Number(i.line_total),
      kitchenBatch: Number(i.kitchen_batch ?? 1),
    })),
  };

  return {
    ok: true,
    orderId,
    orderNo,
    receiptDetail,
    message: `Order #${orderNo} (${destinationLabel}) dijadikan Open Bill! Timer batas bayar dihapus & tiket dikirim ke Layar Dapur.`,
  };
}

/**
 * Server Action: Membuka kembali order yang sudah lunas (`paid` / `ready` / `served`, non-entertain)
 * menjadi Open Bill (`status = 'pending'`, `is_open_bill = true`) menggunakan satu tombol `Open Bill`
 * yang sama di UI Kasir agar kasir bisa melakukan Split Pembayaran (Tunai + QRIS) atau penyesuaian
 * metode bayar tanpa memotong stok bahan baku maupun HPP untuk kedua kalinya.
 */
export async function reopenPaidOrderToOpenBillAction(rawInput: {
  orderId: string;
  expectedVersion: number;
  reason: string;
}): Promise<ActionResult & { orderId?: string; orderNo?: string }> {
  const parsed = reopenPaidOrderToOpenBillSchema.safeParse(rawInput);
  if (!parsed.success) {
    return {
      ok: false,
      message:
        parsed.error.issues[0]?.message ??
        "Parameter buka kembali Open Bill tidak valid.",
    };
  }

  const { orderId, expectedVersion, reason } = parsed.data;
  const { staff, admin, ip, device } = await applyCashierAuditContext(
    ["owner", "cashier"],
    `Buka kembali order lunas menjadi Open Bill: ${reason}`
  );

  const { data: orderRow } = await admin
    .from("orders")
    .select("*")
    .eq("id", orderId)
    .eq("outlet_id", staff.outletId)
    .is("deleted_at", null)
    .maybeSingle();

  if (!orderRow) {
    return { ok: false, message: "Order tidak ditemukan." };
  }

  const isEntertain = Boolean((orderRow as Record<string, unknown>).is_entertain);
  if (
    !canReopenOrderToOpenBill({
      status: String(orderRow.status ?? ""),
      isEntertain,
    })
  ) {
    if (isEntertain) {
      return {
        ok: false,
        message: `Order Entertain #${orderRow.order_no} tidak dapat dibuka kembali menjadi Open Bill.`,
      };
    }
    return {
      ok: false,
      message: `Order #${orderRow.order_no} berstatus ${String(orderRow.status).toUpperCase()} sehingga tidak bisa dibuka kembali sebagai Open Bill.`,
    };
  }

  const preservedKitchenStatus = mapSettledStatusToOpenBillKitchenStatus(
    String(orderRow.status ?? "")
  );
  const orderNo = String(orderRow.order_no);

  const { data: previousPayment } = await admin
    .from("payments")
    .select("id, method, amount_received, change_amount")
    .eq("order_id", orderId)
    .maybeSingle();

  const { data: updatedOrder, error: updateErr } = await admin
    .from("orders")
    .update({
      status: "pending",
      is_open_bill: true,
      open_bill_kitchen_status: preservedKitchenStatus,
      paid_at: null,
      paid_by: null,
      expires_at: null,
    })
    .eq("id", orderId)
    .eq("outlet_id", staff.outletId)
    .eq("version", expectedVersion)
    .in("status", ["paid", "ready", "served"])
    .select("id")
    .maybeSingle();

  if (updateErr) {
    return {
      ok: false,
      message: `Gagal membuka kembali Open Bill #${orderNo}: ${updateErr.message}`,
    };
  }

  if (!updatedOrder) {
    return {
      ok: false,
      message:
        "Order telah berubah oleh staf lain. Tekan Refresh Pesanan lalu coba lagi.",
    };
  }

  // Bersihkan split bayar & jurnal pendapatan pembayaran lama (stok & HPP tetap dipertahankan)
  try {
    await admin.from("payment_splits").delete().eq("order_id", orderId);
  } catch {
    // Abaikan bila tabel payment_splits belum tersedia
  }

  try {
    await admin
      .from("accounting_journals")
      .delete()
      .eq("outlet_id", staff.outletId)
      .eq("source_type", "order_paid")
      .eq("reference_id", orderNo);
  } catch {
    // Abaikan kendala sekunder pembersihan jurnal sementara
  }

  await admin.from("audit_logs").insert({
    outlet_id: staff.outletId,
    user_id: staff.userId,
    role: staff.role,
    device,
    ip,
    action: "order.reopened_to_open_bill",
    entity: "orders",
    entity_id: orderId,
    before: {
      status: orderRow.status,
      is_open_bill: Boolean((orderRow as Record<string, unknown>).is_open_bill),
      paid_at: orderRow.paid_at,
      payment_method: previousPayment?.method ?? null,
      amount_received: previousPayment?.amount_received ?? null,
    },
    after: {
      status: "pending",
      is_open_bill: true,
      open_bill_kitchen_status: preservedKitchenStatus,
      reason,
    },
    reason,
    prev_hash: "",
    hash: "",
  });

  await broadcastOutletOrderChange({
    outletId: staff.outletId,
    orderId,
    eventType: "order.updated",
    status: "pending",
  });

  revalidatePath("/kasir");
  revalidatePath("/dashboard");
  revalidatePath("/dashboard/keuangan");
  revalidatePath("/closing-shift", "layout");

  return {
    ok: true,
    orderId,
    orderNo,
    message: `Order #${orderNo} dibuka kembali sebagai Open Bill! Silakan pilih Split Pembayaran atau metode bayar baru.`,
  };
}

/**
 * Server Action: Pembatalan Order & Refund Tunai (PRD Bagian 5.10).
 * - Order PENDING: bisa dibatalkan Kasir/Owner, alasan wajib, tanpa refund.
 * - Order PAID / READY: bisa dibatalkan Kasir/Owner, alasan wajib, otomatis membuat catatan refunds.
 * - Order SERVED: HANYA bisa dibatalkan oleh Owner, dan HANYA untuk kesalahan outlet (outlet_fault).
 */
export async function cancelOrderWithRefundAction(rawInput: {
  orderId: string;
  expectedVersion: number;
  reasonCategory: RefundReasonCategory;
  reason: string;
  outOfStockProductIds?: string[];
}): Promise<ActionResult> {
  const parsed = cancelOrderSchema.safeParse(rawInput);
  if (!parsed.success) {
    return {
      ok: false,
      message:
        parsed.error.issues[0]?.message ?? "Input pembatalan tidak valid.",
    };
  }

  const {
    orderId,
    expectedVersion,
    reasonCategory,
    reason,
    outOfStockProductIds,
  } = parsed.data;
  const { staff, admin } = await applyCashierAuditContext(
    ["owner", "cashier"],
    `Pembatalan order (${reasonCategory}): ${reason}`
  );

  // Jika ada menu yang ditandai habis saat pembatalan, otomatis matikan ketersediaannya
  if (outOfStockProductIds && outOfStockProductIds.length > 0) {
    await admin
      .from("products")
      .update({ is_available: false })
      .eq("outlet_id", staff.outletId)
      .in("id", outOfStockProductIds);
  }

  const { data: orderRow } = await admin
    .from("orders")
    .select("*")
    .eq("id", orderId)
    .eq("outlet_id", staff.outletId)
    .is("deleted_at", null)
    .maybeSingle();

  if (!orderRow) {
    return { ok: false, message: "Order tidak ditemukan." };
  }

  const currentStatus = orderRow.status as OrderStatus;
  if (currentStatus === "cancelled" || currentStatus === "expired") {
    return {
      ok: false,
      message: `Order sudah berstatus final (${currentStatus.toUpperCase()}).`,
    };
  }

  // Aturan Ketat PRD 5.10 untuk Order SERVED:
  if (currentStatus === "served") {
    if (staff.role !== "owner") {
      return {
        ok: false,
        message:
          "Order yang sudah disajikan (SERVED) hanya dapat dibatalkan oleh Owner.",
      };
    }
    if (reasonCategory !== "outlet_fault") {
      return {
        ok: false,
        message:
          "Order berstatus SERVED hanya boleh dibatalkan/di-refund jika terjadi Kesalahan Outlet (bukan kesalahan pelanggan).",
      };
    }
  }

  const cancelledAtIso = new Date().toISOString();
  const { data: cancelledOrder, error: cancelErr } = await admin
    .from("orders")
    .update({
      status: "cancelled",
      cancelled_at: cancelledAtIso,
      cancelled_by: staff.userId,
      cancel_reason: reason,
    })
    .eq("id", orderId)
    .eq("outlet_id", staff.outletId)
    .eq("version", expectedVersion)
    .select("id, order_no, total")
    .maybeSingle();

  if (cancelErr || !cancelledOrder) {
    return {
      ok: false,
      message:
        cancelErr?.message ??
        "Gagal membatalkan order (mungkin status telah berubah di perangkat lain).",
    };
  }

  const [{ data: cancelledItems }, tableNameForVoid] = await Promise.all([
    admin
      .from("order_items")
      .select("product_id, product_name, unit_price, qty, line_total")
      .eq("order_id", orderId),
    resolveTableNameForVoid(
      admin,
      staff.outletId,
      orderRow.table_id ? String(orderRow.table_id) : null,
      orderRow.order_type ? String(orderRow.order_type) : null,
      (orderRow as Record<string, unknown>).customer_name as string | null | undefined,
    ),
  ]);

  const fullVoidDraft = buildFullOrderVoidDraft({
    items: (cancelledItems ?? []).map((item) => ({
      productId: item.product_id ? String(item.product_id) : null,
      productName: String(item.product_name),
      unitPrice: Number(item.unit_price),
      qty: Number(item.qty),
      lineTotal: Number(item.line_total),
    })),
    orderTotal: Number(orderRow.total),
  });

  await insertOrderVoidRecordsSafe(admin, [
    {
      outlet_id: staff.outletId,
      order_id: orderId,
      order_no: String(orderRow.order_no),
      table_name: tableNameForVoid,
      void_scope: "full_order",
      order_status_at_void: currentStatus,
      product_id: fullVoidDraft.productId,
      product_name: fullVoidDraft.productName,
      qty_before: fullVoidDraft.qtyBefore,
      qty_after: 0,
      qty_cancelled: fullVoidDraft.qtyCancelled,
      unit_price: fullVoidDraft.unitPrice,
      void_amount: fullVoidDraft.voidAmount,
      reason_category: reasonCategory,
      reason,
      actor_user_id: staff.userId,
      actor_name: staff.fullName,
    },
  ]);

  // Jika order sebelumnya sudah dibayar (PAID, READY, atau SERVED), wajib buat catatan refund (kecuali Entertain / Rp 0)
  const isEntertainOrder = Boolean(
    (orderRow as Record<string, unknown>).is_entertain
  );
  if (
    currentStatus === "paid" ||
    currentStatus === "ready" ||
    currentStatus === "served"
  ) {
    const [{ data: paymentRow }, { data: existingRefund }] = await Promise.all([
      admin
        .from("payments")
        .select("id")
        .eq("order_id", orderId)
        .maybeSingle(),
      admin
        .from("refunds")
        .select("id, amount, reason")
        .eq("order_id", orderId)
        .maybeSingle(),
    ]);

    const refundIncrement = Number(orderRow.total);
    if (!isEntertainOrder && paymentRow && refundIncrement > 0) {
      if (existingRefund) {
        const { error: updRefundErr } = await admin
          .from("refunds")
          .update({
            amount: Number(existingRefund.amount ?? 0) + refundIncrement,
            reason: `${String(existingRefund.reason ?? "").trim()} | Batal sisa order: ${reason}`,
            reason_category: reasonCategory,
          })
          .eq("id", existingRefund.id);
        if (updRefundErr) {
          return {
            ok: false,
            message: `Order dibatalkan, namun gagal memperbarui refund: ${updRefundErr.message}`,
          };
        }
      } else {
        const { error: refundErr } = await admin.from("refunds").insert({
          order_id: orderId,
          payment_id: paymentRow.id,
          amount: refundIncrement,
          reason_category: reasonCategory,
          reason,
          created_by: staff.userId,
        });

        if (refundErr) {
          return {
            ok: false,
            message: `Order dibatalkan, namun gagal mencatat refund: ${refundErr.message}`,
          };
        }
      }
    }

    try {
      await recordPartialVoidInventoryAndAccounting({
        outletId: staff.outletId,
        orderId,
        orderNo: String(orderRow.order_no),
        voidedItems: (cancelledItems ?? []).map((it) => ({
          productId: String(it.product_id),
          productName: String(it.product_name),
          qtyCancelled: Number(it.qty),
        })),
        refundAmount: 0,
        reason,
        actorUserId: staff.userId,
        isEntertain: isEntertainOrder,
      });
      if (!isEntertainOrder && refundIncrement > 0) {
        await recordOrderRefundInventoryAndAccounting({
          outletId: staff.outletId,
          orderId,
          orderNo: String(orderRow.order_no),
          refundAmount: refundIncrement,
          reason,
          actorUserId: staff.userId,
        });
      }
    } catch {
      // Abaikan kegagalan jurnal sekunder
    }

    await dispatchSensitiveEventAlert({
      outletId: staff.outletId,
      eventType: "paid_cancellation",
      subject: `Pembatalan Order Berbayar #${orderRow.order_no} (${formatRupiah(Number(orderRow.total))})`,
      summaryText: `Order #${orderRow.order_no} yang sebelumnya berstatus ${currentStatus.toUpperCase()} telah dibatalkan oleh ${staff.fullName}. Kategori: ${reasonCategory}. Alasan: "${reason}".`,
      actorName: `${staff.fullName} (${staff.role})`,
      entityId: orderId,
      details: {
        order_no: orderRow.order_no,
        previous_status: currentStatus,
        refund_amount: Number(orderRow.total),
        reason_category: reasonCategory,
        reason,
      },
    });

    await dispatchSensitiveEventAlert({
      outletId: staff.outletId,
      eventType: "refund",
      subject: `Pencatatan Refund Tunai ${formatRupiah(Number(orderRow.total))} — Order #${orderRow.order_no}`,
      summaryText: `Refund tunai sebesar ${formatRupiah(Number(orderRow.total))} dicatat untuk Order #${orderRow.order_no}. Alasan: "${reason}" (${reasonCategory}).`,
      actorName: `${staff.fullName} (${staff.role})`,
      entityId: orderId,
      details: {
        order_no: orderRow.order_no,
        refund_amount: Number(orderRow.total),
        reason_category: reasonCategory,
        reason,
      },
    });
  }

  await broadcastOutletOrderChange({
    outletId: staff.outletId,
    orderId,
    eventType: "order.cancelled",
    status: "cancelled",
  });

  revalidatePath("/kasir");
  revalidatePath("/dapur");
  revalidatePath("/antar");
  revalidatePath("/dashboard/produk");
  revalidatePath("/dashboard/inventory");
  revalidatePath("/dashboard/keuangan");
  revalidatePath("/dashboard/transaksi");
  return {
    ok: true,
    message:
      currentStatus === "pending"
        ? `Order #${orderRow.order_no} berhasil dibatalkan.`
        : isEntertainOrder
          ? `Order Entertain #${orderRow.order_no} dibatalkan dan stok bahan baku telah dikembalikan.`
          : `Order #${orderRow.order_no} dibatalkan dan Refund sebesar ${formatRupiah(Number(orderRow.total))} telah dicatat.`,
  };
}

/**
 * Server Action: Menandai order PENDING (termasuk Open Bill) sebagai Entertain (Menu Gratis).
 * - Diizinkan untuk Kasir + Owner dengan alasan wajib.
 * - Nominal bill TIDAK dinolkan (tetap tercatat apa adanya untuk kontrol & audit).
 * - Stok bahan baku (BOM) tetap dipotong dan order masuk ke KDS Dapur,
 *   namun tidak dihitung sebagai uang masuk tunai/QRIS laci kasir.
 */
export async function markOrderAsEntertainAction(rawInput: {
  orderId: string;
  expectedVersion: number;
  reason: string;
}): Promise<ActionResult & { orderId?: string }> {
  const parsed = markOrderAsEntertainSchema.safeParse(rawInput);
  if (!parsed.success) {
    return {
      ok: false,
      message:
        parsed.error.issues[0]?.message ?? "Data Entertain tidak valid.",
    };
  }

  const { orderId, expectedVersion, reason } = parsed.data;
  const { staff, admin, ip, device } = await applyCashierAuditContext(
    ["owner", "cashier"],
    `Tandai order sebagai Entertain: ${reason}`
  );

  const { data: orderRow } = await admin
    .from("orders")
    .select("*")
    .eq("id", orderId)
    .eq("outlet_id", staff.outletId)
    .is("deleted_at", null)
    .maybeSingle();

  if (!orderRow) {
    return { ok: false, message: "Order tidak ditemukan." };
  }

  if (orderRow.status !== "pending") {
    return {
      ok: false,
      message: `Hanya order berstatus MENUNGGU BAYAR / OPEN BILL yang bisa ditandai Entertain (status saat ini: ${String(orderRow.status).toUpperCase()}).`,
    };
  }

  const nowIso = new Date().toISOString();
  const updatePayload: Record<string, unknown> = {
    status: "paid",
    paid_at: nowIso,
    paid_by: staff.userId,
    is_entertain: true,
    entertain_reason: reason,
    entertain_by: staff.userId,
    entertain_at: nowIso,
  };
  if (Boolean((orderRow as Record<string, unknown>).is_open_bill)) {
    updatePayload.open_bill_kitchen_status = "ready";
  }

  const { data: updatedOrder, error: updErr } = await admin
    .from("orders")
    .update(updatePayload)
    .eq("id", orderId)
    .eq("outlet_id", staff.outletId)
    .eq("status", "pending")
    .eq("version", expectedVersion)
    .select("id, order_no, total")
    .maybeSingle();

  if (updErr) {
    const lower = updErr.message.toLowerCase();
    if (lower.includes("is_entertain") || lower.includes("entertain_reason")) {
      return {
        ok: false,
        message:
          "Kolom Entertain belum tersedia di database. Jalankan migrasi 20261204000021_entertain_and_ice_hot_addons.sql di Supabase terlebih dahulu.",
      };
    }
    return { ok: false, message: `Gagal menyimpan Entertain: ${updErr.message}` };
  }

  if (!updatedOrder) {
    return {
      ok: false,
      message:
        "Order telah berubah di perangkat lain. Muat ulang data sebelum melanjutkan.",
    };
  }

  try {
    await recordOrderPaidInventoryAndAccounting({
      outletId: staff.outletId,
      orderId,
      orderNo: String(updatedOrder.order_no),
      orderTotal: Number(updatedOrder.total ?? 0),
      paymentMethod: "cash",
      actorUserId: staff.userId,
      isEntertain: true,
      entertainReason: reason,
    });
  } catch (invErr) {
    console.error("[recordOrderPaidInventoryAndAccounting:entertain]", invErr);
  }

  await admin.from("audit_logs").insert({
    outlet_id: staff.outletId,
    user_id: staff.userId,
    role: staff.role,
    device,
    ip,
    action: "order.marked_entertain",
    entity: "orders",
    entity_id: orderId,
    before: { status: "pending", is_entertain: false },
    after: {
      status: "paid",
      is_entertain: true,
      entertain_reason: reason,
      bill_total: Number(updatedOrder.total ?? 0),
    },
    reason,
    prev_hash: "",
    hash: "",
  });

  await broadcastOutletOrderChange({
    outletId: staff.outletId,
    orderId,
    eventType: "order.paid",
    status: "paid",
  });

  revalidatePath("/kasir");
  revalidatePath("/dapur");
  revalidatePath("/antar");
  revalidatePath("/closing-shift", "layout");
  revalidatePath("/dashboard/inventory");
  revalidatePath("/dashboard/keuangan");
  revalidatePath("/dashboard/transaksi");

  return {
    ok: true,
    orderId,
    message: `Order #${updatedOrder.order_no} (${formatRupiah(Number(updatedOrder.total ?? 0))}) ditandai sebagai ENTERTAIN ("${reason}"). Stok bahan baku dipotong & bill tidak menambah kas laci.`,
  };
}

/**
 * Server Action: Membatalkan menu PER ITEM pada order berstatus PAID / READY / SERVED.
 * - Jika seluruh item pada order dibatalkan, otomatis dialihkan ke pembatalan 1 order penuh.
 * - Jika sebagian item dibatalkan: memperbarui `order_items`, menghitung ulang total & refund selisih,
 *   mencatat `order_void_records` (`partial_item`), mengembalikan stok BOM item yang batal,
 *   serta mencatat refund & jurnal retur secara akurat.
 */
export async function voidPaidOrderItemsAction(rawInput: {
  orderId: string;
  expectedVersion: number;
  reasonCategory: RefundReasonCategory;
  reason: string;
  itemsToVoid: Array<{ orderItemId: string; cancelQty: number }>;
  outOfStockProductIds?: string[];
}): Promise<ActionResult> {
  const parsed = voidPaidOrderItemsSchema.safeParse(rawInput);
  if (!parsed.success) {
    return {
      ok: false,
      message:
        parsed.error.issues[0]?.message ?? "Input pembatalan per item tidak valid.",
    };
  }

  const {
    orderId,
    expectedVersion,
    reasonCategory,
    reason,
    itemsToVoid,
    outOfStockProductIds,
  } = parsed.data;

  const { staff, admin, ip, device } = await applyCashierAuditContext(
    ["owner", "cashier"],
    `Pembatalan per item (${reasonCategory}): ${reason}`
  );

  const { data: orderRow } = await admin
    .from("orders")
    .select("*")
    .eq("id", orderId)
    .eq("outlet_id", staff.outletId)
    .is("deleted_at", null)
    .maybeSingle();

  if (!orderRow) {
    return { ok: false, message: "Order tidak ditemukan." };
  }

  const currentStatus = orderRow.status as OrderStatus;
  if (
    currentStatus !== "paid" &&
    currentStatus !== "ready" &&
    currentStatus !== "served"
  ) {
    return {
      ok: false,
      message:
        currentStatus === "pending"
          ? "Order masih PENDING. Gunakan menu Revisi Item untuk mengubah item sebelum dibayar."
          : `Order berstatus ${currentStatus.toUpperCase()} tidak dapat dibatalkan per item.`,
    };
  }

  if (currentStatus === "served") {
    if (staff.role !== "owner") {
      return {
        ok: false,
        message:
          "Order yang sudah disajikan (SERVED) hanya dapat dibatalkan itemnya oleh Owner.",
      };
    }
    if (reasonCategory !== "outlet_fault") {
      return {
        ok: false,
        message:
          "Order berstatus SERVED hanya boleh dibatalkan jika terjadi Kesalahan Outlet.",
      };
    }
  }

  const { data: currentItemsData } = await admin
    .from("order_items")
    .select("id, product_id, product_name, unit_price, qty, line_total")
    .eq("order_id", orderId)
    .order("created_at", { ascending: true });

  const currentItems = (currentItemsData ?? []) as Array<{
    id: string;
    product_id: string;
    product_name: string;
    unit_price: number;
    qty: number;
    line_total: number;
  }>;

  if (currentItems.length === 0) {
    return { ok: false, message: "Order tidak memiliki rincian item." };
  }

  const voidQtyByItemId = new Map<string, number>();
  for (const v of itemsToVoid) {
    voidQtyByItemId.set(
      v.orderItemId,
      (voidQtyByItemId.get(v.orderItemId) ?? 0) + v.cancelQty
    );
  }

  const voidedDrafts: Array<{
    orderItemId: string;
    productId: string;
    productName: string;
    qtyBefore: number;
    qtyAfter: number;
    qtyCancelled: number;
    unitPrice: number;
    voidAmount: number;
  }> = [];
  const remainingItems: Array<{
    id: string;
    productId: string;
    productName: string;
    unitPrice: number;
    qty: number;
    lineTotal: number;
  }> = [];

  for (const item of currentItems) {
    const qtyBefore = Number(item.qty);
    const unitPrice = Number(item.unit_price);
    const requestedCancel = voidQtyByItemId.get(item.id) ?? 0;
    const cancelQty = Math.min(qtyBefore, Math.max(0, requestedCancel));
    const qtyAfter = qtyBefore - cancelQty;

    if (cancelQty > 0) {
      voidedDrafts.push({
        orderItemId: item.id,
        productId: String(item.product_id),
        productName: String(item.product_name),
        qtyBefore,
        qtyAfter,
        qtyCancelled: cancelQty,
        unitPrice,
        voidAmount: unitPrice * cancelQty,
      });
    }
    if (qtyAfter > 0) {
      remainingItems.push({
        id: item.id,
        productId: String(item.product_id),
        productName: String(item.product_name),
        unitPrice,
        qty: qtyAfter,
        lineTotal: unitPrice * qtyAfter,
      });
    }
  }

  if (voidedDrafts.length === 0) {
    return { ok: false, message: "Pilih minimal 1 item menu untuk dibatalkan." };
  }

  // Jika seluruh item pada order dibatalkan, jalankan pembatalan penuh
  if (remainingItems.length === 0) {
    return cancelOrderWithRefundAction({
      orderId,
      expectedVersion,
      reasonCategory,
      reason,
      outOfStockProductIds,
    });
  }

  if (outOfStockProductIds && outOfStockProductIds.length > 0) {
    await admin
      .from("products")
      .update({ is_available: false })
      .eq("outlet_id", staff.outletId)
      .in("id", outOfStockProductIds);
  }

  const oldTotal = Number(orderRow.total ?? 0);
  const oldDiscount = Number(orderRow.discount ?? 0);
  const existingCustomServiceAmount =
    (orderRow.service_rate === null || orderRow.service_rate === undefined) &&
    Number(orderRow.service_amount ?? 0) > 0
      ? Number(orderRow.service_amount)
      : undefined;
  const { nextTotals, refundIncrement } = computePartialVoidTotals({
    remainingItems: remainingItems.map((i) => ({
      unitPrice: i.unitPrice,
      qty: i.qty,
    })),
    oldDiscount,
    oldTotal,
    customServiceAmount: existingCustomServiceAmount,
    config: {
      taxEnabled:
        orderRow.tax_rate !== null && Number(orderRow.tax_rate) > 0,
      taxPercent:
        orderRow.tax_rate !== null ? Number(orderRow.tax_rate) : null,
      serviceEnabled:
        orderRow.service_rate !== null && Number(orderRow.service_rate) > 0,
      servicePercent:
        orderRow.service_rate !== null ? Number(orderRow.service_rate) : null,
      priceIncludesTax: Boolean(orderRow.price_includes_tax),
    },
  });

  const nextDiscountReason =
    nextTotals.discount > 0
      ? (orderRow.discount_reason as string | null) ?? reason
      : null;

  const { error: voidRpcErr } = await admin.rpc("void_paid_order_items", {
    p_outlet_id: staff.outletId,
    p_order_id: orderId,
    p_expected_version: expectedVersion,
    p_actor_user_id: staff.userId,
    p_actor_role: staff.role,
    p_reason_category: reasonCategory,
    p_reason: reason,
    p_subtotal: nextTotals.subtotal,
    p_discount: nextTotals.discount,
    p_discount_reason: nextDiscountReason,
    p_service_amount: nextTotals.serviceAmount,
    p_tax_amount: nextTotals.taxAmount,
    p_total: nextTotals.total,
    p_refund_increment: refundIncrement,
    p_items: voidedDrafts.map((v) => ({
      order_item_id: v.orderItemId,
      qty_after: v.qtyAfter,
    })),
    p_device: device,
    p_ip: ip,
  });

  if (voidRpcErr) {
    const lowerMsg = voidRpcErr.message.toLowerCase();
    const isMissingRpc =
      lowerMsg.includes("void_paid_order_items") &&
      (lowerMsg.includes("could not find") ||
        lowerMsg.includes("does not exist") ||
        lowerMsg.includes("schema cache"));

    if (!isMissingRpc) {
      return {
        ok: false,
        message: voidRpcErr.message,
      };
    }

    // Fallback aman sisi server jika fungsi RPC belum dimigrasi:
    const { error: updOrdErr } = await admin
      .from("orders")
      .update({
        subtotal: nextTotals.subtotal,
        discount: nextTotals.discount,
        discount_reason: nextDiscountReason,
        service_amount: nextTotals.serviceAmount,
        tax_amount: nextTotals.taxAmount,
        total: nextTotals.total,
      })
      .eq("id", orderId)
      .eq("outlet_id", staff.outletId)
      .eq("version", expectedVersion);

    if (updOrdErr) {
      return { ok: false, message: updOrdErr.message };
    }

    for (const v of voidedDrafts) {
      if (v.qtyAfter <= 0) {
        await admin.from("order_items").delete().eq("id", v.orderItemId);
      } else {
        await admin
          .from("order_items")
          .update({
            qty: v.qtyAfter,
            line_total: v.unitPrice * v.qtyAfter,
          })
          .eq("id", v.orderItemId);
      }
    }

    if (refundIncrement > 0) {
      await admin.from("refunds").insert({
        outlet_id: staff.outletId,
        order_id: orderId,
        amount: refundIncrement,
        reason_category: reasonCategory,
        reason,
        created_by: staff.userId,
      });
    }
  }

  const isEntertainOrder = Boolean(
    (orderRow as Record<string, unknown>).is_entertain
  );

  const tableNameForVoid = await resolveTableNameForVoid(
    admin,
    staff.outletId,
    orderRow.table_id ? String(orderRow.table_id) : null,
    orderRow.order_type ? String(orderRow.order_type) : null,
    (orderRow as Record<string, unknown>).customer_name as
      | string
      | null
      | undefined
  );

  await insertOrderVoidRecordsSafe(
    admin,
    voidedDrafts.map((v) => ({
      outlet_id: staff.outletId,
      order_id: orderId,
      order_no: String(orderRow.order_no),
      table_name: tableNameForVoid,
      void_scope: "partial_item",
      order_status_at_void: currentStatus,
      product_id: v.productId,
      product_name: v.productName,
      qty_before: v.qtyBefore,
      qty_after: v.qtyAfter,
      qty_cancelled: v.qtyCancelled,
      unit_price: v.unitPrice,
      void_amount: v.voidAmount,
      reason_category: reasonCategory,
      reason,
      actor_user_id: staff.userId,
      actor_name: staff.fullName,
    }))
  );

  try {
    await recordPartialVoidInventoryAndAccounting({
      outletId: staff.outletId,
      orderId,
      orderNo: String(orderRow.order_no),
      voidedItems: voidedDrafts.map((v) => ({
        productId: v.productId,
        productName: v.productName,
        qtyCancelled: v.qtyCancelled,
      })),
      refundAmount: refundIncrement,
      reason,
      actorUserId: staff.userId,
      isEntertain: isEntertainOrder,
    });
  } catch (invErr) {
    console.error("[recordPartialVoidInventoryAndAccounting]", invErr);
  }

  await admin.from("audit_logs").insert({
    outlet_id: staff.outletId,
    user_id: staff.userId,
    role: staff.role,
    device,
    ip,
    action: "order.partial_item_voided",
    entity: "orders",
    entity_id: orderId,
    before: { total: oldTotal, status: currentStatus },
    after: {
      total: nextTotals.total,
      refund_increment: isEntertainOrder ? 0 : refundIncrement,
      voided_items: voidedDrafts.map(
        (v) => `${v.qtyCancelled}x ${v.productName}`
      ),
    },
    reason,
    prev_hash: "",
    hash: "",
  });

  await dispatchSensitiveEventAlert({
    outletId: staff.outletId,
    eventType: "paid_cancellation",
    subject: `Batal Per Item Order #${orderRow.order_no} (${formatRupiah(refundIncrement)})`,
    summaryText: `${staff.fullName} membatalkan sebagian item pada Order #${orderRow.order_no}: ${voidedDrafts.map((v) => `${v.qtyCancelled}x ${v.productName}`).join(", ")}. Total baru: ${formatRupiah(nextTotals.total)}. Alasan: "${reason}".`,
    actorName: `${staff.fullName} (${staff.role})`,
    entityId: orderId,
    details: {
      order_no: orderRow.order_no,
      refund_amount: isEntertainOrder ? 0 : refundIncrement,
      new_total: nextTotals.total,
      reason,
    },
  });

  await broadcastOutletOrderChange({
    outletId: staff.outletId,
    orderId,
    eventType: "order.updated",
    status: currentStatus,
  });

  revalidatePath("/kasir");
  revalidatePath("/dapur");
  revalidatePath("/antar");
  revalidatePath("/closing-shift", "layout");
  revalidatePath("/dashboard/produk");
  revalidatePath("/dashboard/inventory");
  revalidatePath("/dashboard/keuangan");
  revalidatePath("/dashboard/transaksi");

  return {
    ok: true,
    message: isEntertainOrder
      ? `Item berhasil dibatalkan dari Order Entertain #${orderRow.order_no}. Total tagihan diperbarui ke ${formatRupiah(nextTotals.total)}.`
      : `Item berhasil dibatalkan dari Order #${orderRow.order_no}. Refund dicatat ${formatRupiah(refundIncrement)} & total bill menjadi ${formatRupiah(nextTotals.total)}.`,
  };
}

/**
 * Server Action: Mekanisme Rebilling (Tukar Menu Habis & Hitung Selisih Otomatis).
 * Menangani kondisi ketika pelanggan memesan (bahkan sudah transfer QRIS), tetapi
 * menu habis di Kasir / Kitchen.
 * - Otomatis menandai produk yang habis menjadi Nonaktif/Habis (is_available = false).
 * - Menghitung selisih tagihan baru terhadap uang yang sudah masuk (Pas / Kembalian Kasir / Tambah Bayar).
 * - Jika order masih PENDING: memperbarui item & opsional langsung memverifikasi PAID ke Kitchen.
 * - Jika order sudah PAID/READY: membatalkan order lama + refund sesuai aturan DB, lalu menerbitkan
 *   order pengganti PAID di meja yang sama secara atomik.
 */
export async function rebillOrderAction(rawInput: {
  orderId: string;
  expectedVersion: number;
  reason: string;
  outOfStockProductIds: string[];
  alreadyPaidAmount: number;
  settleImmediately: boolean;
  settlementMethod: PaymentMethod;
  items: Array<{ productId: string; qty: number; note?: string | null }>;
}): Promise<ActionResult & { orderId?: string; diffAmount?: number }> {
  const parsed = rebillOrderSchema.safeParse(rawInput);
  if (!parsed.success) {
    return {
      ok: false,
      message:
        parsed.error.issues[0]?.message ?? "Data rebilling tidak valid.",
    };
  }

  const {
    orderId,
    expectedVersion,
    reason,
    outOfStockProductIds,
    alreadyPaidAmount,
    settleImmediately,
    settlementMethod,
    items,
  } = parsed.data;

  const { staff, admin, ip, device } = await applyCashierAuditContext(
    ["owner", "cashier"],
    `Rebilling order (Menu Habis): ${reason}`
  );

  // 1. Jika ada menu yang ditandai habis, otomatis matikan is_available = false
  if (outOfStockProductIds.length > 0) {
    await admin
      .from("products")
      .update({ is_available: false })
      .eq("outlet_id", staff.outletId)
      .in("id", outOfStockProductIds);
  }

  // 2. Ambil order saat ini
  const { data: orderRow } = await admin
    .from("orders")
    .select("*")
    .eq("id", orderId)
    .eq("outlet_id", staff.outletId)
    .is("deleted_at", null)
    .maybeSingle();

  if (!orderRow) {
    return { ok: false, message: "Order tidak ditemukan." };
  }

  const currentStatus = orderRow.status as OrderStatus;
  if (
    currentStatus !== "pending" &&
    currentStatus !== "paid" &&
    currentStatus !== "ready"
  ) {
    return {
      ok: false,
      message: `Order berstatus ${currentStatus.toUpperCase()} tidak dapat di-rebill.`,
    };
  }

  // 3. Validasi produk pengganti & harga snapshot dari server
  const productIds = Array.from(new Set(items.map((i) => i.productId)));
  const { data: dbProducts } = await admin
    .from("products")
    .select("id, name, price, is_active, deleted_at")
    .eq("outlet_id", staff.outletId)
    .in("id", productIds);

  const prodMap = new Map<string, { name: string; price: number }>();
  for (const p of dbProducts ?? []) {
    if (p.is_active && p.deleted_at === null) {
      prodMap.set(String(p.id), {
        name: String(p.name),
        price: Number(p.price),
      });
    }
  }

  for (const item of items) {
    if (!prodMap.has(item.productId)) {
      return {
        ok: false,
        message: "Salah satu produk pengganti tidak ditemukan atau tidak aktif.",
      };
    }
  }

  const orderTaxConfig: TaxAndServiceConfig = {
    taxEnabled: orderRow.tax_rate !== null && Number(orderRow.tax_rate) > 0,
    taxPercent:
      orderRow.tax_rate !== null ? Number(orderRow.tax_rate) : null,
    serviceEnabled:
      orderRow.service_rate !== null && Number(orderRow.service_rate) > 0,
    servicePercent:
      orderRow.service_rate !== null ? Number(orderRow.service_rate) : null,
    priceIncludesTax: Boolean(orderRow.price_includes_tax),
  };

  const newSubtotal = items.reduce((sum, item) => {
    const prod = prodMap.get(item.productId)!;
    return sum + prod.price * item.qty;
  }, 0);
  const cappedDiscount = Math.min(Number(orderRow.discount ?? 0), newSubtotal);

  const existingCustomServiceAmount =
    (orderRow.service_rate === null || orderRow.service_rate === undefined) &&
    Number(orderRow.service_amount ?? 0) > 0
      ? Number(orderRow.service_amount)
      : undefined;

  const newTotals = calculateOrderTotals({
    items: items.map((item) => ({
      unitPrice: prodMap.get(item.productId)!.price,
      qty: item.qty,
    })),
    discount:
      cappedDiscount > 0
        ? { type: "amount", value: cappedDiscount }
        : { type: "none" },
    customServiceAmount: existingCustomServiceAmount,
    config: orderTaxConfig,
  });

  const oldTotal = Number(orderRow.total ?? 0);
  const effectiveAlreadyPaid =
    currentStatus === "paid" || currentStatus === "ready"
      ? oldTotal
      : alreadyPaidAmount;
  const diffAmount = newTotals.total - effectiveAlreadyPaid;

  // KASUS A: Order masih PENDING
  if (currentStatus === "pending") {
    const revRes = await revisePendingOrderItemsAction({
      orderId,
      expectedVersion,
      reason: `Rebilling (Menu Habis): ${reason}`,
      items,
    });

    if (!revRes.ok) {
      return revRes;
    }

    if (settleImmediately) {
      // Ambil version terbaru setelah revisi
      const { data: refreshedOrder } = await admin
        .from("orders")
        .select("version")
        .eq("id", orderId)
        .single();

      const nextVer = Number(refreshedOrder?.version ?? expectedVersion + 1);
      const effectiveReceived = Math.max(effectiveAlreadyPaid, newTotals.total);

      const payRes = await processOrderPaymentAction({
        orderId,
        expectedVersion: nextVer,
        method: settlementMethod,
        amountReceived: effectiveReceived,
      });

      if (!payRes.ok) {
        return payRes;
      }

      const diffNote =
        diffAmount === 0
          ? "Selisih Rp 0 (Harga Sama)."
          : diffAmount < 0
            ? `Kembalian Tunai ke Pelanggan: ${formatRupiah(Math.abs(diffAmount))}.`
            : `Tambahan Bayar Diterima: ${formatRupiah(diffAmount)}.`;

      revalidatePath("/kasir");
      revalidatePath("/dapur");
      revalidatePath("/dashboard/produk");
      return {
        ok: true,
        orderId,
        diffAmount,
        message: `Rebilling Order #${orderRow.order_no} berhasil (${formatRupiah(newTotals.total)})! ${diffNote} Pesanan langsung masuk ke Layar Kitchen.`,
      };
    }

    await broadcastOutletOrderChange({
      outletId: staff.outletId,
      orderId,
      eventType: "order.updated",
      status: "pending",
    });

    revalidatePath("/kasir");
    revalidatePath("/dashboard/produk");
    return {
      ok: true,
      orderId,
      diffAmount,
      message: `Rebilling Order #${orderRow.order_no} berhasil disimpan (Tagihan Baru: ${formatRupiah(newTotals.total)}).`,
    };
  }

  // KASUS B: Order sudah PAID / READY -> Batalkan order lama + refund, lalu terbitkan order baru PAID
  const cancelRes = await cancelOrderWithRefundAction({
    orderId,
    expectedVersion,
    reasonCategory: "outlet_fault",
    reason: `Rebilling Menu Habis: ${reason}`,
    outOfStockProductIds,
  });

  if (!cancelRes.ok) {
    return cancelRes;
  }

  const newOrderNo = `${String(orderRow.order_no)}-RB${Math.floor(10 + Math.random() * 89)}`;
  const nowIso = new Date().toISOString();

  const { data: newOrderRow, error: newOrdErr } = await admin
    .from("orders")
    .insert({
      outlet_id: staff.outletId,
      table_id: orderRow.table_id,
      customer_name:
        ((orderRow as Record<string, unknown>).customer_name as string | null) ??
        null,
      order_no: newOrderNo,
      source: orderRow.source,
      order_type: orderRow.order_type,
      payment_choice: settlementMethod,
      status: "paid",
      subtotal: newTotals.subtotal,
      discount: newTotals.discount,
      discount_reason:
        newTotals.discount > 0 ? orderRow.discount_reason : null,
      service_rate: orderRow.service_rate,
      service_amount: newTotals.serviceAmount,
      tax_rate: orderRow.tax_rate,
      tax_amount: newTotals.taxAmount,
      price_includes_tax: orderRow.price_includes_tax,
      total: newTotals.total,
      paid_at: nowIso,
      paid_by: staff.userId,
      created_by: staff.userId,
    })
    .select("id, order_no")
    .single();

  if (newOrdErr || !newOrderRow) {
    return {
      ok: false,
      message:
        newOrdErr?.message ?? "Gagal membuat order pengganti Rebilling.",
    };
  }

  const newOrderId = String(newOrderRow.id);
  const nextItems = items.map((item) => {
    const prod = prodMap.get(item.productId)!;
    return {
      order_id: newOrderId,
      product_id: item.productId,
      product_name: prod.name,
      unit_price: prod.price,
      qty: item.qty,
      note: item.note && item.note.length > 0 ? item.note : null,
      line_total: prod.price * item.qty,
    };
  });

  await admin.from("order_items").insert(nextItems);

  const effectiveReceived = Math.max(effectiveAlreadyPaid, newTotals.total);
  const changeAmount = Math.max(0, effectiveReceived - newTotals.total);

  await admin.from("payments").insert({
    order_id: newOrderId,
    method: settlementMethod,
    amount_received: effectiveReceived,
    change_amount: changeAmount,
    created_by: staff.userId,
  });

  try {
    await recordOrderPaidInventoryAndAccounting({
      outletId: staff.outletId,
      orderId: newOrderId,
      orderNo: newOrderNo,
      orderTotal: newTotals.total,
      paymentMethod: settlementMethod,
      actorUserId: staff.userId,
    });
  } catch {
    // Abaikan kegagalan jurnal sekunder
  }

  await admin.from("audit_logs").insert({
    outlet_id: staff.outletId,
    user_id: staff.userId,
    role: staff.role,
    device,
    ip,
    action: "order.rebilled_by_cashier",
    entity: "orders",
    entity_id: newOrderId,
    before: {
      old_order_id: orderId,
      old_order_no: orderRow.order_no,
      old_total: oldTotal,
    },
    after: {
      new_order_id: newOrderId,
      new_order_no: newOrderNo,
      new_total: newTotals.total,
      diff_amount: diffAmount,
      change_returned: changeAmount,
    },
    reason: `Rebilling dari #${orderRow.order_no} ke #${newOrderNo}: ${reason}`,
    prev_hash: "",
    hash: "",
  });

  const diffNote =
    diffAmount === 0
      ? "Selisih Rp 0 (Harga Sama)."
      : diffAmount < 0
        ? `Kembalian Tunai ke Pelanggan: ${formatRupiah(Math.abs(diffAmount))}.`
        : `Tambahan Bayar Diterima: ${formatRupiah(diffAmount)}.`;

  await broadcastOutletOrderChange({
    outletId: staff.outletId,
    orderId: newOrderId,
    eventType: "order.paid",
    status: "paid",
  });

  revalidatePath("/kasir");
  revalidatePath("/dapur");
  revalidatePath("/antar");
  revalidatePath("/dashboard/produk");
  revalidatePath("/dashboard/inventory");
  revalidatePath("/dashboard/keuangan");
  return {
    ok: true,
    orderId: newOrderId,
    diffAmount,
    message: `Rebilling berhasil! Order pengganti #${newOrderNo} (${formatRupiah(newTotals.total)}) diterbitkan & masuk ke Kitchen. ${diffNote}`,
  };
}

/**
 * Mengambil detail lengkap untuk halaman cetak struk /struk/[orderId].
 */
export async function getOrderReceiptDetail(
  rawOrderId: string
): Promise<OrderReceiptDetail | null> {
  const staff = await requireStaffRole(["owner", "cashier"]);
  const parsedId = z.string().uuid().safeParse(rawOrderId);
  if (!parsedId.success) {
    return null;
  }

  const admin = createSupabaseAdminClient();
  const orderId = parsedId.data;
  const mustScopeByOutlet =
    staff.role !== "owner" || Boolean(staff.selectedOutletId);

  let orderQuery = admin
    .from("orders")
    .select("*")
    .eq("id", orderId)
    .is("deleted_at", null);

  if (mustScopeByOutlet) {
    orderQuery = orderQuery.eq("outlet_id", staff.outletId);
  }

  const { data: orderRow } = await orderQuery.maybeSingle();

  if (!orderRow) {
    return null;
  }

  const orderOutletId = String(orderRow.outlet_id ?? staff.outletId);

  const [
    { data: outletRow },
    { data: tableRow },
    { data: itemsData },
    { data: paymentRow },
    { data: refundRow },
    { data: cashierProfile },
    { data: qrisAudit },
  ] = await Promise.all([
    admin.from("outlets").select("*").eq("id", orderOutletId).single(),
    orderRow.table_id
      ? admin
          .from("tables")
          .select("name")
          .eq("id", orderRow.table_id)
          .eq("outlet_id", orderOutletId)
          .maybeSingle()
      : Promise.resolve({ data: null }),
    admin
      .from("order_items")
      .select("*")
      .eq("order_id", orderId)
      .order("created_at", { ascending: true }),
    admin.from("payments").select("*").eq("order_id", orderId).maybeSingle(),
    admin.from("refunds").select("*").eq("order_id", orderId).maybeSingle(),
    orderRow.paid_by
      ? admin
          .from("profiles")
          .select("full_name")
          .eq("id", orderRow.paid_by)
          .maybeSingle()
      : Promise.resolve({ data: null }),
    admin
      .from("audit_logs")
      .select("action")
      .eq("entity", "orders")
      .eq("entity_id", orderId)
      .in("action", ["payment.qris_verified", "order.reopened_to_open_bill"])
      .order("id", { ascending: false })
      .limit(1),
  ]);

  const rawPaymentMethod =
    (paymentRow?.method as PaymentMethod | undefined) ??
    ((orderRow as Record<string, unknown>).payment_choice as
      | PaymentMethod
      | undefined) ??
    "cash";
  const resolvedPaymentMethod: PaymentMethod =
    rawPaymentMethod === "cash" &&
    qrisAudit?.[0]?.action === "payment.qris_verified"
      ? "qris"
      : rawPaymentMethod;

  const total = Number(orderRow.total ?? 0);
  const resolvedOutletName = String(outletRow?.name ?? "LATTESPACE");
  const cleanReceiptFooter = resolveOutletReceiptFooter(
    resolvedOutletName,
    (outletRow?.receipt_footer as string | null) ?? null
  );

  return {
    orderId,
    outletId: orderOutletId,
    orderNo: String(orderRow.order_no),
    outletName: resolvedOutletName,
    outletAddress: (outletRow?.address as string | null) ?? null,
    receiptFooter: cleanReceiptFooter,
    wifiName:
      typeof outletRow?.wifi_name === "string" &&
      outletRow.wifi_name.trim().length > 0
        ? outletRow.wifi_name.trim()
        : null,
    wifiPassword:
      typeof outletRow?.wifi_password === "string" &&
      outletRow.wifi_password.trim().length > 0
        ? outletRow.wifi_password.trim()
        : null,
    orderType: (orderRow.order_type as OrderType) ?? "dine_in",
    tableName: formatOrderDestinationLabel({
      orderType: String(orderRow.order_type ?? "dine_in"),
      tableName: tableRow?.name ?? null,
      customerName:
        ((orderRow as Record<string, unknown>).customer_name as
          | string
          | null
          | undefined) ?? null,
      fallbackNoTable: "-",
    }),
    status: orderRow.status as OrderStatus,
    isOpenBill: Boolean((orderRow as Record<string, unknown>).is_open_bill),
    currentKitchenBatch: Number(
      (orderRow as Record<string, unknown>).current_kitchen_batch ?? 1
    ),
    isEntertain: Boolean((orderRow as Record<string, unknown>).is_entertain),
    entertainReason:
      typeof (orderRow as Record<string, unknown>).entertain_reason ===
        "string" &&
      String((orderRow as Record<string, unknown>).entertain_reason).trim()
        .length > 0
        ? String((orderRow as Record<string, unknown>).entertain_reason).trim()
        : null,
    cashierName: String(cashierProfile?.full_name ?? staff.fullName),
    paymentMethod: resolvedPaymentMethod,
    subtotal: Number(orderRow.subtotal ?? 0),
    discount: Number(orderRow.discount ?? 0),
    discountReason: (orderRow.discount_reason as string | null) ?? null,
    serviceRate:
      orderRow.service_rate !== null && orderRow.service_rate !== undefined
        ? Number(orderRow.service_rate)
        : null,
    serviceAmount: Number(orderRow.service_amount ?? 0),
    taxRate:
      orderRow.tax_rate !== null && orderRow.tax_rate !== undefined
        ? Number(orderRow.tax_rate)
        : null,
    taxAmount: Number(orderRow.tax_amount ?? 0),
    priceIncludesTax: Boolean(orderRow.price_includes_tax),
    total,
    amountReceived: Number(paymentRow?.amount_received ?? total),
    changeAmount: Number(paymentRow?.change_amount ?? 0),
    createdAt: String(orderRow.created_at),
    paidAt: (orderRow.paid_at as string | null) ?? null,
    cancelledAt: (orderRow.cancelled_at as string | null) ?? null,
    cancelReason: (orderRow.cancel_reason as string | null) ?? null,
    refund: refundRow
      ? {
          amount: Number(refundRow.amount),
          reasonCategory:
            (refundRow.reason_category as RefundReasonCategory) ?? "other",
          reason: String(refundRow.reason ?? ""),
          createdAt: String(refundRow.created_at),
        }
      : null,
    items: ((itemsData ?? []) as Array<OrderItemRow & { kitchen_batch?: number }>).map((i) => ({
      id: i.id,
      productId: i.product_id,
      productName: i.product_name,
      unitPrice: Number(i.unit_price),
      qty: Number(i.qty),
      note: i.note ?? null,
      lineTotal: Number(i.line_total),
      kitchenBatch: Number(i.kitchen_batch ?? 1),
    })),
  };
}

/**
 * Server Action: Mencatat cetak ulang struk ke audit_logs (PRD Bagian 5.5 & 5.11).
 */
export async function recordReceiptReprintAction(rawInput: {
  orderId: string;
}): Promise<ActionResult> {
  const parsedId = z.string().uuid().safeParse(rawInput.orderId);
  if (!parsedId.success) {
    return { ok: false, message: "ID order tidak valid." };
  }

  const { staff, admin, ip, device } = await applyCashierAuditContext(
    ["owner", "cashier"],
    "Cetak ulang struk pembayaran"
  );

  let reprintOrderQuery = admin
    .from("orders")
    .select("id, outlet_id, order_no, total")
    .eq("id", parsedId.data)
    .is("deleted_at", null);

  if (staff.role !== "owner" || Boolean(staff.selectedOutletId)) {
    reprintOrderQuery = reprintOrderQuery.eq("outlet_id", staff.outletId);
  }

  const { data: orderRow } = await reprintOrderQuery.maybeSingle();

  if (!orderRow) {
    return { ok: false, message: "Order tidak ditemukan." };
  }

  await admin.from("audit_logs").insert({
    outlet_id: String(orderRow.outlet_id ?? staff.outletId),
    user_id: staff.userId,
    role: staff.role,
    device,
    ip,
    action: "receipt.reprinted",
    entity: "orders",
    entity_id: orderRow.id,
    before: null,
    after: {
      order_no: orderRow.order_no,
      total: Number(orderRow.total),
      reprinted_by: staff.fullName,
    },
    reason: `Cetak ulang struk Order #${orderRow.order_no} oleh ${staff.fullName}`,
    prev_hash: "",
    hash: "",
  });

  return {
    ok: true,
    message: `Cetak struk Order #${orderRow.order_no} dicatat di Jejak Audit.`,
  };
}

