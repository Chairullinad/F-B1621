import {
  buildOrderReceiptEscPosBytes,
  type ReceiptPaperSize,
  type ReceiptPrintMode,
} from "./escpos.ts";
import type { PrinterStationView } from "./printers.ts";
import type { OrderReceiptDetail } from "../server/cashier.ts";

export type AutoPrintScope = "front_and_kitchen" | "stations_only" | "custom";

export interface CashierPrintPreferences {
  autoPrintOnPaid: boolean;
  autoPrintOnOpenBill: boolean;
  autoPrintScope: AutoPrintScope;
  customStationIds: string[];
  defaultPaperSize: ReceiptPaperSize;
  defaultManualSlipMode: ReceiptPrintMode;
}

const PRINT_PREFS_STORAGE_KEY = "1621_cashier_print_prefs_v1";

export const DEFAULT_CASHIER_PRINT_PREFERENCES: CashierPrintPreferences = {
  autoPrintOnPaid: true,
  autoPrintOnOpenBill: true,
  autoPrintScope: "front_and_kitchen",
  customStationIds: [],
  defaultPaperSize: "58mm",
  defaultManualSlipMode: "both",
};

export function normalizeCashierPrintPreferences(
  raw: Partial<CashierPrintPreferences> | null | undefined
): CashierPrintPreferences {
  const scope: AutoPrintScope =
    raw?.autoPrintScope === "stations_only" || raw?.autoPrintScope === "custom"
      ? raw.autoPrintScope
      : "front_and_kitchen";

  const paperSize: ReceiptPaperSize =
    raw?.defaultPaperSize === "80mm" ? "80mm" : "58mm";

  const manualMode: ReceiptPrintMode =
    raw?.defaultManualSlipMode === "customer" ||
    raw?.defaultManualSlipMode === "bar" ||
    raw?.defaultManualSlipMode === "checker" ||
    raw?.defaultManualSlipMode === "kitchen"
      ? raw.defaultManualSlipMode
      : "both";

  const customIds = Array.isArray(raw?.customStationIds)
    ? raw.customStationIds.filter((id): id is string => typeof id === "string" && id.length > 0)
    : [];

  return {
    autoPrintOnPaid:
      typeof raw?.autoPrintOnPaid === "boolean"
        ? raw.autoPrintOnPaid
        : DEFAULT_CASHIER_PRINT_PREFERENCES.autoPrintOnPaid,
    autoPrintOnOpenBill:
      typeof raw?.autoPrintOnOpenBill === "boolean"
        ? raw.autoPrintOnOpenBill
        : DEFAULT_CASHIER_PRINT_PREFERENCES.autoPrintOnOpenBill,
    autoPrintScope: scope,
    customStationIds: Array.from(new Set(customIds)),
    defaultPaperSize: paperSize,
    defaultManualSlipMode: manualMode,
  };
}

export function loadCashierPrintPreferences(): CashierPrintPreferences {
  if (typeof window === "undefined") {
    return DEFAULT_CASHIER_PRINT_PREFERENCES;
  }
  try {
    const raw = window.localStorage.getItem(PRINT_PREFS_STORAGE_KEY);
    if (!raw) return DEFAULT_CASHIER_PRINT_PREFERENCES;
    const parsed = JSON.parse(raw) as Partial<CashierPrintPreferences>;
    return normalizeCashierPrintPreferences(parsed);
  } catch {
    return DEFAULT_CASHIER_PRINT_PREFERENCES;
  }
}

export function saveCashierPrintPreferences(
  prefs: CashierPrintPreferences
): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(
      PRINT_PREFS_STORAGE_KEY,
      JSON.stringify(normalizeCashierPrintPreferences(prefs))
    );
  } catch {
    // Abaikan jika localStorage terbatas
  }
}

/**
 * Mengidentifikasi peran efektif station printer, termasuk station lama bertipe checker
 * yang dinamai "Bar" sehingga tetap dikenali sebagai station Bar.
 */
export function resolveEffectiveStationRole(
  station: Pick<PrinterStationView, "stationRole" | "stationName">
): PrinterStationView["stationRole"] {
  if (
    station.stationRole !== "cashier" &&
    station.stationName.trim().toLowerCase().includes("bar")
  ) {
    return "bar";
  }
  return station.stationRole;
}

/**
 * Menyaring daftar station printer aktif sesuai mode tujuan auto-cetak:
 * - Untuk Open Bill: hanya station produksi/checker/bar/kitchen (tidak cetak struk kasir harga).
 * - Untuk Pembayaran Lunas / Entertain: sesuai pilihan scope perangkat kasir.
 */
export function resolveTargetStationsForAutoPrint(params: {
  stations: ReadonlyArray<PrinterStationView>;
  prefs: CashierPrintPreferences;
  trigger: "paid" | "open_bill";
}): PrinterStationView[] {
  const active = params.stations.filter(
    (s) => s.deletedAt === null && s.isActive
  );

  if (params.trigger === "open_bill") {
    if (
      params.prefs.autoPrintScope === "custom" &&
      params.prefs.customStationIds.length > 0
    ) {
      const selected = new Set(params.prefs.customStationIds);
      const matched = active.filter(
        (s) => selected.has(s.id) && s.stationRole !== "cashier"
      );
      if (matched.length > 0) return matched;
    }
    return active.filter((s) => s.stationRole !== "cashier");
  }

  if (params.prefs.autoPrintScope === "stations_only") {
    return active.filter((s) => s.stationRole !== "cashier");
  }

  if (
    params.prefs.autoPrintScope === "custom" &&
    params.prefs.customStationIds.length > 0
  ) {
    const selected = new Set(params.prefs.customStationIds);
    return active.filter((s) => selected.has(s.id));
  }

  return active;
}

/**
 * Membentuk daftar job ESC/POS per station yang siap dikirim ke antrean printer Bluetooth.
 */
export function buildStationPrintJobsForOrder(params: {
  receipt: OrderReceiptDetail;
  stations: ReadonlyArray<PrinterStationView>;
  onlyLatestKitchenBatch?: boolean;
}): Array<{
  stationId: string;
  stationName: string;
  btDeviceId: string | null;
  btDeviceName: string | null;
  bytes: Uint8Array;
}> {
  return params.stations.map((station) => {
    const effectiveRole = resolveEffectiveStationRole(station);
    const mode: ReceiptPrintMode =
      effectiveRole === "cashier"
        ? "customer"
        : effectiveRole === "bar"
          ? "bar"
          : effectiveRole === "checker"
            ? "checker"
            : "kitchen";

    return {
      stationId: station.id,
      stationName: station.stationName,
      btDeviceId: station.btDeviceId,
      btDeviceName: station.btDeviceName,
      bytes: buildOrderReceiptEscPosBytes(params.receipt, {
        paperSize: station.paperSize,
        mode,
        stationName: station.stationName,
        stationRole: effectiveRole,
        printTemplate: station.printTemplate,
        onlyLatestKitchenBatch:
          effectiveRole === "cashier"
            ? false
            : Boolean(params.onlyLatestKitchenBatch),
      }),
    };
  });
}
