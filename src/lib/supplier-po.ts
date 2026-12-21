export const SUPPLIER_PAYMENT_TYPES = [
  "Tunai",
  "Transfer",
  "COD",
  "Tempo",
  "Konsinyasi",
  "Lainnya",
] as const;

export type SupplierPaymentTypePreset = (typeof SUPPLIER_PAYMENT_TYPES)[number];

/**
 * Menentukan apakah jenis pembayaran PO bersifat bayar langsung saat barang diterima
 * (Tunai, Transfer, COD) atau kredit / berjangka (Tempo, Konsinyasi, atau lainnya).
 */
export function isImmediateSettlementPaymentType(paymentType: string): boolean {
  const normalized = paymentType.trim().toLowerCase();
  return (
    normalized === "tunai" ||
    normalized === "cash" ||
    normalized === "transfer" ||
    normalized === "cod" ||
    normalized === "qris"
  );
}

/**
 * Menentukan akun kredit akuntansi saat PO diterima di gudang.
 */
export function resolvePoReceiveCreditAccount(paymentType: string): string {
  if (!isImmediateSettlementPaymentType(paymentType)) {
    return "Hutang Usaha";
  }
  const normalized = paymentType.trim().toLowerCase();
  if (normalized === "tunai" || normalized === "cash") {
    return "Kas Tunai";
  }
  if (normalized === "transfer" || normalized === "qris") {
    return "Bank / Transfer";
  }
  return "Kas & Bank";
}

/**
 * Menentukan akun kredit saat melunasi hutang PO ke supplier.
 */
export function resolvePoPayoffCreditAccount(
  method: "cash" | "transfer"
): string {
  return method === "cash" ? "Kas Tunai" : "Bank / Transfer";
}

/**
 * Menghitung tanggal jatuh tempo (YYYY-MM-DD) dari tanggal order + hari tempo.
 */
export function computeDefaultDueDateWib(
  orderDateWib: string,
  tempoDays: number
): string {
  const safeDays = Number.isFinite(tempoDays)
    ? Math.max(0, Math.min(365, Math.trunc(tempoDays)))
    : 0;
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(orderDateWib.trim());
  if (!match) return "";

  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const utc = new Date(Date.UTC(year, month - 1, day + safeDays));
  const y = utc.getUTCFullYear();
  const m = String(utc.getUTCMonth() + 1).padStart(2, "0");
  const d = String(utc.getUTCDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

export function formatSupplierPaymentTermLabel(
  paymentType: string,
  tempoDays?: number | null
): string {
  const cleanType = paymentType.trim() || "Tunai";
  const safeDays =
    typeof tempoDays === "number" && Number.isFinite(tempoDays)
      ? Math.max(0, Math.trunc(tempoDays))
      : 0;
  if (
    !isImmediateSettlementPaymentType(cleanType) &&
    safeDays > 0 &&
    !cleanType.toLowerCase().includes("hari")
  ) {
    return `${cleanType} (${safeDays} Hari)`;
  }
  return cleanType;
}

export interface DueDateStatusInfo {
  kind: "none" | "settled" | "overdue" | "due_soon" | "upcoming";
  diffDays: number;
  label: string;
}

/**
 * Menilai status jatuh tempo PO dibandingkan tanggal hari ini (WIB).
 */
export function evaluatePoDueDateStatus(params: {
  dueDate: string | null | undefined;
  status: string;
  todayWib: string;
}): DueDateStatusInfo {
  const due = params.dueDate?.trim() ?? "";
  if (!due || !/^\d{4}-\d{2}-\d{2}$/.test(due)) {
    return { kind: "none", diffDays: 0, label: "-" };
  }

  if (params.status === "lunas" || params.status === "cancelled") {
    return {
      kind: "settled",
      diffDays: 0,
      label: `Jatuh Tempo: ${due}`,
    };
  }

  const todayMatch = /^(\d{4})-(\d{2})-(\d{2})$/.exec(params.todayWib.trim());
  const dueMatch = /^(\d{4})-(\d{2})-(\d{2})$/.exec(due);
  if (!todayMatch || !dueMatch) {
    return { kind: "upcoming", diffDays: 0, label: `Jatuh Tempo: ${due}` };
  }

  const todayUtc = Date.UTC(
    Number(todayMatch[1]),
    Number(todayMatch[2]) - 1,
    Number(todayMatch[3])
  );
  const dueUtc = Date.UTC(
    Number(dueMatch[1]),
    Number(dueMatch[2]) - 1,
    Number(dueMatch[3])
  );
  const diffDays = Math.round((dueUtc - todayUtc) / (24 * 60 * 60 * 1000));

  if (diffDays < 0) {
    return {
      kind: "overdue",
      diffDays,
      label: `Lewat Tempo H+${Math.abs(diffDays)} (${due})`,
    };
  }
  if (diffDays === 0) {
    return {
      kind: "due_soon",
      diffDays: 0,
      label: `Jatuh Tempo Hari Ini (${due})`,
    };
  }
  if (diffDays <= 3) {
    return {
      kind: "due_soon",
      diffDays,
      label: `Jatuh Tempo ${diffDays} Hari (${due})`,
    };
  }
  return {
    kind: "upcoming",
    diffDays,
    label: `Jatuh Tempo: ${due}`,
  };
}
