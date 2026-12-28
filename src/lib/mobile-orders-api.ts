import { z } from "zod";

export const mobileOrderIdSchema = z.string().uuid("ID order tidak valid.");

export const payMobileOrderSchema = z
  .object({
    expectedVersion: z.number().int().min(1),
    method: z.enum(["qris", "cash", "split"]),
    amountReceived: z
      .number()
      .int("Nominal harus bilangan bulat Rupiah.")
      .min(0),
    splitCashAmount: z.number().int().min(0).optional(),
    splitCashReceived: z.number().int().min(0).optional(),
    splitQrisAmount: z.number().int().min(0).optional(),
  })
  .superRefine((data, ctx) => {
    if (data.method === "split") {
      if (
        typeof data.splitCashAmount !== "number" ||
        typeof data.splitQrisAmount !== "number" ||
        data.splitCashAmount <= 0 ||
        data.splitQrisAmount <= 0
      ) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message:
            "Pada pembayaran Split, nominal Tunai dan QRIS masing-masing harus lebih dari Rp 0.",
        });
      }
    }
  });

export const appendMobileOpenBillSchema = z.object({
  expectedVersion: z.number().int().min(1),
  items: z
    .array(
      z.object({
        productId: z.string().uuid("ID produk tidak valid."),
        qty: z.number().int().min(1).max(100),
        note: z.string().trim().max(160).nullable().optional(),
        addonOptionIds: z.array(z.string().uuid()).optional(),
      })
    )
    .min(1, "Pilih minimal 1 menu tambahan.")
    .max(40),
});

export const reviseMobileOrderSchema = z
  .object({
    expectedVersion: z.number().int().min(1),
    reason: z
      .string()
      .trim()
      .min(3, "Alasan revisi wajib diisi (minimal 3 karakter).")
      .max(240)
      .optional(),
    items: z
      .array(
        z.object({
          productId: z.string().uuid("ID produk tidak valid."),
          qty: z.number().int().min(1).max(100),
          note: z.string().trim().max(160).nullable().optional(),
        })
      )
      .min(1, "Minimal 1 item pada pesanan.")
      .max(50)
      .optional(),
    discountType: z.enum(["none", "amount", "percent"]).optional(),
    discountValue: z.number().min(0).optional(),
    discountReason: z.string().trim().max(200).optional(),
  })
  .superRefine((data, ctx) => {
    if (!data.items && !data.discountType) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: "Kirim perubahan item atau diskon yang ingin diperbarui.",
      });
    }
    if (data.items && (!data.reason || data.reason.trim().length < 3)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: "Alasan revisi item wajib diisi (minimal 3 karakter).",
      });
    }
  });

export const voidMobileOrderSchema = z.discriminatedUnion("mode", [
  z.object({
    mode: z.literal("full"),
    expectedVersion: z.number().int().min(1),
    reasonCategory: z.enum(["outlet_fault", "other"]).default("other"),
    reason: z
      .string()
      .trim()
      .min(3, "Alasan pembatalan wajib diisi (minimal 3 karakter).")
      .max(240),
    outOfStockProductIds: z.array(z.string().uuid()).optional(),
  }),
  z.object({
    mode: z.literal("partial_items"),
    expectedVersion: z.number().int().min(1),
    reasonCategory: z.enum(["outlet_fault", "other"]).default("other"),
    reason: z
      .string()
      .trim()
      .min(3, "Alasan pembatalan per item wajib diisi (minimal 3 karakter).")
      .max(240),
    itemsToVoid: z
      .array(
        z.object({
          orderItemId: z.string().uuid("ID item order tidak valid."),
          cancelQty: z.number().int().min(1).max(100),
        })
      )
      .min(1, "Pilih minimal 1 item menu untuk di-void."),
    outOfStockProductIds: z.array(z.string().uuid()).optional(),
  }),
]);

export interface SearchableMobileOrder {
  orderNo: string;
  tableName: string;
  customerName: string | null;
  items: ReadonlyArray<{ productName: string }>;
}

/**
 * Menyaring daftar order berdasarkan nomor order, nama meja/tujuan, nama pelanggan, atau nama menu.
 */
export function filterMobileOrdersBySearch<T extends SearchableMobileOrder>(
  orders: ReadonlyArray<T>,
  rawSearch: string | null | undefined
): T[] {
  const q = typeof rawSearch === "string" ? rawSearch.trim().toLowerCase() : "";
  if (!q) return [...orders];

  return orders.filter((ord) => {
    if (ord.orderNo.toLowerCase().includes(q)) return true;
    if (ord.tableName.toLowerCase().includes(q)) return true;
    if (ord.customerName && ord.customerName.toLowerCase().includes(q)) return true;
    return ord.items.some((item) => item.productName.toLowerCase().includes(q));
  });
}
