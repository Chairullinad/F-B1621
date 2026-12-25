"use server";

import { formatProductNameWithAddons } from "@/lib/addons";
import { buildAccurateCompositionSlices } from "@/lib/analytics-composition";
import {
  buildBusinessTipsProducts,
  type BusinessTipsProduct,
} from "@/lib/business-tips";
import { parseWibDateRange, toWibDateString } from "@/lib/datetime";
import {
  buildQrisOverrideOrderIdSet,
  resolveEffectivePaymentMethod,
} from "@/lib/order-display";
import {
  filterVisibleOutletsForStaff,
  resolveScopedSingleOutletId,
} from "@/lib/outlets";
import {
  summarizeTransactionsByWibDay,
  type DailyTransactionReportSummary,
} from "@/lib/report-daily";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import type { OrderStatus, PaymentMethod, UserRole } from "@/lib/types/database";
import { requireStaffRole } from "@/server/auth";
import {
  fetchAllPaginatedWithColumnFallback,
  fetchInChunksPaginated,
} from "@/server/query-helpers";

export interface HourlySalesPoint {
  hour: string; // e.g. "10:00"
  sales: number; // Rupiah
  bills: number; // Order count
}

export interface LowStockIngredientView {
  id: string;
  name: string;
  minStock: number;
  currentStock: number;
  unit: string;
}

export interface CompositionSlice {
  label: string;
  value: number; // Rupiah
  count: number;
  percentage: number; // 0 - 100
  color: string;
}

export interface TopProductView {
  no: number;
  name: string;
  category: string;
  totalSales: number;
  qtySold: number;
}

export interface OutletPerformanceView {
  no: number;
  id: string;
  name: string;
  totalSales: number;
  totalBill: number;
}

export interface BusinessTipsData {
  topProducts: BusinessTipsProduct[];
  bottomProducts: BusinessTipsProduct[];
  lastUpdatedDateStr: string;
}

export interface EsbDashboardAnalyticsData {
  staff: {
    fullName: string;
    role: UserRole;
    outletId: string;
    outletName: string;
  };
  filter: {
    company: string;
    brand: string;
    outletId: string;
    period: "today" | "month";
    periodLabel: string;
    startDate: string | null;
    endDate: string | null;
    isCustomRange: boolean;
  };
  availableOutlets: Array<{ id: string; name: string }>;
  kpis: {
    netSales: number;
    netSalesTrendPct: number;
    totalBill: number;
    totalBillTrendPct: number;
    basketSize: number;
    basketSizeTrendPct: number;
    totalPax: number;
    totalPaxTrendPct: number;
    spendPerPax: number;
    spendPerPaxTrendPct: number;
    pendingSales: number;
    pendingSalesTrendPct: number;
  };
  hourlyChart: HourlySalesPoint[];
  lowStockIngredients: LowStockIngredientView[];
  criticalStockCount: number;
  fraudControl: {
    otherCost: number;
    komplimen: number;
    voidCount: number;
    voidAmount: number;
  };
  compositions: {
    mode: CompositionSlice[];
    payment: CompositionSlice[];
    category: CompositionSlice[];
  };
  topProducts: TopProductView[];
  bestOutlets: OutletPerformanceView[];
  dailySalesSummary: DailyTransactionReportSummary;
  bookkeepingSummary: {
    otherIncome: number;
    operatingExpenses: number;
    combinedRevenue: number;
  };
  businessTips: BusinessTipsData;
}

function getWibPeriodBounds(period: "today" | "month"): {
  current: {
    startIso: string;
    endIso: string;
    label: string;
    startDateWib: string;
    endDateWib: string;
  };
  previous: { startIso: string; endIso: string };
} {
  const wibOffsetMs = 7 * 60 * 60 * 1000;
  const nowWib = new Date(Date.now() + wibOffsetMs);

  const year = nowWib.getUTCFullYear();
  const month = nowWib.getUTCMonth();
  const date = nowWib.getUTCDate();

  if (period === "today") {
    // Current: Hari ini (00:00:00 - 23:59:59 WIB)
    const curStartMs = Date.UTC(year, month, date, 0, 0, 0, 0) - wibOffsetMs;
    const curEndMs = Date.UTC(year, month, date, 23, 59, 59, 999) - wibOffsetMs;

    // Previous: Kemarin
    const prevStartMs = curStartMs - 24 * 60 * 60 * 1000;
    const prevEndMs = curEndMs - 24 * 60 * 60 * 1000;

    const formatter = new Intl.DateTimeFormat("id-ID", {
      timeZone: "Asia/Jakarta",
      dateStyle: "medium",
    });

    const todayStr = toWibDateString(new Date(curStartMs));
    return {
      current: {
        startIso: new Date(curStartMs).toISOString(),
        endIso: new Date(curEndMs).toISOString(),
        label: `Hari Ini (${formatter.format(new Date(curStartMs))})`,
        startDateWib: todayStr,
        endDateWib: todayStr,
      },
      previous: {
        startIso: new Date(prevStartMs).toISOString(),
        endIso: new Date(prevEndMs).toISOString(),
      },
    };
  }

  // Month: tanggal 1 s/d hari berjalan WIB (auto-update)
  const curStartMs = Date.UTC(year, month, 1, 0, 0, 0, 0) - wibOffsetMs;
  const curEndMs = Date.UTC(year, month, date, 23, 59, 59, 999) - wibOffsetMs;

  // Previous Month
  const prevStartMs = Date.UTC(year, month - 1, 1, 0, 0, 0, 0) - wibOffsetMs;
  const prevEndMs = curStartMs - 1;

  const monthFormatter = new Intl.DateTimeFormat("id-ID", {
    timeZone: "Asia/Jakarta",
    month: "long",
    year: "numeric",
  });

  return {
    current: {
      startIso: new Date(curStartMs).toISOString(),
      endIso: new Date(curEndMs).toISOString(),
      label: `Bulan ${monthFormatter.format(new Date(curStartMs))} (Tgl 1–${date})`,
      startDateWib: toWibDateString(new Date(curStartMs)),
      endDateWib: toWibDateString(new Date(curEndMs)),
    },
    previous: {
      startIso: new Date(prevStartMs).toISOString(),
      endIso: new Date(prevEndMs).toISOString(),
    },
  };
}

function calculateTrendPercentage(current: number, previous: number): number {
  if (previous === 0) {
    return current > 0 ? 100 : 0;
  }
  const pct = ((current - previous) / previous) * 100;
  return Number(pct.toFixed(2));
}

export async function getEsbDashboardAnalytics(params?: {
  period?: "today" | "month";
  outletId?: string;
  startDate?: string;
  endDate?: string;
}): Promise<EsbDashboardAnalyticsData> {
  const staff = await requireStaffRole(
    ["owner", "cashier", "warehouse", "kitchen", "waiter"],
    "dashboard"
  );
  const admin = createSupabaseAdminClient();

  const customRange = parseWibDateRange(params?.startDate, params?.endDate);
  const selectedPeriod = params?.period ?? "today";
  const bounds = customRange
    ? {
      current: {
        startIso: customRange.startIso,
        endIso: customRange.endIso,
        label: customRange.label,
        startDateWib: customRange.startDateWib,
        endDateWib: customRange.endDateWib,
      },
      previous: {
        startIso: customRange.prevStartIso,
        endIso: customRange.prevEndIso,
      },
    }
    : getWibPeriodBounds(selectedPeriod);

  const outletsQuery = admin
    .from("outlets")
    .select("id, name")
    .is("deleted_at", null)
    .order("created_at", { ascending: true });

  const outletsRes =
    staff.role === "owner"
      ? await outletsQuery
      : await outletsQuery.eq("id", staff.outletId);

  const rawOutlets = (outletsRes.data ?? []).map((o) => ({
    id: String(o.id),
    name: String(o.name),
  }));
  const availableOutlets = filterVisibleOutletsForStaff(
    staff.role,
    staff.outletId,
    rawOutlets
  );
  const activeOutletId = resolveScopedSingleOutletId({
    role: staff.role,
    assignedOutletId: staff.outletId,
    selectedOutletId: staff.selectedOutletId,
    requestedOutletId: params?.outletId,
    validOutletIds: availableOutlets.map((o) => o.id),
  });

  const availableOutletIds = availableOutlets.map((o) => o.id);
  const periodDays =
    bounds.current.startDateWib && bounds.current.endDateWib
      ? Math.max(
          1,
          Math.round(
            (Date.parse(`${bounds.current.endDateWib}T00:00:00Z`) -
              Date.parse(`${bounds.current.startDateWib}T00:00:00Z`)) /
              (24 * 60 * 60 * 1000)
          ) + 1
        )
      : 1;

  // Jalankan query pesanan periode ini & sebelumnya, bahan baku, produk, kategori, dan komparasi cabang secara paralel
  const [
    curOrders,
    prevOrders,
    ingredientsRes,
    productsRes,
    categoriesRes,
    journalSummaryRes,
    multiOutletOrdersRes,
  ] = await Promise.all([
    fetchAllPaginatedWithColumnFallback<Record<string, unknown>>(
      (from, to) =>
        admin
          .from("orders")
          .select(
            "id, status, total, discount, payment_choice, order_type, paid_by, paid_at, created_at, is_entertain"
          )
          .eq("outlet_id", activeOutletId)
          .is("deleted_at", null)
          .gte("created_at", bounds.current.startIso)
          .lte("created_at", bounds.current.endIso)
          .order("created_at", { ascending: true })
          .range(from, to),
      (from, to) =>
        admin
          .from("orders")
          .select(
            "id, status, total, discount, order_type, paid_by, paid_at, created_at"
          )
          .eq("outlet_id", activeOutletId)
          .is("deleted_at", null)
          .gte("created_at", bounds.current.startIso)
          .lte("created_at", bounds.current.endIso)
          .order("created_at", { ascending: true })
          .range(from, to)
    ),
    fetchAllPaginatedWithColumnFallback<Record<string, unknown>>(
      (from, to) =>
        admin
          .from("orders")
          .select("total")
          .eq("outlet_id", activeOutletId)
          .is("deleted_at", null)
          .in("status", ["paid", "ready", "served"])
          .eq("is_entertain", false)
          .gte("created_at", bounds.previous.startIso)
          .lte("created_at", bounds.previous.endIso)
          .order("created_at", { ascending: true })
          .range(from, to),
      (from, to) =>
        admin
          .from("orders")
          .select("total")
          .eq("outlet_id", activeOutletId)
          .is("deleted_at", null)
          .in("status", ["paid", "ready", "served"])
          .gte("created_at", bounds.previous.startIso)
          .lte("created_at", bounds.previous.endIso)
          .order("created_at", { ascending: true })
          .range(from, to)
    ),
    admin
      .from("ingredients")
      .select("id, name, unit, current_stock, min_stock")
      .eq("outlet_id", activeOutletId)
      .is("deleted_at", null)
      .order("current_stock", { ascending: true }),
    admin
      .from("products")
      .select("id, name, category_id")
      .eq("outlet_id", activeOutletId)
      .eq("is_active", true)
      .is("deleted_at", null),
    admin
      .from("categories")
      .select("id, name")
      .eq("outlet_id", activeOutletId)
      .is("deleted_at", null),
    admin
      .from("accounting_journals")
      .select("source_type, amount, debit_account, credit_account")
      .eq("outlet_id", activeOutletId)
      .gte("entry_date", bounds.current.startDateWib)
      .lte("entry_date", bounds.current.endDateWib),
    availableOutletIds.length > 1
      ? fetchAllPaginatedWithColumnFallback<{
          id: string;
          outlet_id: string;
          total: number | null;
        }>(
          (from, to) =>
            admin
              .from("orders")
              .select("id, outlet_id, total")
              .in("outlet_id", availableOutletIds)
              .is("deleted_at", null)
              .in("status", ["paid", "ready", "served"])
              .eq("is_entertain", false)
              .gte("created_at", bounds.current.startIso)
              .lte("created_at", bounds.current.endIso)
              .order("created_at", { ascending: true })
              .range(from, to),
          (from, to) =>
            admin
              .from("orders")
              .select("id, outlet_id, total")
              .in("outlet_id", availableOutletIds)
              .is("deleted_at", null)
              .in("status", ["paid", "ready", "served"])
              .gte("created_at", bounds.current.startIso)
              .lte("created_at", bounds.current.endIso)
              .order("created_at", { ascending: true })
              .range(from, to)
        )
      : Promise.resolve([]),
  ]);

  const activeOutletName =
    availableOutlets.find((o) => o.id === activeOutletId)?.name ?? "1621F&B Pusat";

  const settledOrderIds = curOrders
    .filter((o) => String(o.status) !== "pending")
    .map((o) => String(o.id));
  const paidNonEntertainOrderIds = curOrders
    .filter((o) => {
      const st = String(o.status);
      return (
        (st === "paid" || st === "ready" || st === "served") &&
        !Boolean(o.is_entertain)
      );
    })
    .map((o) => String(o.id));
  const needsQrisAuditOrderIds = curOrders
    .filter((o) => {
      const st = String(o.status);
      return (
        (st === "paid" || st === "ready" || st === "served") &&
        !Boolean(o.is_entertain) &&
        String(o.payment_choice ?? "") !== "qris"
      );
    })
    .map((o) => String(o.id));

  // Ambil payments, split bayar, & order items hanya untuk order relevan (dipecah chunk aman <= 80 UUID)
  const [paymentRows, splitRows, itemRows, refundRows, qrisAuditRows] =
    await Promise.all([
      fetchInChunksPaginated<{ order_id: string; method: PaymentMethod }>({
        ids: paidNonEntertainOrderIds,
        chunkSize: 80,
        maxConcurrency: 6,
        fetchChunk: (chunk, from, to) =>
          admin
            .from("payments")
            .select("order_id, method")
            .in("order_id", chunk)
            .range(from, to),
      }),
      fetchInChunksPaginated<{
        order_id: string;
        method: string;
        amount: number;
      }>({
        ids: paidNonEntertainOrderIds,
        chunkSize: 80,
        maxConcurrency: 4,
        onError: () => "ignore",
        fetchChunk: (chunk, from, to) =>
          admin
            .from("payment_splits")
            .select("order_id, method, amount")
            .in("order_id", chunk)
            .range(from, to),
      }),
      fetchInChunksPaginated<Record<string, unknown>>({
        ids: paidNonEntertainOrderIds,
        chunkSize: 80,
        maxConcurrency: 6,
        fetchChunk: (chunk, from, to) =>
          admin
            .from("order_items")
            .select("order_id, product_id, product_name, qty, note, line_total")
            .in("order_id", chunk)
            .range(from, to),
      }),
      fetchInChunksPaginated<{ order_id: string; amount: number }>({
        ids: settledOrderIds,
        chunkSize: 80,
        maxConcurrency: 6,
        fetchChunk: (chunk, from, to) =>
          admin
            .from("refunds")
            .select("order_id, amount")
            .in("order_id", chunk)
            .range(from, to),
      }),
      fetchInChunksPaginated<{ entity_id: string; action: string }>({
        ids: needsQrisAuditOrderIds,
        chunkSize: 80,
        maxConcurrency: 6,
        onError: (err) => {
          console.warn(
            "[dashboard-analytics] Gagal membaca audit_logs QRIS:",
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

  const qrisOrderIds = buildQrisOverrideOrderIdSet(qrisAuditRows);

  const paymentByOrder = new Map<string, PaymentMethod>();
  for (const p of paymentRows) {
    paymentByOrder.set(
      p.order_id,
      resolveEffectivePaymentMethod({
        dbMethod: p.method ?? "cash",
        hasQrisVerifiedOverride: qrisOrderIds.has(p.order_id),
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
    if (sr.method === "cash") {
      prev.cashAmount += Number(sr.amount ?? 0);
    } else if (sr.method === "qris") {
      prev.qrisAmount += Number(sr.amount ?? 0);
    }
    splitAmountsByOrder.set(oid, prev);
  }

  const refundByOrder = new Map<string, number>();
  for (const r of refundRows) {
    refundByOrder.set(r.order_id, Number(r.amount));
  }

  // Kategorikan pesanan & hitung metrik
  let curGrossSales = 0;
  let curTotalRefund = 0;
  let curTotalBill = 0;
  let curTotalDiscount = 0;
  let curPendingSales = 0;
  let curVoidCount = 0;
  let curVoidAmount = 0;

  // Breakdown jam untuk Hourly Line Chart (08:00 - 22:00 WIB)
  const hourlySalesMap = new Map<number, { sales: number; bills: number }>();
  for (let h = 8; h <= 22; h++) {
    hourlySalesMap.set(h, { sales: 0, bills: 0 });
  }

  // Breakdown komposisi
  let dineInSales = 0;
  let dineInCount = 0;
  let takeawaySales = 0;
  let takeawayCount = 0;

  let cashSales = 0;
  let cashCount = 0;
  let qrisSales = 0;
  let qrisCount = 0;

  const validPaidOrderIds = new Set<string>();
  for (const ord of curOrders) {
    const id = String(ord.id);
    const status = ord.status as OrderStatus;
    const total = Number(ord.total ?? 0);
    const discount = Number(ord.discount ?? 0);
    const refundAmt = refundByOrder.get(id) ?? 0;
    const orderType = (ord.order_type as string) ?? "dine_in";
    const payMethod: PaymentMethod =
      paymentByOrder.get(id) ??
      (qrisOrderIds.has(id) || ord.payment_choice === "qris" ? "qris" : "cash");

    const isEntertain = Boolean(ord.is_entertain);

    if (status === "cancelled") {
      curVoidCount += 1;
      curVoidAmount += total;
      curTotalRefund += refundAmt;
    } else if (status === "pending") {
      curPendingSales += total;
    } else if (
      (status === "paid" || status === "ready" || status === "served") &&
      !isEntertain
    ) {
      validPaidOrderIds.add(id);
      curTotalBill += 1;
      curGrossSales += total + refundAmt;
      curTotalDiscount += discount;
      curTotalRefund += refundAmt;

      // Hourly grouping berdasarkan paid_at atau created_at dalam WIB
      const timestamp = String(ord.paid_at || ord.created_at);
      const orderDate = new Date(timestamp);
      // Tambahkan 7 jam untuk WIB
      const wibHour = new Date(orderDate.getTime() + 7 * 60 * 60 * 1000).getUTCHours();
      if (hourlySalesMap.has(wibHour)) {
        const slot = hourlySalesMap.get(wibHour)!;
        slot.sales += total;
        slot.bills += 1;
      }

      // Mode Penjualan
      if (orderType === "takeaway") {
        takeawaySales += total;
        takeawayCount += 1;
      } else {
        dineInSales += total;
        dineInCount += 1;
      }

      // Metode Pembayaran (termasuk pecah porsi Split Tunai + QRIS secara akurat)
      const splitBreakdown =
        payMethod === "split" ? splitAmountsByOrder.get(id) : undefined;
      if (
        splitBreakdown &&
        (splitBreakdown.cashAmount > 0 || splitBreakdown.qrisAmount > 0)
      ) {
        if (splitBreakdown.cashAmount > 0) {
          cashSales += splitBreakdown.cashAmount;
          cashCount += 1;
        }
        if (splitBreakdown.qrisAmount > 0) {
          qrisSales += splitBreakdown.qrisAmount;
          qrisCount += 1;
        }
      } else if (payMethod === "qris") {
        qrisSales += total;
        qrisCount += 1;
      } else {
        cashSales += total;
        cashCount += 1;
      }
    }
  }

  const curNetSales = Math.max(0, curGrossSales - curTotalRefund);
  const curBasketSize = curTotalBill > 0 ? Math.round(curNetSales / curTotalBill) : 0;
  const curTotalPax = curTotalBill; // Sesuai perilaku default restoran jika guest_count = total order
  const curSpendPerPax = curTotalPax > 0 ? Math.round(curNetSales / curTotalPax) : 0;

  // Hitung metrik periode sebelumnya untuk Tren % (sudah terfilter paid/ready/served & non-entertain dari DB)
  let prevNetSales = 0;
  let prevTotalBill = 0;
  for (const ord of prevOrders) {
    prevTotalBill += 1;
    prevNetSales += Number(ord.total ?? 0);
  }
  const prevBasketSize = prevTotalBill > 0 ? Math.round(prevNetSales / prevTotalBill) : 0;
  const prevTotalPax = prevTotalBill;
  const prevSpendPerPax = prevTotalPax > 0 ? Math.round(prevNetSales / prevTotalPax) : 0;

  const netSalesTrendPct = calculateTrendPercentage(curNetSales, prevNetSales);
  const totalBillTrendPct = calculateTrendPercentage(curTotalBill, prevTotalBill);
  const basketSizeTrendPct = calculateTrendPercentage(curBasketSize, prevBasketSize);
  const totalPaxTrendPct = calculateTrendPercentage(curTotalPax, prevTotalPax);
  const spendPerPaxTrendPct = calculateTrendPercentage(curSpendPerPax, prevSpendPerPax);
  const pendingSalesTrendPct = 0;

  // Hourly Line Chart data points (riil berdasarkan jam transaksi WIB 08:00–22:00)
  const hourlyChart: HourlySalesPoint[] = [];
  for (let h = 8; h <= 22; h++) {
    const slot = hourlySalesMap.get(h) ?? { sales: 0, bills: 0 };
    hourlyChart.push({
      hour: `${String(h).padStart(2, "0")}:00`,
      sales: slot.sales,
      bills: slot.bills,
    });
  }

  // Data Bahan Baku Kritis (Stok <= Batas Aman) sudah di-fetch paralel di atas
  const rawIngredients = ingredientsRes.data ?? [];

  const lowStockIngredients: LowStockIngredientView[] = [];
  let criticalStockCount = 0;

  for (const ing of rawIngredients ?? []) {
    const curStock = Number(ing.current_stock ?? 0);
    const minStock = Number(ing.min_stock ?? 0);
    if (curStock <= minStock) {
      criticalStockCount += 1;
      lowStockIngredients.push({
        id: String(ing.id),
        name: String(ing.name),
        minStock,
        currentStock: curStock,
        unit: String(ing.unit),
      });
    }
  }

  // Hitung Komposisi Kategori & Top 5 Menu menggunakan peta produk/kategori yang sudah di-fetch paralel
  const productSalesMap = new Map<string, { name: string; category: string; sales: number; qty: number }>();
  const categorySalesMap = new Map<string, { sales: number; count: number }>();

  const categoryNameMap = new Map<string, string>();
  for (const c of categoriesRes.data ?? []) {
    categoryNameMap.set(String(c.id), String(c.name));
  }

  const productCategoryMap = new Map<string, string>();
  for (const p of productsRes.data ?? []) {
    const catName = categoryNameMap.get(String(p.category_id)) ?? "Makanan";
    productCategoryMap.set(String(p.id), catName);
  }

  for (const item of itemRows) {
    if (!validPaidOrderIds.has(String(item.order_id))) {
      continue;
    }
    const prodId = String(item.product_id);
    const prodName = formatProductNameWithAddons({
      productName: String(item.product_name),
      note: (item.note as string | null | undefined) ?? null,
    });
    const qty = Number(item.qty ?? 0);
    const total = Number(item.line_total ?? 0);
    const catName = productCategoryMap.get(prodId) ?? "Makanan";

    // Product aggregate
    const existingProd = productSalesMap.get(prodName) ?? {
      name: prodName,
      category: catName,
      sales: 0,
      qty: 0,
    };
    existingProd.sales += total;
    existingProd.qty += qty;
    productSalesMap.set(prodName, existingProd);

    // Category aggregate
    const existingCat = categorySalesMap.get(catName) ?? { sales: 0, count: 0 };
    existingCat.sales += total;
    existingCat.count += qty;
    categorySalesMap.set(catName, existingCat);
  }

  // Top 5 Menu nyata sesuai filter periode & outlet (urutkan qty terbanyak, lalu omzet)
  const sortedProducts = Array.from(productSalesMap.values())
    .sort((a, b) => b.qty - a.qty || b.sales - a.sales)
    .slice(0, 5);

  const topProducts: TopProductView[] = sortedProducts.map((p, idx) => ({
    no: idx + 1,
    name: p.name,
    category: p.category,
    totalSales: p.sales,
    qtySold: p.qty,
  }));

  // Tips Bisnis (5 Menu Terlaris vs 5 Menu Kurang Laris — tersambung 100% ke filter aktif & katalog outlet)
  const catalogProductNames = (productsRes.data ?? []).map((p) =>
    String(p.name)
  );
  const { topProducts: tipsTop, bottomProducts: tipsBottom } =
    buildBusinessTipsProducts({
      topSortedProducts: sortedProducts,
      allProducts: Array.from(productSalesMap.values()),
      catalogProductNames,
      periodDays,
    });

  const lastUpdatedDateStr = new Intl.DateTimeFormat("id-ID", {
    timeZone: "Asia/Jakarta",
    day: "2-digit",
    month: "long",
    year: "numeric",
  }).format(new Date());

  const businessTips: BusinessTipsData = {
    topProducts: tipsTop,
    bottomProducts: tipsBottom,
    lastUpdatedDateStr,
  };

  // 3 Komposisi Pie (berdasarkan data riil tanpa fallback persentase fiktif):
  // 1. Mode Penjualan
  const compMode: CompositionSlice[] = buildAccurateCompositionSlices([
    {
      label: "Makan di Tempat (Dine-in)",
      value: dineInSales,
      count: dineInCount,
      color: "#EE607D", // Pink khas ESB
    },
    {
      label: "Bungkus / Takeaway",
      value: takeawaySales,
      count: takeawayCount,
      color: "#94A3B8",
    },
  ]);

  // 2. Metode Pembayaran
  const compPayment: CompositionSlice[] = buildAccurateCompositionSlices([
    {
      label: "Tunai",
      value: cashSales,
      count: cashCount,
      color: "#CDA36E", // Emas/Cokelat khas ESB
    },
    {
      label: "Non Tunai (QRIS)",
      value: qrisSales,
      count: qrisCount,
      color: "#3B7097", // Biru Denim 1621
    },
  ]);

  // 3. Kategori Menu
  const catPalette = ["#86C59E", "#5EABC8", "#E69C5A", "#B688D3"];
  const compCategory: CompositionSlice[] =
    categorySalesMap.size > 0
      ? buildAccurateCompositionSlices(
        Array.from(categorySalesMap.entries()).map(([name, data], idx) => ({
          label: name,
          value: data.sales,
          count: data.count,
          color: catPalette[idx % catPalette.length] ?? "#86C59E",
        }))
      )
      : [];

  // Cabang Terbaik (performa riil tiap cabang pada periode filter aktif)
  const outletPerfMap = new Map<string, { sales: number; bills: number }>();
  if (multiOutletOrdersRes.length > 0) {
    for (const o of multiOutletOrdersRes) {
      const oId = String(o.outlet_id);
      const prev = outletPerfMap.get(oId) ?? { sales: 0, bills: 0 };
      prev.sales += Number(o.total ?? 0);
      prev.bills += 1;
      outletPerfMap.set(oId, prev);
    }
  }
  outletPerfMap.set(activeOutletId, { sales: curNetSales, bills: curTotalBill });

  const bestOutlets: OutletPerformanceView[] = availableOutlets
    .map((out) => {
      const perf = outletPerfMap.get(out.id) ?? { sales: 0, bills: 0 };
      return {
        no: 0,
        id: out.id,
        name: out.name,
        totalSales: perf.sales,
        totalBill: perf.bills,
      };
    })
    .sort((a, b) => b.totalSales - a.totalSales || b.totalBill - a.totalBill)
    .map((item, idx) => ({ ...item, no: idx + 1 }));

  const dailySalesSummary = summarizeTransactionsByWibDay(
    curOrders.map((ord) => {
      const id = String(ord.id);
      const refundAmt = refundByOrder.get(id) ?? 0;
      const payMethod = paymentByOrder.get(id) ?? null;
      return {
        id,
        status: String(ord.status ?? "pending"),
        total: Number(ord.total ?? 0),
        discount: Number(ord.discount ?? 0),
        cashierId: ord.paid_by ? String(ord.paid_by) : null,
        paymentMethod: payMethod,
        paidAt: (ord.paid_at as string | null) ?? null,
        createdAt: String(ord.created_at),
        isEntertain: Boolean(ord.is_entertain),
        refund: refundAmt > 0 ? { amount: refundAmt } : null,
      };
    })
  );

  const bookkeepingSummary = (() => {
    let otherIncome = 0;
    let operatingExpenses = 0;
    for (const j of (journalSummaryRes.data ?? []) as Array<{
      source_type: string;
      amount: number;
      debit_account: string;
      credit_account: string;
    }>) {
      const amt = Number(j.amount ?? 0);
      if (j.source_type === "other_income") {
        otherIncome += amt;
      } else if (
        j.source_type === "expense_salary" ||
        j.source_type === "expense_rent" ||
        j.source_type === "expense_utility" ||
        j.source_type === "expense_other" ||
        j.source_type === "asset_purchase" ||
        j.source_type === "waste" ||
        j.source_type === "stock_out" ||
        ((j.source_type === "opname" || j.source_type === "central_opname") &&
          String(j.debit_account ?? "").toLowerCase().includes("beban"))
      ) {
        operatingExpenses += amt;
      } else if (
        (j.source_type === "opname" || j.source_type === "central_opname") &&
        String(j.credit_account ?? "").toLowerCase().includes("pendapatan")
      ) {
        otherIncome += amt;
      }
    }
    return {
      otherIncome,
      operatingExpenses,
      combinedRevenue: curNetSales + otherIncome,
    };
  })();

  return {
    staff: {
      fullName: staff.fullName,
      role: staff.role,
      outletId: staff.outletId,
      outletName: activeOutletName,
    },
    filter: {
      company: "1621 Group",
      brand: "1621F&B",
      outletId: activeOutletId,
      period: selectedPeriod,
      periodLabel: bounds.current.label,
      startDate: bounds.current.startDateWib,
      endDate: bounds.current.endDateWib,
      isCustomRange: Boolean(customRange),
    },
    availableOutlets,
    kpis: {
      netSales: curNetSales,
      netSalesTrendPct,
      totalBill: curTotalBill,
      totalBillTrendPct,
      basketSize: curBasketSize,
      basketSizeTrendPct,
      totalPax: curTotalPax,
      totalPaxTrendPct,
      spendPerPax: curSpendPerPax,
      spendPerPaxTrendPct,
      pendingSales: curPendingSales,
      pendingSalesTrendPct,
    },
    hourlyChart,
    lowStockIngredients,
    criticalStockCount,
    fraudControl: {
      otherCost: bookkeepingSummary.operatingExpenses,
      komplimen: curTotalDiscount,
      voidCount: curVoidCount,
      voidAmount: curVoidAmount,
    },
    compositions: {
      mode: compMode,
      payment: compPayment,
      category: compCategory,
    },
    topProducts,
    bestOutlets,
    dailySalesSummary,
    bookkeepingSummary,
    businessTips,
  };
}
