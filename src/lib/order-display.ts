import type { PaymentMethod } from "./types/database.ts";

/**
 * Helper murni untuk label tujuan order (Meja QR vs Atas Nama order manual/Open Bill),
 * status dapur Open Bill, pemisahan batch dapur, dan transisi status pembayaran Open Bill.
 */

export type OpenBillKitchenStatus = "new" | "cooking" | "ready" | "served";

export const DEFAULT_CUSTOMER_NAME_PREFIX = "Kak ";

/**
 * Mengembalikan true bila nilai Atas Nama belum lengkap (kosong, < 2 karakter,
 * atau hanya berisi sapaan default "Kak" tanpa nama pelanggan).
 */
export function isCustomerNameUnfilled(
  rawName: string | null | undefined
): boolean {
  const trimmed = rawName?.trim() ?? "";
  if (trimmed.length < 2) {
    return true;
  }
  return /^kak$/i.test(trimmed);
}

/**
 * Menentukan nilai awal/reset kolom Atas Nama (default "Kak ").
 */
export function resolveDefaultCustomerNameInput(
  existingName?: string | null
): string {
  const clean = existingName?.trim() ?? "";
  if (clean.length === 0 || /^kak$/i.test(clean)) {
    return DEFAULT_CUSTOMER_NAME_PREFIX;
  }
  return existingName ?? DEFAULT_CUSTOMER_NAME_PREFIX;
}

/**
 * Memvalidasi & merapikan input Atas Nama pelanggan sebelum dikirim ke server.
 */
export function validateManualCustomerName(
  rawName: string | null | undefined
):
  | { ok: true; value: string }
  | { ok: false; message: string; prefill: string } {
  const trimmed = rawName?.trim() ?? "";
  if (/^kak$/i.test(trimmed)) {
    return {
      ok: false,
      message: "Tambahkan nama pelanggan setelah 'Kak ' (cth: Kak Budi).",
      prefill: DEFAULT_CUSTOMER_NAME_PREFIX,
    };
  }
  if (trimmed.length < 2) {
    return {
      ok: false,
      message:
        "Masukkan Atas Nama pelanggan langsung di sini (minimal 2 karakter).",
      prefill: trimmed.length === 0 ? DEFAULT_CUSTOMER_NAME_PREFIX : trimmed,
    };
  }
  return { ok: true, value: trimmed };
}

/**
 * Menghasilkan label tujuan order yang aman dan jelas di semua layar & struk:
 * - Self-order QR memiliki nama meja dari tabel `tables` (mis. "Meja 6").
 * - Order manual / Open Bill tanpa meja memakai nama pelanggan ("a.n. Budi" / "Takeaway — a.n. Budi").
 */
export function formatOrderDestinationLabel(params: {
  orderType: string;
  tableName?: string | null;
  customerName?: string | null;
  fallbackNoTable?: string;
}): string {
  const cleanTable = params.tableName?.trim();
  if (cleanTable) {
    return cleanTable;
  }

  const cleanCustomer = params.customerName?.trim();
  if (cleanCustomer) {
    return params.orderType === "takeaway"
      ? `Takeaway — a.n. ${cleanCustomer}`
      : `a.n. ${cleanCustomer}`;
  }

  if (params.orderType === "takeaway") {
    return "Takeaway / Bungkus";
  }

  return params.fallbackNoTable ?? "Tanpa Meja";
}

/**
 * Label bahasa Indonesia untuk progres pengerjaan dapur/pelayan pada Open Bill yang belum dibayar.
 */
export function getOpenBillKitchenStatusLabel(
  status: OpenBillKitchenStatus | string | null | undefined
): string {
  switch (status) {
    case "cooking":
      return "Sedang Dimasak Kitchen";
    case "ready":
      return "Siap Diantar Pelayan";
    case "served":
      return "Sudah Diantar • Siap Bayar";
    default:
      return "Masuk Antrean Kitchen";
  }
}

/**
 * Memetakan status order lunas (`paid`, `ready`, `served`) menjadi `open_bill_kitchen_status`
 * ketika order dibuka kembali menjadi Open Bill agar progres dapur/antar tetap terjaga.
 */
export function mapSettledStatusToOpenBillKitchenStatus(
  status: string | null | undefined
): OpenBillKitchenStatus {
  if (status === "served") {
    return "served";
  }
  if (status === "ready") {
    return "ready";
  }
  return "new";
}

/**
 * Mengecek apakah order yang sudah dibayar boleh dibuka kembali via tombol Open Bill
 * untuk penyesuaian/split pembayaran (`paid` / `ready` / `served`, bukan Entertain).
 */
export function canReopenOrderToOpenBill(params: {
  status: string | null | undefined;
  isEntertain?: boolean | null;
}): boolean {
  if (Boolean(params.isEntertain)) {
    return false;
  }
  return (
    params.status === "paid" ||
    params.status === "ready" ||
    params.status === "served"
  );
}

/**
 * Menyusun himpunan order ID yang layak di-override menjadi `qris` dari riwayat audit
 * (`orderRows` wajib terurut terbaru ke terlama / id DESC). Bila order pernah di-reopen
 * setelah verifikasi QRIS lama, override QRIS lama tidak diterapkan lagi.
 */
export function buildQrisOverrideOrderIdSet(
  auditRowsNewestFirst: ReadonlyArray<{ entity_id: string; action: string }>
): Set<string> {
  const decided = new Set<string>();
  const qrisIds = new Set<string>();

  for (const row of auditRowsNewestFirst) {
    const id = String(row.entity_id ?? "");
    if (!id || decided.has(id)) continue;

    if (row.action === "order.reopened_to_open_bill") {
      decided.add(id);
    } else if (row.action === "payment.qris_verified") {
      decided.add(id);
      qrisIds.add(id);
    }
  }

  return qrisIds;
}

/**
 * Menentukan metode pembayaran efektif order dengan menjaga metode `split` / `qris`
 * yang sudah tersimpan di tabel `payments` agar tidak tertimpa riwayat QRIS lama.
 */
export function resolveEffectivePaymentMethod(params: {
  dbMethod?: PaymentMethod | null;
  hasQrisVerifiedOverride: boolean;
  fallbackChoice?: PaymentMethod | null;
}): PaymentMethod {
  if (params.dbMethod === "split" || params.dbMethod === "qris") {
    return params.dbMethod;
  }
  if (params.dbMethod === "cash") {
    return params.hasQrisVerifiedOverride ? "qris" : "cash";
  }
  if (params.hasQrisVerifiedOverride) {
    return "qris";
  }
  return params.fallbackChoice === "qris"
    ? "qris"
    : params.fallbackChoice === "split"
      ? "split"
      : "cash";
}

/**
 * Menentukan status final pada kolom `orders.status` ketika pembayaran dikonfirmasi:
 * - Order meja biasa (`isOpenBill = false`) -> `paid` (baru masuk Layar Dapur).
 * - Open Bill (`isOpenBill = true`):
 *   - Bila dapur & pelayan sudah selesai mengantar (`served`) -> langsung `served` agar tidak dimasak ulang.
 *   - Bila dapur sudah menandai `ready` -> langsung `ready` agar tetap di Layar Antar tanpa kembali ke Dapur.
 *   - Bila masih antre/dimasak -> `paid` agar proses masak berlanjut tanpa mengulang dari awal.
 */
export function resolveOrderPaymentNextStatus(params: {
  isOpenBill: boolean;
  openBillKitchenStatus?: string | null;
}): "paid" | "ready" | "served" {
  if (!params.isOpenBill) {
    return "paid";
  }
  if (params.openBillKitchenStatus === "served") {
    return "served";
  }
  if (params.openBillKitchenStatus === "ready") {
    return "ready";
  }
  return "paid";
}

/**
 * Memisahkan item tiket dapur antara batch terbaru (perlu dimasak sekarang) dan
 * batch sebelumnya (sudah dikirim ke dapur lebih dulu pada Open Bill yang ditambah item).
 */
export function splitKitchenBatchItems<T extends { kitchenBatch?: number }>(
  items: readonly T[],
  currentKitchenBatch = 1
): {
  activeItems: T[];
  previousItems: T[];
  hasAdditionalBatch: boolean;
} {
  if (currentKitchenBatch <= 1) {
    return {
      activeItems: [...items],
      previousItems: [],
      hasAdditionalBatch: false,
    };
  }

  const activeItems: T[] = [];
  const previousItems: T[] = [];

  for (const item of items) {
    const batch = item.kitchenBatch ?? 1;
    if (batch >= currentKitchenBatch) {
      activeItems.push(item);
    } else {
      previousItems.push(item);
    }
  }

  // Fallback aman bila tidak ada item di batch terbaru
  if (activeItems.length === 0) {
    return {
      activeItems: [...items],
      previousItems: [],
      hasAdditionalBatch: false,
    };
  }

  return {
    activeItems,
    previousItems,
    hasAdditionalBatch: previousItems.length > 0,
  };
}
