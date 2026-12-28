import { z } from "zod";

export const toggleMenuStockSchema = z.object({
  id: z.string().uuid("ID menu tidak valid."),
  isAvailable: z.boolean(),
});

export const respondTransferMobileSchema = z
  .object({
    transferId: z.string().uuid("ID mutasi tidak valid."),
    decision: z.enum(["receive", "reject"]),
    rejectionReason: z.string().trim().max(300).optional(),
  })
  .superRefine((data, ctx) => {
    if (
      data.decision === "reject" &&
      (!data.rejectionReason || data.rejectionReason.trim().length < 5)
    ) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: "Alasan penolakan barang wajib diisi minimal 5 karakter.",
      });
    }
  });

export const quickStockRequestMobileSchema = z.object({
  outletIngredientId: z.string().uuid("ID bahan baku tidak valid."),
  qtyRequested: z
    .number()
    .positive("Jumlah permintaan harus lebih besar dari 0.")
    .max(100_000, "Jumlah permintaan melebihi batas maksimum."),
  priority: z.enum(["normal", "urgent"]).default("normal"),
  notes: z.string().trim().max(300).optional(),
});

export const updatePrinterStationMobileSchema = z.object({
  id: z.string().uuid("ID station printer tidak valid."),
  stationName: z
    .string()
    .trim()
    .min(2, "Nama station minimal 2 karakter.")
    .max(60),
  stationRole: z.enum(["cashier", "bar", "kitchen", "checker"]),
  paperSize: z.enum(["58mm", "80mm"]).default("58mm"),
  printTemplate: z.enum(["standard", "compact"]).default("standard"),
  btDeviceId: z.string().trim().max(200).nullable().optional(),
  btDeviceName: z.string().trim().max(120).nullable().optional(),
  isActive: z.boolean(),
});

export type MenuStockAlertLevel = "normal" | "low" | "empty";

export interface RecipeIngredientSnapshot {
  ingredientName: string;
  unit: string;
  currentStock: number;
  minStock: number;
  qtyPerPortion: number;
}

export interface EvaluatedMenuStockStatus {
  alertLevel: MenuStockAlertLevel;
  stockCount: number;
  limitingIngredientLabel: string | null;
  statusLabel: string;
}

export function formatCompactQty(qty: number): string {
  const rounded = Math.round(qty * 100) / 100;
  if (Number.isInteger(rounded)) {
    return String(rounded);
  }
  return String(rounded);
}

/**
 * Mengevaluasi status stok menu berdasarkan status `isAvailable` dan bahan baku resep pembatasnya.
 * Menandai `low` (Menipis) bila bahan pembatas menyentuh/di bawah `minStock` atau estimasi porsi <= 5.
 */
export function evaluateMenuIngredientStatus(params: {
  isActive: boolean;
  isAvailable: boolean;
  recipes: ReadonlyArray<RecipeIngredientSnapshot>;
}): EvaluatedMenuStockStatus {
  if (!params.isAvailable || !params.isActive) {
    return {
      alertLevel: "empty",
      stockCount: 0,
      limitingIngredientLabel: null,
      statusLabel: "HABIS",
    };
  }

  if (params.recipes.length === 0) {
    return {
      alertLevel: "normal",
      stockCount: 0,
      limitingIngredientLabel: null,
      statusLabel: "Tersedia",
    };
  }

  let limiting: RecipeIngredientSnapshot | null = null;
  let minPortions = Infinity;

  for (const r of params.recipes) {
    const safePerPortion = r.qtyPerPortion > 0 ? r.qtyPerPortion : 1;
    const portions = Math.floor(Math.max(0, r.currentStock) / safePerPortion);
    if (portions < minPortions) {
      minPortions = portions;
      limiting = r;
    } else if (
      portions === minPortions &&
      limiting &&
      r.minStock > 0 &&
      r.currentStock <= r.minStock &&
      !(limiting.minStock > 0 && limiting.currentStock <= limiting.minStock)
    ) {
      limiting = r;
    }
  }

  const safeCount = Number.isFinite(minPortions) ? Math.max(0, minPortions) : 0;
  const label = limiting
    ? `${limiting.ingredientName} ${formatCompactQty(limiting.currentStock)}${limiting.unit}`
    : null;

  if (safeCount <= 0) {
    return {
      alertLevel: "empty",
      stockCount: 0,
      limitingIngredientLabel: label,
      statusLabel: "HABIS",
    };
  }

  const isLowByMin = params.recipes.some(
    (r) => r.currentStock > 0 && r.minStock > 0 && r.currentStock <= r.minStock
  );
  const isLowByPortions = safeCount <= 5;

  if (isLowByMin || isLowByPortions) {
    return {
      alertLevel: "low",
      stockCount: safeCount,
      limitingIngredientLabel: label,
      statusLabel: "Menipis",
    };
  }

  return {
    alertLevel: "normal",
    stockCount: safeCount,
    limitingIngredientLabel: label,
    statusLabel: "Aman",
  };
}
