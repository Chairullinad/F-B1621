/**
 * Helper murni untuk rekapitulasi penjualan, filter akun per outlet,
 * dan pencocokan transaksi/void tanpa ketergantungan server-only agar
 * dapat dipakai bersama di server, komponen UI, maupun unit test.
 */

export interface TransactionSummaryInput {
  id: string;
  status: string;
  total: number;
  discount: number;
  cashierId: string | null;
  paymentMethod: string | null;
  splitCashAmount?: number;
  splitQrisAmount?: number;
  paidAt: string | null;
  isEntertain?: boolean;
  refund: { amount: number } | null;
}

export interface TransactionsSummary {
  periodLabel: string;
  totalOrdersCount: number;
  paidOrdersCount: number;
  cancelledOrdersCount: number;
  entertainOrdersCount: number;
  entertainTotal: number;
  grossSales: number;
  totalDiscount: number;
  totalRefund: number;
  netSales: number;
  cashGrossSales: number;
  qrisGrossSales: number;
  cashNetSales: number;
  qrisNetSales: number;
}

export interface OutletProfileCandidate<TRole extends string = string> {
  id: string;
  fullName: string;
  role: TRole;
  outletId: string | null;
  isActive: boolean;
  deletedAt: string | null;
}

export interface OutletAccountOption<TRole extends string = string> {
  id: string;
  fullName: string;
  role: TRole;
}

const ROLE_SORT_PRIORITY: Record<string, number> = {
  cashier: 0,
  owner: 1,
  waiter: 2,
  kitchen: 3,
  warehouse: 4,
};

/**
 * Menghitung ringkasan penjualan kotor, diskon, refund, dan penjualan bersih
 * dari daftar transaksi (seluruh outlet atau terfilter per akun kasir/staf).
 */
export function summarizeTransactionsSummary(
  transactions: readonly TransactionSummaryInput[],
  periodLabel: string
): TransactionsSummary {
  let paidOrdersCount = 0;
  let cancelledOrdersCount = 0;
  let entertainOrdersCount = 0;
  let entertainTotal = 0;
  let grossSales = 0;
  let totalDiscount = 0;
  let totalRefund = 0;
  let cashGrossSales = 0;
  let qrisGrossSales = 0;
  let cashNetSales = 0;
  let qrisNetSales = 0;

  for (const tx of transactions) {
    if (tx.status === "cancelled") {
      cancelledOrdersCount += 1;
    }
    if (tx.isEntertain) {
      if (tx.status !== "cancelled" && tx.status !== "expired") {
        entertainOrdersCount += 1;
        entertainTotal += tx.total;
      }
      continue;
    }
    const isCancelledOrExpired =
      tx.status === "cancelled" || tx.status === "expired";
    const hasSplitAmounts =
      tx.paymentMethod === "split" &&
      typeof tx.splitCashAmount === "number" &&
      typeof tx.splitQrisAmount === "number";

    // Order yang pernah dibayar (memiliki paidAt atau paymentMethod) masuk Penjualan Kotor
    if (tx.paidAt !== null || tx.paymentMethod !== null) {
      paidOrdersCount += 1;
      const refundAmt = tx.refund?.amount ?? 0;
      const collectedGross = isCancelledOrExpired
        ? Math.max(tx.total, refundAmt)
        : tx.total + refundAmt;
      grossSales += collectedGross;
      totalDiscount += tx.discount;

      if (hasSplitAmounts) {
        cashGrossSales += tx.splitCashAmount ?? 0;
        qrisGrossSales += tx.splitQrisAmount ?? 0;
      } else if (tx.paymentMethod === "qris") {
        qrisGrossSales += collectedGross;
      } else {
        cashGrossSales += collectedGross;
      }

      // Penjualan bersih per metode hanya menghitung order aktif (void/cancelled terkeluarkan)
      if (!isCancelledOrExpired) {
        if (hasSplitAmounts) {
          cashNetSales += tx.splitCashAmount ?? 0;
          qrisNetSales += tx.splitQrisAmount ?? 0;
        } else if (tx.paymentMethod === "qris") {
          qrisNetSales += tx.total;
        } else {
          cashNetSales += tx.total;
        }
      }
    }
    if (tx.refund) {
      totalRefund += tx.refund.amount;
    }
  }

  return {
    periodLabel,
    totalOrdersCount: transactions.length,
    paidOrdersCount,
    cancelledOrdersCount,
    entertainOrdersCount,
    entertainTotal,
    grossSales,
    totalDiscount,
    totalRefund,
    netSales: grossSales - totalRefund,
    cashGrossSales,
    qrisGrossSales,
    cashNetSales,
    qrisNetSales,
  };
}

/**
 * Menyaring transaksi berdasarkan akun kasir/staf yang dipilih.
 */
export function filterTransactionsByAccount<
  T extends { cashierId: string | null },
>(transactions: readonly T[], accountId: string | null | undefined): T[] {
  if (!accountId || accountId === "all") {
    return [...transactions];
  }
  return transactions.filter((tx) => tx.cashierId === accountId);
}

/**
 * Menyaring catatan pembatalan/void berdasarkan pelaku void atau akun pemroses order.
 */
export function filterVoidRecordsByAccount<
  T extends { actorUserId: string | null; orderId: string },
>(
  voidRecords: readonly T[],
  accountId: string | null | undefined,
  orderCashierByOrderId?: ReadonlyMap<string, string | null>
): T[] {
  if (!accountId || accountId === "all") {
    return [...voidRecords];
  }
  return voidRecords.filter(
    (rec) =>
      rec.actorUserId === accountId ||
      orderCashierByOrderId?.get(rec.orderId) === accountId
  );
}

/**
 * Menyusun daftar opsi akun yang hanya berasal dari outlet terpilih (plus aktor
 * yang tercatat memproses order di outlet tersebut) untuk dropdown cocokan.
 */
export function buildOutletAccountOptions<TRole extends string>(params: {
  profiles: readonly OutletProfileCandidate<TRole>[];
  selectedOutletId: string;
  transactionActorIds?: ReadonlySet<string>;
}): Array<OutletAccountOption<TRole>> {
  const { profiles, selectedOutletId, transactionActorIds } = params;
  const selected = new Map<string, OutletAccountOption<TRole>>();

  for (const p of profiles) {
    const belongsToScope =
      selectedOutletId === "ALL"
        ? true
        : p.outletId === selectedOutletId;
    const isActiveMemberInScope =
      belongsToScope && p.isActive && p.deletedAt === null;
    const processedOrderHere = Boolean(transactionActorIds?.has(p.id));

    if (isActiveMemberInScope || processedOrderHere) {
      selected.set(p.id, {
        id: p.id,
        fullName: p.fullName,
        role: p.role,
      });
    }
  }

  return Array.from(selected.values()).sort((a, b) => {
    const pa = ROLE_SORT_PRIORITY[a.role] ?? 99;
    const pb = ROLE_SORT_PRIORITY[b.role] ?? 99;
    if (pa !== pb) {
      return pa - pb;
    }
    return a.fullName.localeCompare(b.fullName, "id");
  });
}

export const UNCATEGORIZED_MENU_LABEL = "Tanpa Kategori";

export interface MenuCategoryLookupInput {
  categories: ReadonlyArray<{
    id: string;
    name: string;
    sort_order?: number | null;
    is_active?: boolean | null;
    deleted_at?: string | null;
  }>;
  products: ReadonlyArray<{
    id: string;
    category_id?: string | null;
  }>;
}

export interface MenuCategoryLookupResult {
  categoryNameByProductId: Map<string, string>;
  orderedCategoryNames: string[];
}

/**
 * Menyusun peta `product_id -> nama kategori` (termasuk produk/kategori historis)
 * serta urutan nama kategori aktif sesuai `sort_order`.
 */
export function buildMenuCategoryLookup(
  input: MenuCategoryLookupInput
): MenuCategoryLookupResult {
  const categoryById = new Map<string, string>();
  const activeNamesOrdered: string[] = [];
  const seenNames = new Set<string>();

  const sortedCategories = [...input.categories].sort((a, b) => {
    const sa = Number(a.sort_order ?? 0);
    const sb = Number(b.sort_order ?? 0);
    if (sa !== sb) return sa - sb;
    return a.name.localeCompare(b.name, "id");
  });

  for (const cat of sortedCategories) {
    const cleanName = cat.name.trim();
    if (!cleanName) continue;
    categoryById.set(cat.id, cleanName);
    if (
      !cat.deleted_at &&
      cat.is_active !== false &&
      !seenNames.has(cleanName)
    ) {
      seenNames.add(cleanName);
      activeNamesOrdered.push(cleanName);
    }
  }

  const categoryNameByProductId = new Map<string, string>();
  for (const prod of input.products) {
    const catName = prod.category_id
      ? categoryById.get(prod.category_id)
      : undefined;
    if (catName) {
      categoryNameByProductId.set(prod.id, catName);
    }
  }

  return {
    categoryNameByProductId,
    orderedCategoryNames: activeNamesOrdered,
  };
}

export interface MenuSalesFilterCriteria {
  categoryName?: string;
  searchQuery?: string;
}

/**
 * Mencocokkan item penjualan menu terhadap filter kategori dan kata kunci pencarian.
 */
export function matchesMenuSalesFilter(
  item: { productName: string; categoryName?: string | null },
  filter?: MenuSalesFilterCriteria
): boolean {
  const selectedCategory = filter?.categoryName?.trim();
  if (selectedCategory && selectedCategory !== "all") {
    const resolvedCategory =
      item.categoryName?.trim() || UNCATEGORIZED_MENU_LABEL;
    if (resolvedCategory !== selectedCategory) {
      return false;
    }
  }

  const q = filter?.searchQuery?.trim().toLowerCase();
  if (q && !item.productName.toLowerCase().includes(q)) {
    return false;
  }

  return true;
}

export interface MenuSalesBreakdownOrderInput {
  status: string;
  isEntertain?: boolean;
  total: number;
  items: ReadonlyArray<{
    productName: string;
    categoryName?: string | null;
    qty: number;
    lineTotal: number;
  }>;
}

export interface MenuSalesBreakdownItem {
  productName: string;
  categoryName?: string;
  totalQty: number;
  avgUnitPrice: number;
  totalBillAmount: number;
  rawLineTotal: number;
}

export interface MenuSalesBreakdownSummary {
  items: MenuSalesBreakdownItem[];
  categories?: string[];
  totalQty: number;
  totalPayment: number;
  paidBillsCount: number;
  entertainQty: number;
  entertainAmount: number;
}

/**
 * Mengkalkulasi Penjualan Berdasarkan Menu yang nilainya diambil dari Total Bill (`order.total`)
 * dengan alokasi proporsional integer Rupiah bebas selisih pembulatan, mengecualikan Entertain (Non-Kas).
 */
export function summarizeMenuSalesFromOrders(
  orders: ReadonlyArray<MenuSalesBreakdownOrderInput>,
  options?: {
    preferredCategoryOrder?: ReadonlyArray<string>;
  }
): MenuSalesBreakdownSummary {
  const menuMap = new Map<
    string,
    {
      productName: string;
      categoryName: string;
      totalQty: number;
      totalBillAmount: number;
      rawLineTotal: number;
    }
  >();

  let totalQty = 0;
  let totalPayment = 0;
  let paidBillsCount = 0;
  let entertainQty = 0;
  let entertainAmount = 0;

  for (const ord of orders) {
    if (
      ord.status !== "paid" &&
      ord.status !== "ready" &&
      ord.status !== "served"
    ) {
      continue;
    }

    if (ord.isEntertain) {
      entertainAmount += Math.max(0, Math.round(ord.total));
      for (const item of ord.items) {
        entertainQty += Math.max(0, Math.round(item.qty));
      }
      continue;
    }

    const billTotal = Math.max(0, Math.round(ord.total));
    paidBillsCount += 1;
    totalPayment += billTotal;

    const validItems = ord.items.filter((i) => i.qty > 0);
    if (validItems.length === 0) continue;

    const weights = validItems.map((i) => Math.max(0, Math.round(i.lineTotal)));
    const weightSum = weights.reduce((acc, w) => acc + w, 0);
    const effectiveWeights =
      weightSum > 0 ? weights : validItems.map((i) => Math.max(1, i.qty));
    const effectiveTotalWeight = effectiveWeights.reduce((acc, w) => acc + w, 0);

    const allocations = effectiveWeights.map((w, idx) => {
      const exact =
        effectiveTotalWeight > 0
          ? (billTotal * w) / effectiveTotalWeight
          : 0;
      const base = Math.floor(exact);
      return {
        idx,
        base,
        frac: exact - base,
      };
    });

    let remainder =
      billTotal - allocations.reduce((sum, a) => sum + a.base, 0);
    if (remainder > 0) {
      const byFrac = [...allocations].sort((a, b) => b.frac - a.frac);
      for (let i = 0; i < byFrac.length && remainder > 0; i += 1) {
        const target = byFrac[i];
        if (target) {
          target.base += 1;
          remainder -= 1;
        }
      }
    }

    for (let i = 0; i < validItems.length; i += 1) {
      const item = validItems[i]!;
      const allocatedAmount = allocations[i]?.base ?? 0;
      const name = item.productName.trim() || "Menu";
      const resolvedCat =
        item.categoryName?.trim() || UNCATEGORIZED_MENU_LABEL;
      const existing = menuMap.get(name) ?? {
        productName: name,
        categoryName: resolvedCat,
        totalQty: 0,
        totalBillAmount: 0,
        rawLineTotal: 0,
      };
      if (
        existing.categoryName === UNCATEGORIZED_MENU_LABEL &&
        resolvedCat !== UNCATEGORIZED_MENU_LABEL
      ) {
        existing.categoryName = resolvedCat;
      }
      existing.totalQty += item.qty;
      existing.totalBillAmount += allocatedAmount;
      existing.rawLineTotal += Math.max(0, Math.round(item.lineTotal));
      menuMap.set(name, existing);
      totalQty += item.qty;
    }
  }

  const items: MenuSalesBreakdownItem[] = Array.from(menuMap.values())
    .map((row) => ({
      productName: row.productName,
      categoryName: row.categoryName,
      totalQty: row.totalQty,
      avgUnitPrice:
        row.totalQty > 0
          ? Math.floor(row.totalBillAmount / row.totalQty)
          : 0,
      totalBillAmount: row.totalBillAmount,
      rawLineTotal: row.rawLineTotal,
    }))
    .sort((a, b) =>
      b.totalBillAmount !== a.totalBillAmount
        ? b.totalBillAmount - a.totalBillAmount
        : a.productName.localeCompare(b.productName, "id")
    );

  const orderedCategories: string[] = [];
  const seenCat = new Set<string>();
  for (const cat of options?.preferredCategoryOrder ?? []) {
    const clean = cat.trim();
    if (clean && !seenCat.has(clean)) {
      seenCat.add(clean);
      orderedCategories.push(clean);
    }
  }
  const extraCategories: string[] = [];
  for (const item of items) {
    const cat = item.categoryName ?? UNCATEGORIZED_MENU_LABEL;
    if (!seenCat.has(cat)) {
      seenCat.add(cat);
      extraCategories.push(cat);
    }
  }
  extraCategories.sort((a, b) => {
    if (a === UNCATEGORIZED_MENU_LABEL) return 1;
    if (b === UNCATEGORIZED_MENU_LABEL) return -1;
    return a.localeCompare(b, "id");
  });

  return {
    items,
    categories: [...orderedCategories, ...extraCategories],
    totalQty,
    totalPayment,
    paidBillsCount,
    entertainQty,
    entertainAmount,
  };
}

