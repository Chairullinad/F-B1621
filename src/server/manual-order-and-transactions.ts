"use server";

import { revalidatePath } from "next/cache";
import { headers } from "next/headers";
import { z } from "zod";
import { formatProductNameWithAddons, type ProductAddonGroupWithOptions } from "@/lib/addons";
import {
  buildFullOrderVoidDraft,
  type OrderVoidScope,
} from "@/lib/cashier-voids";
import { getWibPeriodBounds, parseWibDateRange } from "@/lib/datetime";
import {
  calculateCashChange,
  calculateDiscountAmount,
  calculateOrderTotals,
  formatRupiah,
  validateSplitPayment,
  type TaxAndServiceConfig,
} from "@/lib/money";
import {
  buildQrisOverrideOrderIdSet,
  formatOrderDestinationLabel,
  resolveEffectivePaymentMethod,
  type OpenBillKitchenStatus,
} from "@/lib/order-display";
import { resolveOutletReceiptFooter } from "@/lib/outlets";
import type { PrinterStationView } from "@/lib/printers";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import {
  buildMenuCategoryLookup,
  buildOutletAccountOptions,
  filterTransactionsByAccount,
  summarizeTransactionsSummary,
  type TransactionsSummary,
} from "@/lib/transactions";
import type {
  CategoryRow,
  OrderItemRow,
  OrderSource,
  OrderStatus,
  OrderType,
  PaymentMethod,
  ProductRow,
  RefundReasonCategory,
  TableRow,
  UserRole,
} from "@/lib/types/database";
import {
  insertOrderItemsWithAddonFallback,
  loadOutletAddonCatalog,
  resolveServerOrderItemsWithAddons,
  type ServerNormalizedOrderItem,
} from "@/server/addon-helpers";
import { requireStaffRole, type ActionResult } from "@/server/auth";
import type {
  CashierOrderItemView,
  OrderReceiptDetail,
} from "@/server/cashier";
import { recordOrderPaidInventoryAndAccounting } from "@/server/inventory";
import { getCachedOutletMenuCatalog } from "@/server/outlet-catalog-cache";
import { getActivePrinterStationsForOutlet } from "@/server/printers";
import {
  fetchAllPaginated,
  fetchInChunksPaginated,
  isUniqueOrderNoViolation,
} from "@/server/query-helpers";
import { broadcastOutletOrderChange } from "@/server/realtime-broadcast";

// ============================================================================
// ZOD SCHEMAS (Validasi Server sesuai AGENTS.md)
// ============================================================================

const manualOrderItemInputSchema = z.object({
  productId: z.string().uuid("ID produk tidak valid."),
  qty: z.number().int().min(1).max(100),
  note: z.string().trim().max(160).nullable().optional(),
  addonOptionIds: z
    .array(z.string().uuid("ID opsi add-on tidak valid."))
    .max(40)
    .optional(),
});

const baseManualOrderSchema = z.object({
  orderType: z.enum(["dine_in", "takeaway"]),
  customerName: z
    .string()
    .trim()
    .min(2, "Atas Nama pelanggan wajib diisi (minimal 2 karakter).")
    .max(80, "Atas Nama pelanggan maksimal 80 karakter."),
  tableId: z.string().uuid("ID meja tidak valid.").nullable().optional(),
  items: z
    .array(manualOrderItemInputSchema)
    .min(1, "Pilih minimal 1 item menu.")
    .max(40, "Maksimal 40 jenis item per order."),
  discountType: z.enum(["none", "amount", "percent"]).default("none"),
  discountValue: z.number().min(0).default(0),
  discountReason: z.string().trim().max(200).optional().default(""),
  takeawayServiceAmount: z
    .number()
    .int("Biaya pelayanan Takeaway harus bilangan bulat Rupiah.")
    .min(0, "Biaya pelayanan Takeaway tidak boleh negatif.")
    .max(10_000_000, "Biaya pelayanan Takeaway terlalu besar.")
    .optional()
    .default(0),
  idempotencyKey: z.string().trim().min(8).max(100),
});

const createManualOrderSchema = baseManualOrderSchema.extend({
  paymentMethod: z.enum(["cash", "qris", "split"]),
  amountReceived: z
    .number()
    .int("Nominal uang diterima harus bilangan bulat Rupiah.")
    .min(0),
  splitCashAmount: z.number().int().min(0).optional(),
  splitQrisAmount: z.number().int().min(0).optional(),
  isEntertain: z.boolean().optional().default(false),
  entertainReason: z.string().trim().max(240).optional().default(""),
});

const createOpenBillSchema = baseManualOrderSchema;

const appendOpenBillSchema = z.object({
  orderId: z.string().uuid("ID Open Bill tidak valid."),
  expectedVersion: z.number().int().min(1),
  items: z
    .array(manualOrderItemInputSchema)
    .min(1, "Pilih minimal 1 item tambahan.")
    .max(40, "Maksimal 40 jenis item per kiriman."),
});

// ============================================================================
// TYPES UNTUK ORDER MANUAL & RIWAYAT TRANSAKSI
// ============================================================================

export interface ActiveOpenBillTarget {
  orderId: string;
  orderNo: string;
  orderType: OrderType;
  customerName: string;
  destinationLabel: string;
  version: number;
  currentKitchenBatch: number;
  kitchenStatus: OpenBillKitchenStatus | null;
  subtotal: number;
  discount: number;
  discountReason: string | null;
  total: number;
  existingItems: CashierOrderItemView[];
}

export interface ManualOrderWorkspaceData {
  staff: {
    userId: string;
    fullName: string;
    role: UserRole;
    outletId: string;
  };
  outlet: {
    id: string;
    name: string;
    isShiftOpen: boolean;
    taxConfig: TaxAndServiceConfig;
    maxCashierDiscountPercent: number | null;
    maxCashierDiscountAmount: number | null;
    qrisEnabled: boolean;
    qrisMerchantName: string;
    qrisRawPayload: string | null;
  };
  categories: CategoryRow[];
  products: ProductRow[];
  addonsByProduct: Record<string, ProductAddonGroupWithOptions[]>;
  tables: Array<Pick<TableRow, "id" | "table_no" | "name" | "is_active">>;
  activeOpenBill: ActiveOpenBillTarget | null;
  printerStations: PrinterStationView[];
}

export interface TransactionRowView {
  id: string;
  outletId: string;
  outletName: string;
  orderNo: string;
  source: OrderSource;
  orderType: OrderType;
  tableName: string;
  status: OrderStatus;
  isEntertain: boolean;
  entertainReason: string | null;
  version: number;
  subtotal: number;
  discount: number;
  discountReason: string | null;
  serviceRate: number | null;
  serviceAmount: number;
  taxRate: number | null;
  taxAmount: number;
  priceIncludesTax: boolean;
  total: number;
  cashierId: string | null;
  cashierName: string;
  paymentMethod: PaymentMethod | null;
  splitCashAmount?: number;
  splitQrisAmount?: number;
  amountReceived: number | null;
  changeAmount: number | null;
  createdAt: string;
  paidAt: string | null;
  servedAt: string | null;
  cancelledAt: string | null;
  cancelReason: string | null;
  items: CashierOrderItemView[];
  refund: {
    id: string;
    amount: number;
    reasonCategory: RefundReasonCategory;
    reason: string;
    createdAt: string;
  } | null;
}

export type FinancialSummaryMetrics = TransactionsSummary;

export interface OrderVoidRecordView {
  id: string;
  outletId: string;
  outletName: string;
  orderId: string;
  orderNo: string;
  tableName: string;
  voidScope: OrderVoidScope;
  orderStatusAtVoid: string;
  productId: string | null;
  productName: string;
  qtyBefore: number;
  qtyAfter: number;
  qtyCancelled: number;
  unitPrice: number;
  voidAmount: number;
  reasonCategory: string;
  reason: string;
  actorUserId: string | null;
  actorName: string;
  createdAt: string;
}

export interface TransactionsDashboardData {
  staff: {
    userId: string;
    fullName: string;
    role: UserRole;
    outletId: string;
  };
  scopeLabel: string;
  selectedOutletId: string;
  isHoldingMode: boolean;
  outlets: Array<{ id: string; name: string }>;
  cashiers: Array<{ id: string; fullName: string; role: UserRole }>;
  menuCategories: string[];
  activeStartDate: string | null;
  activeEndDate: string | null;
  isCustomRange: boolean;
  summary: FinancialSummaryMetrics;
  transactions: TransactionRowView[];
  voidRecords: OrderVoidRecordView[];
  voidTableReady: boolean;
}

/**
 * Mengambil seluruh data untuk halaman Buat Order Manual (/order-manual).
 */
export async function getManualOrderWorkspaceData(
  rawOpenBillId?: string
): Promise<ManualOrderWorkspaceData> {
  const staff = await requireStaffRole(["owner", "cashier"], "order_manual");
  const admin = createSupabaseAdminClient();

  const parsedOpenBillId =
    rawOpenBillId && z.string().uuid().safeParse(rawOpenBillId).success
      ? rawOpenBillId
      : null;

  const [outletRes, menuCatalog, tablesRes, openBillRes, printerStations] =
    await Promise.all([
      admin
        .from("outlets")
        .select(
          "id, name, is_shift_open, tax_enabled, tax_percent, service_enabled, service_percent, price_includes_tax, max_cashier_discount_percent, max_cashier_discount_amount, qris_enabled, qris_merchant_name, qris_raw_payload"
        )
        .eq("id", staff.outletId)
        .single(),
      getCachedOutletMenuCatalog(staff.outletId),
      admin
        .from("tables")
        .select("id, table_no, name, is_active")
        .eq("outlet_id", staff.outletId)
        .eq("is_active", true)
        .is("deleted_at", null)
        .order("table_no", { ascending: true }),
      parsedOpenBillId
        ? admin
            .from("orders")
            .select(
              "id, order_no, order_type, table_id, customer_name, is_open_bill, open_bill_kitchen_status, current_kitchen_batch, status, version, subtotal, discount, discount_reason, total"
            )
            .eq("id", parsedOpenBillId)
            .eq("outlet_id", staff.outletId)
            .eq("status", "pending")
            .eq("is_open_bill", true)
            .is("deleted_at", null)
            .maybeSingle()
        : Promise.resolve({ data: null, error: null }),
      getActivePrinterStationsForOutlet(staff.outletId),
    ]);

  let activeOpenBill: ActiveOpenBillTarget | null = null;
  const rawBill = openBillRes.data as Record<string, unknown> | null;
  if (rawBill) {
    const billId = String(rawBill.id);
    const { data: billItems } = await admin
      .from("order_items")
      .select("id, product_id, product_name, unit_price, qty, note, line_total")
      .eq("order_id", billId)
      .order("created_at", { ascending: true });

    const matchedTable =
      rawBill.table_id && tablesRes.data
        ? tablesRes.data.find((t) => String(t.id) === String(rawBill.table_id))
        : null;
    const customerName = String(rawBill.customer_name ?? "").trim();
    const orderType = (rawBill.order_type as OrderType) ?? "dine_in";

    activeOpenBill = {
      orderId: billId,
      orderNo: String(rawBill.order_no),
      orderType,
      customerName: customerName || "Pelanggan",
      destinationLabel: formatOrderDestinationLabel({
        orderType,
        tableName: matchedTable ? String(matchedTable.name) : null,
        customerName,
      }),
      version: Number(rawBill.version ?? 1),
      currentKitchenBatch: Number(rawBill.current_kitchen_batch ?? 1),
      kitchenStatus:
        (rawBill.open_bill_kitchen_status as OpenBillKitchenStatus | null) ??
        "new",
      subtotal: Number(rawBill.subtotal ?? 0),
      discount: Number(rawBill.discount ?? 0),
      discountReason: (rawBill.discount_reason as string | null) ?? null,
      total: Number(rawBill.total ?? 0),
      existingItems: ((billItems ?? []) as OrderItemRow[]).map((row) => ({
        id: row.id,
        productId: row.product_id,
        productName: formatProductNameWithAddons({
          productName: row.product_name,
          addonsSnapshot: row.addons_snapshot,
          note: row.note,
        }),
        unitPrice: Number(row.unit_price),
        qty: Number(row.qty),
        note: row.note ?? null,
        lineTotal: Number(row.line_total),
      })),
    };
  }

  const rawOutletRes = outletRes.error
    ? await admin
        .from("outlets")
        .select(
          "id, name, tax_enabled, tax_percent, service_enabled, service_percent, price_includes_tax, max_cashier_discount_percent, max_cashier_discount_amount, qris_enabled, qris_merchant_name, qris_raw_payload"
        )
        .eq("id", staff.outletId)
        .single()
    : outletRes;

  const rawOutlet = (rawOutletRes.data ?? {}) as Record<string, unknown>;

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
      isShiftOpen:
        rawOutlet.is_shift_open === undefined ||
        rawOutlet.is_shift_open === null
          ? true
          : Boolean(rawOutlet.is_shift_open),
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
    categories: menuCatalog.categories,
    products: menuCatalog.products,
    addonsByProduct: menuCatalog.addonsByProduct,
    tables: (tablesRes.data ?? []) as Array<
      Pick<TableRow, "id" | "table_no" | "name" | "is_active">
    >,
    activeOpenBill,
    printerStations,
  };
}

interface ManualOrderOutletReceiptMeta {
  id: string;
  name: string;
  address: string | null;
  receiptFooter: string;
  wifiName: string | null;
  wifiPassword: string | null;
}

function mapOutletRowToReceiptMeta(
  rawOutlet: Record<string, unknown>,
  fallbackOutletId: string
): ManualOrderOutletReceiptMeta {
  const outletName = String(rawOutlet.name ?? "LATTESPACE");
  return {
    id: String(rawOutlet.id ?? fallbackOutletId),
    name: outletName,
    address: (rawOutlet.address as string | null) ?? null,
    receiptFooter: resolveOutletReceiptFooter(
      outletName,
      (rawOutlet.receipt_footer as string | null) ?? null
    ),
    wifiName:
      typeof rawOutlet.wifi_name === "string" &&
      rawOutlet.wifi_name.trim().length > 0
        ? rawOutlet.wifi_name.trim()
        : null,
    wifiPassword:
      typeof rawOutlet.wifi_password === "string" &&
      rawOutlet.wifi_password.trim().length > 0
        ? rawOutlet.wifi_password.trim()
        : null,
  };
}

function buildManualOrderReceiptDetail(params: {
  orderId: string;
  orderNo: string;
  outlet: ManualOrderOutletReceiptMeta;
  orderType: OrderType;
  tableName: string | null;
  customerName: string;
  status: OrderStatus;
  isOpenBill: boolean;
  currentKitchenBatch: number;
  isEntertain: boolean;
  entertainReason: string | null;
  cashierName: string;
  paymentMethod: PaymentMethod;
  totals: ReturnType<typeof calculateOrderTotals>;
  discountReason: string | null;
  amountReceived: number;
  changeAmount: number;
  createdAt: string;
  paidAt: string | null;
  items: CashierOrderItemView[];
}): OrderReceiptDetail {
  return {
    orderId: params.orderId,
    outletId: params.outlet.id,
    orderNo: params.orderNo,
    outletName: params.outlet.name,
    outletAddress: params.outlet.address,
    receiptFooter: params.outlet.receiptFooter,
    wifiName: params.outlet.wifiName,
    wifiPassword: params.outlet.wifiPassword,
    orderType: params.orderType,
    tableName: formatOrderDestinationLabel({
      orderType: params.orderType,
      tableName: params.tableName,
      customerName: params.customerName,
      fallbackNoTable: "-",
    }),
    status: params.status,
    isOpenBill: params.isOpenBill,
    currentKitchenBatch: params.currentKitchenBatch,
    isEntertain: params.isEntertain,
    entertainReason: params.entertainReason,
    cashierName: params.cashierName,
    paymentMethod: params.paymentMethod,
    subtotal: params.totals.subtotal,
    discount: params.totals.discount,
    discountReason: params.discountReason,
    serviceRate: params.totals.serviceRate,
    serviceAmount: params.totals.serviceAmount,
    taxRate: params.totals.taxRate,
    taxAmount: params.totals.taxAmount,
    priceIncludesTax: params.totals.priceIncludesTax,
    total: params.totals.total,
    amountReceived: params.amountReceived,
    changeAmount: params.changeAmount,
    createdAt: params.createdAt,
    paidAt: params.paidAt,
    cancelledAt: null,
    cancelReason: null,
    refund: null,
    items: params.items,
  };
}

interface PreparedManualOrderDraft {
  resolvedTableId: string | null;
  resolvedTableName: string | null;
  outletReceiptMeta: ManualOrderOutletReceiptMeta;
  verifiedItems: ServerNormalizedOrderItem[];
  totals: ReturnType<typeof calculateOrderTotals>;
  discountReasonClean: string | null;
}

async function prepareManualOrderDraft(params: {
  admin: ReturnType<typeof createSupabaseAdminClient>;
  outletId: string;
  staffRole: UserRole;
  orderType: OrderType;
  tableId?: string | null;
  items: z.infer<typeof manualOrderItemInputSchema>[];
  discountType: "none" | "amount" | "percent";
  discountValue: number;
  discountReason: string;
  takeawayServiceAmount?: number;
}): Promise<
  { ok: true; draft: PreparedManualOrderDraft } | { ok: false; message: string }
> {
  const {
    admin,
    outletId,
    staffRole,
    orderType,
    tableId,
    items,
    discountType,
    discountValue,
    discountReason,
    takeawayServiceAmount = 0,
  } = params;

  let resolvedTableId: string | null = null;
  let resolvedTableName: string | null = null;
  if (tableId) {
    const { data: tbl } = await admin
      .from("tables")
      .select("id, name, is_active, deleted_at")
      .eq("id", tableId)
      .eq("outlet_id", outletId)
      .maybeSingle();

    if (!tbl || !tbl.is_active || tbl.deleted_at !== null) {
      return {
        ok: false,
        message: "Meja yang dipilih tidak ditemukan atau sedang nonaktif.",
      };
    }
    resolvedTableId = String(tbl.id);
    resolvedTableName = typeof tbl.name === "string" ? tbl.name : null;
  }

  const productIds = Array.from(new Set(items.map((i) => i.productId)));
  const [{ data: dbProducts }, { data: outletRow }, addonCatalog] =
    await Promise.all([
      admin
        .from("products")
        .select("id, name, price, is_available, is_active, deleted_at")
        .eq("outlet_id", outletId)
        .in("id", productIds),
      admin
        .from("outlets")
        .select(
          "id, name, address, receipt_footer, wifi_name, wifi_password, tax_enabled, tax_percent, service_enabled, service_percent, price_includes_tax, max_cashier_discount_percent, max_cashier_discount_amount"
        )
        .eq("id", outletId)
        .single(),
      loadOutletAddonCatalog(outletId),
    ]);

  const prodMap = new Map<
    string,
    { name: string; price: number; isAvailable: boolean }
  >();
  for (const p of dbProducts ?? []) {
    if (p.is_active && p.deleted_at === null) {
      prodMap.set(String(p.id), {
        name: String(p.name),
        price: Number(p.price),
        isAvailable: Boolean(p.is_available),
      });
    }
  }

  const resolvedOrderItems = resolveServerOrderItemsWithAddons({
    items,
    productMap: prodMap,
    addonsByProduct: addonCatalog.addonsByProduct,
  });

  if (!resolvedOrderItems.ok) {
    return {
      ok: false,
      message: resolvedOrderItems.message,
    };
  }

  const verifiedItems = resolvedOrderItems.items;
  const subtotal = verifiedItems.reduce((acc, i) => acc + i.lineTotal, 0);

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

  if (computedDiscount > 0 && discountReason.trim().length < 3) {
    return {
      ok: false,
      message: "Alasan pemberian diskon wajib diisi (minimal 3 karakter).",
    };
  }

  const rawOutlet = (outletRow ?? {}) as Record<string, unknown>;
  if (staffRole === "cashier" && computedDiscount > 0) {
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
        message: `Nominal diskon (${formatRupiah(computedDiscount)}) melebihi batas maksimum Kasir (${formatRupiah(maxAmt)}).`,
      };
    }
    if (maxPct !== null && subtotal > 0) {
      const pct = (computedDiscount / subtotal) * 100;
      if (pct > maxPct + 0.001) {
        return {
          ok: false,
          message: `Persentase diskon (${pct.toFixed(1)}%) melebihi batas maksimum Kasir (${maxPct}%).`,
        };
      }
    }
  }

  const taxConfig: TaxAndServiceConfig = {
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
  };

  const customTakeawayServiceAmount =
    orderType === "takeaway" && takeawayServiceAmount > 0
      ? Math.round(takeawayServiceAmount)
      : undefined;

  const totals = calculateOrderTotals({
    items: verifiedItems.map((i) => ({
      unitPrice: i.unitPrice,
      qty: i.qty,
    })),
    discount:
      computedDiscount > 0
        ? { type: "amount", value: computedDiscount }
        : { type: "none" },
    customServiceAmount: customTakeawayServiceAmount,
    config: taxConfig,
  });

  return {
    ok: true,
    draft: {
      resolvedTableId,
      resolvedTableName,
      outletReceiptMeta: mapOutletRowToReceiptMeta(rawOutlet, outletId),
      verifiedItems,
      totals,
      discountReasonClean: totals.discount > 0 ? discountReason.trim() : null,
    },
  };
}

function formatOpenBillMigrationHint(rawMessage?: string | null): string {
  const msg = rawMessage ?? "Unknown error";
  const lower = msg.toLowerCase();
  if (
    lower.includes("is_open_bill") ||
    lower.includes("customer_name") ||
    lower.includes("open_bill_kitchen_status") ||
    lower.includes("orders_dine_in_requires_table") ||
    lower.includes("current_kitchen_batch") ||
    lower.includes("kitchen_batch")
  ) {
    return `${msg} — Pastikan migrasi supabase/migrations/20261202000018_open_bill_and_customer_name.sql sudah dijalankan pada database.`;
  }
  return msg;
}

async function createBaseManualOrderRecord(params: {
  admin: ReturnType<typeof createSupabaseAdminClient>;
  outletId: string;
  orderType: OrderType;
  customerName: string;
  resolvedTableId: string | null;
  draft: PreparedManualOrderDraft;
  idempotencyKey: string;
  isOpenBill: boolean;
}): Promise<
  | { ok: true; orderId: string; orderNo: string; createdAt: string }
  | { ok: false; message: string }
> {
  const {
    admin,
    outletId,
    orderType,
    customerName,
    resolvedTableId,
    draft,
    idempotencyKey,
    isOpenBill,
  } = params;
  const { totals, discountReasonClean, verifiedItems } = draft;

  let createdOrder: {
    id: string;
    order_no: string;
    version: number;
    created_at: string;
  } | null = null;
  let createErr: { message: string; code?: string } | null = null;

  for (let attempt = 0; attempt < 4; attempt += 1) {
    const orderNo = `KSR-${Date.now().toString(36).toUpperCase().slice(-5)}-${Math.floor(10 + Math.random() * 89)}`;

    const insertRes = await admin
      .from("orders")
      .insert({
        outlet_id: outletId,
        order_no: orderNo,
        source: "cashier",
        order_type: orderType,
        table_id: resolvedTableId,
        customer_name: customerName,
        is_open_bill: isOpenBill,
        open_bill_kitchen_status: isOpenBill ? "new" : null,
        current_kitchen_batch: 1,
        expires_at: null,
        status: "pending",
        subtotal: totals.subtotal,
        discount: totals.discount,
        discount_reason: discountReasonClean,
        service_rate: totals.serviceRate,
        service_amount: totals.serviceAmount,
        tax_rate: totals.taxRate,
        tax_amount: totals.taxAmount,
        price_includes_tax: totals.priceIncludesTax,
        total: totals.total,
        idempotency_key: idempotencyKey,
      })
      .select("id, order_no, version, created_at")
      .single();

    if (!insertRes.error && insertRes.data) {
      createdOrder = insertRes.data;
      createErr = null;
      break;
    }

    createErr = insertRes.error;
    if (!isUniqueOrderNoViolation(insertRes.error)) {
      break;
    }
  }

  if (createErr || !createdOrder) {
    return {
      ok: false,
      message: `Gagal membuat order: ${formatOpenBillMigrationHint(createErr?.message)}`,
    };
  }

  const orderId = String(createdOrder.id);
  const orderNo = String(createdOrder.order_no);
  const createdAt = String(createdOrder.created_at ?? new Date().toISOString());

  const { error: itemsErr } = await insertOrderItemsWithAddonFallback(
    orderId,
    verifiedItems,
    { kitchenBatch: 1 }
  );

  if (itemsErr) {
    return {
      ok: false,
      message: `Gagal menyimpan item order: ${formatOpenBillMigrationHint(itemsErr.message)}`,
    };
  }

  return { ok: true, orderId, orderNo, createdAt };
}

/**
 * Server Action: Membuat Order Manual oleh Kasir (Makan di Tempat a.n. Pelanggan atau Takeaway)
 * sekaligus menerima pembayarannya (Tunai / QRIS) sehingga langsung berstatus PAID
 * dan masuk ke Layar Dapur (/dapur).
 */
export async function createManualCashierOrderAction(rawInput: {
  orderType: OrderType;
  customerName: string;
  tableId?: string | null;
  items: Array<{
    productId: string;
    qty: number;
    note?: string | null;
    addonOptionIds?: string[];
  }>;
  discountType?: "none" | "amount" | "percent";
  discountValue?: number;
  discountReason?: string;
  takeawayServiceAmount?: number;
  paymentMethod: PaymentMethod;
  amountReceived: number;
  splitCashAmount?: number;
  splitQrisAmount?: number;
  idempotencyKey: string;
  isEntertain?: boolean;
  entertainReason?: string;
}): Promise<
  ActionResult & {
    orderId?: string;
    orderNo?: string;
    changeAmount?: number;
    receiptDetail?: OrderReceiptDetail;
  }
> {
  const parsed = createManualOrderSchema.safeParse(rawInput);
  if (!parsed.success) {
    return {
      ok: false,
      message:
        parsed.error.issues[0]?.message ?? "Data order manual tidak valid.",
    };
  }

  const {
    orderType,
    customerName,
    tableId,
    items,
    discountType,
    discountValue,
    discountReason,
    takeawayServiceAmount,
    paymentMethod,
    amountReceived,
    splitCashAmount,
    splitQrisAmount,
    idempotencyKey,
    isEntertain,
    entertainReason,
  } = parsed.data;

  const entertainReasonClean = entertainReason.trim();
  if (isEntertain && entertainReasonClean.length < 3) {
    return {
      ok: false,
      message:
        "Alasan / penerima Entertain wajib diisi (minimal 3 karakter).",
    };
  }

  const staff = await requireStaffRole(["owner", "cashier"], "order_manual");
  const hdrs = await headers();
  const forwardedFor = hdrs.get("x-forwarded-for");
  const ip =
    (forwardedFor ? forwardedFor.split(",")[0]?.trim() : null) ??
    hdrs.get("x-real-ip") ??
    "127.0.0.1";
  const device = hdrs.get("user-agent") ?? "cashier-manual-pos";

  const admin = createSupabaseAdminClient();
  const { data: shiftOutletRow } = await admin
    .from("outlets")
    .select("is_shift_open")
    .eq("id", staff.outletId)
    .maybeSingle();
  if (shiftOutletRow && shiftOutletRow.is_shift_open === false) {
    return {
      ok: false,
      message:
        "Shift kasir sedang ditutup. Input & simpan Kas Awal di menu Closing Shift terlebih dahulu untuk membuka pesanan.",
    };
  }
  await admin.rpc("set_audit_context", {
    p_user_id: staff.userId,
    p_role: staff.role,
    p_device: device,
    p_ip: ip,
    p_reason: `Pembuatan order manual di kasir (a.n. ${customerName})`,
  });

  // 1. Cek idempotency key agar klik ganda tidak membuat 2 order
  const { data: existingOrder } = await admin
    .from("orders")
    .select("id, order_no")
    .eq("idempotency_key", idempotencyKey)
    .maybeSingle();

  if (existingOrder) {
    return {
      ok: true,
      orderId: String(existingOrder.id),
      orderNo: String(existingOrder.order_no),
      changeAmount: 0,
      message: `Order #${existingOrder.order_no} sudah berhasil dibuat.`,
    };
  }

  // 2. Siapkan & validasi item, diskon, serta pajak
  const draftRes = await prepareManualOrderDraft({
    admin,
    outletId: staff.outletId,
    staffRole: staff.role,
    orderType,
    tableId,
    items,
    discountType,
    discountValue,
    discountReason,
    takeawayServiceAmount,
  });

  if (!draftRes.ok) {
    return { ok: false, message: draftRes.message };
  }

  const { totals } = draftRes.draft;
  let effectiveReceived = isEntertain
    ? 0
    : paymentMethod === "qris"
      ? totals.total
      : amountReceived;
  let changeAmount = 0;
  let resolvedSplit: {
    cashAmount: number;
    cashReceived: number;
    qrisAmount: number;
    changeAmount: number;
  } | null = null;
  if (!isEntertain) {
    try {
      if (paymentMethod === "split") {
        resolvedSplit = validateSplitPayment({
          total: totals.total,
          cashAmount: splitCashAmount ?? 0,
          cashReceived: amountReceived,
          qrisAmount: splitQrisAmount ?? 0,
        });
        effectiveReceived =
          resolvedSplit.cashReceived + resolvedSplit.qrisAmount;
        changeAmount = resolvedSplit.changeAmount;
      } else {
        changeAmount = calculateCashChange(totals.total, effectiveReceived);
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
  }

  // 3. Buat order & simpan items
  const createdRes = await createBaseManualOrderRecord({
    admin,
    outletId: staff.outletId,
    orderType,
    customerName,
    resolvedTableId: draftRes.draft.resolvedTableId,
    draft: draftRes.draft,
    idempotencyKey,
    isOpenBill: false,
  });

  if (!createdRes.ok) {
    return { ok: false, message: createdRes.message };
  }

  const { orderId, orderNo, createdAt } = createdRes;

  // 4. Ubah status menjadi PAID; catat Entertain (tanpa cash/QRIS) atau catat pembayaran sah
  const paidAtIso = new Date().toISOString();
  const paidUpdatePayload: Record<string, unknown> = {
    status: "paid",
    paid_at: paidAtIso,
    paid_by: staff.userId,
  };
  if (isEntertain) {
    paidUpdatePayload.is_entertain = true;
    paidUpdatePayload.entertain_reason = entertainReasonClean;
    paidUpdatePayload.entertain_by = staff.userId;
    paidUpdatePayload.entertain_at = paidAtIso;
  }

  const { error: paidErr } = await admin
    .from("orders")
    .update(paidUpdatePayload)
    .eq("id", orderId)
    .eq("status", "pending");

  if (paidErr) {
    const lower = paidErr.message.toLowerCase();
    if (lower.includes("is_entertain") || lower.includes("entertain_reason")) {
      return {
        ok: false,
        message:
          "Kolom Entertain belum tersedia di database. Jalankan migrasi 20261204000021_entertain_and_ice_hot_addons.sql di Supabase terlebih dahulu.",
      };
    }
    return {
      ok: false,
      message: `Gagal mengonfirmasi status pembayaran order manual: ${paidErr.message}`,
    };
  }

  const persistPaymentAndAudit = async (): Promise<
    { ok: true } | { ok: false; message: string }
  > => {
    if (isEntertain) {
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
          entertain_reason: entertainReasonClean,
          bill_total: totals.total,
        },
        reason: `Order manual Entertain #${orderNo} (a.n. ${customerName}): ${entertainReasonClean}`,
        prev_hash: "",
        hash: "",
      });
      return { ok: true };
    }

    const { data: insertedPay, error: payInsErr } = await admin
      .from("payments")
      .insert({
        order_id: orderId,
        method: paymentMethod,
        amount_received: effectiveReceived,
        change_amount: changeAmount,
        created_by: staff.userId,
      })
      .select("id")
      .maybeSingle();

    if (payInsErr) {
      if (
        (paymentMethod === "qris" || paymentMethod === "split") &&
        payInsErr.message.includes("payment_method")
      ) {
        await admin.from("payments").insert({
          order_id: orderId,
          method: "cash",
          amount_received: effectiveReceived,
          change_amount: changeAmount,
          created_by: staff.userId,
        });
      } else {
        return {
          ok: false,
          message: `Gagal mencatat pembayaran: ${payInsErr.message}`,
        };
      }
    }

    if (paymentMethod === "split" && resolvedSplit) {
      try {
        await admin.from("payment_splits").insert([
          {
            payment_id: insertedPay?.id ? String(insertedPay.id) : null,
            order_id: orderId,
            outlet_id: staff.outletId,
            method: "cash",
            amount: resolvedSplit.cashAmount,
            amount_received: resolvedSplit.cashReceived,
            change_amount: resolvedSplit.changeAmount,
            created_by: staff.userId,
          },
          {
            payment_id: insertedPay?.id ? String(insertedPay.id) : null,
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
        // Abaikan jika tabel payment_splits belum dimigrasi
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
        reason: `Order manual Split #${orderNo} (a.n. ${customerName}): Tunai ${formatRupiah(resolvedSplit.cashAmount)} + QRIS ${formatRupiah(resolvedSplit.qrisAmount)}`,
        prev_hash: "",
        hash: "",
      });
    }

    if (paymentMethod === "qris") {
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
        reason: `Order manual kasir #${orderNo} (a.n. ${customerName}) dibayar via QRIS (${formatRupiah(totals.total)})`,
        prev_hash: "",
        hash: "",
      });
    }
    return { ok: true };
  };

  const [payResult] = await Promise.all([
    persistPaymentAndAudit(),
    recordOrderPaidInventoryAndAccounting({
      outletId: staff.outletId,
      orderId,
      orderNo,
      orderTotal: totals.total,
      paymentMethod,
      splitCashAmount: resolvedSplit?.cashAmount,
      splitQrisAmount: resolvedSplit?.qrisAmount,
      actorUserId: staff.userId,
      isEntertain,
      entertainReason: isEntertain ? entertainReasonClean : null,
    }).catch(() => undefined),
    broadcastOutletOrderChange({
      outletId: staff.outletId,
      orderId,
      eventType: "order.paid",
      source: "cashier",
      status: "paid",
    }),
  ]);

  if (!payResult.ok) {
    return { ok: false, message: payResult.message };
  }

  revalidatePath("/kasir");
  revalidatePath("/dapur");
  revalidatePath("/closing-shift", "layout");
  revalidatePath("/dashboard/transaksi");
  revalidatePath("/dashboard/inventory");
  revalidatePath("/dashboard/keuangan");

  const receiptDetail = buildManualOrderReceiptDetail({
    orderId,
    orderNo,
    outlet: draftRes.draft.outletReceiptMeta,
    orderType,
    tableName: draftRes.draft.resolvedTableName,
    customerName,
    status: "paid",
    isOpenBill: false,
    currentKitchenBatch: 1,
    isEntertain,
    entertainReason: isEntertain ? entertainReasonClean : null,
    cashierName: staff.fullName,
    paymentMethod,
    totals,
    discountReason: draftRes.draft.discountReasonClean,
    amountReceived: isEntertain ? totals.total : effectiveReceived,
    changeAmount,
    createdAt,
    paidAt: paidAtIso,
    items: draftRes.draft.verifiedItems.map((item, idx) => ({
      id: `${orderId}-${idx + 1}`,
      productId: item.productId,
      productName: item.productName,
      unitPrice: item.unitPrice,
      qty: item.qty,
      note: item.note,
      lineTotal: item.lineTotal,
      kitchenBatch: 1,
    })),
  });

  return {
    ok: true,
    orderId,
    orderNo,
    changeAmount,
    receiptDetail,
    message: isEntertain
      ? `Order Entertain #${orderNo} (a.n. ${customerName} • Nilai Menu ${formatRupiah(totals.total)} — "${entertainReasonClean}") berhasil dicatat, stok dipotong, & masuk ke Layar Dapur!`
      : paymentMethod === "qris"
        ? `Order Manual #${orderNo} (a.n. ${customerName} • ${formatRupiah(totals.total)} via QRIS) berhasil dibuat dan langsung masuk ke Layar Dapur!`
        : `Order Manual #${orderNo} (a.n. ${customerName} • ${formatRupiah(totals.total)} Tunai, Kembalian: ${formatRupiah(changeAmount)}) berhasil dibuat dan masuk ke Layar Dapur!`,
  };
}

/**
 * Server Action: Membuat Open Bill di Kasir (status PENDING / Menunggu Pembayaran,
 * tanpa batas waktu kedaluwarsa 15 menit, memakai Atas Nama pelanggan, dan langsung
 * mengirim tiket pesanan ke Layar Dapur agar bisa dimasak sambil tamu masih di kafe).
 */
export async function createOpenBillOrderAction(rawInput: {
  orderType: OrderType;
  customerName: string;
  tableId?: string | null;
  items: Array<{
    productId: string;
    qty: number;
    note?: string | null;
    addonOptionIds?: string[];
  }>;
  discountType?: "none" | "amount" | "percent";
  discountValue?: number;
  discountReason?: string;
  takeawayServiceAmount?: number;
  idempotencyKey: string;
}): Promise<
  ActionResult & {
    orderId?: string;
    orderNo?: string;
    receiptDetail?: OrderReceiptDetail;
  }
> {
  const parsed = createOpenBillSchema.safeParse(rawInput);
  if (!parsed.success) {
    return {
      ok: false,
      message:
        parsed.error.issues[0]?.message ?? "Data Open Bill tidak valid.",
    };
  }

  const {
    orderType,
    customerName,
    tableId,
    items,
    discountType,
    discountValue,
    discountReason,
    takeawayServiceAmount,
    idempotencyKey,
  } = parsed.data;

  const staff = await requireStaffRole(["owner", "cashier"], "order_manual");
  const hdrs = await headers();
  const forwardedFor = hdrs.get("x-forwarded-for");
  const ip =
    (forwardedFor ? forwardedFor.split(",")[0]?.trim() : null) ??
    hdrs.get("x-real-ip") ??
    "127.0.0.1";
  const device = hdrs.get("user-agent") ?? "cashier-manual-pos";

  const admin = createSupabaseAdminClient();
  const { data: shiftOutletRow } = await admin
    .from("outlets")
    .select("is_shift_open")
    .eq("id", staff.outletId)
    .maybeSingle();
  if (shiftOutletRow && shiftOutletRow.is_shift_open === false) {
    return {
      ok: false,
      message:
        "Shift kasir sedang ditutup. Input & simpan Kas Awal di menu Closing Shift terlebih dahulu untuk membuka Open Bill.",
    };
  }
  await admin.rpc("set_audit_context", {
    p_user_id: staff.userId,
    p_role: staff.role,
    p_device: device,
    p_ip: ip,
    p_reason: `Pembuatan Open Bill kasir atas nama ${customerName}`,
  });

  const { data: existingOrder } = await admin
    .from("orders")
    .select("id, order_no")
    .eq("idempotency_key", idempotencyKey)
    .maybeSingle();

  if (existingOrder) {
    return {
      ok: true,
      orderId: String(existingOrder.id),
      orderNo: String(existingOrder.order_no),
      message: `Open Bill #${existingOrder.order_no} sudah berhasil dibuat.`,
    };
  }

  const draftRes = await prepareManualOrderDraft({
    admin,
    outletId: staff.outletId,
    staffRole: staff.role,
    orderType,
    tableId,
    items,
    discountType,
    discountValue,
    discountReason,
    takeawayServiceAmount,
  });

  if (!draftRes.ok) {
    return { ok: false, message: draftRes.message };
  }

  const createdRes = await createBaseManualOrderRecord({
    admin,
    outletId: staff.outletId,
    orderType,
    customerName,
    resolvedTableId: draftRes.draft.resolvedTableId,
    draft: draftRes.draft,
    idempotencyKey,
    isOpenBill: true,
  });

  if (!createdRes.ok) {
    return { ok: false, message: createdRes.message };
  }

  const { orderId, orderNo, createdAt } = createdRes;

  await Promise.all([
    admin.from("audit_logs").insert({
      outlet_id: staff.outletId,
      user_id: staff.userId,
      role: staff.role,
      device,
      ip,
      action: "order.open_bill_created",
      entity: "orders",
      entity_id: orderId,
      before: null,
      after: {
        order_no: orderNo,
        customer_name: customerName,
        is_open_bill: true,
        status: "pending",
        open_bill_kitchen_status: "new",
        total: draftRes.draft.totals.total,
        items_count: draftRes.draft.verifiedItems.length,
      },
      reason: `Open Bill #${orderNo} (a.n. ${customerName}) sebesar ${formatRupiah(draftRes.draft.totals.total)} dibuka oleh ${staff.fullName} dan langsung dikirim ke Dapur.`,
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
  revalidatePath("/dashboard/transaksi");

  const receiptDetail = buildManualOrderReceiptDetail({
    orderId,
    orderNo,
    outlet: draftRes.draft.outletReceiptMeta,
    orderType,
    tableName: draftRes.draft.resolvedTableName,
    customerName,
    status: "pending",
    isOpenBill: true,
    currentKitchenBatch: 1,
    isEntertain: false,
    entertainReason: null,
    cashierName: staff.fullName,
    paymentMethod: "cash",
    totals: draftRes.draft.totals,
    discountReason: draftRes.draft.discountReasonClean,
    amountReceived: draftRes.draft.totals.total,
    changeAmount: 0,
    createdAt,
    paidAt: null,
    items: draftRes.draft.verifiedItems.map((item, idx) => ({
      id: `${orderId}-${idx + 1}`,
      productId: item.productId,
      productName: item.productName,
      unitPrice: item.unitPrice,
      qty: item.qty,
      note: item.note,
      lineTotal: item.lineTotal,
      kitchenBatch: 1,
    })),
  });

  return {
    ok: true,
    orderId,
    orderNo,
    receiptDetail,
    message: `Open Bill #${orderNo} (a.n. ${customerName} • ${formatRupiah(draftRes.draft.totals.total)}) berhasil dibuat, masuk antrean Menunggu Pembayaran & langsung dikirim ke Layar Dapur!`,
  };
}

/**
 * Server Action: Menambahkan item baru (+ add-on) ke Open Bill yang masih terbuka (`pending`),
 * menghitung ulang total dengan snapshot harga existing + item baru, menaikkan batch dapur,
 * dan langsung memunculkan pesanan tambahan pada Layar Dapur.
 */
export async function appendItemsToOpenBillAction(rawInput: {
  orderId: string;
  expectedVersion: number;
  items: Array<{
    productId: string;
    qty: number;
    note?: string | null;
    addonOptionIds?: string[];
  }>;
}): Promise<
  ActionResult & {
    orderId?: string;
    orderNo?: string;
    newTotal?: number;
    receiptDetail?: OrderReceiptDetail;
  }
> {
  const parsed = appendOpenBillSchema.safeParse(rawInput);
  if (!parsed.success) {
    return {
      ok: false,
      message:
        parsed.error.issues[0]?.message ?? "Data tambahan Open Bill tidak valid.",
    };
  }

  const { orderId, expectedVersion, items } = parsed.data;
  const staff = await requireStaffRole(["owner", "cashier"], "order_manual");
  const hdrs = await headers();
  const forwardedFor = hdrs.get("x-forwarded-for");
  const ip =
    (forwardedFor ? forwardedFor.split(",")[0]?.trim() : null) ??
    hdrs.get("x-real-ip") ??
    "127.0.0.1";
  const device = hdrs.get("user-agent") ?? "cashier-manual-pos";

  const admin = createSupabaseAdminClient();
  const { data: orderRow, error: ordErr } = await admin
    .from("orders")
    .select("*")
    .eq("id", orderId)
    .eq("outlet_id", staff.outletId)
    .is("deleted_at", null)
    .maybeSingle();

  if (ordErr || !orderRow) {
    return { ok: false, message: "Open Bill tidak ditemukan." };
  }

  if (orderRow.status !== "pending") {
    return {
      ok: false,
      message: `Open Bill tidak dapat ditambah pesanan karena statusnya sudah ${String(orderRow.status).toUpperCase()}.`,
    };
  }

  if (!orderRow.is_open_bill) {
    return {
      ok: false,
      message: "Order ini bukan Open Bill. Gunakan tab Revisi Item pada Layar Kasir.",
    };
  }

  if (Number(orderRow.version) !== expectedVersion) {
    return {
      ok: false,
      message:
        "Open Bill ini baru saja diubah atau dibayar oleh perangkat lain. Silakan muat ulang.",
    };
  }

  const customerLabel = String(orderRow.customer_name ?? "").trim() || "Pelanggan";
  await admin.rpc("set_audit_context", {
    p_user_id: staff.userId,
    p_role: staff.role,
    p_device: device,
    p_ip: ip,
    p_reason: `Tambah pesanan ke Open Bill #${orderRow.order_no} (a.n. ${customerLabel})`,
  });

  const productIds = Array.from(new Set(items.map((i) => i.productId)));
  const [
    { data: dbProducts },
    addonCatalog,
    { data: existingItemRows },
    { data: outletRow },
    { data: tableRow },
  ] = await Promise.all([
    admin
      .from("products")
      .select("id, name, price, is_available, is_active, deleted_at")
      .eq("outlet_id", staff.outletId)
      .in("id", productIds),
    loadOutletAddonCatalog(staff.outletId),
    admin
      .from("order_items")
      .select("id, product_id, unit_price, qty, product_name, note, line_total, kitchen_batch")
      .eq("order_id", orderId)
      .order("created_at", { ascending: true }),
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
  ]);

  const prodMap = new Map<
    string,
    { name: string; price: number; isAvailable: boolean }
  >();
  for (const p of dbProducts ?? []) {
    if (p.is_active && p.deleted_at === null) {
      prodMap.set(String(p.id), {
        name: String(p.name),
        price: Number(p.price),
        isAvailable: Boolean(p.is_available),
      });
    }
  }

  const resolvedNewItems = resolveServerOrderItemsWithAddons({
    items,
    productMap: prodMap,
    addonsByProduct: addonCatalog.addonsByProduct,
  });

  if (!resolvedNewItems.ok) {
    return { ok: false, message: resolvedNewItems.message };
  }

  const nextBatch = Number(orderRow.current_kitchen_batch ?? 1) + 1;

  const existingItemsForTotals = (
    (existingItemRows ?? []) as Array<{ unit_price: number; qty: number }>
  ).map((row) => ({
    unitPrice: Number(row.unit_price),
    qty: Number(row.qty),
  }));

  const combinedItemsForTotals = [
    ...existingItemsForTotals,
    ...resolvedNewItems.items.map((i) => ({
      unitPrice: i.unitPrice,
      qty: i.qty,
    })),
  ];

  const newSubtotal = combinedItemsForTotals.reduce(
    (sum, item) => sum + item.unitPrice * item.qty,
    0
  );
  const existingDiscount = Math.min(
    Number(orderRow.discount ?? 0),
    newSubtotal
  );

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
    items: combinedItemsForTotals,
    discount:
      existingDiscount > 0
        ? { type: "amount", value: existingDiscount }
        : { type: "none" },
    customServiceAmount: existingCustomServiceAmount,
    config: orderTaxConfig,
  });

  const { data: updatedOrder, error: updErr } = await admin
    .from("orders")
    .update({
      subtotal: totals.subtotal,
      discount: totals.discount,
      discount_reason:
        totals.discount > 0 ? orderRow.discount_reason : null,
      service_amount: totals.serviceAmount,
      tax_amount: totals.taxAmount,
      total: totals.total,
      current_kitchen_batch: nextBatch,
      open_bill_kitchen_status: "new",
      cooking_started_at: null,
      ready_at: null,
      served_at: null,
    })
    .eq("id", orderId)
    .eq("outlet_id", staff.outletId)
    .eq("status", "pending")
    .eq("version", expectedVersion)
    .select("id, order_no, total")
    .maybeSingle();

  if (updErr || !updatedOrder) {
    return {
      ok: false,
      message: updErr
        ? `Gagal memperbarui Open Bill: ${formatOpenBillMigrationHint(updErr.message)}`
        : "Open Bill baru saja berubah di perangkat lain. Silakan muat ulang.",
    };
  }

  const { error: insErr } = await insertOrderItemsWithAddonFallback(
    orderId,
    resolvedNewItems.items,
    { kitchenBatch: nextBatch }
  );

  if (insErr) {
    return {
      ok: false,
      message: `Tagihan diperbarui, namun gagal menyimpan item tambahan: ${insErr.message}`,
    };
  }

  await Promise.all([
    admin.from("audit_logs").insert({
      outlet_id: staff.outletId,
      user_id: staff.userId,
      role: staff.role,
      device,
      ip,
      action: "order.open_bill_items_appended",
      entity: "orders",
      entity_id: orderId,
      before: {
        total: Number(orderRow.total ?? 0),
        kitchen_batch: Number(orderRow.current_kitchen_batch ?? 1),
      },
      after: {
        added_items: resolvedNewItems.items.map((i) => ({
          name: i.productName,
          qty: i.qty,
          line_total: i.lineTotal,
        })),
        kitchen_batch: nextBatch,
        total: totals.total,
      },
      reason: `Menambahkan ${resolvedNewItems.items.length} jenis menu (Batch #${nextBatch}) ke Open Bill #${orderRow.order_no} (a.n. ${customerLabel}). Total baru: ${formatRupiah(totals.total)}.`,
      prev_hash: "",
      hash: "",
    }),
    broadcastOutletOrderChange({
      outletId: staff.outletId,
      orderId,
      eventType: "order.open_bill_appended",
      source: "cashier",
      status: "pending",
    }),
  ]);

  revalidatePath("/kasir");
  revalidatePath("/dapur");
  revalidatePath("/antar");
  revalidatePath("/dashboard/transaksi");

  const combinedReceiptItems: CashierOrderItemView[] = [
    ...(
      (existingItemRows ?? []) as Array<{
        id: string;
        product_id: string;
        product_name: string;
        unit_price: number;
        qty: number;
        note: string | null;
        line_total: number;
        kitchen_batch?: number | null;
      }>
    ).map((row) => ({
      id: String(row.id),
      productId: String(row.product_id),
      productName: String(row.product_name),
      unitPrice: Number(row.unit_price),
      qty: Number(row.qty),
      note: row.note ?? null,
      lineTotal: Number(row.line_total),
      kitchenBatch: Number(row.kitchen_batch ?? 1),
    })),
    ...resolvedNewItems.items.map((item, idx) => ({
      id: `${orderId}-b${nextBatch}-${idx + 1}`,
      productId: item.productId,
      productName: item.productName,
      unitPrice: item.unitPrice,
      qty: item.qty,
      note: item.note,
      lineTotal: item.lineTotal,
      kitchenBatch: nextBatch,
    })),
  ];

  const receiptDetail = buildManualOrderReceiptDetail({
    orderId,
    orderNo: String(updatedOrder.order_no),
    outlet: mapOutletRowToReceiptMeta(
      (outletRow ?? {}) as Record<string, unknown>,
      staff.outletId
    ),
    orderType: (orderRow.order_type as OrderType) ?? "dine_in",
    tableName:
      tableRow && typeof tableRow.name === "string" ? tableRow.name : null,
    customerName: customerLabel,
    status: "pending",
    isOpenBill: true,
    currentKitchenBatch: nextBatch,
    isEntertain: false,
    entertainReason: null,
    cashierName: staff.fullName,
    paymentMethod: "cash",
    totals,
    discountReason:
      totals.discount > 0
        ? ((orderRow.discount_reason as string | null) ?? null)
        : null,
    amountReceived: totals.total,
    changeAmount: 0,
    createdAt: String(orderRow.created_at ?? new Date().toISOString()),
    paidAt: null,
    items: combinedReceiptItems,
  });

  return {
    ok: true,
    orderId,
    orderNo: String(updatedOrder.order_no),
    newTotal: totals.total,
    receiptDetail,
    message: `Pesanan tambahan berhasil masuk ke Open Bill #${updatedOrder.order_no} (a.n. ${customerLabel}) dan langsung dikirim ke Layar Dapur! Total tagihan sekarang: ${formatRupiah(totals.total)}.`,
  };
}

/**
 * Mengambil data Riwayat Transaksi & Ringkasan Harian (Penjualan Kotor, Refund, Penjualan Bersih)
 * untuk halaman /dashboard/transaksi dan /dashboard.
 */
async function fetchOrderRelatedChunks<TRow>(
  orderIds: readonly string[],
  fetchChunk: (
    chunkIds: string[],
    from: number,
    to: number
  ) => PromiseLike<{
    data: unknown[] | null;
    error: { message?: string | null; code?: string | null } | null;
  }>,
  onError?: (error: Error, chunkIds: string[]) => "throw" | "ignore"
): Promise<TRow[]> {
  return fetchInChunksPaginated<TRow>({
    ids: orderIds,
    chunkSize: 80,
    pageSize: 1000,
    maxPagesPerChunk: 20,
    maxConcurrency: 6,
    onError,
    fetchChunk: async (chunkIds, from, to) => {
      const res = await fetchChunk(chunkIds, from, to);
      return {
        data: (res.data as TRow[] | null) ?? null,
        error: res.error,
      };
    },
  });
}

async function fetchVoidRecordsSafe(params: {
  admin: ReturnType<typeof createSupabaseAdminClient>;
  selectedOutletId: string;
  bounds: { startIso: string; endIso: string } | null;
}): Promise<{ rows: Array<Record<string, unknown>>; tableMissing: boolean }> {
  const { admin, selectedOutletId, bounds } = params;
  const rows: Array<Record<string, unknown>> = [];
  const pageSize = 1000;

  for (let page = 0; page < 10; page += 1) {
    const from = page * pageSize;
    const to = from + pageSize - 1;
    let query = admin
      .from("order_void_records")
      .select("*")
      .order("created_at", { ascending: false })
      .range(from, to);

    if (selectedOutletId !== "ALL") {
      query = query.eq("outlet_id", selectedOutletId);
    }
    if (bounds) {
      query = query
        .gte("created_at", bounds.startIso)
        .lte("created_at", bounds.endIso);
    }

    const res = await query;
    if (res.error) {
      const msg = res.error.message.toLowerCase();
      const tableMissing =
        msg.includes("order_void_records") ||
        msg.includes("schema cache") ||
        msg.includes("relation");
      if (!tableMissing) {
        console.error(
          "[transactions] Gagal membaca order_void_records, menggunakan fallback transaksi:",
          res.error.message
        );
      }
      return { rows: [], tableMissing: true };
    }

    const batch = (res.data ?? []) as Array<Record<string, unknown>>;
    rows.push(...batch);
    if (batch.length < pageSize) {
      break;
    }
  }

  return { rows, tableMissing: false };
}

function mapVoidRowsToRecordViews(
  rows: ReadonlyArray<Record<string, unknown>>,
  outletNameMap: ReadonlyMap<string, string>
): OrderVoidRecordView[] {
  return rows.map((row) => {
    const rowOutletId = String(row.outlet_id ?? "");
    const rawScope = String(row.void_scope ?? "full_order");
    return {
      id: String(row.id),
      outletId: rowOutletId,
      outletName: outletNameMap.get(rowOutletId) ?? "Outlet",
      orderId: String(row.order_id),
      orderNo: String(row.order_no ?? "-"),
      tableName: String(row.table_name ?? "-"),
      voidScope: rawScope === "partial_item" ? "partial_item" : "full_order",
      orderStatusAtVoid: String(row.order_status_at_void ?? "cancelled"),
      productId: row.product_id ? String(row.product_id) : null,
      productName: String(row.product_name ?? "-"),
      qtyBefore: Number(row.qty_before ?? 0),
      qtyAfter: Number(row.qty_after ?? 0),
      qtyCancelled: Number(row.qty_cancelled ?? 0),
      unitPrice: Number(row.unit_price ?? 0),
      voidAmount: Number(row.void_amount ?? 0),
      reasonCategory: String(row.reason_category ?? "other"),
      reason: String(row.reason ?? "-"),
      actorUserId: row.actor_user_id ? String(row.actor_user_id) : null,
      actorName: String(row.actor_name ?? "-"),
      createdAt: String(row.created_at),
    };
  });
}

export async function getTransactionsDashboardData(rawFilters?: {
  period?: "month" | "today" | "7d" | "30d" | "all";
  startDate?: string;
  endDate?: string;
  status?: string;
  cashierId?: string;
  outletId?: string;
}): Promise<TransactionsDashboardData> {
  const staff = await requireStaffRole(["owner", "cashier"], "transaksi");
  const admin = createSupabaseAdminClient();

  let outlets: Array<{ id: string; name: string }> = [];
  const outletNameMap = new Map<string, string>();
  if (staff.role === "owner") {
    const outletsRes = await admin
      .from("outlets")
      .select("id, name")
      .is("deleted_at", null)
      .order("created_at", { ascending: true });
    outlets = (outletsRes.data ?? []).map((o) => ({
      id: String(o.id),
      name: String(o.name),
    }));
    for (const o of outlets) {
      outletNameMap.set(o.id, o.name);
    }
  } else {
    const outletRes = await admin
      .from("outlets")
      .select("id, name")
      .eq("id", staff.outletId)
      .is("deleted_at", null)
      .maybeSingle();
    if (outletRes.data) {
      outletNameMap.set(String(outletRes.data.id), String(outletRes.data.name));
    }
  }

  const isHoldingMode = staff.role === "owner" && !staff.selectedOutletId;
  const requestedOutlet = rawFilters?.outletId?.trim();
  const isValidOutletParam = Boolean(
    staff.role === "owner" &&
    requestedOutlet &&
    outlets.some((o) => o.id === requestedOutlet)
  );

  const selectedOutletId =
    staff.role === "owner"
      ? requestedOutlet === "ALL"
        ? "ALL"
        : isValidOutletParam
          ? (requestedOutlet as string)
          : (staff.selectedOutletId ?? "ALL")
      : staff.outletId;

  const scopeLabel =
    selectedOutletId === "ALL"
      ? "Semua Outlet (Konsolidasi)"
      : outletNameMap.get(selectedOutletId) ?? "Outlet Aktif";

  const customRange = parseWibDateRange(rawFilters?.startDate, rawFilters?.endDate);
  const period = rawFilters?.period ?? "today";
  const periodBounds = getWibPeriodBounds(period);
  const bounds = customRange
    ? {
      startIso: customRange.startIso,
      endIso: customRange.endIso,
      label: customRange.label,
    }
    : periodBounds.startIso && periodBounds.endIso
      ? {
        startIso: periodBounds.startIso,
        endIso: periodBounds.endIso,
        label: periodBounds.label,
      }
      : null;

  const profilesQuery = admin
    .from("profiles")
    .select("id, full_name, role, outlet_id, is_active, deleted_at");

  let tablesQuery = admin.from("tables").select("id, name");
  let categoriesQuery = admin
    .from("categories")
    .select("id, name, sort_order, is_active, deleted_at")
    .order("sort_order", { ascending: true });
  let productsQuery = admin.from("products").select("id, category_id");
  if (selectedOutletId !== "ALL") {
    tablesQuery = tablesQuery.eq("outlet_id", selectedOutletId);
    categoriesQuery = categoriesQuery.eq("outlet_id", selectedOutletId);
    productsQuery = productsQuery.eq("outlet_id", selectedOutletId);
  }

  const [rawOrders, profilesRes, tablesRes, categoriesRes, productsRes, voidResult] =
    await Promise.all([
      fetchAllPaginated<Record<string, unknown>>(
        async (from, to) => {
          let query = admin
            .from("orders")
            .select(
              "id, outlet_id, order_no, source, order_type, table_id, customer_name, status, is_entertain, entertain_reason, version, subtotal, discount, discount_reason, service_rate, service_amount, tax_rate, tax_amount, price_includes_tax, total, paid_by, cancelled_by, created_at, paid_at, served_at, cancelled_at, cancel_reason"
            )
            .is("deleted_at", null)
            .order("created_at", { ascending: false })
            .range(from, to);

          if (selectedOutletId !== "ALL") {
            query = query.eq("outlet_id", selectedOutletId);
          }

          if (bounds) {
            query = query
              .gte("created_at", bounds.startIso)
              .lte("created_at", bounds.endIso);
          }

          const res = await query;
          return {
            data: (res.data as Record<string, unknown>[] | null) ?? null,
            error: res.error,
          };
        },
        1000,
        20
      ),
      profilesQuery,
      tablesQuery,
      categoriesQuery,
      productsQuery,
      fetchVoidRecordsSafe({
        admin,
        selectedOutletId,
        bounds,
      }),
    ]);

  const { categoryNameByProductId, orderedCategoryNames } =
    buildMenuCategoryLookup({
      categories: (categoriesRes.data ?? []) as Array<{
        id: string;
        name: string;
        sort_order?: number | null;
        is_active?: boolean | null;
        deleted_at?: string | null;
      }>,
      products: (productsRes.data ?? []) as Array<{
        id: string;
        category_id?: string | null;
      }>,
    });

  const profileMap = new Map<string, { fullName: string; role: UserRole }>();
  const profileCandidates: Array<{
    id: string;
    fullName: string;
    role: UserRole;
    outletId: string | null;
    isActive: boolean;
    deletedAt: string | null;
  }> = [];

  for (const p of (profilesRes.data ?? []) as Array<Record<string, unknown>>) {
    const role = p.role as UserRole;
    const candidate = {
      id: String(p.id),
      fullName: String(p.full_name),
      role,
      outletId: p.outlet_id ? String(p.outlet_id) : null,
      isActive: p.is_active !== false,
      deletedAt: (p.deleted_at as string | null) ?? null,
    };
    profileMap.set(candidate.id, {
      fullName: candidate.fullName,
      role: candidate.role,
    });
    profileCandidates.push(candidate);
  }

  const tableMap = new Map<string, string>();
  for (const t of tablesRes.data ?? []) {
    tableMap.set(String(t.id), String(t.name));
  }

  const orderIds = rawOrders.map((o) => String(o.id));
  const settledOrderIds = rawOrders
    .filter((o) => {
      const st = String(o.status);
      return st !== "pending" && st !== "expired";
    })
    .map((o) => String(o.id));
  const paidOrderIds = rawOrders
    .filter((o) => {
      const st = String(o.status);
      return st === "paid" || st === "ready" || st === "served";
    })
    .map((o) => String(o.id));

  const [itemRows, paymentRows, splitRows, refundRows, qrisAuditRows] =
    await Promise.all([
      fetchOrderRelatedChunks<OrderItemRow>(orderIds, (chunk, from, to) =>
        admin
          .from("order_items")
          .select("id, order_id, product_id, product_name, addons_snapshot, note, unit_price, qty, line_total")
          .in("order_id", chunk)
          .order("created_at", { ascending: true })
          .range(from, to)
      ),
      fetchOrderRelatedChunks<Record<string, unknown>>(
        settledOrderIds,
        (chunk, from, to) =>
          admin
            .from("payments")
            .select("order_id, method, amount_received, change_amount")
            .in("order_id", chunk)
            .range(from, to)
      ),
      fetchOrderRelatedChunks<Record<string, unknown>>(
        settledOrderIds,
        (chunk, from, to) =>
          admin
            .from("payment_splits")
            .select("order_id, method, amount")
            .in("order_id", chunk)
            .range(from, to),
        () => "ignore"
      ),
      fetchOrderRelatedChunks<Record<string, unknown>>(
        settledOrderIds,
        (chunk, from, to) =>
          admin
            .from("refunds")
            .select("id, order_id, amount, reason_category, reason, created_at")
            .in("order_id", chunk)
            .range(from, to)
      ),
      fetchOrderRelatedChunks<{ entity_id: string; action: string }>(
        paidOrderIds,
        (chunk, from, to) =>
          admin
            .from("audit_logs")
            .select("entity_id, action")
            .eq("entity", "orders")
            .in("entity_id", chunk)
            .in("action", ["payment.qris_verified", "order.reopened_to_open_bill"])
            .order("id", { ascending: false })
            .range(from, to),
        (err) => {
          console.warn(
            "[transactions] Gagal membaca audit_logs QRIS (fallback ke payments.method):",
            err.message
          );
          return "ignore";
        }
      ),
    ]);

  const qrisOrderIds = buildQrisOverrideOrderIdSet(qrisAuditRows);

  const itemsByOrder = new Map<string, CashierOrderItemView[]>();
  for (const row of itemRows) {
    const list = itemsByOrder.get(row.order_id) ?? [];
    list.push({
      id: row.id,
      productId: row.product_id,
      productName: formatProductNameWithAddons({
        productName: row.product_name,
        addonsSnapshot: row.addons_snapshot,
        note: row.note,
      }),
      categoryName: categoryNameByProductId.get(row.product_id) ?? null,
      unitPrice: Number(row.unit_price),
      qty: Number(row.qty),
      note: row.note ?? null,
      lineTotal: Number(row.line_total),
    });
    itemsByOrder.set(row.order_id, list);
  }

  const paymentByOrder = new Map<
    string,
    {
      method: PaymentMethod;
      amountReceived: number;
      changeAmount: number;
    }
  >();
  for (const p of paymentRows) {
    const ordId = String(p.order_id);
    const rawMethod = (p.method as PaymentMethod) ?? "cash";
    paymentByOrder.set(ordId, {
      method: resolveEffectivePaymentMethod({
        dbMethod: rawMethod,
        hasQrisVerifiedOverride: qrisOrderIds.has(ordId),
      }),
      amountReceived: Number(p.amount_received),
      changeAmount: Number(p.change_amount),
    });
  }

  const splitByOrder = new Map<
    string,
    { cashAmount: number; qrisAmount: number }
  >();
  for (const sr of splitRows) {
    const ordId = String(sr.order_id ?? "");
    if (!ordId) continue;
    const prev = splitByOrder.get(ordId) ?? { cashAmount: 0, qrisAmount: 0 };
    if (String(sr.method) === "cash") {
      prev.cashAmount += Number(sr.amount ?? 0);
    } else if (String(sr.method) === "qris") {
      prev.qrisAmount += Number(sr.amount ?? 0);
    }
    splitByOrder.set(ordId, prev);
  }

  const refundByOrder = new Map<
    string,
    TransactionRowView["refund"]
  >();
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

  const allTransactions: TransactionRowView[] = rawOrders.map((raw) => {
    const id = String(raw.id);
    const tableId = (raw.table_id as string | null) ?? null;
    const paidBy = (raw.paid_by as string | null) ?? null;
    const cancelledBy = (raw.cancelled_by as string | null) ?? null;
    const actorId = paidBy ?? cancelledBy;
    const pay = paymentByOrder.get(id) ?? null;
    const splitInfo = splitByOrder.get(id);
    const ref = refundByOrder.get(id) ?? null;

    const rowOutletId = String(raw.outlet_id ?? "");
    return {
      id,
      outletId: rowOutletId,
      outletName: outletNameMap.get(rowOutletId) ?? "Outlet",
      orderNo: String(raw.order_no),
      source: (raw.source as OrderSource) ?? "customer_qr",
      orderType: (raw.order_type as OrderType) ?? "dine_in",
      tableName: formatOrderDestinationLabel({
        orderType: (raw.order_type as OrderType) ?? "dine_in",
        tableName: tableId ? tableMap.get(tableId) : null,
        customerName: (raw.customer_name as string | null) ?? null,
        fallbackNoTable: "-",
      }),
      status: raw.status as OrderStatus,
      isEntertain: Boolean(raw.is_entertain),
      entertainReason:
        typeof raw.entertain_reason === "string" &&
        raw.entertain_reason.trim().length > 0
          ? raw.entertain_reason.trim()
          : null,
      version: Number(raw.version ?? 1),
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
      cashierId: actorId,
      cashierName: actorId
        ? profileMap.get(actorId)?.fullName ?? "Staf Kasir"
        : "-",
      paymentMethod: pay?.method ?? null,
      splitCashAmount: splitInfo?.cashAmount,
      splitQrisAmount: splitInfo?.qrisAmount,
      amountReceived: pay?.amountReceived ?? null,
      changeAmount: pay?.changeAmount ?? null,
      createdAt: String(raw.created_at),
      paidAt: (raw.paid_at as string | null) ?? null,
      servedAt: (raw.served_at as string | null) ?? null,
      cancelledAt: (raw.cancelled_at as string | null) ?? null,
      cancelReason: (raw.cancel_reason as string | null) ?? null,
      items: itemsByOrder.get(id) ?? [],
      refund: ref,
    };
  });

  const periodLabel = bounds?.label ?? "Semua Periode";
  const summary = summarizeTransactionsSummary(allTransactions, periodLabel);

  const statusScopedTransactions =
    rawFilters?.status && rawFilters.status !== "all"
      ? allTransactions.filter((tx) => tx.status === rawFilters.status)
      : allTransactions;
  const filteredTransactions = filterTransactionsByAccount(
    statusScopedTransactions,
    rawFilters?.cashierId
  );

  const voidTableReady = !voidResult.tableMissing;
  const voidRecords: OrderVoidRecordView[] = voidTableReady
    ? mapVoidRowsToRecordViews(voidResult.rows, outletNameMap)
    : allTransactions
      .filter((tx) => tx.status === "cancelled")
      .map((tx) => {
        const draft = buildFullOrderVoidDraft({
          items: tx.items.map((item) => ({
            productId: item.productId,
            productName: item.productName,
            unitPrice: item.unitPrice,
            qty: item.qty,
            lineTotal: item.lineTotal,
          })),
          orderTotal: tx.refund?.amount ?? tx.total,
        });
        return {
          id: `fallback-${tx.id}`,
          outletId: tx.outletId,
          outletName: tx.outletName,
          orderId: tx.id,
          orderNo: tx.orderNo,
          tableName: tx.tableName,
          voidScope: "full_order",
          orderStatusAtVoid: tx.refund ? "paid" : "pending",
          productId: draft.productId,
          productName: draft.productName,
          qtyBefore: draft.qtyBefore,
          qtyAfter: 0,
          qtyCancelled: draft.qtyCancelled,
          unitPrice: draft.unitPrice,
          voidAmount: draft.voidAmount,
          reasonCategory: tx.refund?.reasonCategory ?? "other",
          reason: tx.refund?.reason ?? tx.cancelReason ?? "Order dibatalkan",
          actorUserId: tx.cashierId,
          actorName: tx.cashierName,
          createdAt: tx.cancelledAt ?? tx.createdAt,
        };
      });

  const transactionActorIds = new Set<string>();
  for (const tx of allTransactions) {
    if (tx.cashierId) transactionActorIds.add(tx.cashierId);
  }
  for (const rec of voidRecords) {
    if (rec.actorUserId) transactionActorIds.add(rec.actorUserId);
  }

  const cashiers = buildOutletAccountOptions<UserRole>({
    profiles: profileCandidates,
    selectedOutletId,
    transactionActorIds,
  });

  return {
    staff: {
      userId: staff.userId,
      fullName: staff.fullName,
      role: staff.role,
      outletId: staff.outletId,
    },
    scopeLabel,
    selectedOutletId,
    isHoldingMode,
    outlets,
    cashiers,
    menuCategories: orderedCategoryNames,
    activeStartDate:
      customRange?.startDateWib ?? periodBounds.startDateWib ?? null,
    activeEndDate: customRange?.endDateWib ?? periodBounds.endDateWib ?? null,
    isCustomRange: Boolean(customRange),
    summary,
    transactions: filteredTransactions,
    voidRecords,
    voidTableReady,
  };
}

export interface ClosingShiftVoidRecordsData {
  staff: {
    userId: string;
    fullName: string;
    role: UserRole;
    outletId: string;
  };
  outletName: string;
  periodLabel: string;
  activeStartDate: string | null;
  activeEndDate: string | null;
  isCustomRange: boolean;
  cashiers: Array<{ id: string; fullName: string; role: UserRole }>;
  voidRecords: OrderVoidRecordView[];
  orderCashierEntries: Array<[string, string | null]>;
  voidTableReady: boolean;
}

/**
 * Loader cepat khusus submenu Closing Shift -> Pembatalan & Void Item (/closing-shift/pembatalan).
 * Memakai hak akses `kasir` agar dapat dibuka oleh Owner maupun semua staf Kasir outlet.
 */
export async function getClosingShiftVoidRecordsData(rawFilters?: {
  period?: "month" | "today" | "7d" | "30d" | "all";
  startDate?: string;
  endDate?: string;
}): Promise<ClosingShiftVoidRecordsData> {
  const staff = await requireStaffRole(["owner", "cashier"], "kasir");
  const admin = createSupabaseAdminClient();

  const customRange = parseWibDateRange(
    rawFilters?.startDate,
    rawFilters?.endDate
  );
  const period = rawFilters?.period ?? "today";
  const periodBounds = getWibPeriodBounds(period);
  const bounds = customRange
    ? {
        startIso: customRange.startIso,
        endIso: customRange.endIso,
        label: customRange.label,
      }
    : periodBounds.startIso && periodBounds.endIso
      ? {
          startIso: periodBounds.startIso,
          endIso: periodBounds.endIso,
          label: periodBounds.label,
        }
      : null;

  const [outletRes, profilesRes, voidResult] = await Promise.all([
    admin
      .from("outlets")
      .select("id, name")
      .eq("id", staff.outletId)
      .is("deleted_at", null)
      .maybeSingle(),
    admin
      .from("profiles")
      .select("id, full_name, role, outlet_id, is_active, deleted_at")
      .eq("outlet_id", staff.outletId),
    fetchVoidRecordsSafe({
      admin,
      selectedOutletId: staff.outletId,
      bounds,
    }),
  ]);

  const outletName = String(outletRes.data?.name ?? "Outlet Aktif");
  const outletNameMap = new Map<string, string>([[staff.outletId, outletName]]);

  const profileMap = new Map<string, string>();
  const profileCandidates: Array<{
    id: string;
    fullName: string;
    role: UserRole;
    outletId: string | null;
    isActive: boolean;
    deletedAt: string | null;
  }> = [];

  for (const p of (profilesRes.data ?? []) as Array<Record<string, unknown>>) {
    const uid = String(p.id);
    const fullName = String(p.full_name);
    profileMap.set(uid, fullName);
    profileCandidates.push({
      id: uid,
      fullName,
      role: p.role as UserRole,
      outletId: p.outlet_id ? String(p.outlet_id) : null,
      isActive: p.is_active !== false,
      deletedAt: (p.deleted_at as string | null) ?? null,
    });
  }

  const voidTableReady = !voidResult.tableMissing;
  let voidRecords: OrderVoidRecordView[] = [];
  const orderCashierEntries: Array<[string, string | null]> = [];

  if (voidTableReady) {
    voidRecords = mapVoidRowsToRecordViews(voidResult.rows, outletNameMap);
    const distinctOrderIds = Array.from(
      new Set(voidRecords.map((r) => r.orderId))
    );
    const orderActorRows = await fetchOrderRelatedChunks<{
      id: string;
      paid_by: string | null;
      cancelled_by: string | null;
    }>(distinctOrderIds, (chunk, from, to) =>
      admin
        .from("orders")
        .select("id, paid_by, cancelled_by")
        .eq("outlet_id", staff.outletId)
        .in("id", chunk)
        .range(from, to)
    );
    for (const row of orderActorRows) {
      orderCashierEntries.push([
        String(row.id),
        row.paid_by ?? row.cancelled_by ?? null,
      ]);
    }
  } else {
    let cancelQuery = admin
      .from("orders")
      .select(
        "id, order_no, order_type, table_id, customer_name, total, paid_by, cancelled_by, cancelled_at, cancel_reason, created_at"
      )
      .eq("outlet_id", staff.outletId)
      .eq("status", "cancelled")
      .is("deleted_at", null)
      .order("created_at", { ascending: false })
      .limit(500);

    if (bounds) {
      cancelQuery = cancelQuery
        .gte("created_at", bounds.startIso)
        .lte("created_at", bounds.endIso);
    }

    const { data: cancelledOrders } = await cancelQuery;
    const cancelRows = (cancelledOrders ?? []) as Array<Record<string, unknown>>;
    const cancelOrderIds = cancelRows.map((o) => String(o.id));
    const [tablesRes, itemRows, refundRows] = await Promise.all([
      admin.from("tables").select("id, name").eq("outlet_id", staff.outletId),
      fetchOrderRelatedChunks<OrderItemRow>(cancelOrderIds, (chunk, from, to) =>
        admin
          .from("order_items")
          .select("*")
          .in("order_id", chunk)
          .range(from, to)
      ),
      fetchOrderRelatedChunks<Record<string, unknown>>(
        cancelOrderIds,
        (chunk, from, to) =>
          admin.from("refunds").select("*").in("order_id", chunk).range(from, to)
      ),
    ]);

    const tableMap = new Map<string, string>(
      (tablesRes.data ?? []).map((t) => [String(t.id), String(t.name)])
    );
    const itemsByOrder = new Map<string, OrderItemRow[]>();
    for (const row of itemRows) {
      const list = itemsByOrder.get(row.order_id) ?? [];
      list.push(row);
      itemsByOrder.set(row.order_id, list);
    }
    const refundByOrder = new Map<string, Record<string, unknown>>();
    for (const r of refundRows) {
      refundByOrder.set(String(r.order_id), r);
    }

    voidRecords = cancelRows.map((raw) => {
      const oid = String(raw.id);
      const actorId =
        (raw.paid_by as string | null) ??
        (raw.cancelled_by as string | null) ??
        null;
      orderCashierEntries.push([oid, actorId]);
      const items = itemsByOrder.get(oid) ?? [];
      const ref = refundByOrder.get(oid);
      const draft = buildFullOrderVoidDraft({
        items: items.map((i) => ({
          productId: i.product_id,
          productName: i.product_name,
          unitPrice: Number(i.unit_price),
          qty: Number(i.qty),
          lineTotal: Number(i.line_total),
        })),
        orderTotal: ref ? Number(ref.amount ?? 0) : Number(raw.total ?? 0),
      });
      return {
        id: `fallback-${oid}`,
        outletId: staff.outletId,
        outletName,
        orderId: oid,
        orderNo: String(raw.order_no ?? "-"),
        tableName: formatOrderDestinationLabel({
          orderType: (raw.order_type as OrderType) ?? "dine_in",
          tableName: raw.table_id ? tableMap.get(String(raw.table_id)) : null,
          customerName: (raw.customer_name as string | null) ?? null,
          fallbackNoTable: "-",
        }),
        voidScope: "full_order",
        orderStatusAtVoid: ref ? "paid" : "pending",
        productId: draft.productId,
        productName: draft.productName,
        qtyBefore: draft.qtyBefore,
        qtyAfter: 0,
        qtyCancelled: draft.qtyCancelled,
        unitPrice: draft.unitPrice,
        voidAmount: draft.voidAmount,
        reasonCategory: String(ref?.reason_category ?? "other"),
        reason: String(
          ref?.reason ?? raw.cancel_reason ?? "Order dibatalkan"
        ),
        actorUserId: actorId,
        actorName: actorId ? profileMap.get(actorId) ?? "Staf Kasir" : "-",
        createdAt: String(raw.cancelled_at ?? raw.created_at),
      };
    });
  }

  const transactionActorIds = new Set<string>();
  for (const rec of voidRecords) {
    if (rec.actorUserId) transactionActorIds.add(rec.actorUserId);
  }
  const cashiers = buildOutletAccountOptions<UserRole>({
    profiles: profileCandidates,
    selectedOutletId: staff.outletId,
    transactionActorIds,
  });

  return {
    staff: {
      userId: staff.userId,
      fullName: staff.fullName,
      role: staff.role,
      outletId: staff.outletId,
    },
    outletName,
    periodLabel: bounds?.label ?? "Semua Periode",
    activeStartDate:
      customRange?.startDateWib ?? periodBounds.startDateWib ?? null,
    activeEndDate: customRange?.endDateWib ?? periodBounds.endDateWib ?? null,
    isCustomRange: Boolean(customRange),
    cashiers,
    voidRecords,
    orderCashierEntries,
    voidTableReady,
  };
}

