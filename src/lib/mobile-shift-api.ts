import { z } from "zod";
import { BOOKKEEPING_INCOME_CATEGORIES } from "./bookkeeping.ts";

export const dateYmdRegex = /^\d{4}-\d{2}-\d{2}$/;

export const shiftHistoryRangeSchema = z.object({
  historyStartDate: z.string().regex(dateYmdRegex, "Tanggal mulai riwayat tidak valid."),
  historyEndDate: z.string().regex(dateYmdRegex, "Tanggal akhir riwayat tidak valid."),
});

export const createMobileBookkeepingSchema = z.object({
  entryDate: z
    .string()
    .regex(dateYmdRegex, "Format tanggal harus YYYY-MM-DD.")
    .optional(),
  direction: z.enum(["income", "expense", "capital"]),
  method: z.enum(["cash", "transfer"]),
  category: z
    .string()
    .trim()
    .min(1, "Kategori pembukuan wajib diisi.")
    .max(80, "Kategori maksimal 80 karakter."),
  description: z
    .string()
    .trim()
    .min(2, "Keterangan transaksi minimal 2 karakter.")
    .max(160, "Keterangan maksimal 160 karakter."),
  amount: z
    .number()
    .int("Nominal harus berupa bilangan bulat Rupiah.")
    .min(1, "Nominal transaksi harus lebih dari Rp 0.")
    .max(1_000_000_000, "Nominal melebihi batas maksimum."),
});

export const deleteMobileBookkeepingSchema = z.object({
  id: z.string().uuid("ID entri pembukuan tidak valid."),
});

export function buildMobileIncomeCategories(): string[] {
  return ["Modal Tambahan", ...BOOKKEEPING_INCOME_CATEGORIES];
}
