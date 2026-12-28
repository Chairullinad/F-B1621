"use server";

import crypto from "node:crypto";
import { revalidatePath } from "next/cache";
import { headers } from "next/headers";
import { z } from "zod";
import { formatProductNameWithAddons } from "@/lib/addons";
import {
  LEGACY_TRANSFER_AUDIT_ACTION,
  LEGACY_TRANSFER_TO_CASH_CUTOFF_ISO,
  buildLegacyTransferToCashUpdates,
  formatBookkeepingDescription,
  isEditableManualJournal,
  mapBookkeepingEntryToAccounting,
  parseBookkeepingDescription,
  type BookkeepingDirection,
  type BookkeepingEntryView,
  type BookkeepingMethod,
  type LegacyBookkeepingJournalCandidate,
} from "@/lib/bookkeeping";
import { parseWibDateRange, toWibDateString } from "@/lib/datetime";
import { roundStockQty } from "@/lib/central-warehouse";
import { reconcileStorageStockWithPhysicalTotal } from "@/lib/inventory-sync";
import { formatRupiah, roundRupiah } from "@/lib/money";
import {
  buildQrisOverrideOrderIdSet,
  formatOrderDestinationLabel,
  resolveEffectivePaymentMethod,
} from "@/lib/order-display";
import type { PrinterStationView } from "@/lib/printers";
import {
  DEFAULT_SHIFT_CLOSING_NOTES,
  SHIFT_EXPENSE_CATEGORIES,
  buildDefaultShiftDraft,
  buildDefaultShiftExpenseCategoryOptions,
  buildShiftClosingJournalRows,
  calculateShiftCashSummary,
  computeMissingHistoricalShiftJournals,
  formatTransferBookkeepingDescription,
  getDefaultMonthToDateRangeWIB,
  getDefaultTodayRangeWIB,
  mapShiftExpenseCategoryToAccounting,
  normalizeShiftDraftRow,
  parseTransferBookkeepingDescription,
  reconcileClosedShiftReportsWithBookkeeping,
  reconcileClosedShiftReportsWithOrders,
  summarizeShiftBookkeepingEntries,
  summarizeShiftOrderFinancials,
  toWibDateKeyFromIso,
  type ClosedShiftAdjustmentSource,
  type HistoricalShiftJournalSource,
  type ShiftCashAdjustmentItem,
  type ShiftClosingDraftData,
  type ShiftExpenseCategory,
  type ShiftExpenseCategoryOption,
  type ShiftOrderFinancialRow,
  type TransferBookkeepingEntryView,
} from "@/lib/shift-closing";
import {
  summarizeMenuSalesByWibDay,
  type DailyMenuSalesSummary,
  type MenuSalesDailyOrderInput,
} from "@/lib/report-daily";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import {
  buildMenuCategoryLookup,
  summarizeMenuSalesFromOrders,
  type MenuSalesBreakdownSummary,
} from "@/lib/transactions";
import type {
  AccountingJournalSourceType,
  IngredientStorageStock,
  OrderSource,
  OrderStatus,
  PaymentMethod,
  UserRole,
} from "@/lib/types/database";
import { requireStaffRole, type ActionResult } from "@/server/auth";
import { revalidateOutletCatalogCache } from "@/server/outlet-catalog-cache";
import { getActivePrinterStationsForOutlet } from "@/server/printers";
import { fetchAllPaginated, fetchInChunksPaginated } from "@/server/query-helpers";

// ============================================================================
// TYPES UNTUK LAPORAN & STRUK TUTUPAN SHIFT KASIR
// ============================================================================

export type ShiftExpenseItem = ShiftCashAdjustmentItem;
export type ShiftCashIncomeItem = ShiftCashAdjustmentItem;

export interface ShiftOrderSummaryItem {
  id: string;
  orderNo: string;
  createdAt: string;
  paidAt: string | null;
  tableName: string;
  source: OrderSource;
  paymentMethod: PaymentMethod;
  subtotal: number;
  discount: number;
  serviceAmount: number;
  taxAmount: number;
  total: number;
  itemsSummary: string;
}

export interface ShiftSoldProductSummary {
  productName: string;
  categoryName?: string | null;
  totalQty: number;
  totalAmount: number;
  avgUnitPrice?: number;
}

export interface ShiftCancelledOrderItem {
  id: string;
  orderNo: string;
  createdAt: string;
  cancelledAt: string | null;
  tableName: string;
  source: OrderSource;
  status: "cancelled" | "expired";
  total: number;
  cancelReason: string;
  refundAmount: number;
}

export interface ShiftTransactionMetrics {
  shiftStartIso: string;
  shiftEndIso: string;
  grossSales: number;
  totalDiscount: number;
  totalService: number;
  totalTax: number;
  netSales: number;
  cashRevenue: number;
  qrisRevenue: number;
  cashOrderCount: number;
  qrisOrderCount: number;
  cashRefundTotal: number;
  entertainCount?: number;
  entertainTotal?: number;
  selfOrderCount: number;
  selfOrderTotal: number;
  selfOrderQrisTotal: number;
  selfOrderCashTotal: number;
  manualOrderCount: number;
  manualOrderTotal: number;
  manualOrderQrisTotal: number;
  manualOrderCashTotal: number;
  paidOrders: ShiftOrderSummaryItem[];
  soldItemsSummary: ShiftSoldProductSummary[];
  menuSalesSummary?: MenuSalesBreakdownSummary;
  menuSalesDailySummary?: DailyMenuSalesSummary;
  menuCategories?: string[];
  menuOrderInputs?: MenuSalesDailyOrderInput[];
  cancelledOrders: ShiftCancelledOrderItem[];
}

export interface SavedShiftClosingReport {
  reportId: string;
  reportNo: string;
  outletId: string;
  outletName: string;
  outletAddress: string | null;
  shiftInCashierName: string;
  shiftOutCashierName: string;
  shiftStartIso: string;
  shiftEndIso: string;
  closedAtIso: string;
  closedByUserId: string;
  openingCash: number;
  cashRevenue: number;
  qrisRevenue: number;
  cashRefundTotal: number;
  totalIncomes?: number;
  totalExpenses: number;
  totalBookkeepingCashIn?: number;
  totalBookkeepingCashOut?: number;
  totalTransferIncomes?: number;
  totalTransferExpenses?: number;
  expectedClosingCash: number;
  actualClosingCash: number;
  cashDifference: number;
  closingNotes: string;
  incomes?: ShiftCashIncomeItem[];
  expenses: ShiftExpenseItem[];
  bookkeepingCashInEntries?: BookkeepingEntryView[];
  bookkeepingCashOutEntries?: BookkeepingEntryView[];
  transferIncomeEntries?: BookkeepingEntryView[];
  transferBookkeepingEntries?: TransferBookkeepingEntryView[];
  metrics: ShiftTransactionMetrics;
}

export interface ShiftOpnameItemView {
  id: string;
  name: string;
  category: string;
  unit: string;
  currentStock: number;
  minStock: number;
}

export interface ShiftClosingWorkspaceData {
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
    isShiftOpen: boolean;
  };
  staffNames: string[];
  currentMetrics: ShiftTransactionMetrics;
  salesMetrics?: ShiftTransactionMetrics;
  recentReports: SavedShiftClosingReport[];
  recentReportsRange: { startDate: string; endDate: string };
  shiftBookkeepingEntries: BookkeepingEntryView[];
  transferBookkeepingEntries: TransferBookkeepingEntryView[];
  bookkeepingEntries: BookkeepingEntryView[];
  bookkeepingRange: { startDate: string; endDate: string };
  cashAdjustmentClosedShifts: ClosedShiftAdjustmentSource[];
  cashAdjustmentRange: { startDate: string; endDate: string };
  expenseCategories: ShiftExpenseCategoryOption[];
  expenseCategoryTableReady: boolean;
  shiftOpnameItems: ShiftOpnameItemView[];
  activeDraft: ShiftClosingDraftData;
  draftTableReady: boolean;
  printerStations: PrinterStationView[];
}

// ============================================================================
// ZOD SCHEMAS (Validasi Server sesuai AGENTS.md)
// ============================================================================

const shiftCashAdjustmentItemSchema = z.object({
  id: z.string().trim().min(1).max(80),
  itemName: z
    .string()
    .trim()
    .min(1, "Keterangan item kas shift wajib diisi.")
    .max(120),
  qtyLabel: z
    .string()
    .trim()
    .min(1, "Jumlah/catatan wajib diisi.")
    .max(60),
  amount: z
    .number()
    .int("Nominal kas harus bilangan bulat Rupiah.")
    .min(1, "Nominal kas harus lebih dari Rp 0.")
    .max(100_000_000),
});

const shiftExpenseItemSchema = shiftCashAdjustmentItemSchema.extend({
  category: z
    .string()
    .trim()
    .min(1, "Pilih kategori pengeluaran yang valid.")
    .max(80, "Nama kategori pengeluaran maksimal 80 karakter."),
});

const saveShiftClosingSchema = z.object({
  shiftInCashierName: z
    .string()
    .trim()
    .min(2, "Nama Kasir Shift In wajib diisi.")
    .max(100),
  shiftOutCashierName: z
    .string()
    .trim()
    .min(2, "Nama Kasir Shift Out wajib diisi.")
    .max(100),
  shiftStartIso: z.string().datetime({ offset: true }),
  shiftEndIso: z.string().datetime({ offset: true }),
  openingCash: z
    .number()
    .int("Kas awal harus bilangan bulat Rupiah.")
    .min(0, "Kas awal tidak boleh negatif.")
    .max(500_000_000),
  actualClosingCash: z
    .number()
    .int("Kas akhir aktual harus bilangan bulat Rupiah.")
    .min(0, "Kas akhir aktual tidak boleh negatif.")
    .max(500_000_000),
  closingNotes: z.string().trim().max(500).default(""),
  incomes: z.array(shiftCashAdjustmentItemSchema).max(100).default([]),
  expenses: z.array(shiftExpenseItemSchema).max(100).default([]),
});

const saveShiftDraftSchema = z.object({
  shiftInCashierName: z.string().trim().max(100).default(""),
  shiftOutCashierName: z.string().trim().max(100).default(""),
  shiftStartIso: z.string().datetime({ offset: true }).nullable().default(null),
  shiftEndIso: z.string().datetime({ offset: true }).nullable().default(null),
  openingCash: z
    .number()
    .int("Kas awal harus bilangan bulat Rupiah.")
    .min(0, "Kas awal tidak boleh negatif.")
    .max(500_000_000)
    .default(0),
  actualClosingCash: z
    .number()
    .int("Kas akhir aktual harus bilangan bulat Rupiah.")
    .min(0, "Kas akhir aktual tidak boleh negatif.")
    .max(500_000_000)
    .nullable()
    .default(null),
  closingNotes: z.string().trim().max(500).default(DEFAULT_SHIFT_CLOSING_NOTES),
  incomes: z.array(shiftCashAdjustmentItemSchema).max(100).default([]),
  expenses: z.array(shiftExpenseItemSchema).max(100).default([]),
  markShiftOpen: z.boolean().optional().default(false),
});

const dateYmdSchema = z
  .string()
  .trim()
  .regex(/^\d{4}-\d{2}-\d{2}$/, "Format tanggal harus YYYY-MM-DD.");

const createTransferBookkeepingSchema = z.object({
  entryDate: dateYmdSchema.optional(),
  category: z
    .string()
    .trim()
    .min(1, "Pilih kategori pengeluaran pembukuan yang valid.")
    .max(80, "Nama kategori pengeluaran maksimal 80 karakter."),
  description: z
    .string()
    .trim()
    .min(2, "Keterangan pengeluaran minimal 2 karakter.")
    .max(160, "Keterangan pengeluaran maksimal 160 karakter."),
  amount: z
    .number()
    .int("Nominal harus berupa bilangan bulat Rupiah.")
    .min(1, "Nominal harus lebih besar dari Rp 0.")
    .max(1_000_000_000, "Nominal melebihi batas maksimum."),
});

const updateTransferBookkeepingSchema = createTransferBookkeepingSchema.extend({
  id: z.string().uuid("ID entri pembukuan tidak valid."),
  entryDate: dateYmdSchema,
});

const deleteTransferBookkeepingSchema = z.object({
  id: z.string().uuid("ID entri pembukuan tidak valid."),
});

const transferBookkeepingRangeSchema = z.object({
  startDate: dateYmdSchema,
  endDate: dateYmdSchema,
});

const createBookkeepingEntrySchema = z.object({
  entryDate: dateYmdSchema.optional(),
  direction: z.enum(["income", "expense", "capital"]),
  method: z.enum(["transfer", "cash"]),
  category: z
    .string()
    .trim()
    .min(1, "Pilih kategori pembukuan yang valid.")
    .max(80, "Nama kategori maksimal 80 karakter."),
  description: z
    .string()
    .trim()
    .min(2, "Keterangan minimal 2 karakter.")
    .max(160, "Keterangan maksimal 160 karakter."),
  amount: z
    .number()
    .int("Nominal harus berupa bilangan bulat Rupiah.")
    .min(1, "Nominal harus lebih besar dari Rp 0.")
    .max(1_000_000_000, "Nominal melebihi batas maksimum."),
});

const updateBookkeepingEntrySchema = createBookkeepingEntrySchema.extend({
  id: z.string().uuid("ID entri pembukuan tidak valid."),
  entryDate: dateYmdSchema,
});

function mapJournalRowsToBookkeepingEntries(params: {
  rows: Array<Record<string, unknown>>;
  profileNameMap: Map<string, string>;
  fallbackActorName: string;
  fallbackDate: string;
}): BookkeepingEntryView[] {
  const result: BookkeepingEntryView[] = [];
  for (const j of params.rows) {
    const journalNo = String(j.journal_no ?? "");
    const sourceType = String(
      j.source_type ?? "manual"
    ) as AccountingJournalSourceType;
    if (!isEditableManualJournal({ journal_no: journalNo, source_type: sourceType })) {
      continue;
    }
    const debitAccount = String(j.debit_account ?? "");
    const creditAccount = String(j.credit_account ?? "");
    const parsedDesc = parseBookkeepingDescription({
      rawDescription: String(j.description ?? ""),
      sourceType,
      debitAccount,
      creditAccount,
    });
    const createdBy = j.created_by ? String(j.created_by) : "";
    result.push({
      id: String(j.id),
      journalNo,
      entryDate: String(j.entry_date ?? params.fallbackDate),
      direction: parsedDesc.direction,
      method: parsedDesc.method,
      category: parsedDesc.category,
      description: parsedDesc.description,
      amount: Number(j.amount ?? 0),
      sourceType,
      createdAt: String(j.created_at ?? new Date().toISOString()),
      actorName: params.profileNameMap.get(createdBy) ?? params.fallbackActorName,
      editable: true,
    });
  }
  return result;
}

async function fetchManualBookkeepingEntriesInWindow(params: {
  admin: ReturnType<typeof createSupabaseAdminClient>;
  outletId: string;
  shiftStartIso: string;
  shiftEndIso: string;
  fallbackActorName: string;
  profileNameMap?: Map<string, string>;
}): Promise<BookkeepingEntryView[]> {
  const rawStartDateWib = toWibDateKeyFromIso(params.shiftStartIso);
  const rawEndDateWib = toWibDateKeyFromIso(params.shiftEndIso);
  const { startDate: startDateWib, endDate: endDateWib } =
    normalizeDateRangeOrder(rawStartDateWib, rawEndDateWib);

  const [journalsRes, profilesRes] = await Promise.all([
    params.admin
      .from("accounting_journals")
      .select(
        "id, journal_no, entry_date, description, debit_account, credit_account, amount, source_type, created_by, created_at"
      )
      .eq("outlet_id", params.outletId)
      .or(
        `and(created_at.gte.${params.shiftStartIso},created_at.lte.${params.shiftEndIso}),and(entry_date.gte.${startDateWib},entry_date.lte.${endDateWib})`
      )
      .order("created_at", { ascending: false })
      .limit(300),
    params.profileNameMap
      ? Promise.resolve({ data: null, error: null })
      : params.admin
        .from("profiles")
        .select("id, full_name")
        .eq("outlet_id", params.outletId),
  ]);

  let nameMap = params.profileNameMap;
  if (!nameMap) {
    nameMap = new Map<string, string>();
    for (const p of (profilesRes.data ?? []) as Array<Record<string, unknown>>) {
      const pid = String(p.id ?? "");
      const fname = String(p.full_name ?? "").trim();
      if (pid && fname) nameMap.set(pid, fname);
    }
  }

  return mapJournalRowsToBookkeepingEntries({
    rows: (journalsRes.data ?? []) as Array<Record<string, unknown>>,
    profileNameMap: nameMap,
    fallbackActorName: params.fallbackActorName,
    fallbackDate: getTodayDateStringWIB(),
  });
}

const createExpenseCategorySchema = z.object({
  name: z
    .string()
    .trim()
    .min(1, "Nama kategori pengeluaran wajib diisi.")
    .max(80, "Nama kategori maksimal 80 karakter."),
});

const deleteExpenseCategorySchema = z.object({
  id: z.string().uuid("ID kategori pengeluaran tidak valid."),
});

// ============================================================================
// HELPER WAKTU WIB & KOMPUTASI TRANSAKSI SHIFT
// ============================================================================

function getTodayDateStringWIB(now: Date = new Date()): string {
  const wibOffsetMs = 7 * 60 * 60 * 1000;
  return new Date(now.getTime() + wibOffsetMs).toISOString().slice(0, 10);
}

function getTodayStartIsoWIB(now: Date = new Date()): string {
  const wibOffsetMs = 7 * 60 * 60 * 1000;
  const wibDate = new Date(now.getTime() + wibOffsetMs);
  const y = wibDate.getUTCFullYear();
  const m = wibDate.getUTCMonth();
  const d = wibDate.getUTCDate();
  const startOfDayUtcMs = Date.UTC(y, m, d, 0, 0, 0, 0) - wibOffsetMs;
  return new Date(startOfDayUtcMs).toISOString();
}

interface ShiftOrderDataset {
  rawOrders: Array<Record<string, unknown>>;
  orderedCategoryNames: string[];
  categoryNameByProductId: Map<string, string>;
  tableMap: Map<string, string>;
  itemsByOrder: Map<
    string,
    Array<{
      productName: string;
      categoryName: string | null;
      qty: number;
      lineTotal: number;
    }>
  >;
  paymentMethodByOrder: Map<string, PaymentMethod>;
  splitAmountsByOrder: Map<string, { cashAmount: number; qrisAmount: number }>;
  refundByOrder: Map<string, { amount: number; reason: string }>;
}

async function fetchShiftOrderDataset(params: {
  admin?: ReturnType<typeof createSupabaseAdminClient>;
  outletId: string;
  windowStartIso: string;
  windowEndIso: string;
}): Promise<ShiftOrderDataset> {
  const admin = params.admin ?? createSupabaseAdminClient();
  const [sIso, eIso] =
    params.windowStartIso <= params.windowEndIso
      ? [params.windowStartIso, params.windowEndIso]
      : [params.windowEndIso, params.windowStartIso];

  const [rawOrders, tablesRes, categoriesRes, productsRes] = await Promise.all([
    fetchAllPaginated<Record<string, unknown>>(async (from, to) => {
      const baseCols =
        "id, order_no, status, source, order_type, table_id, subtotal, discount, service_amount, tax_amount, total, payment_choice, created_at, paid_at, cancelled_at, cancel_reason";
      const shiftTimeOrFilter = `and(paid_at.gte.${sIso},paid_at.lte.${eIso}),and(paid_at.is.null,created_at.gte.${sIso},created_at.lte.${eIso})`;
      const res = await admin
        .from("orders")
        .select(`${baseCols}, customer_name, is_entertain`)
        .eq("outlet_id", params.outletId)
        .or(shiftTimeOrFilter)
        .is("deleted_at", null)
        .order("created_at", { ascending: true })
        .range(from, to);

      if (
        res.error &&
        (res.error.message.toLowerCase().includes("customer_name") ||
          res.error.message.toLowerCase().includes("is_entertain"))
      ) {
        return admin
          .from("orders")
          .select(baseCols)
          .eq("outlet_id", params.outletId)
          .or(shiftTimeOrFilter)
          .is("deleted_at", null)
          .order("created_at", { ascending: true })
          .range(from, to);
      }
      return res;
    }),
    admin
      .from("tables")
      .select("id, table_no, name")
      .eq("outlet_id", params.outletId),
    admin
      .from("categories")
      .select("id, name, sort_order, is_active, deleted_at")
      .eq("outlet_id", params.outletId)
      .order("sort_order", { ascending: true }),
    admin
      .from("products")
      .select("id, category_id")
      .eq("outlet_id", params.outletId),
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

  const tableMap = new Map<string, string>();
  for (const t of tablesRes.data ?? []) {
    tableMap.set(String(t.id), String(t.name));
  }

  const orderIds = rawOrders.map((o) => String(o.id));

  const [itemRows, paymentRows, splitRows, refundRows, qrisAuditRows] =
    await Promise.all([
      fetchInChunksPaginated<Record<string, unknown>>({
        ids: orderIds,
        fetchChunk: (chunk, from, to) =>
          admin
            .from("order_items")
            .select(
              "order_id, product_id, product_name, qty, note, line_total"
            )
            .in("order_id", chunk)
            .order("created_at", { ascending: true })
            .range(from, to),
      }),
      fetchInChunksPaginated<Record<string, unknown>>({
        ids: orderIds,
        fetchChunk: (chunk, from, to) =>
          admin
            .from("payments")
            .select("order_id, method")
            .in("order_id", chunk)
            .range(from, to),
      }),
      fetchInChunksPaginated<Record<string, unknown>>({
        ids: orderIds,
        onError: () => "ignore",
        fetchChunk: (chunk, from, to) =>
          admin
            .from("payment_splits")
            .select("order_id, method, amount")
            .in("order_id", chunk)
            .range(from, to),
      }),
      fetchInChunksPaginated<Record<string, unknown>>({
        ids: orderIds,
        fetchChunk: (chunk, from, to) =>
          admin
            .from("refunds")
            .select("order_id, amount, reason")
            .in("order_id", chunk)
            .range(from, to),
      }),
      fetchInChunksPaginated<{ entity_id: string; action: string }>({
        ids: orderIds,
        onError: (err) => {
          console.warn(
            "[cashier-shift] Gagal membaca audit_logs QRIS:",
            err.message
          );
          return "ignore";
        },
        fetchChunk: (chunk, from, to) =>
          admin
            .from("audit_logs")
            .select("entity_id, action")
            .eq("entity", "orders")
            .in("entity_id", chunk)
            .in("action", [
              "payment.qris_verified",
              "order.reopened_to_open_bill",
            ])
            .order("id", { ascending: false })
            .range(from, to),
      }),
    ]);

  const qrisVerifiedOrderIds = buildQrisOverrideOrderIdSet(qrisAuditRows);

  const itemsByOrder = new Map<
    string,
    Array<{
      productName: string;
      categoryName: string | null;
      qty: number;
      lineTotal: number;
    }>
  >();
  for (const row of itemRows) {
    const oid = String(row.order_id);
    const prodId = row.product_id ? String(row.product_id) : "";
    const list = itemsByOrder.get(oid) ?? [];
    list.push({
      productName: formatProductNameWithAddons({
        productName: String(row.product_name ?? "Menu"),
        note: (row.note as string | null | undefined) ?? null,
      }),
      categoryName: prodId ? (categoryNameByProductId.get(prodId) ?? null) : null,
      qty: Number(row.qty ?? 1),
      lineTotal: Number(row.line_total ?? 0),
    });
    itemsByOrder.set(oid, list);
  }

  const paymentMethodByOrder = new Map<string, PaymentMethod>();
  for (const row of paymentRows) {
    const oid = String(row.order_id);
    paymentMethodByOrder.set(
      oid,
      resolveEffectivePaymentMethod({
        dbMethod: (row.method as PaymentMethod) ?? "cash",
        hasQrisVerifiedOverride: qrisVerifiedOrderIds.has(oid),
      })
    );
  }

  const splitAmountsByOrder = new Map<
    string,
    { cashAmount: number; qrisAmount: number }
  >();
  for (const sr of splitRows) {
    const oid = String(sr.order_id ?? "");
    if (!oid) continue;
    const prev = splitAmountsByOrder.get(oid) ?? {
      cashAmount: 0,
      qrisAmount: 0,
    };
    if (String(sr.method) === "cash") {
      prev.cashAmount += Number(sr.amount ?? 0);
    } else if (String(sr.method) === "qris") {
      prev.qrisAmount += Number(sr.amount ?? 0);
    }
    splitAmountsByOrder.set(oid, prev);
  }

  const refundByOrder = new Map<string, { amount: number; reason: string }>();
  for (const row of refundRows) {
    const oid = String(row.order_id);
    refundByOrder.set(oid, {
      amount: Number(row.amount ?? 0),
      reason: String(row.reason ?? ""),
    });
  }

  return {
    rawOrders,
    orderedCategoryNames,
    categoryNameByProductId,
    tableMap,
    itemsByOrder,
    paymentMethodByOrder,
    splitAmountsByOrder,
    refundByOrder,
  };
}

function buildShiftTransactionMetricsFromDataset(
  dataset: ShiftOrderDataset,
  shiftStartIso: string,
  shiftEndIso: string
): { metrics: ShiftTransactionMetrics; matchingOrdersCount: number } {
  const [sIso, eIso] =
    shiftStartIso <= shiftEndIso
      ? [shiftStartIso, shiftEndIso]
      : [shiftEndIso, shiftStartIso];
  const sMs = Date.parse(sIso);
  const eMs = Date.parse(eIso);

  const financialRows: ShiftOrderFinancialRow[] = [];
  const menuOrderInputs: MenuSalesDailyOrderInput[] = [];
  const paidOrders: ShiftOrderSummaryItem[] = [];
  const cancelledOrders: ShiftCancelledOrderItem[] = [];
  let matchingOrdersCount = 0;

  for (const raw of dataset.rawOrders) {
    const effIso = String(
      (raw.paid_at as string | null) ?? raw.created_at ?? ""
    );
    const effMs = Date.parse(effIso);
    if (
      !Number.isFinite(effMs) ||
      !Number.isFinite(sMs) ||
      !Number.isFinite(eMs) ||
      effMs < sMs ||
      effMs > eMs
    ) {
      continue;
    }

    matchingOrdersCount += 1;
    const id = String(raw.id);
    const orderNo = String(raw.order_no ?? "");
    const status = (raw.status as OrderStatus) ?? "pending";
    const source = (raw.source as OrderSource) ?? "customer_qr";
    const tableId = (raw.table_id as string | null) ?? null;
    const tableName = formatOrderDestinationLabel({
      orderType: String(raw.order_type ?? "dine_in"),
      tableName: tableId ? dataset.tableMap.get(tableId) : null,
      customerName: (raw.customer_name as string | null) ?? null,
    });

    const subtotal = Number(raw.subtotal ?? 0);
    const discount = Number(raw.discount ?? 0);
    const serviceAmount = Number(raw.service_amount ?? 0);
    const taxAmount = Number(raw.tax_amount ?? 0);
    const total = Number(raw.total ?? 0);
    const orderItems = dataset.itemsByOrder.get(id) ?? [];
    const hasRecordedPayment = dataset.paymentMethodByOrder.has(id);
    const method: PaymentMethod =
      dataset.paymentMethodByOrder.get(id) ??
      (raw.payment_choice as PaymentMethod | undefined) ??
      "cash";
    const refundInfo = dataset.refundByOrder.get(id);
    const refundAmt = refundInfo?.amount ?? 0;

    const splitInfo = dataset.splitAmountsByOrder.get(id);
    financialRows.push({
      status,
      source,
      paidAt: (raw.paid_at as string | null) ?? null,
      hasRecordedPayment,
      paymentMethod: method,
      splitCashAmount: splitInfo?.cashAmount,
      splitQrisAmount: splitInfo?.qrisAmount,
      isEntertain: Boolean(raw.is_entertain),
      subtotal,
      discount,
      serviceAmount,
      taxAmount,
      total,
      refundAmount: refundAmt,
    });

    if (status === "paid" || status === "ready" || status === "served") {
      menuOrderInputs.push({
        status,
        isEntertain: Boolean(raw.is_entertain),
        total,
        createdAt: String(raw.created_at),
        items: orderItems,
      });

      paidOrders.push({
        id,
        orderNo,
        createdAt: String(raw.created_at),
        paidAt: (raw.paid_at as string | null) ?? null,
        tableName,
        source,
        paymentMethod: method,
        subtotal,
        discount,
        serviceAmount,
        taxAmount,
        total,
        itemsSummary: orderItems
          .map((i) => `${i.qty}x ${i.productName}`)
          .join(", "),
      });
    } else if (status === "cancelled" || status === "expired") {
      const cancelReason =
        (raw.cancel_reason as string | null) ??
        refundInfo?.reason ??
        (status === "expired"
          ? "Kedaluwarsa otomatis (> 15 menit belum dibayar)"
          : "Dibatalkan oleh Kasir");

      cancelledOrders.push({
        id,
        orderNo,
        createdAt: String(raw.created_at),
        cancelledAt: (raw.cancelled_at as string | null) ?? null,
        tableName,
        source,
        status,
        total,
        cancelReason,
        refundAmount: refundAmt,
      });
    }
  }

  const financials = summarizeShiftOrderFinancials(financialRows);
  const menuSalesSummary = summarizeMenuSalesFromOrders(menuOrderInputs, {
    preferredCategoryOrder: dataset.orderedCategoryNames,
  });
  const menuSalesDailySummary = summarizeMenuSalesByWibDay(menuOrderInputs);

  const soldItemsSummary: ShiftSoldProductSummary[] = menuSalesSummary.items.map(
    (item) => ({
      productName: item.productName,
      categoryName: item.categoryName ?? null,
      totalQty: item.totalQty,
      totalAmount: item.totalBillAmount,
      avgUnitPrice: item.avgUnitPrice,
    })
  );

  return {
    matchingOrdersCount,
    metrics: {
      shiftStartIso: sIso,
      shiftEndIso: eIso,
      grossSales: financials.grossSales,
      totalDiscount: financials.totalDiscount,
      totalService: financials.totalService,
      totalTax: financials.totalTax,
      netSales: financials.netSales,
      cashRevenue: financials.cashRevenue,
      qrisRevenue: financials.qrisRevenue,
      cashOrderCount: financials.cashOrderCount,
      qrisOrderCount: financials.qrisOrderCount,
      cashRefundTotal: financials.cashRefundTotal,
      entertainCount: financials.entertainCount,
      entertainTotal: financials.entertainTotal,
      selfOrderCount: financials.selfOrderCount,
      selfOrderTotal: financials.selfOrderTotal,
      selfOrderQrisTotal: financials.selfOrderQrisTotal,
      selfOrderCashTotal: financials.selfOrderCashTotal,
      manualOrderCount: financials.manualOrderCount,
      manualOrderTotal: financials.manualOrderTotal,
      manualOrderQrisTotal: financials.manualOrderQrisTotal,
      manualOrderCashTotal: financials.manualOrderCashTotal,
      paidOrders,
      soldItemsSummary,
      menuSalesSummary,
      menuSalesDailySummary,
      menuCategories: dataset.orderedCategoryNames,
      menuOrderInputs,
      cancelledOrders,
    },
  };
}

export async function computeShiftTransactionMetrics(params: {
  outletId: string;
  shiftStartIso: string;
  shiftEndIso: string;
}): Promise<ShiftTransactionMetrics> {
  const dataset = await fetchShiftOrderDataset({
    outletId: params.outletId,
    windowStartIso: params.shiftStartIso,
    windowEndIso: params.shiftEndIso,
  });
  return buildShiftTransactionMetricsFromDataset(
    dataset,
    params.shiftStartIso,
    params.shiftEndIso
  ).metrics;
}

/**
 * Server Action: Mengambil pratinjau metrik transaksi untuk rentang waktu shift tertentu.
 */
export async function getShiftClosingPreviewAction(rawInput: {
  shiftStartIso: string;
  shiftEndIso: string;
}): Promise<
  ActionResult & {
    metrics?: ShiftTransactionMetrics;
    shiftBookkeepingEntries?: BookkeepingEntryView[];
  }
> {
  const staff = await requireStaffRole(["owner", "cashier"]);
  const schema = z.object({
    shiftStartIso: z.string().datetime({ offset: true }),
    shiftEndIso: z.string().datetime({ offset: true }),
  });
  const parsed = schema.safeParse(rawInput);
  if (!parsed.success) {
    return { ok: false, message: "Rentang waktu shift tidak valid." };
  }

  const admin = createSupabaseAdminClient();
  const [metrics, shiftBookkeepingEntries] = await Promise.all([
    computeShiftTransactionMetrics({
      outletId: staff.outletId,
      shiftStartIso: parsed.data.shiftStartIso,
      shiftEndIso: parsed.data.shiftEndIso,
    }),
    fetchManualBookkeepingEntriesInWindow({
      admin,
      outletId: staff.outletId,
      shiftStartIso: parsed.data.shiftStartIso,
      shiftEndIso: parsed.data.shiftEndIso,
      fallbackActorName: staff.fullName,
    }),
  ]);

  return {
    ok: true,
    message: "Data transaksi shift berhasil dimuat.",
    metrics,
    shiftBookkeepingEntries,
  };
}

function isMissingExpenseCategoryTableError(message?: string | null): boolean {
  if (!message) return false;
  const lower = message.toLowerCase();
  return (
    lower.includes("shift_expense_categories") ||
    lower.includes("schema cache") ||
    lower.includes("relation")
  );
}

async function fetchActiveOutletExpenseCategories(
  admin: ReturnType<typeof createSupabaseAdminClient>,
  outletId: string
): Promise<{
  categories: ShiftExpenseCategoryOption[];
  tableReady: boolean;
}> {
  const res = await admin
    .from("shift_expense_categories")
    .select("id, name, sort_order")
    .eq("outlet_id", outletId)
    .is("deleted_at", null)
    .eq("is_active", true)
    .order("sort_order", { ascending: true })
    .order("name", { ascending: true });

  if (res.error && isMissingExpenseCategoryTableError(res.error.message)) {
    return {
      categories: buildDefaultShiftExpenseCategoryOptions(),
      tableReady: false,
    };
  }

  if (res.error) {
    return {
      categories: buildDefaultShiftExpenseCategoryOptions(),
      tableReady: true,
    };
  }

  const rows = (res.data ?? []) as Array<Record<string, unknown>>;
  if (rows.length > 0) {
    return {
      categories: rows.map((row, idx) => ({
        id: String(row.id),
        name: String(row.name),
        sortOrder: Number(row.sort_order ?? idx + 1),
      })),
      tableReady: true,
    };
  }

  // Seed 7 kategori bawaan hanya jika cabang ini belum pernah memiliki baris kategori sama sekali
  const { count } = await admin
    .from("shift_expense_categories")
    .select("id", { count: "exact", head: true })
    .eq("outlet_id", outletId);

  if ((count ?? 0) === 0) {
    const seedRows = SHIFT_EXPENSE_CATEGORIES.map((name, idx) => ({
      outlet_id: outletId,
      name,
      sort_order: idx + 1,
      is_active: true,
    }));
    const seeded = await admin
      .from("shift_expense_categories")
      .insert(seedRows)
      .select("id, name, sort_order");

    if (!seeded.error && seeded.data) {
      return {
        categories: (seeded.data as Array<Record<string, unknown>>)
          .map((row, idx) => ({
            id: String(row.id),
            name: String(row.name),
            sortOrder: Number(row.sort_order ?? idx + 1),
          }))
          .sort((a, b) => a.sortOrder - b.sortOrder),
        tableReady: true,
      };
    }
  }

  return {
    categories: [],
    tableReady: true,
  };
}

function normalizeDateRangeOrder(
  rawStart: string,
  rawEnd: string
): { startDate: string; endDate: string } {
  return rawStart <= rawEnd
    ? { startDate: rawStart, endDate: rawEnd }
    : { startDate: rawEnd, endDate: rawStart };
}

/**
 * Mengambil sumber data Pemasukan & Pengeluaran Kas Shift dari laporan tutup shift (`audit_logs`)
 * pada rentang tanggal kalender WIB tertentu.
 */
async function fetchClosedShiftAdjustmentSourcesInRange(
  admin: ReturnType<typeof createSupabaseAdminClient>,
  outletId: string,
  startDate: string,
  endDate: string
): Promise<{
  ok: boolean;
  errorMessage?: string;
  closedShifts: ClosedShiftAdjustmentSource[];
}> {
  const { startDate: resolvedStart, endDate: resolvedEnd } =
    normalizeDateRangeOrder(startDate, endDate);
  const parsedRange = parseWibDateRange(resolvedStart, resolvedEnd);
  const bufferMs = 24 * 60 * 60 * 1000;
  const startIsoWithBuffer = parsedRange
    ? new Date(Date.parse(parsedRange.startIso) - bufferMs).toISOString()
    : `${resolvedStart}T00:00:00+07:00`;
  const endIsoWithBuffer = parsedRange
    ? new Date(Date.parse(parsedRange.endIso) + bufferMs).toISOString()
    : `${resolvedEnd}T23:59:59.999+07:00`;

  const logsRes = await admin
    .from("audit_logs")
    .select("id, after, created_at")
    .or(`outlet_id.eq.${outletId},outlet_id.is.null`)
    .eq("entity", "cashier_shifts")
    .eq("action", "shift.closed")
    .gte("created_at", startIsoWithBuffer)
    .lte("created_at", endIsoWithBuffer)
    .order("id", { ascending: false })
    .limit(500);

  if (logsRes.error) {
    return {
      ok: false,
      errorMessage: logsRes.error.message,
      closedShifts: [],
    };
  }

  const closedShifts: ClosedShiftAdjustmentSource[] = [];
  for (const row of (logsRes.data ?? []) as Array<Record<string, unknown>>) {
    const afterObj = row.after as SavedShiftClosingReport | null;
    if (
      !afterObj ||
      typeof afterObj !== "object" ||
      afterObj.outletId !== outletId
    ) {
      continue;
    }
    const normalizedIncomes = Array.isArray(afterObj.incomes)
      ? afterObj.incomes
      : [];
    const normalizedExpenses = Array.isArray(afterObj.expenses)
      ? afterObj.expenses
      : [];
    const shiftEndIso = String(
      afterObj.shiftEndIso || afterObj.closedAtIso || row.created_at || ""
    );
    const entryDate = toWibDateKeyFromIso(shiftEndIso);
    if (entryDate < resolvedStart || entryDate > resolvedEnd) {
      continue;
    }

    closedShifts.push({
      reportNo: String(afterObj.reportNo ?? ""),
      shiftStartIso: String(afterObj.shiftStartIso ?? shiftEndIso),
      shiftEndIso,
      closedAtIso: String(
        afterObj.closedAtIso ?? row.created_at ?? shiftEndIso
      ),
      shiftInCashierName: String(afterObj.shiftInCashierName ?? "-"),
      shiftOutCashierName: String(afterObj.shiftOutCashierName ?? "-"),
      incomes: normalizedIncomes,
      expenses: normalizedExpenses,
    });
  }

  return { ok: true, closedShifts };
}

async function fetchSavedShiftClosingReportsInRange(
  admin: ReturnType<typeof createSupabaseAdminClient>,
  outletId: string,
  startDate: string,
  endDate: string
): Promise<{
  ok: boolean;
  errorMessage?: string;
  reports: SavedShiftClosingReport[];
}> {
  const { startDate: resolvedStart, endDate: resolvedEnd } =
    normalizeDateRangeOrder(startDate, endDate);
  const parsedRange = parseWibDateRange(resolvedStart, resolvedEnd);
  const bufferMs = 24 * 60 * 60 * 1000;
  const startIsoWithBuffer = parsedRange
    ? new Date(Date.parse(parsedRange.startIso) - bufferMs).toISOString()
    : `${resolvedStart}T00:00:00+07:00`;
  const endIsoWithBuffer = parsedRange
    ? new Date(Date.parse(parsedRange.endIso) + bufferMs).toISOString()
    : `${resolvedEnd}T23:59:59.999+07:00`;

  const logsRes = await admin
    .from("audit_logs")
    .select("id, after, created_at")
    .or(`outlet_id.eq.${outletId},outlet_id.is.null`)
    .eq("entity", "cashier_shifts")
    .eq("action", "shift.closed")
    .gte("created_at", startIsoWithBuffer)
    .lte("created_at", endIsoWithBuffer)
    .order("id", { ascending: false })
    .limit(300);

  if (logsRes.error) {
    return {
      ok: false,
      errorMessage: logsRes.error.message,
      reports: [],
    };
  }

  const reports: SavedShiftClosingReport[] = [];
  for (const row of (logsRes.data ?? []) as Array<Record<string, unknown>>) {
    const afterObj = row.after as SavedShiftClosingReport | null;
    if (
      !afterObj ||
      typeof afterObj !== "object" ||
      afterObj.outletId !== outletId
    ) {
      continue;
    }

    const closedAtIso = String(
      afterObj.closedAtIso || row.created_at || afterObj.shiftEndIso || ""
    );
    const entryDate = toWibDateKeyFromIso(closedAtIso);
    if (entryDate < resolvedStart || entryDate > resolvedEnd) {
      continue;
    }

    const normalizedIncomes = Array.isArray(afterObj.incomes)
      ? afterObj.incomes
      : [];
    const normalizedExpenses = Array.isArray(afterObj.expenses)
      ? afterObj.expenses
      : [];
    const normalizedTransferEntries = Array.isArray(
      afterObj.transferBookkeepingEntries
    )
      ? afterObj.transferBookkeepingEntries
      : [];
    const normalizedBkCashIn = Array.isArray(afterObj.bookkeepingCashInEntries)
      ? afterObj.bookkeepingCashInEntries
      : [];
    const normalizedBkCashOut = Array.isArray(
      afterObj.bookkeepingCashOutEntries
    )
      ? afterObj.bookkeepingCashOutEntries
      : [];
    const normalizedTfIncomes = Array.isArray(afterObj.transferIncomeEntries)
      ? afterObj.transferIncomeEntries
      : [];

    reports.push({
      ...afterObj,
      incomes: normalizedIncomes,
      totalIncomes:
        typeof afterObj.totalIncomes === "number"
          ? afterObj.totalIncomes
          : normalizedIncomes.reduce((sum, item) => sum + item.amount, 0),
      expenses: normalizedExpenses,
      bookkeepingCashInEntries: normalizedBkCashIn,
      bookkeepingCashOutEntries: normalizedBkCashOut,
      transferIncomeEntries: normalizedTfIncomes,
      totalBookkeepingCashIn:
        typeof afterObj.totalBookkeepingCashIn === "number"
          ? afterObj.totalBookkeepingCashIn
          : normalizedBkCashIn.reduce((sum, item) => sum + item.amount, 0),
      totalBookkeepingCashOut:
        typeof afterObj.totalBookkeepingCashOut === "number"
          ? afterObj.totalBookkeepingCashOut
          : normalizedBkCashOut.reduce((sum, item) => sum + item.amount, 0),
      transferBookkeepingEntries: normalizedTransferEntries,
      totalTransferIncomes:
        typeof afterObj.totalTransferIncomes === "number"
          ? afterObj.totalTransferIncomes
          : normalizedTfIncomes.reduce((sum, item) => sum + item.amount, 0),
      totalTransferExpenses:
        typeof afterObj.totalTransferExpenses === "number"
          ? afterObj.totalTransferExpenses
          : normalizedTransferEntries.reduce(
            (sum, item) => sum + item.amount,
            0
          ),
    });
  }

  const firstReport = reports[0];
  if (!firstReport) {
    return { ok: true, reports };
  }

  // Rekonsiliasi laporan tersimpan dengan entri order/refund terbaru & Pembukuan Uang Masuk/Keluar terbaru
  // (termasuk koreksi void QRIS / split / Open Bill paid_at serta inputan lampau berdasarkan entry_date WIB)
  let minDateWib = toWibDateKeyFromIso(firstReport.shiftStartIso);
  let maxDateWib = toWibDateKeyFromIso(
    firstReport.shiftEndIso || firstReport.closedAtIso
  );
  let minWindowIso = firstReport.shiftStartIso;
  let maxWindowIso = firstReport.shiftEndIso || firstReport.closedAtIso;
  for (const r of reports) {
    const sDate = toWibDateKeyFromIso(r.shiftStartIso);
    const eDate = toWibDateKeyFromIso(r.shiftEndIso || r.closedAtIso);
    if (sDate < minDateWib) minDateWib = sDate;
    if (eDate > maxDateWib) maxDateWib = eDate;
    if (eDate < minDateWib) minDateWib = eDate;
    if (sDate > maxDateWib) maxDateWib = sDate;

    const rStart = r.shiftStartIso;
    const rEnd = r.shiftEndIso || r.closedAtIso;
    const [orderedStart, orderedEnd] =
      rStart <= rEnd ? [rStart, rEnd] : [rEnd, rStart];
    if (orderedStart && (!minWindowIso || orderedStart < minWindowIso)) {
      minWindowIso = orderedStart;
    }
    if (orderedEnd && (!maxWindowIso || orderedEnd > maxWindowIso)) {
      maxWindowIso = orderedEnd;
    }
  }

  const [journalsRes, profilesRes, orderDataset] = await Promise.all([
    admin
      .from("accounting_journals")
      .select(
        "id, journal_no, entry_date, description, debit_account, credit_account, amount, source_type, created_by, created_at"
      )
      .eq("outlet_id", outletId)
      .gte("entry_date", minDateWib)
      .lte("entry_date", maxDateWib)
      .order("created_at", { ascending: true })
      .limit(1500),
    admin
      .from("profiles")
      .select("id, full_name")
      .eq("outlet_id", outletId),
    fetchShiftOrderDataset({
      admin,
      outletId,
      windowStartIso: minWindowIso,
      windowEndIso: maxWindowIso,
    }).catch(() => null),
  ]);

  let orderReconciledReports = reports;
  if (orderDataset) {
    const recalculatedByReportNo = new Map<
      string,
      { metrics: ShiftTransactionMetrics; matchingOrdersCount: number }
    >();
    for (const r of reports) {
      const rEnd = r.shiftEndIso || r.closedAtIso;
      if (!r.reportNo || !r.shiftStartIso || !rEnd) continue;
      recalculatedByReportNo.set(
        r.reportNo,
        buildShiftTransactionMetricsFromDataset(
          orderDataset,
          r.shiftStartIso,
          rEnd
        )
      );
    }
    orderReconciledReports = reconcileClosedShiftReportsWithOrders(
      reports,
      recalculatedByReportNo
    );
  }

  if (journalsRes.error || !journalsRes.data) {
    return { ok: true, reports: orderReconciledReports };
  }

  const profileNameMap = new Map<string, string>();
  for (const p of (profilesRes.data ?? []) as Array<Record<string, unknown>>) {
    const pid = String(p.id ?? "");
    const fname = String(p.full_name ?? "").trim();
    if (pid && fname) profileNameMap.set(pid, fname);
  }

  const bookkeepingEntries = mapJournalRowsToBookkeepingEntries({
    rows: journalsRes.data as Array<Record<string, unknown>>,
    profileNameMap,
    fallbackActorName: "Staf",
    fallbackDate: minDateWib,
  });

  const reconciledReports = reconcileClosedShiftReportsWithBookkeeping(
    orderReconciledReports,
    bookkeepingEntries
  );

  return { ok: true, reports: reconciledReports };
}

/**
 * Mengambil data awal untuk Tab Tutupan Shift Kasir (/closing-shift).
 */
export async function getShiftClosingWorkspaceData(options?: {
  bookkeepingStartDate?: string | null;
  bookkeepingEndDate?: string | null;
  historyStartDate?: string | null;
  historyEndDate?: string | null;
  defaultSalesToMonth?: boolean;
}): Promise<ShiftClosingWorkspaceData> {
  const staff = await requireStaffRole(["owner", "cashier"]);
  const admin = createSupabaseAdminClient();

  const nowIso = new Date().toISOString();
  const todayStartIso = getTodayStartIsoWIB();
  const defaultRange = getDefaultTodayRangeWIB();
  const rawStart =
    options?.bookkeepingStartDate &&
      /^\d{4}-\d{2}-\d{2}$/.test(options.bookkeepingStartDate)
      ? options.bookkeepingStartDate
      : defaultRange.startDate;
  const rawEnd =
    options?.bookkeepingEndDate &&
      /^\d{4}-\d{2}-\d{2}$/.test(options.bookkeepingEndDate)
      ? options.bookkeepingEndDate
      : defaultRange.endDate;
  const bookkeepingRange = normalizeDateRangeOrder(rawStart, rawEnd);

  const rawHistoryStart =
    options?.historyStartDate &&
      /^\d{4}-\d{2}-\d{2}$/.test(options.historyStartDate)
      ? options.historyStartDate
      : defaultRange.startDate;
  const rawHistoryEnd =
    options?.historyEndDate &&
      /^\d{4}-\d{2}-\d{2}$/.test(options.historyEndDate)
      ? options.historyEndDate
      : defaultRange.endDate;
  const recentReportsRange = normalizeDateRangeOrder(
    rawHistoryStart,
    rawHistoryEnd
  );
  const cashAdjustmentRange = { ...defaultRange };

  // Auto-konversi satu kali entri Pembukuan lama (Transfer sebelum pembaruan) -> Kas Tunai
  await syncLegacyTransferBookkeepingToCashInternal({
    admin,
    outletId: staff.outletId,
    actorUserId: staff.userId,
    actorRole: staff.role,
  });

  const [
    outletRes,
    profilesRes,
    shiftHistoryRes,
    transferJournalsRes,
    draftRes,
    expenseCategoryState,
    printerStations,
    cashAdjustmentRes,
  ] = await Promise.all([
    admin
      .from("outlets")
      .select("id, name, address, is_shift_open")
      .eq("id", staff.outletId)
      .single(),
    admin
      .from("profiles")
      .select("id, full_name, role, is_active")
      .eq("outlet_id", staff.outletId)
      .eq("is_active", true)
      .is("deleted_at", null)
      .order("full_name", { ascending: true }),
    fetchSavedShiftClosingReportsInRange(
      admin,
      staff.outletId,
      recentReportsRange.startDate,
      recentReportsRange.endDate
    ),
    admin
      .from("accounting_journals")
      .select(
        "id, journal_no, entry_date, description, debit_account, credit_account, amount, source_type, created_by, created_at"
      )
      .eq("outlet_id", staff.outletId)
      .gte("entry_date", bookkeepingRange.startDate)
      .lte("entry_date", bookkeepingRange.endDate)
      .order("entry_date", { ascending: false })
      .order("created_at", { ascending: false })
      .limit(1000),
    admin
      .from("cashier_shift_drafts")
      .select("*")
      .eq("outlet_id", staff.outletId)
      .maybeSingle(),
    fetchActiveOutletExpenseCategories(admin, staff.outletId),
    getActivePrinterStationsForOutlet(staff.outletId),
    fetchClosedShiftAdjustmentSourcesInRange(
      admin,
      staff.outletId,
      cashAdjustmentRange.startDate,
      cashAdjustmentRange.endDate
    ),
  ]);

  let resolvedOutletRow = outletRes.data as Record<string, unknown> | null;
  if (outletRes.error && !resolvedOutletRow) {
    const { data: fallbackOutlet } = await admin
      .from("outlets")
      .select("id, name, address")
      .eq("id", staff.outletId)
      .single();
    resolvedOutletRow = (fallbackOutlet ?? null) as Record<string, unknown> | null;
  }
  const rawOutlet = resolvedOutletRow ?? {};
  const profileNameMap = new Map<string, string>();
  for (const u of (profilesRes.data ?? []) as Array<Record<string, unknown>>) {
    const uid = String(u.id ?? "");
    const fname = String(u.full_name ?? "").trim();
    if (uid && fname) {
      profileNameMap.set(uid, fname);
    }
  }

  const staffNames = Array.from(
    new Set([
      staff.fullName,
      ...((profilesRes.data ?? []) as Array<Record<string, unknown>>).map((u) =>
        String(u.full_name ?? "").trim()
      ),
    ])
  ).filter(Boolean);

  const fallbackDraft = buildDefaultShiftDraft({
    defaultInCashierName: staff.fullName,
    defaultOutCashierName:
      staffNames.find((n) => n !== staff.fullName) ?? staff.fullName,
    defaultStartIso: todayStartIso,
  });

  const draftMissing = Boolean(
    draftRes.error &&
    (draftRes.error.message.toLowerCase().includes("cashier_shift_drafts") ||
      draftRes.error.message.toLowerCase().includes("schema cache") ||
      draftRes.error.message.toLowerCase().includes("relation"))
  );
  const draftTableReady = !draftMissing;

  const activeDraft: ShiftClosingDraftData =
    draftTableReady && draftRes.data
      ? normalizeShiftDraftRow(
        draftRes.data as Record<string, unknown>,
        fallbackDraft,
        draftRes.data.updated_by
          ? (profileNameMap.get(String(draftRes.data.updated_by)) ?? staff.fullName)
          : null
      )
      : fallbackDraft;

  const [currentMetrics, shiftBookkeepingEntries] = await Promise.all([
    computeShiftTransactionMetrics({
      outletId: staff.outletId,
      shiftStartIso: activeDraft.shiftStartIso,
      shiftEndIso: activeDraft.shiftEndIso ?? nowIso,
    }),
    fetchManualBookkeepingEntriesInWindow({
      admin,
      outletId: staff.outletId,
      shiftStartIso: activeDraft.shiftStartIso,
      shiftEndIso: activeDraft.shiftEndIso ?? nowIso,
      fallbackActorName: staff.fullName,
      profileNameMap,
    }),
  ]);

  const monthRange = getDefaultMonthToDateRangeWIB();
  const salesMetrics = options?.defaultSalesToMonth
    ? await computeShiftTransactionMetrics({
      outletId: staff.outletId,
      shiftStartIso: new Date(
        `${monthRange.startDate}T00:00:00+07:00`
      ).toISOString(),
      shiftEndIso: nowIso,
    })
    : currentMetrics;

  const rawJournalRows = (transferJournalsRes.data ?? []) as Array<
    Record<string, unknown>
  >;

  const transferBookkeepingEntries: TransferBookkeepingEntryView[] = rawJournalRows
    .filter((j) => String(j.credit_account ?? "") === "Bank / Transfer")
    .map((j) => {
      const parsedDesc = parseTransferBookkeepingDescription(
        String(j.description ?? "")
      );
      const createdBy = j.created_by ? String(j.created_by) : "";
      return {
        id: String(j.id),
        journalNo: String(j.journal_no ?? ""),
        entryDate: String(j.entry_date ?? getTodayDateStringWIB()),
        category: parsedDesc.category,
        description: parsedDesc.description,
        amount: Number(j.amount ?? 0),
        createdAt: String(j.created_at ?? nowIso),
        actorName: profileNameMap.get(createdBy) ?? staff.fullName,
      };
    });

  const bookkeepingEntries = mapJournalRowsToBookkeepingEntries({
    rows: rawJournalRows,
    profileNameMap,
    fallbackActorName: staff.fullName,
    fallbackDate: getTodayDateStringWIB(),
  });

  const recentReports = shiftHistoryRes.reports;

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
      isShiftOpen:
        rawOutlet.is_shift_open === undefined || rawOutlet.is_shift_open === null
          ? true
          : Boolean(rawOutlet.is_shift_open),
    },
    staffNames,
    currentMetrics,
    salesMetrics,
    recentReports,
    recentReportsRange,
    shiftBookkeepingEntries,
    transferBookkeepingEntries,
    bookkeepingEntries,
    bookkeepingRange,
    cashAdjustmentClosedShifts: cashAdjustmentRes.closedShifts,
    cashAdjustmentRange,
    expenseCategories: expenseCategoryState.categories,
    expenseCategoryTableReady: expenseCategoryState.tableReady,
    shiftOpnameItems: [],
    activeDraft,
    draftTableReady,
    printerStations,
  };
}

/**
 * Server Action: Memuat riwayat closing shift (tutup shift) sesuai rentang tanggal WIB
 * agar beban load halaman tetap ringan dan user tetap bisa menelusuri riwayat tanggal lain.
 */
export async function getShiftClosingHistoryByRangeAction(rawInput: {
  startDate: string;
  endDate: string;
}): Promise<
  ActionResult & {
    reports?: SavedShiftClosingReport[];
    range?: { startDate: string; endDate: string };
  }
> {
  const parsed = transferBookkeepingRangeSchema.safeParse(rawInput);
  if (!parsed.success) {
    return {
      ok: false,
      message:
        parsed.error.issues[0]?.message ?? "Rentang tanggal tidak valid.",
    };
  }

  const { startDate, endDate } = normalizeDateRangeOrder(
    parsed.data.startDate,
    parsed.data.endDate
  );

  const staff = await requireStaffRole(["owner", "cashier"]);
  const admin = createSupabaseAdminClient();

  await syncLegacyTransferBookkeepingToCashInternal({
    admin,
    outletId: staff.outletId,
    actorUserId: staff.userId,
    actorRole: staff.role,
  });

  const res = await fetchSavedShiftClosingReportsInRange(
    admin,
    staff.outletId,
    startDate,
    endDate
  );

  if (!res.ok) {
    return {
      ok: false,
      message: `Gagal memuat riwayat closing shift: ${res.errorMessage ?? "Kesalahan tidak diketahui"}`,
    };
  }

  return {
    ok: true,
    message: `Memuat ${res.reports.length} riwayat closing shift (${startDate} s/d ${endDate}).`,
    reports: res.reports,
    range: { startDate, endDate },
  };
}

/**
 * Server Action: Memuat ulang daftar Input Pembukuan Transfer (TF) berdasarkan rentang tanggal WIB
 * agar subtotal per hari & grand total otomatis menyesuaikan periode yang dipilih.
 */
export async function getTransferBookkeepingByRangeAction(rawInput: {
  startDate: string;
  endDate: string;
}): Promise<
  ActionResult & {
    entries?: TransferBookkeepingEntryView[];
    bookkeepingEntries?: BookkeepingEntryView[];
    range?: { startDate: string; endDate: string };
  }
> {
  const parsed = transferBookkeepingRangeSchema.safeParse(rawInput);
  if (!parsed.success) {
    return {
      ok: false,
      message: parsed.error.issues[0]?.message ?? "Rentang tanggal tidak valid.",
    };
  }

  const startDate =
    parsed.data.startDate <= parsed.data.endDate
      ? parsed.data.startDate
      : parsed.data.endDate;
  const endDate =
    parsed.data.startDate <= parsed.data.endDate
      ? parsed.data.endDate
      : parsed.data.startDate;

  const staff = await requireStaffRole(["owner", "cashier"]);
  const admin = createSupabaseAdminClient();

  const [journalsRes, profilesRes] = await Promise.all([
    admin
      .from("accounting_journals")
      .select(
        "id, journal_no, entry_date, description, debit_account, credit_account, amount, source_type, created_by, created_at"
      )
      .eq("outlet_id", staff.outletId)
      .gte("entry_date", startDate)
      .lte("entry_date", endDate)
      .order("entry_date", { ascending: false })
      .order("created_at", { ascending: false })
      .limit(1000),
    admin
      .from("profiles")
      .select("id, full_name")
      .eq("outlet_id", staff.outletId),
  ]);

  if (journalsRes.error) {
    return {
      ok: false,
      message: `Gagal memuat pembukuan: ${journalsRes.error.message}`,
    };
  }

  const profileNameMap = new Map<string, string>();
  for (const p of (profilesRes.data ?? []) as Array<Record<string, unknown>>) {
    const pid = String(p.id ?? "");
    const fname = String(p.full_name ?? "").trim();
    if (pid && fname) profileNameMap.set(pid, fname);
  }

  const rawRows = (journalsRes.data ?? []) as Array<Record<string, unknown>>;
  const entries: TransferBookkeepingEntryView[] = rawRows
    .filter((j) => String(j.credit_account ?? "") === "Bank / Transfer")
    .map((j) => {
      const parsedDesc = parseTransferBookkeepingDescription(
        String(j.description ?? "")
      );
      const createdBy = j.created_by ? String(j.created_by) : "";
      return {
        id: String(j.id),
        journalNo: String(j.journal_no ?? ""),
        entryDate: String(j.entry_date ?? startDate),
        category: parsedDesc.category,
        description: parsedDesc.description,
        amount: Number(j.amount ?? 0),
        createdAt: String(j.created_at ?? new Date().toISOString()),
        actorName: profileNameMap.get(createdBy) ?? staff.fullName,
      };
    });

  const bookkeepingEntries = mapJournalRowsToBookkeepingEntries({
    rows: rawRows,
    profileNameMap,
    fallbackActorName: staff.fullName,
    fallbackDate: startDate,
  });

  return {
    ok: true,
    message: `Memuat ${bookkeepingEntries.length} entri pembukuan (${startDate} s/d ${endDate}).`,
    entries,
    bookkeepingEntries,
    range: { startDate, endDate },
  };
}

export async function createBookkeepingEntryAction(rawInput: {
  entryDate?: string;
  direction: BookkeepingDirection;
  method: BookkeepingMethod;
  category: string;
  description: string;
  amount: number;
}): Promise<ActionResult & { entry?: BookkeepingEntryView }> {
  const parsed = createBookkeepingEntrySchema.safeParse(rawInput);
  if (!parsed.success) {
    return {
      ok: false,
      message:
        parsed.error.issues[0]?.message ?? "Data pembukuan tidak valid.",
    };
  }

  const staff = await requireStaffRole(["owner", "cashier"]);
  if (parsed.data.direction === "capital" && staff.role !== "owner") {
    return {
      ok: false,
      message: "Setoran Modal Pemilik hanya dapat dicatat oleh Owner.",
    };
  }

  const hdrs = await headers();
  const forwardedFor = hdrs.get("x-forwarded-for");
  const ip =
    (forwardedFor ? forwardedFor.split(",")[0]?.trim() : null) ??
    hdrs.get("x-real-ip") ??
    "127.0.0.1";
  const device = hdrs.get("user-agent") ?? "cashier-browser";

  const admin = createSupabaseAdminClient();
  const wibDate = parsed.data.entryDate ?? getTodayDateStringWIB();
  const compactDate = wibDate.replace(/-/g, "");
  const randPart = String(Math.floor(1000 + Math.random() * 9000));
  const prefix =
    parsed.data.direction === "income"
      ? "JV-IN"
      : parsed.data.direction === "capital"
        ? "JV-CAP"
        : parsed.data.method === "transfer"
          ? "JV-TF"
          : "JV-OUT";
  const journalNo = `${prefix}-${compactDate}-${randPart}`;

  const mapping = mapBookkeepingEntryToAccounting({
    direction: parsed.data.direction,
    method: parsed.data.method,
    category: parsed.data.category,
  });
  const formattedDesc = formatBookkeepingDescription({
    direction: parsed.data.direction,
    method: parsed.data.method,
    category: parsed.data.category,
    description: parsed.data.description,
  });

  await admin.rpc("set_audit_context", {
    p_user_id: staff.userId,
    p_role: staff.role,
    p_device: device,
    p_ip: ip,
    p_reason: `Input Pembukuan (${parsed.data.direction}, ${parsed.data.category}, ${wibDate}): ${parsed.data.description} (${formatRupiah(parsed.data.amount)})`,
  });

  const { data: inserted, error: insErr } = await admin
    .from("accounting_journals")
    .insert({
      outlet_id: staff.outletId,
      journal_no: journalNo,
      entry_date: wibDate,
      description: formattedDesc,
      debit_account: mapping.debitAccount,
      credit_account: mapping.creditAccount,
      amount: parsed.data.amount,
      source_type: mapping.sourceType,
      reference_id: "BOOKKEEPING-2WAY",
      created_by: staff.userId,
    })
    .select(
      "id, journal_no, entry_date, source_type, amount, created_at"
    )
    .single();

  if (insErr || !inserted) {
    return {
      ok: false,
      message: `Gagal menyimpan pembukuan: ${insErr?.message ?? "Unknown error"}`,
    };
  }

  revalidatePath("/closing-shift", "layout");
  revalidatePath("/kasir");
  revalidatePath("/dashboard/keuangan");
  revalidatePath("/dashboard");

  return {
    ok: true,
    message: `Pembukuan ${String(inserted.journal_no)} (${formatRupiah(parsed.data.amount)}) tersimpan & sinkron ke Laporan Keuangan.`,
    entry: {
      id: String(inserted.id),
      journalNo: String(inserted.journal_no),
      entryDate: String(inserted.entry_date),
      direction: parsed.data.direction,
      method: parsed.data.method,
      category: parsed.data.category,
      description: parsed.data.description,
      amount: Number(inserted.amount),
      sourceType: inserted.source_type as AccountingJournalSourceType,
      createdAt: String(inserted.created_at),
      actorName: staff.fullName,
      editable: true,
    },
  };
}

export async function updateBookkeepingEntryAction(rawInput: {
  id: string;
  entryDate: string;
  direction: BookkeepingDirection;
  method: BookkeepingMethod;
  category: string;
  description: string;
  amount: number;
}): Promise<ActionResult & { entry?: BookkeepingEntryView }> {
  const parsed = updateBookkeepingEntrySchema.safeParse(rawInput);
  if (!parsed.success) {
    return {
      ok: false,
      message:
        parsed.error.issues[0]?.message ?? "Data pembaruan pembukuan tidak valid.",
    };
  }

  const staff = await requireStaffRole(["owner", "cashier"]);
  if (parsed.data.direction === "capital" && staff.role !== "owner") {
    return {
      ok: false,
      message: "Setoran Modal Pemilik hanya dapat dikelola oleh Owner.",
    };
  }

  const hdrs = await headers();
  const forwardedFor = hdrs.get("x-forwarded-for");
  const ip =
    (forwardedFor ? forwardedFor.split(",")[0]?.trim() : null) ??
    hdrs.get("x-real-ip") ??
    "127.0.0.1";
  const device = hdrs.get("user-agent") ?? "cashier-browser";

  const admin = createSupabaseAdminClient();
  const { data: existing } = await admin
    .from("accounting_journals")
    .select("id, journal_no, source_type")
    .eq("id", parsed.data.id)
    .eq("outlet_id", staff.outletId)
    .maybeSingle();

  if (!existing) {
    return { ok: false, message: "Entri pembukuan tidak ditemukan di cabang ini." };
  }
  if (
    !isEditableManualJournal({
      journal_no: String(existing.journal_no),
      source_type: String(existing.source_type) as AccountingJournalSourceType,
    })
  ) {
    return {
      ok: false,
      message: "Jurnal otomatis dari transaksi POS/Gudang tidak dapat diubah.",
    };
  }

  const mapping = mapBookkeepingEntryToAccounting({
    direction: parsed.data.direction,
    method: parsed.data.method,
    category: parsed.data.category,
  });
  const formattedDesc = formatBookkeepingDescription({
    direction: parsed.data.direction,
    method: parsed.data.method,
    category: parsed.data.category,
    description: parsed.data.description,
  });

  await admin.rpc("set_audit_context", {
    p_user_id: staff.userId,
    p_role: staff.role,
    p_device: device,
    p_ip: ip,
    p_reason: `Edit Pembukuan ${String(existing.journal_no)} (${parsed.data.direction}, ${parsed.data.category}, ${parsed.data.entryDate}): ${parsed.data.description} -> ${formatRupiah(parsed.data.amount)}`,
  });

  const { data: updated, error: updErr } = await admin
    .from("accounting_journals")
    .update({
      entry_date: parsed.data.entryDate,
      description: formattedDesc,
      debit_account: mapping.debitAccount,
      credit_account: mapping.creditAccount,
      amount: parsed.data.amount,
      source_type: mapping.sourceType,
    })
    .eq("id", parsed.data.id)
    .eq("outlet_id", staff.outletId)
    .select("id, journal_no, entry_date, source_type, amount, created_at")
    .single();

  if (updErr || !updated) {
    return {
      ok: false,
      message: `Gagal memperbarui entri pembukuan: ${updErr?.message ?? "Unknown error"}`,
    };
  }

  revalidatePath("/closing-shift", "layout");
  revalidatePath("/kasir");
  revalidatePath("/dashboard/keuangan");
  revalidatePath("/dashboard");

  return {
    ok: true,
    message: `Pembukuan ${String(updated.journal_no)} berhasil diperbarui.`,
    entry: {
      id: String(updated.id),
      journalNo: String(updated.journal_no),
      entryDate: String(updated.entry_date),
      direction: parsed.data.direction,
      method: parsed.data.method,
      category: parsed.data.category,
      description: parsed.data.description,
      amount: Number(updated.amount),
      sourceType: updated.source_type as AccountingJournalSourceType,
      createdAt: String(updated.created_at),
      actorName: staff.fullName,
      editable: true,
    },
  };
}

export async function deleteBookkeepingEntryAction(rawInput: {
  id: string;
}): Promise<ActionResult> {
  const parsed = deleteTransferBookkeepingSchema.safeParse(rawInput);
  if (!parsed.success) {
    return { ok: false, message: "ID entri pembukuan tidak valid." };
  }

  const staff = await requireStaffRole(["owner", "cashier"]);
  const hdrs = await headers();
  const forwardedFor = hdrs.get("x-forwarded-for");
  const ip =
    (forwardedFor ? forwardedFor.split(",")[0]?.trim() : null) ??
    hdrs.get("x-real-ip") ??
    "127.0.0.1";
  const device = hdrs.get("user-agent") ?? "cashier-browser";

  const admin = createSupabaseAdminClient();
  const { data: existing } = await admin
    .from("accounting_journals")
    .select("id, journal_no, source_type, amount")
    .eq("id", parsed.data.id)
    .eq("outlet_id", staff.outletId)
    .maybeSingle();

  if (!existing) {
    return { ok: false, message: "Entri pembukuan tidak ditemukan." };
  }
  if (
    !isEditableManualJournal({
      journal_no: String(existing.journal_no),
      source_type: String(existing.source_type) as AccountingJournalSourceType,
    })
  ) {
    return {
      ok: false,
      message: "Jurnal otomatis dari transaksi POS/Gudang tidak dapat dihapus.",
    };
  }

  await admin.rpc("set_audit_context", {
    p_user_id: staff.userId,
    p_role: staff.role,
    p_device: device,
    p_ip: ip,
    p_reason: `Hapus Pembukuan ${String(existing.journal_no)} (${formatRupiah(Number(existing.amount ?? 0))})`,
  });

  const { error: delErr } = await admin
    .from("accounting_journals")
    .delete()
    .eq("id", parsed.data.id)
    .eq("outlet_id", staff.outletId);

  if (delErr) {
    return {
      ok: false,
      message: `Gagal menghapus entri pembukuan: ${delErr.message}`,
    };
  }

  revalidatePath("/closing-shift", "layout");
  revalidatePath("/kasir");
  revalidatePath("/dashboard/keuangan");
  revalidatePath("/dashboard");

  return {
    ok: true,
    message: `Entri pembukuan ${String(existing.journal_no)} berhasil dihapus.`,
  };
}

/**
 * Server Action: Memuat riwayat Pemasukan & Pengeluaran Kas Shift dari laporan tutup shift
 * pada rentang tanggal kalender WIB terpilih.
 */
export async function getShiftCashAdjustmentsByRangeAction(rawInput: {
  startDate: string;
  endDate: string;
}): Promise<
  ActionResult & {
    closedShifts?: ClosedShiftAdjustmentSource[];
    range?: { startDate: string; endDate: string };
  }
> {
  const parsed = transferBookkeepingRangeSchema.safeParse(rawInput);
  if (!parsed.success) {
    return {
      ok: false,
      message:
        parsed.error.issues[0]?.message ?? "Rentang tanggal tidak valid.",
    };
  }

  const { startDate, endDate } = normalizeDateRangeOrder(
    parsed.data.startDate,
    parsed.data.endDate
  );

  const staff = await requireStaffRole(["owner", "cashier"]);
  const admin = createSupabaseAdminClient();

  const res = await fetchClosedShiftAdjustmentSourcesInRange(
    admin,
    staff.outletId,
    startDate,
    endDate
  );

  if (!res.ok) {
    return {
      ok: false,
      message: `Gagal memuat riwayat kas shift: ${res.errorMessage ?? "Kesalahan tidak diketahui"}`,
    };
  }

  return {
    ok: true,
    message: `Memuat riwayat kas shift dari ${res.closedShifts.length} tutup shift (${startDate} s/d ${endDate}).`,
    closedShifts: res.closedShifts,
    range: { startDate, endDate },
  };
}

/**
 * Server Action: Menyimpan/memperbarui Draft Aktif Closing Shift per outlet agar kasir
 * bisa menyimpan berkali-kali (kas awal pagi, pemasukan, pengeluaran, dan penutup akhir).
 */
export async function saveShiftDraftAction(rawInput: {
  shiftInCashierName?: string;
  shiftOutCashierName?: string;
  shiftStartIso?: string | null;
  shiftEndIso?: string | null;
  openingCash: number;
  actualClosingCash: number | null;
  closingNotes: string;
  incomes: ShiftCashIncomeItem[];
  expenses: ShiftExpenseItem[];
  markShiftOpen?: boolean;
}): Promise<
  ActionResult & {
    draft?: ShiftClosingDraftData;
    metrics?: ShiftTransactionMetrics;
    isShiftOpen?: boolean;
  }
> {
  const parsed = saveShiftDraftSchema.safeParse(rawInput);
  if (!parsed.success) {
    return {
      ok: false,
      message:
        parsed.error.issues[0]?.message ?? "Data draft Closing Shift tidak valid.",
    };
  }

  const staff = await requireStaffRole(["owner", "cashier"]);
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
    p_reason: `Simpan draft Closing Shift (Kas Awal ${formatRupiah(parsed.data.openingCash)})`,
  });

  const { data: upserted, error: upsertErr } = await admin
    .from("cashier_shift_drafts")
    .upsert(
      {
        outlet_id: staff.outletId,
        shift_in_cashier_name: parsed.data.shiftInCashierName,
        shift_out_cashier_name: parsed.data.shiftOutCashierName,
        shift_start_iso: parsed.data.shiftStartIso,
        shift_end_iso: parsed.data.shiftEndIso,
        opening_cash: parsed.data.openingCash,
        actual_closing_cash: parsed.data.actualClosingCash,
        closing_notes: parsed.data.closingNotes,
        incomes: parsed.data.incomes,
        expenses: parsed.data.expenses,
        updated_by: staff.userId,
      },
      { onConflict: "outlet_id" }
    )
    .select("*")
    .single();

  if (upsertErr || !upserted) {
    const errMsg = upsertErr?.message ?? "Gagal menyimpan draft Closing Shift.";
    const isMissingTable =
      errMsg.toLowerCase().includes("cashier_shift_drafts") ||
      errMsg.toLowerCase().includes("schema cache") ||
      errMsg.toLowerCase().includes("relation");
    return {
      ok: false,
      message: isMissingTable
        ? "Tabel draft Closing Shift belum dibuat di database. Jalankan migrasi 0019 terlebih dahulu."
        : `Gagal menyimpan draft Closing Shift: ${errMsg}`,
    };
  }

  const nowIso = new Date().toISOString();
  const todayStartIso = getTodayStartIsoWIB();
  const fallbackDraft = buildDefaultShiftDraft({
    defaultInCashierName: staff.fullName,
    defaultOutCashierName: staff.fullName,
    defaultStartIso: todayStartIso,
  });

  const draft = normalizeShiftDraftRow(
    upserted as Record<string, unknown>,
    fallbackDraft,
    staff.fullName
  );

  const metrics = await computeShiftTransactionMetrics({
    outletId: staff.outletId,
    shiftStartIso: draft.shiftStartIso,
    shiftEndIso: draft.shiftEndIso ?? nowIso,
  });

  if (parsed.data.markShiftOpen) {
    try {
      await admin
        .from("outlets")
        .update({
          is_shift_open: true,
          shift_opened_at: nowIso,
          shift_opened_by: staff.userId,
          shift_closed_at: null,
        })
        .eq("id", staff.outletId);
      revalidateOutletCatalogCache(staff.outletId);
    } catch {
      // Abaikan jika kolom is_shift_open belum dimigrasi
    }
  }

  revalidatePath("/closing-shift", "layout");
  revalidatePath("/order-manual");
  revalidatePath("/kasir");
  return {
    ok: true,
    message: parsed.data.markShiftOpen
      ? `Kas Awal (${formatRupiah(draft.openingCash)}) tersimpan! Shift kasir kini DIBUKA dan pesanan pelanggan diaktifkan.`
      : `Draft Closing Shift tersimpan (Kas Awal ${formatRupiah(draft.openingCash)}).`,
    draft,
    metrics,
    isShiftOpen: parsed.data.markShiftOpen ? true : undefined,
  };
}

/**
 * Server Action: Simpan Input Pembukuan pengeluaran via Transfer (TF) langsung ke
 * `accounting_journals` untuk outlet staf aktif, tanpa memotong kas fisik laci.
 */
export async function createTransferBookkeepingExpenseAction(rawInput: {
  entryDate?: string;
  category: ShiftExpenseCategory;
  description: string;
  amount: number;
}): Promise<ActionResult & { entry?: TransferBookkeepingEntryView }> {
  const parsed = createTransferBookkeepingSchema.safeParse(rawInput);
  if (!parsed.success) {
    return {
      ok: false,
      message:
        parsed.error.issues[0]?.message ?? "Data pembukuan transfer tidak valid.",
    };
  }

  const staff = await requireStaffRole(["owner", "cashier"]);
  const hdrs = await headers();
  const forwardedFor = hdrs.get("x-forwarded-for");
  const ip =
    (forwardedFor ? forwardedFor.split(",")[0]?.trim() : null) ??
    hdrs.get("x-real-ip") ??
    "127.0.0.1";
  const device = hdrs.get("user-agent") ?? "cashier-browser";

  const admin = createSupabaseAdminClient();
  const mapping = mapShiftExpenseCategoryToAccounting(parsed.data.category);
  const wibDate = parsed.data.entryDate ?? getTodayDateStringWIB();
  const compactDate = wibDate.replace(/-/g, "");
  const randPart = String(Math.floor(1000 + Math.random() * 9000));
  const journalNo = `JV-TF-${compactDate}-${randPart}`;
  const formattedDesc = formatTransferBookkeepingDescription({
    category: parsed.data.category,
    description: parsed.data.description,
  });

  const auditReason = `Input Pembukuan TF (${parsed.data.category}, ${wibDate}): ${parsed.data.description} (${formatRupiah(parsed.data.amount)})`;
  await admin.rpc("set_audit_context", {
    p_user_id: staff.userId,
    p_role: staff.role,
    p_device: device,
    p_ip: ip,
    p_reason: auditReason,
  });

  const { data: inserted, error: insErr } = await admin
    .from("accounting_journals")
    .insert({
      outlet_id: staff.outletId,
      journal_no: journalNo,
      entry_date: wibDate,
      description: formattedDesc,
      debit_account: mapping.debitAccount,
      credit_account: mapping.creditAccount,
      amount: parsed.data.amount,
      source_type: mapping.sourceType,
      reference_id: "SHIFT-TF",
      created_by: staff.userId,
    })
    .select("id, journal_no, entry_date, amount, created_at")
    .single();

  if (insErr || !inserted) {
    return {
      ok: false,
      message: `Gagal menyimpan pembukuan transfer: ${insErr?.message ?? "Unknown error"}`,
    };
  }

  revalidatePath("/closing-shift", "layout");
  revalidatePath("/kasir");
  revalidatePath("/dashboard/keuangan");
  revalidatePath("/dashboard");

  return {
    ok: true,
    message: `Pembukuan TF ${String(inserted.journal_no)} (${formatRupiah(parsed.data.amount)}) tersimpan permanen.`,
    entry: {
      id: String(inserted.id),
      journalNo: String(inserted.journal_no),
      entryDate: String(inserted.entry_date),
      category: parsed.data.category,
      description: parsed.data.description,
      amount: Number(inserted.amount),
      createdAt: String(inserted.created_at),
      actorName: staff.fullName,
    },
  };
}

/**
 * Server Action: Memperbarui entri Pembukuan Transfer (TF) yang sudah tersimpan
 * (ubah tanggal, kategori, keterangan, maupun nominal) dengan jejak audit lengkap.
 */
export async function updateTransferBookkeepingExpenseAction(rawInput: {
  id: string;
  entryDate: string;
  category: ShiftExpenseCategory;
  description: string;
  amount: number;
}): Promise<ActionResult & { entry?: TransferBookkeepingEntryView }> {
  const parsed = updateTransferBookkeepingSchema.safeParse(rawInput);
  if (!parsed.success) {
    return {
      ok: false,
      message:
        parsed.error.issues[0]?.message ?? "Data pembaruan pembukuan tidak valid.",
    };
  }

  const staff = await requireStaffRole(["owner", "cashier"]);
  const hdrs = await headers();
  const forwardedFor = hdrs.get("x-forwarded-for");
  const ip =
    (forwardedFor ? forwardedFor.split(",")[0]?.trim() : null) ??
    hdrs.get("x-real-ip") ??
    "127.0.0.1";
  const device = hdrs.get("user-agent") ?? "cashier-browser";

  const admin = createSupabaseAdminClient();
  const { data: existing, error: fetchErr } = await admin
    .from("accounting_journals")
    .select("id, journal_no, entry_date, description, amount, created_by, created_at")
    .eq("id", parsed.data.id)
    .eq("outlet_id", staff.outletId)
    .eq("credit_account", "Bank / Transfer")
    .maybeSingle();

  if (fetchErr || !existing) {
    return {
      ok: false,
      message: "Entri pembukuan transfer tidak ditemukan di cabang ini.",
    };
  }

  const mapping = mapShiftExpenseCategoryToAccounting(parsed.data.category);
  const formattedDesc = formatTransferBookkeepingDescription({
    category: parsed.data.category,
    description: parsed.data.description,
  });

  const auditReason = `Edit Pembukuan TF ${String(existing.journal_no)} (${parsed.data.category}, ${parsed.data.entryDate}): ${parsed.data.description} -> ${formatRupiah(parsed.data.amount)}`;
  await admin.rpc("set_audit_context", {
    p_user_id: staff.userId,
    p_role: staff.role,
    p_device: device,
    p_ip: ip,
    p_reason: auditReason,
  });

  const { data: updated, error: updErr } = await admin
    .from("accounting_journals")
    .update({
      entry_date: parsed.data.entryDate,
      description: formattedDesc,
      debit_account: mapping.debitAccount,
      amount: parsed.data.amount,
      source_type: mapping.sourceType,
    })
    .eq("id", parsed.data.id)
    .eq("outlet_id", staff.outletId)
    .eq("credit_account", "Bank / Transfer")
    .select("id, journal_no, entry_date, amount, created_at")
    .single();

  if (updErr || !updated) {
    return {
      ok: false,
      message: `Gagal memperbarui pembukuan transfer: ${updErr?.message ?? "Unknown error"}`,
    };
  }

  revalidatePath("/closing-shift", "layout");
  revalidatePath("/kasir");
  revalidatePath("/dashboard/keuangan");
  revalidatePath("/dashboard");

  return {
    ok: true,
    message: `Pembukuan TF ${String(updated.journal_no)} berhasil diperbarui.`,
    entry: {
      id: String(updated.id),
      journalNo: String(updated.journal_no),
      entryDate: String(updated.entry_date),
      category: parsed.data.category,
      description: parsed.data.description,
      amount: Number(updated.amount),
      createdAt: String(updated.created_at),
      actorName: staff.fullName,
    },
  };
}

/**
 * Server Action: Menghapus entri Pembukuan Transfer (TF) yang keliru diinput
 * (tercatat ke audit_logs melalui trigger DB).
 */
export async function deleteTransferBookkeepingExpenseAction(rawInput: {
  id: string;
}): Promise<ActionResult> {
  const parsed = deleteTransferBookkeepingSchema.safeParse(rawInput);
  if (!parsed.success) {
    return { ok: false, message: "ID entri pembukuan tidak valid." };
  }

  const staff = await requireStaffRole(["owner", "cashier"]);
  const hdrs = await headers();
  const forwardedFor = hdrs.get("x-forwarded-for");
  const ip =
    (forwardedFor ? forwardedFor.split(",")[0]?.trim() : null) ??
    hdrs.get("x-real-ip") ??
    "127.0.0.1";
  const device = hdrs.get("user-agent") ?? "cashier-browser";

  const admin = createSupabaseAdminClient();
  const { data: existing } = await admin
    .from("accounting_journals")
    .select("id, journal_no, description, amount")
    .eq("id", parsed.data.id)
    .eq("outlet_id", staff.outletId)
    .eq("credit_account", "Bank / Transfer")
    .maybeSingle();

  if (!existing) {
    return { ok: false, message: "Entri pembukuan tidak ditemukan." };
  }

  await admin.rpc("set_audit_context", {
    p_user_id: staff.userId,
    p_role: staff.role,
    p_device: device,
    p_ip: ip,
    p_reason: `Hapus entri Pembukuan TF ${String(existing.journal_no)} (${formatRupiah(Number(existing.amount ?? 0))})`,
  });

  const { error: delErr } = await admin
    .from("accounting_journals")
    .delete()
    .eq("id", parsed.data.id)
    .eq("outlet_id", staff.outletId)
    .eq("credit_account", "Bank / Transfer");

  if (delErr) {
    return {
      ok: false,
      message: `Gagal menghapus entri pembukuan: ${delErr.message}`,
    };
  }

  revalidatePath("/closing-shift", "layout");
  revalidatePath("/kasir");
  revalidatePath("/dashboard/keuangan");
  revalidatePath("/dashboard");

  return {
    ok: true,
    message: `Entri pembukuan ${String(existing.journal_no)} berhasil dihapus.`,
  };
}

/**
 * Server Action: Menyimpan Laporan Tutupan Shift Kasir ke audit_logs & mengembalikan data struk siap cetak.
 */
export async function saveShiftClosingReportAction(rawInput: {
  shiftInCashierName: string;
  shiftOutCashierName: string;
  shiftStartIso: string;
  shiftEndIso: string;
  openingCash: number;
  actualClosingCash: number;
  closingNotes: string;
  incomes?: ShiftCashIncomeItem[];
  expenses: ShiftExpenseItem[];
}): Promise<ActionResult & { report?: SavedShiftClosingReport }> {
  const parsed = saveShiftClosingSchema.safeParse(rawInput);
  if (!parsed.success) {
    return {
      ok: false,
      message:
        parsed.error.issues[0]?.message ?? "Data tutupan shift tidak valid.",
    };
  }

  const staff = await requireStaffRole(["owner", "cashier"]);
  const hdrs = await headers();
  const forwardedFor = hdrs.get("x-forwarded-for");
  const ip =
    (forwardedFor ? forwardedFor.split(",")[0]?.trim() : null) ??
    hdrs.get("x-real-ip") ??
    "127.0.0.1";
  const device = hdrs.get("user-agent") ?? "cashier-browser";

  const admin = createSupabaseAdminClient();
  const [outletRes, metrics, shiftBookkeepingEntries] = await Promise.all([
    admin
      .from("outlets")
      .select("id, name, address")
      .eq("id", staff.outletId)
      .single(),
    computeShiftTransactionMetrics({
      outletId: staff.outletId,
      shiftStartIso: parsed.data.shiftStartIso,
      shiftEndIso: parsed.data.shiftEndIso,
    }),
    fetchManualBookkeepingEntriesInWindow({
      admin,
      outletId: staff.outletId,
      shiftStartIso: parsed.data.shiftStartIso,
      shiftEndIso: parsed.data.shiftEndIso,
      fallbackActorName: staff.fullName,
    }),
  ]);

  const outletRow = outletRes.data;
  const bkBreakdown = summarizeShiftBookkeepingEntries(shiftBookkeepingEntries);

  const snapshotCashInEntries = shiftBookkeepingEntries.filter(
    (entry) =>
      entry.method === "cash" &&
      (entry.direction === "income" || entry.direction === "capital")
  );
  const snapshotCashOutEntries = shiftBookkeepingEntries.filter(
    (entry) => entry.method === "cash" && entry.direction === "expense"
  );
  const snapshotTfIncomeEntries = shiftBookkeepingEntries.filter(
    (entry) =>
      entry.method === "transfer" &&
      (entry.direction === "income" || entry.direction === "capital")
  );
  const snapshotTransferEntries: TransferBookkeepingEntryView[] =
    shiftBookkeepingEntries
      .filter(
        (entry) => entry.method === "transfer" && entry.direction === "expense"
      )
      .map((entry) => ({
        id: entry.id,
        journalNo: entry.journalNo,
        entryDate: entry.entryDate,
        category: entry.category,
        description: entry.description,
        amount: entry.amount,
        createdAt: entry.createdAt,
        actorName: entry.actorName,
      }));
  const totalTransferExpenses = bkBreakdown.totalTransferExpense;

  const cashSummary = calculateShiftCashSummary({
    openingCash: parsed.data.openingCash,
    cashRevenue: metrics.cashRevenue,
    cashRefundTotal: metrics.cashRefundTotal,
    incomes: parsed.data.incomes,
    expenses: parsed.data.expenses,
    bookkeepingCashInTotal: bkBreakdown.totalCashIncome,
    bookkeepingCashOutTotal: bkBreakdown.totalCashExpense,
    actualClosingCash: parsed.data.actualClosingCash,
  });

  const closedAtIso = new Date().toISOString();
  const reportId = crypto.randomUUID();
  const datePart = closedAtIso.slice(0, 10).replace(/-/g, "");
  const randPart = String(Math.floor(1000 + Math.random() * 9000));
  const reportNo = `SHIFT-${datePart}-${randPart}`;

  const report: SavedShiftClosingReport = {
    reportId,
    reportNo,
    outletId: staff.outletId,
    outletName: String(outletRow?.name ?? "1621 GROUP"),
    outletAddress: (outletRow?.address as string | null) ?? null,
    shiftInCashierName: parsed.data.shiftInCashierName,
    shiftOutCashierName: parsed.data.shiftOutCashierName,
    shiftStartIso: parsed.data.shiftStartIso,
    shiftEndIso: parsed.data.shiftEndIso,
    closedAtIso,
    closedByUserId: staff.userId,
    openingCash: parsed.data.openingCash,
    cashRevenue: metrics.cashRevenue,
    qrisRevenue: metrics.qrisRevenue,
    cashRefundTotal: metrics.cashRefundTotal,
    totalIncomes: cashSummary.totalIncomes,
    totalExpenses: cashSummary.totalExpenses,
    totalBookkeepingCashIn: bkBreakdown.totalCashIncome,
    totalBookkeepingCashOut: bkBreakdown.totalCashExpense,
    totalTransferIncomes: bkBreakdown.totalTransferIncome,
    totalTransferExpenses,
    expectedClosingCash: cashSummary.expectedClosingCash,
    actualClosingCash: cashSummary.actualClosingCash,
    cashDifference: cashSummary.cashDifference,
    closingNotes: parsed.data.closingNotes,
    incomes: parsed.data.incomes,
    expenses: parsed.data.expenses,
    bookkeepingCashInEntries: snapshotCashInEntries,
    bookkeepingCashOutEntries: snapshotCashOutEntries,
    transferIncomeEntries: snapshotTfIncomeEntries,
    transferBookkeepingEntries: snapshotTransferEntries,
    metrics,
  };

  const reason = `Tutupan Shift ${reportNo} (${parsed.data.shiftInCashierName} -> ${parsed.data.shiftOutCashierName}) • Kas Akhir Aktual ${formatRupiah(parsed.data.actualClosingCash)}`;

  await admin.rpc("set_audit_context", {
    p_user_id: staff.userId,
    p_role: staff.role,
    p_device: device,
    p_ip: ip,
    p_reason: reason,
  });

  const { error: auditErr } = await admin.from("audit_logs").insert({
    outlet_id: staff.outletId,
    user_id: staff.userId,
    role: staff.role,
    device,
    ip,
    action: "shift.closed",
    entity: "cashier_shifts",
    entity_id: reportId,
    before: null,
    after: report as unknown as Record<string, unknown>,
    reason,
    prev_hash: "",
    hash: "",
  });

  if (auditErr) {
    return {
      ok: false,
      message: `Gagal menyimpan laporan tutupan shift: ${auditErr.message}`,
    };
  }

  // Sinkronkan pemasukan & pengeluaran kas laci shift ke accounting_journals agar masuk Laba Rugi & Arus Kas
  const entryDateWib = getTodayDateStringWIB(new Date(closedAtIso));
  const shiftAdjustmentJournals = buildShiftClosingJournalRows({
    outletId: staff.outletId,
    reportNo,
    entryDateWib,
    createdBy: staff.userId,
    incomes: parsed.data.incomes,
    expenses: parsed.data.expenses,
  });
  if (shiftAdjustmentJournals.length > 0) {
    await admin.from("accounting_journals").insert(shiftAdjustmentJournals);
  }

  try {
    await admin
      .from("cashier_shift_drafts")
      .upsert(
        {
          outlet_id: staff.outletId,
          shift_in_cashier_name: parsed.data.shiftOutCashierName,
          shift_out_cashier_name: parsed.data.shiftOutCashierName,
          shift_start_iso: null,
          shift_end_iso: null,
          opening_cash: 0,
          actual_closing_cash: null,
          closing_notes: DEFAULT_SHIFT_CLOSING_NOTES,
          incomes: [],
          expenses: [],
          updated_by: staff.userId,
        },
        { onConflict: "outlet_id" }
      );
  } catch {
    // Abaikan jika tabel migrasi 0019 belum dijalankan
  }

  try {
    await admin
      .from("outlets")
      .update({
        is_shift_open: false,
        shift_closed_at: closedAtIso,
        shift_closed_by: staff.userId,
      })
      .eq("id", staff.outletId);
    revalidateOutletCatalogCache(staff.outletId);
  } catch {
    // Abaikan jika kolom is_shift_open belum dimigrasi
  }

  revalidatePath("/closing-shift", "layout");
  revalidatePath("/order-manual");
  revalidatePath("/kasir");
  revalidatePath("/dashboard/audit");
  revalidatePath("/dashboard/keuangan");
  revalidatePath("/dashboard");

  return {
    ok: true,
    message: `Laporan Tutupan Shift #${reportNo} berhasil disimpan! Pesanan baru dinonaktifkan hingga Kas Awal shift berikutnya diinput.`,
    report,
  };
}

/**
 * Tambah kategori pengeluaran shift baru untuk cabang aktif.
 */
export async function createShiftExpenseCategoryAction(rawInput: {
  name: string;
}): Promise<
  ActionResult & {
    category?: ShiftExpenseCategoryOption;
    categories?: ShiftExpenseCategoryOption[];
  }
> {
  const parsed = createExpenseCategorySchema.safeParse(rawInput);
  if (!parsed.success) {
    return {
      ok: false,
      message:
        parsed.error.issues[0]?.message ?? "Nama kategori pengeluaran tidak valid.",
    };
  }

  const staff = await requireStaffRole(["owner", "cashier"]);
  const hdrs = await headers();
  const forwardedFor = hdrs.get("x-forwarded-for");
  const ip =
    (forwardedFor ? forwardedFor.split(",")[0]?.trim() : null) ??
    hdrs.get("x-real-ip") ??
    "127.0.0.1";
  const device = hdrs.get("user-agent") ?? "cashier-browser";

  const admin = createSupabaseAdminClient();
  const current = await fetchActiveOutletExpenseCategories(admin, staff.outletId);
  if (!current.tableReady) {
    return {
      ok: false,
      message:
        "Tabel kategori pengeluaran belum tersedia. Jalankan migrasi database 0020 terlebih dahulu.",
    };
  }

  const normalizedLower = parsed.data.name.toLowerCase();
  if (
    current.categories.some(
      (cat) => cat.name.trim().toLowerCase() === normalizedLower
    )
  ) {
    return {
      ok: false,
      message: `Kategori "${parsed.data.name}" sudah ada di cabang ini.`,
    };
  }

  await admin.rpc("set_audit_context", {
    p_user_id: staff.userId,
    p_role: staff.role,
    p_device: device,
    p_ip: ip,
    p_reason: `Tambah kategori pengeluaran shift: ${parsed.data.name}`,
  });

  const nextSortOrder =
    current.categories.reduce((max, c) => Math.max(max, c.sortOrder), 0) + 1;

  const { data: created, error } = await admin
    .from("shift_expense_categories")
    .insert({
      outlet_id: staff.outletId,
      name: parsed.data.name,
      sort_order: nextSortOrder,
      is_active: true,
    })
    .select("id, name, sort_order")
    .single();

  if (error || !created) {
    return {
      ok: false,
      message: `Gagal menambah kategori pengeluaran: ${error?.message ?? "Unknown error"}`,
    };
  }

  const refreshed = await fetchActiveOutletExpenseCategories(admin, staff.outletId);
  revalidatePath("/closing-shift", "layout");
  revalidatePath("/dashboard/audit");

  return {
    ok: true,
    message: `Kategori "${parsed.data.name}" berhasil ditambahkan.`,
    category: {
      id: String(created.id),
      name: String(created.name),
      sortOrder: Number(created.sort_order ?? nextSortOrder),
    },
    categories: refreshed.categories,
  };
}

/**
 * Hapus (soft delete) kategori pengeluaran shift untuk cabang aktif.
 */
export async function deleteShiftExpenseCategoryAction(rawInput: {
  id: string;
}): Promise<
  ActionResult & {
    categories?: ShiftExpenseCategoryOption[];
  }
> {
  const parsed = deleteExpenseCategorySchema.safeParse(rawInput);
  if (!parsed.success) {
    return {
      ok: false,
      message: parsed.error.issues[0]?.message ?? "ID kategori tidak valid.",
    };
  }

  const staff = await requireStaffRole(["owner", "cashier"]);
  const hdrs = await headers();
  const forwardedFor = hdrs.get("x-forwarded-for");
  const ip =
    (forwardedFor ? forwardedFor.split(",")[0]?.trim() : null) ??
    hdrs.get("x-real-ip") ??
    "127.0.0.1";
  const device = hdrs.get("user-agent") ?? "cashier-browser";

  const admin = createSupabaseAdminClient();
  const current = await fetchActiveOutletExpenseCategories(admin, staff.outletId);
  if (!current.tableReady) {
    return {
      ok: false,
      message:
        "Tabel kategori pengeluaran belum tersedia. Jalankan migrasi database 0020 terlebih dahulu.",
    };
  }

  await admin.rpc("set_audit_context", {
    p_user_id: staff.userId,
    p_role: staff.role,
    p_device: device,
    p_ip: ip,
    p_reason: "Soft delete kategori pengeluaran shift",
  });

  const { error } = await admin
    .from("shift_expense_categories")
    .update({
      is_active: false,
      deleted_at: new Date().toISOString(),
    })
    .eq("id", parsed.data.id)
    .eq("outlet_id", staff.outletId)
    .is("deleted_at", null);

  if (error) {
    return {
      ok: false,
      message: `Gagal menghapus kategori pengeluaran: ${error.message}`,
    };
  }

  const refreshed = await fetchActiveOutletExpenseCategories(admin, staff.outletId);
  revalidatePath("/closing-shift", "layout");
  revalidatePath("/dashboard/audit");

  return {
    ok: true,
    message: "Kategori pengeluaran berhasil dihapus.",
    categories: refreshed.categories,
  };
}

const shiftOpnameSchema = z.object({
  notes: z.string().trim().max(300).optional(),
  counts: z
    .array(
      z.object({
        ingredientId: z.string().uuid(),
        physicalQty: z.number().min(0),
      })
    )
    .min(1, "Minimal 1 barang dihitung untuk SO Shift."),
});

/**
 * Server Action: Stock Opname Shift langsung pada menu Closing Shift.
 * Memperbarui stok bahan baku outlet, mencatat Kartu Stok & laporan opname,
 * sekaligus menyinkronkan jumlah stok produk Menu & Kedai yang terhubung.
 */
export async function submitShiftStockOpnameAction(rawInput: {
  notes?: string;
  counts: Array<{ ingredientId: string; physicalQty: number }>;
}): Promise<ActionResult> {
  const parsed = shiftOpnameSchema.safeParse(rawInput);
  if (!parsed.success) {
    return {
      ok: false,
      message: parsed.error.issues[0]?.message ?? "Data SO Shift tidak valid.",
    };
  }

  const staff = await requireStaffRole(["owner", "cashier"]);
  const admin = createSupabaseAdminClient();
  const data = parsed.data;
  const todayWib = toWibDateString();

  const { data: dbIngs } = await admin
    .from("ingredients")
    .select("id, name, unit, current_stock, unit_cost, storage_stock")
    .eq("outlet_id", staff.outletId)
    .in(
      "id",
      data.counts.map((c) => c.ingredientId)
    )
    .is("deleted_at", null);

  const ingMap = new Map((dbIngs ?? []).map((i) => [String(i.id), i]));
  const itemsJson: Array<Record<string, unknown>> = [];
  const movementInserts: Array<Record<string, unknown>> = [];
  const updatePromises: Array<PromiseLike<unknown>> = [];
  let totalVarianceAmount = 0;

  for (const row of data.counts) {
    const dbIng = ingMap.get(row.ingredientId);
    if (!dbIng) continue;
    const sysQty = roundStockQty(Number(dbIng.current_stock ?? 0));
    const physQty = roundStockQty(row.physicalQty);
    const varianceQty = roundStockQty(physQty - sysQty);
    const unitCost = Number(dbIng.unit_cost ?? 0);
    const varianceAmount = roundRupiah(varianceQty * unitCost);
    totalVarianceAmount += varianceAmount;

    itemsJson.push({
      ingredient_id: String(dbIng.id),
      ingredient_name: String(dbIng.name),
      unit: String(dbIng.unit),
      system_qty: sysQty,
      physical_qty: physQty,
      variance_qty: varianceQty,
      unit_cost: unitCost,
      variance_amount: varianceAmount,
    });

    if (varianceQty !== 0) {
      const storageAfter = reconcileStorageStockWithPhysicalTotal({
        currentStorage: dbIng.storage_stock as IngredientStorageStock | null,
        physicalTotal: physQty,
      });
      updatePromises.push(
        admin
          .from("ingredients")
          .update({
            current_stock: physQty,
            storage_stock: storageAfter,
          })
          .eq("id", String(dbIng.id))
          .eq("outlet_id", staff.outletId)
      );
      movementInserts.push({
        outlet_id: staff.outletId,
        ingredient_id: String(dbIng.id),
        movement_type: "opname_adjustment",
        qty_delta: varianceQty,
        stock_before: sysQty,
        stock_after: physQty,
        unit_cost: unitCost,
        total_cost: varianceAmount,
        location: "Gudang Utama",
        reference_type: "shift_opname",
        reference_no: `SO-SHF-${todayWib.slice(2).replace(/-/g, "")}`,
        notes: data.notes || "Penyesuaian Stock Opname Shift Kasir",
        created_by: staff.userId,
        created_by_name: staff.fullName,
      });
    }

    // Sinkronkan jumlah stok produk Menu & Kedai jika terhubung ke bahan ini
    const roundedProductStock = Math.max(0, Math.round(physQty));
    updatePromises.push(
      admin
        .from("products")
        .update({
          stock_qty: roundedProductStock,
          is_available: roundedProductStock > 0,
        })
        .eq("outlet_id", staff.outletId)
        .eq("linked_ingredient_id", String(dbIng.id))
        .is("deleted_at", null)
    );
  }

  if (itemsJson.length === 0) {
    return { ok: false, message: "Tidak ada item bahan yang valid untuk SO Shift." };
  }

  const opnameNo = `SO-SHF-${todayWib.slice(2).replace(/-/g, "")}-${Math.floor(
    1000 + Math.random() * 9000
  )}`;

  await Promise.all([
    ...updatePromises,
    movementInserts.length > 0
      ? admin.from("stock_movements").insert(movementInserts)
      : Promise.resolve({ error: null }),
    admin.from("stock_opnames").insert({
      outlet_id: staff.outletId,
      opname_no: opnameNo,
      opname_date: todayWib,
      status: "approved",
      items_json: itemsJson,
      total_variance_amount: totalVarianceAmount,
      notes: data.notes || "SO Shift Closing Kasir",
      submitted_by_name: staff.fullName,
      approved_by_name: staff.fullName,
      approved_at: new Date().toISOString(),
      created_by: staff.userId,
    }),
  ]);

  revalidateOutletCatalogCache(staff.outletId);
  revalidatePath("/closing-shift", "layout");
  revalidatePath("/dashboard/inventory");
  revalidatePath("/dashboard/inventory/kartu-stok");
  revalidatePath("/dashboard/opname");
  revalidatePath("/dashboard/produk");
  revalidatePath("/dashboard/stok-menu");

  return {
    ok: true,
    message: `SO Shift ${opnameNo} tersimpan! Stok bahan (${itemsJson.length} item) & Menu Kedai telah disinkronkan.`,
  };
}

/**
 * Sinkronisasi idempoten: menyalin seluruh pengeluaran (`expenses`) dan pemasukan (`incomes`)
 * kas laci shift dari riwayat tutupan shift (`audit_logs` -> `shift.closed`) yang belum
 * memiliki entri `JV-SHF-...` / `JV-SHF-IN-...` di `accounting_journals`.
 */
export async function syncHistoricalShiftCashJournalsInternal(params: {
  admin?: ReturnType<typeof createSupabaseAdminClient>;
  outletId: string | null;
  actorUserId: string;
}): Promise<{ insertedCount: number }> {
  const admin = params.admin ?? createSupabaseAdminClient();

  let logsQuery = admin
    .from("audit_logs")
    .select("after, user_id, created_at")
    .eq("entity", "cashier_shifts")
    .eq("action", "shift.closed")
    .order("id", { ascending: false })
    .limit(1000);

  const existingJournalsQuery = admin
    .from("accounting_journals")
    .select("outlet_id, journal_no, reference_id")
    .like("journal_no", "JV-SHF-%")
    .limit(10000);

  if (params.outletId) {
    logsQuery = logsQuery.or(
      `outlet_id.eq.${params.outletId},outlet_id.is.null`
    );
  }

  const [logsRes, existingRes] = await Promise.all([
    logsQuery,
    existingJournalsQuery,
  ]);

  if (logsRes.error || existingRes.error) {
    return { insertedCount: 0 };
  }

  const reports: HistoricalShiftJournalSource[] = [];
  for (const row of (logsRes.data ?? []) as Array<Record<string, unknown>>) {
    const afterObj = row.after as SavedShiftClosingReport | null;
    if (!afterObj || typeof afterObj !== "object") continue;

    const reportOutletId = String(afterObj.outletId ?? "");
    const reportNo = String(afterObj.reportNo ?? "");
    if (!reportOutletId || !reportNo) continue;
    if (params.outletId && reportOutletId !== params.outletId) continue;

    const incomes = Array.isArray(afterObj.incomes) ? afterObj.incomes : [];
    const expenses = Array.isArray(afterObj.expenses) ? afterObj.expenses : [];
    if (incomes.length === 0 && expenses.length === 0) continue;

    reports.push({
      outletId: reportOutletId,
      reportNo,
      closedAtIso: String(
        afterObj.closedAtIso || afterObj.shiftEndIso || row.created_at || ""
      ),
      closedByUserId:
        afterObj.closedByUserId ??
        (typeof row.user_id === "string" ? row.user_id : null),
      incomes,
      expenses,
    });
  }

  if (reports.length === 0) {
    return { insertedCount: 0 };
  }

  const missingRows = computeMissingHistoricalShiftJournals({
    reports,
    existingJournals: (existingRes.data ?? []) as Array<{
      outlet_id: string;
      journal_no: string;
      reference_id?: string | null;
    }>,
    fallbackUserId: params.actorUserId,
  });

  if (missingRows.length === 0) {
    return { insertedCount: 0 };
  }

  let insertedCount = 0;
  const chunkSize = 200;
  for (let i = 0; i < missingRows.length; i += chunkSize) {
    const chunk = missingRows.slice(i, i + chunkSize);
    const { error: insertErr } = await admin
      .from("accounting_journals")
      .insert(chunk);
    if (!insertErr) {
      insertedCount += chunk.length;
    }
  }

  return { insertedCount };
}

export async function syncHistoricalShiftJournalsAction(): Promise<
  ActionResult & { insertedCount?: number }
> {
  const staff = await requireStaffRole(["owner", "cashier"]);
  const result = await syncHistoricalShiftCashJournalsInternal({
    outletId: staff.outletId,
    actorUserId: staff.userId,
  });

  if (result.insertedCount > 0) {
    revalidatePath("/dashboard/keuangan");
    revalidatePath("/closing-shift", "layout");
  }

  return {
    ok: true,
    insertedCount: result.insertedCount,
    message:
      result.insertedCount > 0
        ? `${result.insertedCount} jurnal kas shift lama berhasil disinkronkan ke Laporan Keuangan.`
        : "Seluruh jurnal kas shift sudah sinkron dengan Laporan Keuangan.",
  };
}

/**
 * Auto-konversi satu kali per cabang: mengubah seluruh entri Pembukuan manual lama
 * yang masih berstatus Transfer (sebelum cut-off pembaruan) menjadi Kas Tunai agar
 * otomatis ter-merge ke Pemasukan/Pengeluaran Kas Shift tanpa perlu edit manual,
 * dengan sentinel audit_logs agar transaksi Transfer baru setelah ini tetap aman.
 */
export async function syncLegacyTransferBookkeepingToCashInternal(params: {
  admin?: ReturnType<typeof createSupabaseAdminClient>;
  outletId: string;
  actorUserId: string;
  actorRole?: string;
}): Promise<{ convertedCount: number }> {
  const admin = params.admin ?? createSupabaseAdminClient();

  const { data: sentinelRows, error: sentinelErr } = await admin
    .from("audit_logs")
    .select("id")
    .eq("outlet_id", params.outletId)
    .eq("action", LEGACY_TRANSFER_AUDIT_ACTION)
    .limit(1);

  if (sentinelErr || (sentinelRows && sentinelRows.length > 0)) {
    return { convertedCount: 0 };
  }

  const { data: candidateRows, error: fetchErr } = await admin
    .from("accounting_journals")
    .select(
      "id, journal_no, description, debit_account, credit_account, source_type, created_at"
    )
    .eq("outlet_id", params.outletId)
    .in("source_type", [
      "other_income",
      "expense_salary",
      "expense_rent",
      "expense_utility",
      "expense_other",
      "asset_purchase",
      "owner_capital",
      "manual",
    ])
    .lte("created_at", LEGACY_TRANSFER_TO_CASH_CUTOFF_ISO)
    .order("created_at", { ascending: true })
    .limit(5000);

  if (fetchErr) {
    return { convertedCount: 0 };
  }

  const normalizedCandidates: LegacyBookkeepingJournalCandidate[] = (
    (candidateRows ?? []) as Array<Record<string, unknown>>
  ).map((r) => ({
    id: String(r.id ?? ""),
    journal_no: String(r.journal_no ?? ""),
    description: String(r.description ?? ""),
    debit_account: String(r.debit_account ?? ""),
    credit_account: String(r.credit_account ?? ""),
    source_type: String(
      r.source_type ?? "manual"
    ) as AccountingJournalSourceType,
    created_at: String(r.created_at ?? ""),
  }));

  const updates = buildLegacyTransferToCashUpdates(
    normalizedCandidates,
    LEGACY_TRANSFER_TO_CASH_CUTOFF_ISO
  );

  let convertedCount = 0;
  if (updates.length > 0) {
    await admin.rpc("set_audit_context", {
      p_user_id: params.actorUserId,
      p_role: params.actorRole ?? "cashier",
      p_device: "system-backfill",
      p_ip: "127.0.0.1",
      p_reason: `Auto-konversi satu kali ${updates.length} entri Pembukuan Transfer lama menjadi Kas Tunai`,
    });

    for (let i = 0; i < updates.length; i += 10) {
      const batch = updates.slice(i, i + 10);
      const results = await Promise.all(
        batch.map((upd) =>
          admin
            .from("accounting_journals")
            .update({
              description: upd.description,
              debit_account: upd.debitAccount,
              credit_account: upd.creditAccount,
            })
            .eq("id", upd.id)
            .eq("outlet_id", params.outletId)
        )
      );
      for (const r of results) {
        if (!r.error) convertedCount += 1;
      }
    }
  }

  if (convertedCount < updates.length) {
    return { convertedCount };
  }

  await admin.from("audit_logs").insert({
    outlet_id: params.outletId,
    user_id: params.actorUserId,
    role: params.actorRole ?? "cashier",
    device: "system-backfill",
    ip: "127.0.0.1",
    action: LEGACY_TRANSFER_AUDIT_ACTION,
    entity: "accounting_journals",
    entity_id: params.outletId,
    before: null,
    after: {
      cutoffIso: LEGACY_TRANSFER_TO_CASH_CUTOFF_ISO,
      convertedCount,
      convertedJournalNos: updates.map((u) => u.journalNo),
    } as unknown as Record<string, unknown>,
    reason: `Auto-konversi ${convertedCount} entri Pembukuan Transfer lama -> Kas Tunai (Closing Shift merge)`,
    prev_hash: "",
    hash: "",
  });

  return { convertedCount };
}


