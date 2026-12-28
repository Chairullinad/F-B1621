import { mapBookkeepingEntryToAccounting } from "./bookkeeping.ts";

export const SHIFT_EXPENSE_CATEGORIES = [
  "Operasional Bahan Kitchen",
  "Operasional Bahan Bar",
  "Operasional Floor/Kasir",
  "Operasional Cafe",
  "Operasional Perfom/Event",
  "Transportasi",
  "Gaji Staff",
] as const;

export type DefaultShiftExpenseCategory =
  (typeof SHIFT_EXPENSE_CATEGORIES)[number];

export type ShiftExpenseCategory = string;

export interface ShiftExpenseCategoryOption {
  id: string;
  name: string;
  sortOrder: number;
}

export function buildDefaultShiftExpenseCategoryOptions(): ShiftExpenseCategoryOption[] {
  return SHIFT_EXPENSE_CATEGORIES.map((name, idx) => ({
    id: `default-${idx + 1}`,
    name,
    sortOrder: idx + 1,
  }));
}

const SHIFT_EXPENSE_CATEGORY_SET = new Set<string>(SHIFT_EXPENSE_CATEGORIES);

/**
 * Mengecek apakah string kategori termasuk salah satu dari 7 kategori bawaan.
 */
export function isValidShiftExpenseCategory(
  value: string | null | undefined
): value is DefaultShiftExpenseCategory {
  return typeof value === "string" && SHIFT_EXPENSE_CATEGORY_SET.has(value);
}

/**
 * Mengecek apakah nama kategori pengeluaran tidak kosong dan panjangnya wajar (1–80 karakter).
 */
export function isValidExpenseCategoryName(
  value: string | null | undefined
): value is string {
  if (typeof value !== "string") return false;
  const trimmed = value.trim();
  return trimmed.length >= 1 && trimmed.length <= 80;
}

export interface ShiftCashAdjustmentItem {
  id: string;
  category?: string;
  itemName: string;
  qtyLabel: string;
  amount: number;
}

export interface ShiftExpenseCategorySummary {
  category: string;
  count: number;
  totalAmount: number;
}

/**
 * Mengelompokkan dan menjumlahkan pengeluaran kas shift per kategori
 * mengikuti urutan kategori aktif outlet lalu kategori historis lain (jika ada).
 */
export function summarizeShiftExpensesByCategory(
  expenses: ReadonlyArray<Pick<ShiftCashAdjustmentItem, "category" | "amount">>,
  preferredOrder: ReadonlyArray<string> = SHIFT_EXPENSE_CATEGORIES
): ShiftExpenseCategorySummary[] {
  const totals = new Map<string, { count: number; totalAmount: number }>();

  for (const exp of expenses) {
    const label =
      typeof exp.category === "string" && exp.category.trim().length > 0
        ? exp.category.trim()
        : "Tanpa Kategori";
    const existing = totals.get(label) ?? { count: 0, totalAmount: 0 };
    totals.set(label, {
      count: existing.count + 1,
      totalAmount: existing.totalAmount + exp.amount,
    });
  }

  const ordered: ShiftExpenseCategorySummary[] = [];
  for (const category of preferredOrder) {
    const bucket = totals.get(category);
    if (bucket) {
      ordered.push({ category, ...bucket });
      totals.delete(category);
    }
  }
  for (const [category, bucket] of totals.entries()) {
    ordered.push({ category, ...bucket });
  }
  return ordered;
}

export interface ShiftBookkeepingEntryItem {
  id: string;
  journalNo: string;
  entryDate: string;
  direction: "income" | "expense" | "capital";
  method: "cash" | "transfer";
  category: string;
  description: string;
  amount: number;
  createdAt: string;
  actorName: string;
}

export interface ShiftBookkeepingBreakdown {
  cashIncomes: ShiftBookkeepingEntryItem[];
  cashExpenses: ShiftBookkeepingEntryItem[];
  transferIncomes: ShiftBookkeepingEntryItem[];
  transferExpenses: ShiftBookkeepingEntryItem[];
  totalCashIncome: number;
  totalCashExpense: number;
  totalTransferIncome: number;
  totalTransferExpense: number;
}

/**
 * Memisahkan entri Pembukuan 2 Arah (Uang Masuk, Modal, & Uang Keluar) berdasarkan
 * metode Tunai (memengaruhi laci) vs Transfer Bank (non-laci).
 */
export function summarizeShiftBookkeepingEntries(
  entries: ReadonlyArray<ShiftBookkeepingEntryItem>
): ShiftBookkeepingBreakdown {
  const cashIncomes: ShiftBookkeepingEntryItem[] = [];
  const cashExpenses: ShiftBookkeepingEntryItem[] = [];
  const transferIncomes: ShiftBookkeepingEntryItem[] = [];
  const transferExpenses: ShiftBookkeepingEntryItem[] = [];

  let totalCashIncome = 0;
  let totalCashExpense = 0;
  let totalTransferIncome = 0;
  let totalTransferExpense = 0;

  for (const entry of entries) {
    const amount = Math.max(0, Math.round(Number(entry.amount ?? 0)));
    const normalized = { ...entry, amount };
    const isIncomeSide =
      normalized.direction === "income" || normalized.direction === "capital";

    if (normalized.method === "cash") {
      if (isIncomeSide) {
        cashIncomes.push(normalized);
        totalCashIncome += amount;
      } else {
        cashExpenses.push(normalized);
        totalCashExpense += amount;
      }
    } else if (isIncomeSide) {
      transferIncomes.push(normalized);
      totalTransferIncome += amount;
    } else {
      transferExpenses.push(normalized);
      totalTransferExpense += amount;
    }
  }

  return {
    cashIncomes,
    cashExpenses,
    transferIncomes,
    transferExpenses,
    totalCashIncome,
    totalCashExpense,
    totalTransferIncome,
    totalTransferExpense,
  };
}

export interface ShiftCashSummaryInput {
  openingCash: number;
  cashRevenue: number;
  cashRefundTotal: number;
  incomes: ReadonlyArray<Pick<ShiftCashAdjustmentItem, "amount">>;
  expenses: ReadonlyArray<Pick<ShiftCashAdjustmentItem, "amount">>;
  bookkeepingCashInTotal?: number;
  bookkeepingCashOutTotal?: number;
  actualClosingCash?: number | null;
}

export interface ShiftCashSummaryResult {
  totalIncomes: number;
  totalExpenses: number;
  bookkeepingCashInTotal: number;
  bookkeepingCashOutTotal: number;
  expectedClosingCash: number;
  actualClosingCash: number;
  cashDifference: number;
}

/**
 * Menghitung total pemasukan kas tambahan, pembukuan tunai masuk/keluar, total pengeluaran kas,
 * ekspektasi kas akhir di laci, dan selisih kas aktual shift.
 */
export function calculateShiftCashSummary(
  input: ShiftCashSummaryInput
): ShiftCashSummaryResult {
  const totalIncomes = input.incomes.reduce((sum, item) => sum + item.amount, 0);
  const totalExpenses = input.expenses.reduce(
    (sum, item) => sum + item.amount,
    0
  );
  const bookkeepingCashInTotal = Math.max(
    0,
    Math.round(input.bookkeepingCashInTotal ?? 0)
  );
  const bookkeepingCashOutTotal = Math.max(
    0,
    Math.round(input.bookkeepingCashOutTotal ?? 0)
  );
  const expectedClosingCash =
    input.openingCash +
    input.cashRevenue +
    totalIncomes +
    bookkeepingCashInTotal -
    input.cashRefundTotal -
    totalExpenses -
    bookkeepingCashOutTotal;

  const actualClosingCash =
    typeof input.actualClosingCash === "number" &&
    Number.isFinite(input.actualClosingCash)
      ? Math.round(input.actualClosingCash)
      : expectedClosingCash;

  const cashDifference = actualClosingCash - expectedClosingCash;

  return {
    totalIncomes,
    totalExpenses,
    bookkeepingCashInTotal,
    bookkeepingCashOutTotal,
    expectedClosingCash,
    actualClosingCash,
    cashDifference,
  };
}

export interface ShiftOrderFinancialRow {
  status: "pending" | "paid" | "ready" | "served" | "cancelled" | "expired";
  source: "customer_qr" | "cashier";
  paidAt: string | null;
  hasRecordedPayment: boolean;
  paymentMethod: "cash" | "qris" | "split";
  splitCashAmount?: number;
  splitQrisAmount?: number;
  isEntertain?: boolean;
  subtotal: number;
  discount: number;
  serviceAmount: number;
  taxAmount: number;
  total: number;
  refundAmount: number;
}

export interface ShiftOrderFinancialSummary {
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
  entertainCount: number;
  entertainTotal: number;
  selfOrderCount: number;
  selfOrderTotal: number;
  selfOrderQrisTotal: number;
  selfOrderCashTotal: number;
  manualOrderCount: number;
  manualOrderTotal: number;
  manualOrderQrisTotal: number;
  manualOrderCashTotal: number;
}

/**
 * Menghitung ringkasan penjualan kotor, kas masuk, refund tunai, dan omzet bersih shift.
 * Order Entertain tetap dicatat sebagai informasi tersendiri dan tidak menambah kas laci/QRIS.
 * Order dengan refund penuh maupun refund per item dihitung dari kas kotor terkumpul lalu dikurangi refund agar kas laci akurat.
 */
export function summarizeShiftOrderFinancials(
  orders: ReadonlyArray<ShiftOrderFinancialRow>
): ShiftOrderFinancialSummary {
  let grossSales = 0;
  let totalDiscount = 0;
  let totalService = 0;
  let totalTax = 0;
  let netSales = 0;

  let cashRevenue = 0;
  let qrisRevenue = 0;
  let cashOrderCount = 0;
  let qrisOrderCount = 0;
  let cashRefundTotal = 0;
  let entertainCount = 0;
  let entertainTotal = 0;

  let selfOrderCount = 0;
  let selfOrderTotal = 0;
  let selfOrderQrisTotal = 0;
  let selfOrderCashTotal = 0;
  let manualOrderCount = 0;
  let manualOrderTotal = 0;
  let manualOrderQrisTotal = 0;
  let manualOrderCashTotal = 0;

  for (const ord of orders) {
    const isActivePaid =
      ord.status === "paid" ||
      ord.status === "ready" ||
      ord.status === "served";

    if (ord.isEntertain) {
      if (isActivePaid) {
        entertainCount += 1;
        entertainTotal += ord.total;
      }
      continue;
    }

    const wasPaid =
      isActivePaid || Boolean(ord.paidAt) || ord.hasRecordedPayment;
    const isCancelledOrExpired =
      ord.status === "cancelled" || ord.status === "expired";
    const collectedAmount = isCancelledOrExpired
      ? Math.max(ord.total, ord.refundAmount)
      : ord.total + ord.refundAmount;

    if (wasPaid) {
      grossSales += ord.subtotal;
      totalDiscount += ord.discount;
      totalService += ord.serviceAmount;
      totalTax += ord.taxAmount;

      if (
        ord.paymentMethod === "split" &&
        typeof ord.splitCashAmount === "number" &&
        typeof ord.splitQrisAmount === "number"
      ) {
        if (isActivePaid) {
          cashRevenue += ord.splitCashAmount;
          qrisRevenue += ord.splitQrisAmount;
          cashOrderCount += 1;
          qrisOrderCount += 1;
          netSales += ord.total;
          if (ord.refundAmount > 0) {
            // Partial void pada split hanya mengurangi laci maksimal sebesar porsi tunai
            cashRefundTotal += Math.min(ord.refundAmount, ord.splitCashAmount);
          }
        } else if (ord.splitCashAmount > 0) {
          // Order split di-void penuh: hanya porsi tunai yang dicatat masuk/refund laci (net 0); porsi QRIS tidak masuk hitungan EDC
          cashRevenue += ord.splitCashAmount;
          cashOrderCount += 1;
          cashRefundTotal +=
            ord.refundAmount > 0
              ? Math.min(ord.refundAmount, ord.splitCashAmount)
              : 0;
        }
      } else if (ord.paymentMethod === "cash") {
        netSales += collectedAmount;
        cashRevenue += collectedAmount;
        cashOrderCount += 1;
        if (ord.refundAmount > 0) {
          cashRefundTotal += ord.refundAmount;
          netSales -= ord.refundAmount;
        }
      } else {
        // Order QRIS yang sudah divoid/dibatalkan tidak boleh masuk hitungan QRIS (EDC) maupun memotong kas tunai laci
        if (isActivePaid) {
          qrisRevenue += ord.total;
          qrisOrderCount += 1;
          netSales += ord.total;
        }
      }
    }

    if (isActivePaid) {
      const cashPortion =
        ord.paymentMethod === "split"
          ? ord.splitCashAmount ?? 0
          : ord.paymentMethod === "cash"
            ? ord.total
            : 0;
      const qrisPortion =
        ord.paymentMethod === "split"
          ? ord.splitQrisAmount ?? ord.total
          : ord.paymentMethod === "qris"
            ? ord.total
            : 0;
      if (ord.source === "customer_qr") {
        selfOrderCount += 1;
        selfOrderTotal += ord.total;
        selfOrderQrisTotal += qrisPortion;
        selfOrderCashTotal += cashPortion;
      } else {
        manualOrderCount += 1;
        manualOrderTotal += ord.total;
        manualOrderQrisTotal += qrisPortion;
        manualOrderCashTotal += cashPortion;
      }
    }
  }

  return {
    grossSales,
    totalDiscount,
    totalService,
    totalTax,
    netSales,
    cashRevenue,
    qrisRevenue,
    cashOrderCount,
    qrisOrderCount,
    cashRefundTotal,
    entertainCount,
    entertainTotal,
    selfOrderCount,
    selfOrderTotal,
    selfOrderQrisTotal,
    selfOrderCashTotal,
    manualOrderCount,
    manualOrderTotal,
    manualOrderQrisTotal,
    manualOrderCashTotal,
  };
}

export type TransferBookkeepingSourceType = "expense_salary" | "expense_other";

export interface TransferBookkeepingEntryView {
  id: string;
  journalNo: string;
  entryDate: string;
  category: ShiftExpenseCategory;
  description: string;
  amount: number;
  createdAt: string;
  actorName: string;
}

/**
 * Memetakan kategori pengeluaran ke `source_type` dan akun beban
 * di tabel `accounting_journals` agar otomatis masuk ke Backend Admin Pembukuan.
 */
export function mapShiftExpenseCategoryToAccounting(
  category: ShiftExpenseCategory
): {
  sourceType: TransferBookkeepingSourceType;
  debitAccount: string;
  creditAccount: "Bank / Transfer";
} {
  const normalized = category.trim();
  if (normalized.toLowerCase() === "gaji staff") {
    return {
      sourceType: "expense_salary",
      debitAccount: "Beban Gaji Karyawan (TF)",
      creditAccount: "Bank / Transfer",
    };
  }
  return {
    sourceType: "expense_other",
    debitAccount: `Beban ${normalized} (TF)`,
    creditAccount: "Bank / Transfer",
  };
}

export function formatTransferBookkeepingDescription(params: {
  category: ShiftExpenseCategory;
  description: string;
}): string {
  return `[TF - ${params.category.trim()}] ${params.description.trim()}`;
}

export function parseTransferBookkeepingDescription(rawDescription: string): {
  category: ShiftExpenseCategory;
  description: string;
} {
  const match = rawDescription.match(/^\[TF - ([^\]]+)\]\s*(.*)$/);
  const matchedCat = match?.[1]?.trim();
  const matchedDesc = match?.[2]?.trim();
  if (matchedCat && matchedDesc) {
    return {
      category: matchedCat,
      description: matchedDesc,
    };
  }
  return {
    category: "Operasional Floor/Kasir",
    description: rawDescription.trim(),
  };
}

export const DEFAULT_SHIFT_CLOSING_NOTES =
  "Laci kasir, tablet POS, dan area kasir diserahkan dalam kondisi baik.";

export interface ShiftClosingDraftData {
  shiftInCashierName: string;
  shiftOutCashierName: string;
  shiftStartIso: string;
  shiftEndIso: string | null;
  openingCash: number;
  actualClosingCash: number | null;
  closingNotes: string;
  incomes: ShiftCashAdjustmentItem[];
  expenses: ShiftCashAdjustmentItem[];
  updatedAt: string | null;
  updatedByName: string | null;
}

export function buildDefaultShiftDraft(params: {
  defaultInCashierName: string;
  defaultOutCashierName: string;
  defaultStartIso: string;
}): ShiftClosingDraftData {
  return {
    shiftInCashierName: params.defaultInCashierName,
    shiftOutCashierName: params.defaultOutCashierName,
    shiftStartIso: params.defaultStartIso,
    shiftEndIso: null,
    openingCash: 0,
    actualClosingCash: null,
    closingNotes: DEFAULT_SHIFT_CLOSING_NOTES,
    incomes: [],
    expenses: [],
    updatedAt: null,
    updatedByName: null,
  };
}

function sanitizeDraftItems(
  rawList: unknown,
  requireValidCategory: boolean
): ShiftCashAdjustmentItem[] {
  if (!Array.isArray(rawList)) return [];
  const clean: ShiftCashAdjustmentItem[] = [];
  for (const item of rawList) {
    if (!item || typeof item !== "object") continue;
    const obj = item as Record<string, unknown>;
    const id = typeof obj.id === "string" ? obj.id.trim() : "";
    const itemName =
      typeof obj.itemName === "string" ? obj.itemName.trim() : "";
    const qtyLabel =
      typeof obj.qtyLabel === "string" && obj.qtyLabel.trim()
        ? obj.qtyLabel.trim()
        : "1x";
    const amount = Math.round(Number(obj.amount ?? 0));
    const category =
      typeof obj.category === "string" ? obj.category.trim() : undefined;

    if (!id || !itemName || !Number.isFinite(amount) || amount <= 0) {
      continue;
    }
    if (requireValidCategory && !isValidExpenseCategoryName(category)) {
      continue;
    }
    clean.push({
      id,
      ...(category ? { category } : {}),
      itemName,
      qtyLabel,
      amount,
    });
  }
  return clean;
}

export function normalizeShiftDraftRow(
  rawRow: Record<string, unknown>,
  fallback: ShiftClosingDraftData,
  updatedByName: string | null
): ShiftClosingDraftData {
  const shiftIn =
    typeof rawRow.shift_in_cashier_name === "string" &&
    rawRow.shift_in_cashier_name.trim()
      ? rawRow.shift_in_cashier_name.trim()
      : fallback.shiftInCashierName;

  const shiftOut =
    typeof rawRow.shift_out_cashier_name === "string" &&
    rawRow.shift_out_cashier_name.trim()
      ? rawRow.shift_out_cashier_name.trim()
      : fallback.shiftOutCashierName;

  const shiftStartIso =
    typeof rawRow.shift_start_iso === "string" &&
    !Number.isNaN(Date.parse(rawRow.shift_start_iso))
      ? new Date(rawRow.shift_start_iso).toISOString()
      : fallback.shiftStartIso;

  const shiftEndIso =
    typeof rawRow.shift_end_iso === "string" &&
    !Number.isNaN(Date.parse(rawRow.shift_end_iso))
      ? new Date(rawRow.shift_end_iso).toISOString()
      : null;

  const rawOpening = Math.round(Number(rawRow.opening_cash ?? 0));
  const openingCash =
    Number.isFinite(rawOpening) && rawOpening >= 0 ? rawOpening : 0;

  const actualClosingCash =
    rawRow.actual_closing_cash !== null &&
    rawRow.actual_closing_cash !== undefined &&
    Number.isFinite(Number(rawRow.actual_closing_cash)) &&
    Number(rawRow.actual_closing_cash) >= 0
      ? Math.round(Number(rawRow.actual_closing_cash))
      : null;

  const closingNotes =
    typeof rawRow.closing_notes === "string"
      ? rawRow.closing_notes
      : fallback.closingNotes;

  return {
    shiftInCashierName: shiftIn,
    shiftOutCashierName: shiftOut,
    shiftStartIso,
    shiftEndIso,
    openingCash,
    actualClosingCash,
    closingNotes,
    incomes: sanitizeDraftItems(rawRow.incomes, false),
    expenses: sanitizeDraftItems(rawRow.expenses, true),
    updatedAt:
      typeof rawRow.updated_at === "string" ? rawRow.updated_at : null,
    updatedByName,
  };
}

export interface TransferBookkeepingDailyGroup {
  entryDate: string;
  entries: TransferBookkeepingEntryView[];
  dailySubtotal: number;
}

export interface TransferBookkeepingReportSummary {
  dailyGroups: TransferBookkeepingDailyGroup[];
  grandTotal: number;
  totalCount: number;
  daysCount: number;
}

/**
 * Mengembalikan rentang default Bulan Berjalan WIB: tanggal 1 s/d hari ini (misal tgl 1 s/d 14),
 * agar Grand Total pembukuan TF otomatis bertahap mengikuti update hari.
 */
/**
 * Mengembalikan rentang tanggal Hari Ini WIB (`YYYY-MM-DD` s/d `YYYY-MM-DD`).
 */
export function getDefaultTodayRangeWIB(now: Date = new Date()): {
  startDate: string;
  endDate: string;
} {
  const wibOffsetMs = 7 * 60 * 60 * 1000;
  const todayWib = new Date(now.getTime() + wibOffsetMs)
    .toISOString()
    .slice(0, 10);
  return { startDate: todayWib, endDate: todayWib };
}

export function getDefaultMonthToDateRangeWIB(now: Date = new Date()): {
  startDate: string;
  endDate: string;
} {
  const { endDate: todayWib } = getDefaultTodayRangeWIB(now);
  const startDate = `${todayWib.slice(0, 8)}01`;
  return { startDate, endDate: todayWib };
}

/**
 * Mengelompokkan entri Pembukuan Transfer (TF) per hari beserta Sub Total harian
 * dan menghitung Grand Total akumulasi seluruh rentang tanggal.
 */
export function groupTransferBookkeepingByDate(
  entries: ReadonlyArray<TransferBookkeepingEntryView>,
  sortOrder: "desc" | "asc" = "desc"
): TransferBookkeepingReportSummary {
  const bucketMap = new Map<string, TransferBookkeepingEntryView[]>();

  for (const entry of entries) {
    const day = entry.entryDate?.slice(0, 10) || "1970-01-01";
    const list = bucketMap.get(day) ?? [];
    list.push(entry);
    bucketMap.set(day, list);
  }

  const sortedDates = Array.from(bucketMap.keys()).sort((a, b) =>
    sortOrder === "asc" ? a.localeCompare(b) : b.localeCompare(a)
  );

  let grandTotal = 0;
  const dailyGroups: TransferBookkeepingDailyGroup[] = sortedDates.map(
    (entryDate) => {
      const dayEntries = [...(bucketMap.get(entryDate) ?? [])].sort((a, b) =>
        b.createdAt.localeCompare(a.createdAt)
      );
      const dailySubtotal = dayEntries.reduce((sum, e) => sum + e.amount, 0);
      grandTotal += dailySubtotal;
      return {
        entryDate,
        entries: dayEntries,
        dailySubtotal,
      };
    }
  );

  return {
    dailyGroups,
    grandTotal,
    totalCount: entries.length,
    daysCount: dailyGroups.length,
  };
}

export interface CashierPrinterStationCandidate {
  id: string;
  stationRole: string;
  isActive: boolean;
  deletedAt: string | null;
}

/**
 * Memilih station printer aktif dengan peran `cashier` untuk pencetakan struk Closing Shift.
 */
export function pickCashierPrinterStation<
  T extends CashierPrinterStationCandidate,
>(stations: ReadonlyArray<T>): T | null {
  return (
    stations.find(
      (station) =>
        station.deletedAt === null &&
        station.isActive &&
        station.stationRole === "cashier"
    ) ?? null
  );
}

export interface ShiftClosingPrintableSource {
  reportNo: string;
  outletName: string;
  outletAddress: string | null;
  shiftInCashierName: string;
  shiftOutCashierName: string;
  shiftStartIso: string;
  shiftEndIso: string;
  openingCash: number;
  actualClosingCash: number;
  cashDifference: number;
  closingNotes: string;
  incomes?: ReadonlyArray<ShiftCashAdjustmentItem>;
  expenses: ReadonlyArray<ShiftCashAdjustmentItem>;
  bookkeepingCashInEntries?: ReadonlyArray<{
    category: string;
    description: string;
    amount: number;
  }>;
  bookkeepingCashOutEntries?: ReadonlyArray<{
    category: string;
    description: string;
    amount: number;
  }>;
  transferIncomeEntries?: ReadonlyArray<{
    category: string;
    description: string;
    amount: number;
  }>;
  transferBookkeepingEntries?: ReadonlyArray<{
    category: string;
    description: string;
    amount: number;
  }>;
  metrics: {
    shiftStartIso: string;
    shiftEndIso: string;
    cashRevenue: number;
    qrisRevenue: number;
    cashRefundTotal: number;
    netSales: number;
    entertainCount?: number;
    entertainTotal?: number;
    paidOrders: ReadonlyArray<unknown>;
  };
  expectedClosingCash?: number;
  totalIncomes?: number;
  totalExpenses?: number;
  totalBookkeepingCashIn?: number;
  totalBookkeepingCashOut?: number;
}

/**
 * Menyusun input ESC/POS Closing Shift yang konsisten baik dari laporan tersimpan
 * maupun pratinjau shift berjalan (tanpa ketergantungan state async React).
 */
export function buildShiftClosingEscPosInputData<
  TPaper extends "58mm" | "80mm",
>(
  source: ShiftClosingPrintableSource,
  paperSize: TPaper
) {
  const incomes = Array.isArray(source.incomes) ? [...source.incomes] : [];
  const expenses = Array.isArray(source.expenses) ? [...source.expenses] : [];
  const bookkeepingCashInEntries = Array.isArray(source.bookkeepingCashInEntries)
    ? [...source.bookkeepingCashInEntries]
    : [];
  const bookkeepingCashOutEntries = Array.isArray(
    source.bookkeepingCashOutEntries
  )
    ? [...source.bookkeepingCashOutEntries]
    : [];
  const transferIncomeEntries = Array.isArray(source.transferIncomeEntries)
    ? [...source.transferIncomeEntries]
    : [];

  const computedBookkeepingCashIn = bookkeepingCashInEntries.reduce(
    (sum, item) => sum + item.amount,
    0
  );
  const computedBookkeepingCashOut = bookkeepingCashOutEntries.reduce(
    (sum, item) => sum + item.amount,
    0
  );

  const totalBookkeepingCashIn =
    source.totalBookkeepingCashIn ?? computedBookkeepingCashIn;
  const totalBookkeepingCashOut =
    source.totalBookkeepingCashOut ?? computedBookkeepingCashOut;

  const summary = calculateShiftCashSummary({
    openingCash: source.openingCash,
    cashRevenue: source.metrics.cashRevenue,
    cashRefundTotal: source.metrics.cashRefundTotal,
    incomes,
    expenses,
    bookkeepingCashInTotal: totalBookkeepingCashIn,
    bookkeepingCashOutTotal: totalBookkeepingCashOut,
    actualClosingCash: source.actualClosingCash,
  });

  return {
    paperSize,
    reportNo: source.reportNo,
    outletName: source.outletName,
    outletAddress: source.outletAddress,
    shiftInCashierName: source.shiftInCashierName.trim() || "-",
    shiftOutCashierName: source.shiftOutCashierName.trim() || "-",
    shiftStartIso: source.shiftStartIso || source.metrics.shiftStartIso,
    shiftEndIso: source.shiftEndIso || source.metrics.shiftEndIso,
    openingCash: source.openingCash,
    cashRevenue: source.metrics.cashRevenue,
    qrisRevenue: source.metrics.qrisRevenue,
    cashRefundTotal: source.metrics.cashRefundTotal,
    totalIncomes: source.totalIncomes ?? summary.totalIncomes,
    totalExpenses: source.totalExpenses ?? summary.totalExpenses,
    totalBookkeepingCashIn,
    totalBookkeepingCashOut,
    expectedClosingCash:
      source.expectedClosingCash ?? summary.expectedClosingCash,
    actualClosingCash: source.actualClosingCash,
    cashDifference: source.cashDifference,
    paidOrdersCount: source.metrics.paidOrders.length,
    netSales: source.metrics.netSales,
    entertainCount: source.metrics.entertainCount ?? 0,
    entertainTotal: source.metrics.entertainTotal ?? 0,
    incomes,
    expenses,
    bookkeepingCashInEntries,
    bookkeepingCashOutEntries,
    transferIncomeEntries,
    transferBookkeepingEntries: source.transferBookkeepingEntries ?? [],
    closingNotes: source.closingNotes.trim(),
  };
}

export type ShiftCashAdjustmentKind = "income" | "expense";

export interface ClosedShiftAdjustmentSource {
  reportNo: string;
  shiftStartIso: string;
  shiftEndIso: string;
  closedAtIso: string;
  shiftInCashierName: string;
  shiftOutCashierName: string;
  incomes: ShiftCashAdjustmentItem[];
  expenses: ShiftCashAdjustmentItem[];
}

export interface ActiveShiftDraftAdjustmentSource {
  shiftStartIso: string;
  shiftEndIso: string | null;
  updatedAt: string | null;
  shiftInCashierName: string;
  shiftOutCashierName: string;
  incomes: ShiftCashAdjustmentItem[];
  expenses: ShiftCashAdjustmentItem[];
}

export interface ShiftCashAdjustmentHistoryEntry {
  key: string;
  id: string;
  entryDate: string;
  sourceStatus: "draft" | "closed";
  reportNo: string | null;
  cashierLabel: string;
  timestampIso: string;
  category?: string;
  itemName: string;
  qtyLabel: string;
  amount: number;
}

export interface ShiftCashAdjustmentDailyGroup {
  entryDate: string;
  entries: ShiftCashAdjustmentHistoryEntry[];
  dailySubtotal: number;
  itemCount: number;
}

export interface ShiftCashAdjustmentRangeSummary {
  entries: ShiftCashAdjustmentHistoryEntry[];
  dailyGroups: ShiftCashAdjustmentDailyGroup[];
  categorySummary: ShiftExpenseCategorySummary[];
  grandTotal: number;
  draftTotal: number;
  closedTotal: number;
  totalCount: number;
  daysCount: number;
}

/**
 * Mengonversi timestamp ISO ke tanggal kalender WIB `YYYY-MM-DD`.
 */
export function toWibDateKeyFromIso(
  dateIso: string | null | undefined,
  fallbackYmd?: string
): string {
  if (dateIso) {
    const trimmed = dateIso.trim();
    if (/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) {
      return trimmed;
    }
    const ms = Date.parse(trimmed);
    if (!Number.isNaN(ms)) {
      const wibOffsetMs = 7 * 60 * 60 * 1000;
      return new Date(ms + wibOffsetMs).toISOString().slice(0, 10);
    }
  }
  return fallbackYmd ?? getDefaultTodayRangeWIB().startDate;
}

/**
 * Menyaring dan mengelompokkan riwayat pemasukan atau pengeluaran kas shift per hari (WIB)
 * dari shift yang sudah ditutup serta draft shift aktif (bila masuk rentang tanggal terpilih).
 */
export function groupShiftCashAdjustmentsByDate(params: {
  kind: ShiftCashAdjustmentKind;
  closedShifts: ReadonlyArray<ClosedShiftAdjustmentSource>;
  activeDraft?: ActiveShiftDraftAdjustmentSource | null;
  startDate: string;
  endDate: string;
}): ShiftCashAdjustmentRangeSummary {
  const [resolvedStart, resolvedEnd] =
    params.startDate <= params.endDate
      ? [params.startDate, params.endDate]
      : [params.endDate, params.startDate];

  const entries: ShiftCashAdjustmentHistoryEntry[] = [];

  const appendItems = (source: {
    sourceStatus: "draft" | "closed";
    reportNo: string | null;
    timestampIso: string;
    cashierLabel: string;
    items: ReadonlyArray<ShiftCashAdjustmentItem>;
  }) => {
    const entryDate = toWibDateKeyFromIso(source.timestampIso);
    if (entryDate < resolvedStart || entryDate > resolvedEnd) {
      return;
    }
    for (const item of source.items) {
      entries.push({
        key: `${source.sourceStatus}:${source.reportNo ?? "active"}:${item.id}`,
        id: item.id,
        entryDate,
        sourceStatus: source.sourceStatus,
        reportNo: source.reportNo,
        cashierLabel: source.cashierLabel,
        timestampIso: source.timestampIso,
        ...(item.category ? { category: item.category } : {}),
        itemName: item.itemName,
        qtyLabel: item.qtyLabel,
        amount: Math.round(item.amount),
      });
    }
  };

  if (params.activeDraft) {
    const draftItems =
      params.kind === "income"
        ? params.activeDraft.incomes
        : params.activeDraft.expenses;
    const draftTimestamp =
      params.activeDraft.shiftEndIso ||
      params.activeDraft.updatedAt ||
      params.activeDraft.shiftStartIso;
    const cashierIn = params.activeDraft.shiftInCashierName.trim() || "-";
    const cashierOut = params.activeDraft.shiftOutCashierName.trim() || cashierIn;
    appendItems({
      sourceStatus: "draft",
      reportNo: null,
      timestampIso: draftTimestamp,
      cashierLabel:
        cashierIn === cashierOut ? cashierIn : `${cashierIn} -> ${cashierOut}`,
      items: draftItems,
    });
  }

  for (const shift of params.closedShifts) {
    const shiftItems = params.kind === "income" ? shift.incomes : shift.expenses;
    const shiftTimestamp =
      shift.shiftEndIso || shift.closedAtIso || shift.shiftStartIso;
    const cashierIn = shift.shiftInCashierName.trim() || "-";
    const cashierOut = shift.shiftOutCashierName.trim() || cashierIn;
    appendItems({
      sourceStatus: "closed",
      reportNo: shift.reportNo,
      timestampIso: shiftTimestamp,
      cashierLabel:
        cashierIn === cashierOut ? cashierIn : `${cashierIn} -> ${cashierOut}`,
      items: shiftItems,
    });
  }

  entries.sort((a, b) => {
    if (a.entryDate !== b.entryDate) {
      return a.entryDate < b.entryDate ? 1 : -1;
    }
    if (a.sourceStatus !== b.sourceStatus) {
      return a.sourceStatus === "draft" ? -1 : 1;
    }
    return b.timestampIso.localeCompare(a.timestampIso);
  });

  const groupsMap = new Map<string, ShiftCashAdjustmentHistoryEntry[]>();
  let grandTotal = 0;
  let draftTotal = 0;
  let closedTotal = 0;

  for (const entry of entries) {
    grandTotal += entry.amount;
    if (entry.sourceStatus === "draft") {
      draftTotal += entry.amount;
    } else {
      closedTotal += entry.amount;
    }
    const existing = groupsMap.get(entry.entryDate);
    if (existing) {
      existing.push(entry);
    } else {
      groupsMap.set(entry.entryDate, [entry]);
    }
  }

  const dailyGroups: ShiftCashAdjustmentDailyGroup[] = Array.from(
    groupsMap.entries()
  )
    .sort((a, b) => (a[0] < b[0] ? 1 : -1))
    .map(([entryDate, dayEntries]) => ({
      entryDate,
      entries: dayEntries,
      dailySubtotal: dayEntries.reduce((sum, item) => sum + item.amount, 0),
      itemCount: dayEntries.length,
    }));

  const categorySummary =
    params.kind === "expense"
      ? summarizeShiftExpensesByCategory(
          entries.map((item) => ({
            id: item.id,
            category: item.category,
            itemName: item.itemName,
            qtyLabel: item.qtyLabel,
            amount: item.amount,
          }))
        )
      : [];

  return {
    entries,
    dailyGroups,
    categorySummary,
    grandTotal,
    draftTotal,
    closedTotal,
    totalCount: entries.length,
    daysCount: dailyGroups.length,
  };
}

export interface ShiftClosingJournalRowInsert {
  outlet_id: string;
  journal_no: string;
  entry_date: string;
  description: string;
  debit_account: string;
  credit_account: string;
  amount: number;
  source_type: string;
  reference_id: string;
  created_by: string;
}

/**
 * Membangun baris jurnal akuntansi untuk Pemasukan (`JV-SHF-IN-...`) dan Pengeluaran
 * (`JV-SHF-...`) kas laci saat laporan closing shift disimpan atau disinkronkan ulang.
 */
export function buildShiftClosingJournalRows(params: {
  outletId: string;
  reportNo: string;
  entryDateWib: string;
  createdBy: string;
  incomes?: ReadonlyArray<ShiftCashAdjustmentItem>;
  expenses?: ReadonlyArray<ShiftCashAdjustmentItem>;
}): ShiftClosingJournalRowInsert[] {
  const reportSuffix = params.reportNo.slice(-8) || "SHIFT";
  const rows: ShiftClosingJournalRowInsert[] = [];

  const expenses = Array.isArray(params.expenses) ? params.expenses : [];
  expenses.forEach((exp, idx) => {
    const amount = Math.round(Number(exp.amount ?? 0));
    if (amount <= 0) return;
    const category = exp.category ?? "Operasional Floor/Kasir";
    const mapping = mapBookkeepingEntryToAccounting({
      direction: "expense",
      method: "cash",
      category,
    });
    rows.push({
      outlet_id: params.outletId,
      journal_no: `JV-SHF-${reportSuffix}-${idx + 1}`,
      entry_date: params.entryDateWib,
      description: `[Pengeluaran Kas Shift ${params.reportNo} • ${exp.category ?? "Operasional"}] ${exp.itemName} (${exp.qtyLabel})`,
      debit_account: mapping.debitAccount,
      credit_account: "Kas Tunai (Laci Shift)",
      amount,
      source_type: mapping.sourceType,
      reference_id: params.reportNo,
      created_by: params.createdBy,
    });
  });

  const incomes = Array.isArray(params.incomes) ? params.incomes : [];
  incomes.forEach((inc, idx) => {
    const amount = Math.round(Number(inc.amount ?? 0));
    if (amount <= 0) return;
    const mapping = mapBookkeepingEntryToAccounting({
      direction: "income",
      method: "cash",
      category: "Pendapatan Lain-Lain",
    });
    rows.push({
      outlet_id: params.outletId,
      journal_no: `JV-SHF-IN-${reportSuffix}-${idx + 1}`,
      entry_date: params.entryDateWib,
      description: `[Pemasukan Kas Shift ${params.reportNo}] ${inc.itemName} (${inc.qtyLabel})`,
      debit_account: "Kas Tunai (Laci Shift)",
      credit_account: mapping.creditAccount,
      amount,
      source_type: mapping.sourceType,
      reference_id: params.reportNo,
      created_by: params.createdBy,
    });
  });

  return rows;
}

export interface HistoricalShiftJournalSource {
  outletId: string;
  reportNo: string;
  closedAtIso: string;
  closedByUserId?: string | null;
  incomes?: ReadonlyArray<ShiftCashAdjustmentItem>;
  expenses?: ReadonlyArray<ShiftCashAdjustmentItem>;
}

export interface ExistingShiftJournalRef {
  outlet_id: string;
  journal_no: string;
  reference_id?: string | null;
}

/**
 * Menghitung jurnal shift (`JV-SHF-...` & `JV-SHF-IN-...`) yang belum pernah diposting
 * untuk laporan closing shift lama (`audit_logs` `shift.closed`), secara idempoten.
 */
export function computeMissingHistoricalShiftJournals(params: {
  reports: ReadonlyArray<HistoricalShiftJournalSource>;
  existingJournals: ReadonlyArray<ExistingShiftJournalRef>;
  fallbackUserId: string;
}): ShiftClosingJournalRowInsert[] {
  const globalUsedJournalNos = new Set<string>();
  const existingJournalNosByOutlet = new Set<string>();
  const existingSidesByOutletRef = new Set<string>();

  for (const j of params.existingJournals) {
    const outletId = String(j.outlet_id ?? "");
    const journalNo = String(j.journal_no ?? "");
    const refId = String(j.reference_id ?? "");
    if (!journalNo) continue;
    globalUsedJournalNos.add(journalNo);
    if (!outletId) continue;
    existingJournalNosByOutlet.add(`${outletId}::${journalNo}`);
    if (refId && journalNo.startsWith("JV-SHF-")) {
      const side = journalNo.startsWith("JV-SHF-IN-") ? "income" : "expense";
      existingSidesByOutletRef.add(`${outletId}::${refId}::${side}`);
    }
  }

  const seenReports = new Set<string>();
  const missingRows: ShiftClosingJournalRowInsert[] = [];

  for (const report of params.reports) {
    if (!report.outletId || !report.reportNo) continue;
    const reportKey = `${report.outletId}::${report.reportNo}`;
    if (seenReports.has(reportKey)) continue;
    seenReports.add(reportKey);

    const entryDateWib = toWibDateKeyFromIso(report.closedAtIso);
    const createdBy = report.closedByUserId?.trim() || params.fallbackUserId;

    const candidates = buildShiftClosingJournalRows({
      outletId: report.outletId,
      reportNo: report.reportNo,
      entryDateWib,
      createdBy,
      incomes: report.incomes,
      expenses: report.expenses,
    });

    const outletTag = report.outletId.replace(/[^a-zA-Z0-9]/g, "").slice(0, 4).toUpperCase() || "CAB";

    for (const row of candidates) {
      const side = row.journal_no.startsWith("JV-SHF-IN-")
        ? "income"
        : "expense";
      if (
        existingJournalNosByOutlet.has(`${row.outlet_id}::${row.journal_no}`) ||
        existingSidesByOutletRef.has(
          `${row.outlet_id}::${row.reference_id}::${side}`
        )
      ) {
        continue;
      }

      let uniqueJournalNo = row.journal_no;
      if (globalUsedJournalNos.has(uniqueJournalNo)) {
        uniqueJournalNo = `${row.journal_no}-${outletTag}`;
        let suffixCounter = 2;
        while (globalUsedJournalNos.has(uniqueJournalNo)) {
          uniqueJournalNo = `${row.journal_no}-${outletTag}${suffixCounter}`;
          suffixCounter += 1;
        }
      }

      globalUsedJournalNos.add(uniqueJournalNo);
      existingJournalNosByOutlet.add(`${row.outlet_id}::${uniqueJournalNo}`);
      missingRows.push({
        ...row,
        journal_no: uniqueJournalNo,
      });
    }
  }

  return missingRows;
}

/**
 * Menyaring entri Pembukuan 2 Arah untuk jendela shift aktif/lampau:
 * menyertakan entri yang `createdAt`-nya berada di rentang shift ATAU
 * `entryDate` (tanggal WIB)-nya masuk dalam rentang tanggal shift tersebut
 * (mengakomodasi inputan lampau / backdated).
 */
export function filterBookkeepingEntriesForShiftWindow<
  T extends { id: string; journalNo?: string; createdAt: string; entryDate: string },
>(
  entries: ReadonlyArray<T>,
  shiftStartIso: string,
  shiftEndIso: string
): T[] {
  const startDateRaw = toWibDateKeyFromIso(shiftStartIso);
  const endDateRaw = toWibDateKeyFromIso(shiftEndIso);
  const [startDateWib, endDateWib] =
    startDateRaw <= endDateRaw
      ? [startDateRaw, endDateRaw]
      : [endDateRaw, startDateRaw];

  const seenIds = new Set<string>();
  const filtered: T[] = [];

  for (const entry of entries) {
    if (!entry.id || seenIds.has(entry.id)) continue;
    const inTimestampWindow =
      Boolean(entry.createdAt) &&
      entry.createdAt >= shiftStartIso &&
      entry.createdAt <= shiftEndIso;
    const inEntryDateWindow =
      Boolean(entry.entryDate) &&
      entry.entryDate >= startDateWib &&
      entry.entryDate <= endDateWib;

    if (!inTimestampWindow && !inEntryDateWindow) continue;
    seenIds.add(entry.id);
    filtered.push(entry);
  }

  return filtered;
}

export interface ReconcilableShiftBookkeepingRef {
  id: string;
  journalNo?: string;
  entryDate: string;
  category: string;
  description: string;
  amount: number;
  createdAt: string;
  actorName: string;
}

export interface ReconcilableClosedShiftReport {
  reportNo: string;
  shiftStartIso: string;
  shiftEndIso: string;
  closedAtIso: string;
  openingCash: number;
  actualClosingCash: number;
  cashDifference: number;
  expectedClosingCash: number;
  incomes?: ShiftCashAdjustmentItem[];
  expenses?: ShiftCashAdjustmentItem[];
  totalBookkeepingCashIn?: number;
  totalBookkeepingCashOut?: number;
  totalTransferIncomes?: number;
  totalTransferExpenses?: number;
  bookkeepingCashInEntries?: ReconcilableShiftBookkeepingRef[];
  bookkeepingCashOutEntries?: ReconcilableShiftBookkeepingRef[];
  transferIncomeEntries?: ReconcilableShiftBookkeepingRef[];
  transferBookkeepingEntries?: TransferBookkeepingEntryView[];
  metrics: {
    cashRevenue: number;
    cashRefundTotal: number;
  };
}

function appendUniqueBookkeepingItems<
  T extends { id: string; journalNo?: string; amount: number },
>(
  existing: ReadonlyArray<T>,
  additions: ReadonlyArray<T>
): T[] {
  const result = [...existing];
  const seenIds = new Set(existing.map((e) => e.id).filter(Boolean));
  const seenNos = new Set(
    existing.map((e) => e.journalNo ?? "").filter(Boolean)
  );
  for (const item of additions) {
    if (seenIds.has(item.id)) continue;
    if (item.journalNo && seenNos.has(item.journalNo)) continue;
    seenIds.add(item.id);
    if (item.journalNo) seenNos.add(item.journalNo);
    result.push(item);
  }
  return result;
}

/**
 * Merekonsiliasi laporan closing shift yang sudah tersimpan (`audit_logs`)
 * dengan entri pembukuan uang masuk/keluar terbaru dari `accounting_journals`
 * (termasuk inputan lampau yang dicatat setelah shift ditutup) tanpa duplikasi.
 */
export function reconcileClosedShiftReportsWithBookkeeping<
  TReport extends ReconcilableClosedShiftReport,
>(
  reports: ReadonlyArray<TReport>,
  bookkeepingEntries: ReadonlyArray<ShiftBookkeepingEntryItem>
): TReport[] {
  if (reports.length === 0 || bookkeepingEntries.length === 0) {
    return [...reports];
  }

  // Indeks kandidat laporan beserta jendela tanggal WIB
  const indexed = reports.map((report, idx) => {
    const startRaw = toWibDateKeyFromIso(report.shiftStartIso);
    const endRaw = toWibDateKeyFromIso(
      report.shiftEndIso || report.closedAtIso
    );
    const [startDateWib, endDateWib] =
      startRaw <= endRaw ? [startRaw, endRaw] : [endRaw, startRaw];
    return { idx, report, startDateWib, endDateWib };
  });

  // Urutan dari laporan terbaru (closedAtIso / shiftEndIso DESC) untuk fallback per tanggal WIB
  const sortedNewestFirst = [...indexed].sort((a, b) =>
    (b.report.closedAtIso || b.report.shiftEndIso).localeCompare(
      a.report.closedAtIso || a.report.shiftEndIso
    )
  );

  // Kumpulkan pasangan report idx -> entries yang perlu digabungkan
  const additionsByReportIdx = new Map<number, ShiftBookkeepingEntryItem[]>();

  // Cek apakah suatu entri sudah tersimpan di salah satu laporan (hindari pindah/ganda)
  const alreadySnapshottedIds = new Set<string>();
  const alreadySnapshottedNos = new Set<string>();
  for (const r of reports) {
    for (const list of [
      r.bookkeepingCashInEntries ?? [],
      r.bookkeepingCashOutEntries ?? [],
      r.transferIncomeEntries ?? [],
      r.transferBookkeepingEntries ?? [],
    ]) {
      for (const item of list) {
        if (item.id) alreadySnapshottedIds.add(item.id);
        if (item.journalNo) alreadySnapshottedNos.add(item.journalNo);
      }
    }
  }

  for (const entry of bookkeepingEntries) {
    if (
      alreadySnapshottedIds.has(entry.id) ||
      (entry.journalNo && alreadySnapshottedNos.has(entry.journalNo))
    ) {
      continue;
    }

    // Prioritas 1: cocok tepat dengan rentang timestamp shift (createdAt)
    const exactMatch =
      sortedNewestFirst.find(
        (item) =>
          Boolean(entry.createdAt) &&
          entry.createdAt >= item.report.shiftStartIso &&
          entry.createdAt <= item.report.shiftEndIso
      ) ??
      // Prioritas 2: inputan lampau / susulan untuk entryDate yang masuk rentang tanggal shift
      sortedNewestFirst.find(
        (item) =>
          Boolean(entry.entryDate) &&
          entry.entryDate >= item.startDateWib &&
          entry.entryDate <= item.endDateWib
      );

    if (!exactMatch) continue;
    const list = additionsByReportIdx.get(exactMatch.idx) ?? [];
    list.push(entry);
    additionsByReportIdx.set(exactMatch.idx, list);
  }

  // Indeks entri pembukuan live dari database agar snapshot lama yang dikonversi
  // (mis. Transfer -> Kas Tunai) atau diedit otomatis berpindah bucket & dihitung ulang.
  const liveById = new Map<string, ShiftBookkeepingEntryItem>();
  const liveByNo = new Map<string, ShiftBookkeepingEntryItem>();
  for (const entry of bookkeepingEntries) {
    if (entry.id) liveById.set(entry.id, entry);
    if (entry.journalNo) liveByNo.set(entry.journalNo, entry);
  }

  const findLiveEntry = (item: {
    id: string;
    journalNo?: string;
  }): ShiftBookkeepingEntryItem | undefined =>
    (item.id ? liveById.get(item.id) : undefined) ??
    (item.journalNo ? liveByNo.get(item.journalNo) : undefined);

  const toTransferSnapshotItem = (e: ShiftBookkeepingEntryItem) => ({
    id: e.id,
    journalNo: e.journalNo,
    entryDate: e.entryDate,
    category: e.category,
    description: e.description,
    amount: e.amount,
    createdAt: e.createdAt,
    actorName: e.actorName,
  });

  return indexed.map(({ idx, report }) => {
    const additions = additionsByReportIdx.get(idx) ?? [];

    let hasReclassifiedSnapshot = false;
    const preservedCashIn: ReconcilableShiftBookkeepingRef[] = [];
    const preservedCashOut: ReconcilableShiftBookkeepingRef[] = [];
    const preservedTfIn: ReconcilableShiftBookkeepingRef[] = [];
    const preservedTfOut: Array<{
      id: string;
      journalNo: string;
      entryDate: string;
      category: string;
      description: string;
      amount: number;
      createdAt: string;
      actorName: string;
    }> = [];
    const movedFromSnapshots: ShiftBookkeepingEntryItem[] = [];

    for (const item of report.bookkeepingCashInEntries ?? []) {
      const live = findLiveEntry(item);
      if (
        live &&
        (live.method !== "cash" ||
          (live.direction !== "income" && live.direction !== "capital") ||
          live.amount !== item.amount ||
          live.description !== item.description ||
          live.category !== item.category)
      ) {
        hasReclassifiedSnapshot = true;
        movedFromSnapshots.push(live);
      } else {
        preservedCashIn.push(item);
      }
    }

    for (const item of report.bookkeepingCashOutEntries ?? []) {
      const live = findLiveEntry(item);
      if (
        live &&
        (live.method !== "cash" ||
          live.direction !== "expense" ||
          live.amount !== item.amount ||
          live.description !== item.description ||
          live.category !== item.category)
      ) {
        hasReclassifiedSnapshot = true;
        movedFromSnapshots.push(live);
      } else {
        preservedCashOut.push(item);
      }
    }

    for (const item of report.transferIncomeEntries ?? []) {
      const live = findLiveEntry(item);
      if (
        live &&
        (live.method !== "transfer" ||
          (live.direction !== "income" && live.direction !== "capital") ||
          live.amount !== item.amount ||
          live.description !== item.description ||
          live.category !== item.category)
      ) {
        hasReclassifiedSnapshot = true;
        movedFromSnapshots.push(live);
      } else {
        preservedTfIn.push(item);
      }
    }

    for (const item of report.transferBookkeepingEntries ?? []) {
      const live = findLiveEntry(item);
      if (
        live &&
        (live.method !== "transfer" ||
          live.direction !== "expense" ||
          live.amount !== item.amount ||
          live.description !== item.description ||
          live.category !== item.category)
      ) {
        hasReclassifiedSnapshot = true;
        movedFromSnapshots.push(live);
      } else {
        preservedTfOut.push(item);
      }
    }

    if (additions.length === 0 && !hasReclassifiedSnapshot) {
      return report;
    }

    const breakdown = summarizeShiftBookkeepingEntries([
      ...movedFromSnapshots,
      ...additions,
    ]);

    const nextCashIn = appendUniqueBookkeepingItems<ReconcilableShiftBookkeepingRef>(
      preservedCashIn,
      breakdown.cashIncomes
    );
    const nextCashOut = appendUniqueBookkeepingItems<ReconcilableShiftBookkeepingRef>(
      preservedCashOut,
      breakdown.cashExpenses
    );
    const nextTfIn = appendUniqueBookkeepingItems<ReconcilableShiftBookkeepingRef>(
      preservedTfIn,
      breakdown.transferIncomes
    );
    const nextTfOut = appendUniqueBookkeepingItems(
      preservedTfOut,
      breakdown.transferExpenses.map(toTransferSnapshotItem)
    );

    const nextCashInTotal = nextCashIn.reduce((sum, e) => sum + e.amount, 0);
    const nextCashOutTotal = nextCashOut.reduce((sum, e) => sum + e.amount, 0);
    const nextTfInTotal = nextTfIn.reduce((sum, e) => sum + e.amount, 0);
    const nextTfOutTotal = nextTfOut.reduce((sum, e) => sum + e.amount, 0);

    const recalculated = calculateShiftCashSummary({
      openingCash: report.openingCash,
      cashRevenue: report.metrics.cashRevenue,
      cashRefundTotal: report.metrics.cashRefundTotal,
      incomes: report.incomes ?? [],
      expenses: report.expenses ?? [],
      bookkeepingCashInTotal: nextCashInTotal,
      bookkeepingCashOutTotal: nextCashOutTotal,
      actualClosingCash: report.actualClosingCash,
    });

    return {
      ...report,
      bookkeepingCashInEntries: nextCashIn,
      bookkeepingCashOutEntries: nextCashOut,
      transferIncomeEntries: nextTfIn,
      transferBookkeepingEntries: nextTfOut,
      totalBookkeepingCashIn: nextCashInTotal,
      totalBookkeepingCashOut: nextCashOutTotal,
      totalTransferIncomes: nextTfInTotal,
      totalTransferExpenses: nextTfOutTotal,
      expectedClosingCash: recalculated.expectedClosingCash,
      cashDifference: recalculated.cashDifference,
    };
  });
}

export interface MergedShiftCashAdjustments {
  mergedIncomes: ShiftCashAdjustmentItem[];
  mergedExpenses: ShiftCashAdjustmentItem[];
  combinedIncomeCount: number;
  combinedIncomeTotal: number;
  combinedExpenseCount: number;
  combinedExpenseTotal: number;
  combinedExpenseCategorySummary: ShiftExpenseCategorySummary[];
}

/**
 * Menggabungkan item Pemasukan Kas Shift + Pembukuan Uang Masuk Tunai (Laci)
 * serta Pengeluaran Kas Shift + Pembukuan Uang Keluar Tunai (Laci) agar
 * tampil utuh pada ringkasan Closing Shift, Preview Struk, dan Thermal ESC/POS.
 */
export function mergeShiftCashAdjustments(params: {
  incomes: ReadonlyArray<ShiftCashAdjustmentItem>;
  expenses: ReadonlyArray<ShiftCashAdjustmentItem>;
  bookkeepingCashInEntries?: ReadonlyArray<{
    id: string;
    journalNo?: string;
    category: string;
    description: string;
    amount: number;
  }>;
  bookkeepingCashOutEntries?: ReadonlyArray<{
    id: string;
    journalNo?: string;
    category: string;
    description: string;
    amount: number;
  }>;
  totalIncomesOverride?: number;
  totalExpensesOverride?: number;
  totalBookkeepingCashInOverride?: number;
  totalBookkeepingCashOutOverride?: number;
}): MergedShiftCashAdjustments {
  const bkCashIn = params.bookkeepingCashInEntries ?? [];
  const bkCashOut = params.bookkeepingCashOutEntries ?? [];

  const mergedIncomes: ShiftCashAdjustmentItem[] = [
    ...params.incomes,
    ...bkCashIn.map((entry) => ({
      id: `bk-in-${entry.id}`,
      category: entry.category,
      itemName: entry.description,
      qtyLabel: entry.journalNo ? entry.journalNo : "Tunai",
      amount: Math.max(0, Math.round(Number(entry.amount ?? 0))),
    })),
  ];

  const mergedExpenses: ShiftCashAdjustmentItem[] = [
    ...params.expenses,
    ...bkCashOut.map((entry) => ({
      id: `bk-out-${entry.id}`,
      category: entry.category || "Operasional Floor/Kasir",
      itemName: entry.description,
      qtyLabel: entry.journalNo ? entry.journalNo : "Tunai",
      amount: Math.max(0, Math.round(Number(entry.amount ?? 0))),
    })),
  ];

  const shiftInTotal =
    params.totalIncomesOverride ??
    params.incomes.reduce((sum, item) => sum + item.amount, 0);
  const bkInTotal =
    params.totalBookkeepingCashInOverride ??
    bkCashIn.reduce((sum, item) => sum + item.amount, 0);

  const shiftOutTotal =
    params.totalExpensesOverride ??
    params.expenses.reduce((sum, item) => sum + item.amount, 0);
  const bkOutTotal =
    params.totalBookkeepingCashOutOverride ??
    bkCashOut.reduce((sum, item) => sum + item.amount, 0);

  return {
    mergedIncomes,
    mergedExpenses,
    combinedIncomeCount: mergedIncomes.length,
    combinedIncomeTotal: shiftInTotal + bkInTotal,
    combinedExpenseCount: mergedExpenses.length,
    combinedExpenseTotal: shiftOutTotal + bkOutTotal,
    combinedExpenseCategorySummary:
      summarizeShiftExpensesByCategory(mergedExpenses),
  };
}

export interface RecalculableClosedShiftMetrics {
  cashRevenue: number;
  qrisRevenue: number;
  cashRefundTotal: number;
  paidOrders?: ReadonlyArray<unknown>;
  cancelledOrders?: ReadonlyArray<unknown>;
}

export interface ReconcilableClosedShiftWithOrders<
  TMetrics extends RecalculableClosedShiftMetrics = RecalculableClosedShiftMetrics,
> extends ReconcilableClosedShiftReport {
  cashRevenue?: number;
  qrisRevenue?: number;
  cashRefundTotal?: number;
  metrics: TMetrics;
}

/**
 * Merekonsiliasi laporan closing shift yang sudah ditutup (`audit_logs`)
 * dengan metrik transaksi & refund terbaru dari tabel `orders`/`refunds`
 * (mis. koreksi void QRIS 308rb & Open Bill `paid_at`) secara read-time
 * tanpa memodifikasi `audit_logs` yang bersifat append-only.
 */
export function reconcileClosedShiftReportsWithOrders<
  TMetrics extends RecalculableClosedShiftMetrics,
  TReport extends ReconcilableClosedShiftWithOrders<TMetrics>,
>(
  reports: ReadonlyArray<TReport>,
  recalculatedByReportNo: ReadonlyMap<
    string,
    { metrics: TMetrics; matchingOrdersCount: number }
  >
): TReport[] {
  if (reports.length === 0 || recalculatedByReportNo.size === 0) {
    return [...reports];
  }

  return reports.map((report) => {
    const fresh = recalculatedByReportNo.get(report.reportNo);
    if (!fresh) {
      return report;
    }

    // Pertahankan snapshot laporan demo/seed sintetis yang tidak memiliki baris order riil di DB
    if (
      fresh.matchingOrdersCount === 0 &&
      ((report.metrics.paidOrders?.length ?? 0) > 0 ||
        report.metrics.cashRevenue > 0 ||
        report.metrics.qrisRevenue > 0)
    ) {
      return report;
    }

    const bkCashInTotal =
      typeof report.totalBookkeepingCashIn === "number"
        ? report.totalBookkeepingCashIn
        : (report.bookkeepingCashInEntries ?? []).reduce(
            (sum, item) => sum + item.amount,
            0
          );
    const bkCashOutTotal =
      typeof report.totalBookkeepingCashOut === "number"
        ? report.totalBookkeepingCashOut
        : (report.bookkeepingCashOutEntries ?? []).reduce(
            (sum, item) => sum + item.amount,
            0
          );

    const recalculated = calculateShiftCashSummary({
      openingCash: report.openingCash,
      cashRevenue: fresh.metrics.cashRevenue,
      cashRefundTotal: fresh.metrics.cashRefundTotal,
      incomes: report.incomes ?? [],
      expenses: report.expenses ?? [],
      bookkeepingCashInTotal: bkCashInTotal,
      bookkeepingCashOutTotal: bkCashOutTotal,
      actualClosingCash: report.actualClosingCash,
    });

    return {
      ...report,
      cashRevenue: fresh.metrics.cashRevenue,
      qrisRevenue: fresh.metrics.qrisRevenue,
      cashRefundTotal: fresh.metrics.cashRefundTotal,
      expectedClosingCash: recalculated.expectedClosingCash,
      cashDifference: recalculated.cashDifference,
      metrics: fresh.metrics,
    };
  });
}






