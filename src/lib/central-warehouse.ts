import type {
  CentralStockMovementRow,
  IngredientUnit,
  OutletStockRequestStatus,
  StockMovementRow,
  WarehouseTransferStatus,
} from "./types/database.ts";

export const WAREHOUSE_UNITS: ReadonlyArray<IngredientUnit> = [
  "kg",
  "gram",
  "liter",
  "ml",
  "pcs",
  "porsi",
  "pack",
  "dus",
  "botol",
  "kaleng",
];

export const CENTRAL_MOVEMENT_LABELS: Record<
  CentralStockMovementRow["movement_type"],
  string
> = {
  initial_stock: "Stok Awal Master",
  po_receive: "Penerimaan PO Supplier",
  transfer_out: "Mutasi Keluar ke Outlet",
  transfer_in: "Mutasi Masuk / Retur",
  transfer_reject_return: "Pengembalian (Mutasi Ditolak)",
  opname_adjustment: "Penyesuaian Stock Opname",
  waste: "Barang Rusak / Waste",
  manual_adjustment: "Penyesuaian Manual",
};

export const OUTLET_MOVEMENT_LABELS: Record<
  StockMovementRow["movement_type"],
  string
> = {
  initial_stock: "Stok Awal",
  sale_deduct: "Pemakaian Penjualan (POS)",
  refund_restore: "Pemulihan Void / Refund",
  po_receive: "Penerimaan PO Supplier",
  opname_adjustment: "Penyesuaian Stock Opname",
  waste: "Barang Rusak (Waste)",
  transfer_out: "Mutasi Keluar Antar Outlet",
  transfer_in: "Mutasi Masuk dari Gudang/Outlet",
  transfer_reject_return: "Pengembalian (Mutasi Ditolak)",
  stock_in: "Stok Masuk Manual",
  stock_out: "Stok Keluar Manual",
  manual_adjustment: "Penyesuaian Manual",
};

export const WAREHOUSE_TRANSFER_STATUS_LABELS: Record<
  WarehouseTransferStatus,
  string
> = {
  pending_receipt: "Menunggu Konfirmasi Tujuan",
  received: "Diterima",
  rejected: "Ditolak",
  cancelled: "Dibatalkan",
};

export const OUTLET_REQUEST_STATUS_LABELS: Record<
  OutletStockRequestStatus,
  string
> = {
  pending: "Menunggu Proses Gudang Umum",
  approved_transfer: "Sudah Dikirim via Mutasi",
  rejected: "Ditolak",
  cancelled: "Dibatalkan",
};

/**
 * Membulatkan kuantitas stok secara aman ke maksimal 3 angka desimal.
 */
export function roundStockQty(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Number(value.toFixed(3));
}

/**
 * Menghitung saldo akhir setelah perubahan stok tanpa error floating point.
 */
export function computeStockAfterDelta(
  stockBefore: number,
  qtyDelta: number
): number {
  return roundStockQty(stockBefore + qtyDelta);
}

/**
 * Menghitung HPP rata-rata tertimbang (integer Rupiah) saat stok baru masuk.
 */
export function calculateWeightedAverageUnitCost(params: {
  existingQty: number;
  existingUnitCost: number;
  incomingQty: number;
  incomingUnitCost: number;
}): number {
  const safeOldQty = Math.max(0, params.existingQty);
  const safeOldCost = Math.max(0, Math.round(params.existingUnitCost));
  const safeInQty = Math.max(0, params.incomingQty);
  const safeInCost = Math.max(0, Math.round(params.incomingUnitCost));

  if (safeInQty <= 0) {
    return safeOldCost;
  }
  if (safeOldQty <= 0) {
    return safeInCost;
  }
  if (safeInCost <= 0) {
    return safeOldCost;
  }

  const totalQty = safeOldQty + safeInQty;
  const totalVal = safeOldQty * safeOldCost + safeInQty * safeInCost;
  return Math.max(0, Math.round(totalVal / totalQty));
}

/**
 * Memformat kuantitas stok menjadi string rapi (tanpa trailing zero berlebih).
 */
export function formatStockQty(value: number): string {
  const rounded = roundStockQty(value);
  return new Intl.NumberFormat("id-ID", {
    minimumFractionDigits: 0,
    maximumFractionDigits: 3,
  }).format(rounded);
}

/**
 * Menormalkan pilihan arah transfer agar sumber dan tujuan tidak identik.
 */
export function validateTransferEndpoints(params: {
  sourceType: "central" | "outlet";
  sourceOutletId?: string | null;
  targetType: "central" | "outlet";
  targetOutletId?: string | null;
}): { ok: true } | { ok: false; message: string } {
  if (params.sourceType === "outlet" && !params.sourceOutletId) {
    return { ok: false, message: "Pilih outlet asal pengiriman." };
  }
  if (params.targetType === "outlet" && !params.targetOutletId) {
    return { ok: false, message: "Pilih outlet tujuan pengiriman." };
  }
  if (params.sourceType === "central" && params.targetType === "central") {
    return {
      ok: false,
      message: "Asal dan tujuan tidak boleh sama-sama Gudang Umum.",
    };
  }
  if (
    params.sourceType === "outlet" &&
    params.targetType === "outlet" &&
    params.sourceOutletId === params.targetOutletId
  ) {
    return {
      ok: false,
      message: "Outlet asal dan outlet tujuan harus berbeda.",
    };
  }
  return { ok: true };
}

export interface UnitCostingInput {
  purchasePrice: number;
  purchaseDiscount?: number;
  shippingCost?: number;
  ppnAmount?: number;
}

/**
 * Menghitung HPP per satuan bersih (integer Rupiah) dari Harga Beli - Diskon + Ongkir + PPN.
 */
export function calculateEffectiveUnitHpp(input: UnitCostingInput): number {
  const buy = Math.max(0, Math.round(input.purchasePrice || 0));
  const disc = Math.max(0, Math.round(input.purchaseDiscount || 0));
  const ship = Math.max(0, Math.round(input.shippingCost || 0));
  const ppn = Math.max(0, Math.round(input.ppnAmount || 0));
  return Math.max(0, buy - disc + ship + ppn);
}

export interface ItemMarginSummary {
  hppUnitCost: number;
  sellingPrice: number;
  marginAmount: number;
  marginPercent: number;
  markupPercent: number;
}

/**
 * Menghitung Margin Penjualan (Rp & %) serta Markup (%) dari HPP vs Harga Jual.
 */
export function calculateItemMargin(params: {
  hppUnitCost: number;
  sellingPrice: number;
}): ItemMarginSummary {
  const hppUnitCost = Math.max(0, Math.round(params.hppUnitCost || 0));
  const sellingPrice = Math.max(0, Math.round(params.sellingPrice || 0));
  const marginAmount = sellingPrice - hppUnitCost;
  const marginPercent =
    sellingPrice > 0
      ? Number(((marginAmount / sellingPrice) * 100).toFixed(1))
      : 0;
  const markupPercent =
    hppUnitCost > 0
      ? Number(((marginAmount / hppUnitCost) * 100).toFixed(1))
      : 0;

  return {
    hppUnitCost,
    sellingPrice,
    marginAmount,
    marginPercent,
    markupPercent,
  };
}

/**
 * Menghitung total tagihan PO = max(0, Subtotal - Diskon + Ongkir + PPN).
 */
export function calculatePurchaseOrderTotals(params: {
  subtotalAmount: number;
  discountAmount?: number;
  shippingCost?: number;
  ppnAmount?: number;
}): {
  subtotalAmount: number;
  discountAmount: number;
  shippingCost: number;
  ppnAmount: number;
  totalAmount: number;
} {
  const subtotalAmount = Math.max(0, Math.round(params.subtotalAmount || 0));
  const discountAmount = Math.max(0, Math.round(params.discountAmount || 0));
  const shippingCost = Math.max(0, Math.round(params.shippingCost || 0));
  const ppnAmount = Math.max(0, Math.round(params.ppnAmount || 0));
  const totalAmount = Math.max(
    0,
    subtotalAmount - discountAmount + shippingCost + ppnAmount
  );
  return {
    subtotalAmount,
    discountAmount,
    shippingCost,
    ppnAmount,
    totalAmount,
  };
}

/**
 * Mengalokasikan Diskon, Ongkir, & PPN PO secara proporsional ke tiap baris item
 * untuk memperoleh HPP efektif per satuan saat barang diterima di gudang.
 */
export function allocatePoItemLandedUnitCosts(
  items: ReadonlyArray<{
    ingredientId: string;
    qty: number;
    subtotal: number;
    unitCost: number;
  }>,
  overhead: {
    discountAmount?: number;
    shippingCost?: number;
    ppnAmount?: number;
  }
): Map<string, number> {
  const result = new Map<string, number>();
  if (items.length === 0) return result;

  const subtotalSum = items.reduce(
    (sum, item) => sum + Math.max(0, Math.round(item.subtotal)),
    0
  );
  const netAdjustment =
    Math.max(0, Math.round(overhead.shippingCost || 0)) +
    Math.max(0, Math.round(overhead.ppnAmount || 0)) -
    Math.max(0, Math.round(overhead.discountAmount || 0));

  for (const item of items) {
    const qty = Math.max(0.001, item.qty);
    const share =
      subtotalSum > 0
        ? Math.round((netAdjustment * item.subtotal) / subtotalSum)
        : Math.round(netAdjustment / items.length);
    const effectiveLineTotal = Math.max(0, Math.round(item.subtotal + share));
    result.set(
      item.ingredientId,
      Math.max(0, Math.round(effectiveLineTotal / qty))
    );
  }
  return result;
}

export const DEFAULT_PAGE_SIZE_OPTIONS = [5, 10, 20, 50, 100] as const;

/**
 * Menghitung batas aman minimal harga jual/realisasi (Rp) agar tetap dikatakan UNTUNG
 * memakai Opsi A (Markup Minimal di Atas Harga Beli/HPP Modal):
 *   Batas Untung = Harga Beli * (1 + Toleransi% / 100).
 * Contoh: Harga Beli 10.000, Toleransi 50% -> Batas Untung = 15.000.
 */
export function calculateProfitThresholdFromPurchaseCost(params: {
  purchaseCost: number;
  lossTolerancePercent: number;
}): number {
  const safeCost = Math.max(0, Math.round(params.purchaseCost || 0));
  const safeTolerance = Math.max(0, Number(params.lossTolerancePercent || 0));
  if (safeCost <= 0) return 0;
  return Math.max(0, Math.round(safeCost * (1 + safeTolerance / 100)));
}

export interface ToleranceEvaluationResult {
  purchaseCost: number;
  sellingPrice: number;
  lossTolerancePercent: number;
  minProfitThreshold: number;
  actualMarkupPercent: number;
  status: "profit" | "loss" | "unset";
}

/**
 * Mengevaluasi apakah harga jual atau realisasi penjualan aman (UNTUNG) atau di bawah
 * batas toleransi kerugian (RUGI).
 */
export function evaluateMarginVsTolerance(params: {
  purchaseCost: number;
  sellingPrice: number;
  lossTolerancePercent: number;
}): ToleranceEvaluationResult {
  const purchaseCost = Math.max(0, Math.round(params.purchaseCost || 0));
  const sellingPrice = Math.max(0, Math.round(params.sellingPrice || 0));
  const lossTolerancePercent = Math.max(
    0,
    Number(params.lossTolerancePercent || 0)
  );
  const minProfitThreshold = calculateProfitThresholdFromPurchaseCost({
    purchaseCost,
    lossTolerancePercent,
  });
  const actualMarkupPercent =
    purchaseCost > 0
      ? Number((((sellingPrice - purchaseCost) / purchaseCost) * 100).toFixed(1))
      : 0;

  if (sellingPrice <= 0) {
    return {
      purchaseCost,
      sellingPrice,
      lossTolerancePercent,
      minProfitThreshold,
      actualMarkupPercent,
      status: "unset",
    };
  }

  return {
    purchaseCost,
    sellingPrice,
    lossTolerancePercent,
    minProfitThreshold,
    actualMarkupPercent,
    status: sellingPrice >= minProfitThreshold ? "profit" : "loss",
  };
}

/**
 * Mengevaluasi status kontrol stok Min & Max di Gudang Umum / Outlet.
 */
export function evaluateMaxMinStockStatus(params: {
  currentStock: number;
  minStock: number;
  maxStock: number;
}): "low" | "normal" | "overstock" {
  const cur = roundStockQty(params.currentStock || 0);
  const min = roundStockQty(params.minStock || 0);
  const max = roundStockQty(params.maxStock || 0);
  if (min > 0 ? cur <= min : cur <= 0) {
    return "low";
  }
  if (max > 0 && cur > max) {
    return "overstock";
  }
  return "normal";
}
