import { toWibDateString } from "./datetime.ts";
import {
  summarizeTransactionsSummary,
  type MenuSalesBreakdownOrderInput,
  type TransactionSummaryInput,
} from "./transactions.ts";

export interface DailyGroupedBucket<T> {
  dateYmd: string;
  items: T[];
}

/**
 * Mengelompokkan item laporan per tanggal WIB (`YYYY-MM-DD`) dengan urutan deterministik.
 */
export function groupItemsByWibDay<T>(
  items: ReadonlyArray<T>,
  getDateInput: (item: T) => string | Date,
  sortOrder: "desc" | "asc" = "desc"
): Array<DailyGroupedBucket<T>> {
  const bucketMap = new Map<string, T[]>();

  for (const item of items) {
    const ymd = toWibDateString(getDateInput(item));
    const bucket = bucketMap.get(ymd) ?? [];
    bucket.push(item);
    bucketMap.set(ymd, bucket);
  }

  return Array.from(bucketMap.keys())
    .sort((a, b) =>
      sortOrder === "asc" ? a.localeCompare(b) : b.localeCompare(a)
    )
    .map((dateYmd) => ({
      dateYmd,
      items: bucketMap.get(dateYmd) ?? [],
    }));
}

export interface DailyAmountBucket<T> {
  dateYmd: string;
  items: T[];
  count: number;
  subtotalAmount: number;
}

export interface DailyAmountReportSummary<T> {
  days: Array<DailyAmountBucket<T>>;
  grandTotalCount: number;
  grandTotalAmount: number;
}

/**
 * Mengelompokkan catatan bertanggal dan menghitung Subtotal Per Hari + Grand Total.
 */
export function summarizeAmountByWibDay<T>(
  rows: ReadonlyArray<T>,
  getDateInput: (row: T) => string | Date,
  getAmount: (row: T) => number,
  sortOrder: "desc" | "asc" = "desc"
): DailyAmountReportSummary<T> {
  const grouped = groupItemsByWibDay(rows, getDateInput, sortOrder);
  let grandTotalCount = 0;
  let grandTotalAmount = 0;

  const days = grouped.map((g) => {
    const subtotalAmount = g.items.reduce(
      (sum, row) => sum + Math.round(getAmount(row)),
      0
    );
    grandTotalCount += g.items.length;
    grandTotalAmount += subtotalAmount;
    return {
      dateYmd: g.dateYmd,
      items: g.items,
      count: g.items.length,
      subtotalAmount,
    };
  });

  return {
    days,
    grandTotalCount,
    grandTotalAmount,
  };
}

export interface TransactionDailyInput extends TransactionSummaryInput {
  createdAt: string;
}

export interface DailyTransactionSubtotalRow {
  dateYmd: string;
  totalOrdersCount: number;
  paidOrdersCount: number;
  cancelledOrdersCount: number;
  entertainOrdersCount: number;
  entertainTotal: number;
  grossSales: number;
  totalDiscount: number;
  totalRefund: number;
  netSales: number;
}

export interface DailyTransactionReportSummary {
  days: DailyTransactionSubtotalRow[];
  grandTotal: Omit<DailyTransactionSubtotalRow, "dateYmd"> & { daysCount: number };
}

/**
 * Mengelompokkan riwayat transaksi per hari WIB lengkap dengan Subtotal Per Hari
 * dan Grand Total seluruh rentang tanggal aktif.
 */
export function summarizeTransactionsByWibDay(
  transactions: ReadonlyArray<TransactionDailyInput>,
  sortOrder: "desc" | "asc" = "desc"
): DailyTransactionReportSummary {
  const grouped = groupItemsByWibDay(
    transactions,
    (tx) => tx.createdAt,
    sortOrder
  );

  const overall = summarizeTransactionsSummary(transactions, "Grand Total");
  const days: DailyTransactionSubtotalRow[] = grouped.map((g) => {
    const daySummary = summarizeTransactionsSummary(g.items, g.dateYmd);
    return {
      dateYmd: g.dateYmd,
      totalOrdersCount: daySummary.totalOrdersCount,
      paidOrdersCount: daySummary.paidOrdersCount,
      cancelledOrdersCount: daySummary.cancelledOrdersCount,
      entertainOrdersCount: daySummary.entertainOrdersCount,
      entertainTotal: daySummary.entertainTotal,
      grossSales: daySummary.grossSales,
      totalDiscount: daySummary.totalDiscount,
      totalRefund: daySummary.totalRefund,
      netSales: daySummary.netSales,
    };
  });

  return {
    days,
    grandTotal: {
      daysCount: days.length,
      totalOrdersCount: overall.totalOrdersCount,
      paidOrdersCount: overall.paidOrdersCount,
      cancelledOrdersCount: overall.cancelledOrdersCount,
      entertainOrdersCount: overall.entertainOrdersCount,
      entertainTotal: overall.entertainTotal,
      grossSales: overall.grossSales,
      totalDiscount: overall.totalDiscount,
      totalRefund: overall.totalRefund,
      netSales: overall.netSales,
    },
  };
}

export interface MenuSalesDailyOrderInput extends MenuSalesBreakdownOrderInput {
  createdAt: string;
}

export interface DailyMenuSalesSubtotalRow {
  dateYmd: string;
  paidBillsCount: number;
  totalQty: number;
  totalPayment: number;
  entertainQty: number;
}

export interface DailyMenuSalesSummary {
  days: DailyMenuSalesSubtotalRow[];
  grandTotalBillsCount: number;
  grandTotalQty: number;
  grandTotalPayment: number;
  grandTotalEntertainQty: number;
}

/**
 * Mengelompokkan ringkasan Penjualan Menu berdasarkan Total Bill per hari WIB + Grand Total.
 */
export function summarizeMenuSalesByWibDay(
  orders: ReadonlyArray<MenuSalesDailyOrderInput>,
  sortOrder: "desc" | "asc" = "desc"
): DailyMenuSalesSummary {
  const paidOrders = orders.filter(
    (ord) =>
      ord.status === "paid" || ord.status === "ready" || ord.status === "served"
  );
  const grouped = groupItemsByWibDay(
    paidOrders,
    (ord) => ord.createdAt,
    sortOrder
  );

  let grandTotalBillsCount = 0;
  let grandTotalQty = 0;
  let grandTotalPayment = 0;
  let grandTotalEntertainQty = 0;

  const days: DailyMenuSalesSubtotalRow[] = grouped.map((g) => {
    let paidBillsCount = 0;
    let totalQty = 0;
    let totalPayment = 0;
    let entertainQty = 0;

    for (const ord of g.items) {
      const ordQty = ord.items.reduce(
        (sum, i) => sum + (i.qty > 0 ? i.qty : 0),
        0
      );
      if (ord.isEntertain) {
        entertainQty += ordQty;
        continue;
      }
      paidBillsCount += 1;
      totalQty += ordQty;
      totalPayment += Math.max(0, Math.round(ord.total));
    }

    grandTotalBillsCount += paidBillsCount;
    grandTotalQty += totalQty;
    grandTotalPayment += totalPayment;
    grandTotalEntertainQty += entertainQty;

    return {
      dateYmd: g.dateYmd,
      paidBillsCount,
      totalQty,
      totalPayment,
      entertainQty,
    };
  });

  return {
    days,
    grandTotalBillsCount,
    grandTotalQty,
    grandTotalPayment,
    grandTotalEntertainQty,
  };
}
