import {
  buildOrderReceiptEscPosBytes,
  type ReceiptPaperSize,
  type ReceiptPrintMode,
} from "./escpos.ts";
import type { PrinterStationView } from "./printers.ts";
import type { OrderReceiptDetail } from "../server/cashier.ts";

export type AutoPrintScope = "front_and_kitchen" | "stations_only" | "custom";
export type AutoPrintTrigger = "paid" | "cashier_paid" | "open_bill";
export type PaperSizeMode = "station" | ReceiptPaperSize;

export interface CashierPrintPreferences {
  autoPrintOnPaid: boolean;
  autoPrintOnOpenBill: boolean;
  autoPrintScope: AutoPrintScope;
  customStationIds: string[];
  defaultPaperSize: ReceiptPaperSize;
  paperSizeMode?: PaperSizeMode;
  defaultManualSlipMode: ReceiptPrintMode;
}

const PRINT_PREFS_STORAGE_KEY = "1621_cashier_print_prefs_v1";
export const LEGACY_RECEIPT_PAPER_SIZE_STORAGE_KEY = "1621_receipt_paper_size";

export const DEFAULT_CASHIER_PRINT_PREFERENCES: CashierPrintPreferences = {
  autoPrintOnPaid: true,
  autoPrintOnOpenBill: true,
  autoPrintScope: "front_and_kitchen",
  customStationIds: [],
  defaultPaperSize: "58mm",
  paperSizeMode: "station",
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

  const paperSizeMode: PaperSizeMode =
    raw?.paperSizeMode === "80mm" || raw?.paperSizeMode === "58mm"
      ? raw.paperSizeMode
      : raw?.paperSizeMode === "station"
        ? "station"
        : raw?.defaultPaperSize === "80mm"
          ? "80mm"
          : "station";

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
    paperSizeMode,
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
    const normalized = normalizeCashierPrintPreferences(prefs);
    window.localStorage.setItem(
      PRINT_PREFS_STORAGE_KEY,
      JSON.stringify(normalized)
    );
  } catch {
    // Abaikan jika localStorage terbatas
  }
}

/**
 * Menyinkronkan pilihan ukuran kertas di seluruh preferensi kasir & halaman struk.
 */
export function syncLocalReceiptPaperPreference(
  nextMode: PaperSizeMode,
  fallbackPaperSize?: ReceiptPaperSize
): CashierPrintPreferences {
  const current = loadCashierPrintPreferences();
  const nextPaper: ReceiptPaperSize =
    nextMode === "station"
      ? (fallbackPaperSize ?? current.defaultPaperSize)
      : nextMode;

  const updated: CashierPrintPreferences = normalizeCashierPrintPreferences({
    ...current,
    defaultPaperSize: nextPaper,
    paperSizeMode: nextMode,
  });

  saveCashierPrintPreferences(updated);

  if (typeof window !== "undefined") {
    try {
      if (nextMode === "station") {
        if (fallbackPaperSize) {
          window.localStorage.setItem(
            LEGACY_RECEIPT_PAPER_SIZE_STORAGE_KEY,
            fallbackPaperSize
          );
        } else {
          window.localStorage.removeItem(LEGACY_RECEIPT_PAPER_SIZE_STORAGE_KEY);
        }
      } else {
        window.localStorage.setItem(
          LEGACY_RECEIPT_PAPER_SIZE_STORAGE_KEY,
          nextMode
        );
      }
    } catch {
      // Abaikan jika localStorage terbatas
    }
  }

  return updated;
}

/**
 * Menentukan override ukuran kertas untuk auto-cetak station bila perangkat memilih ukuran eksplisit.
 */
export function resolveAutoPrintPaperSizeOverride(
  prefs: CashierPrintPreferences
): ReceiptPaperSize | undefined {
  if (prefs.paperSizeMode === "80mm" || prefs.paperSizeMode === "58mm") {
    return prefs.paperSizeMode;
  }
  return undefined;
}

/**
 * Menentukan ukuran kertas aktif yang ditampilkan dan dicetak di UI berdasarkan prioritas:
 * URL ?size= -> preferensi perangkat eksplisit -> penyimpanan legacy -> station kasir/aktif -> default.
 */
export function resolvePreferredPaperSizeForStations(params: {
  stations: ReadonlyArray<
    Pick<
      PrinterStationView,
      "paperSize" | "stationRole" | "stationName" | "isActive" | "deletedAt"
    >
  >;
  prefs: CashierPrintPreferences;
  urlSizeParam?: string | null;
  legacyReceiptSize?: string | null;
}): ReceiptPaperSize {
  if (params.urlSizeParam === "80mm" || params.urlSizeParam === "58mm") {
    return params.urlSizeParam;
  }
  if (
    params.prefs.paperSizeMode === "80mm" ||
    params.prefs.paperSizeMode === "58mm"
  ) {
    return params.prefs.paperSizeMode;
  }
  if (
    params.legacyReceiptSize === "80mm" ||
    params.legacyReceiptSize === "58mm"
  ) {
    return params.legacyReceiptSize;
  }

  const active = params.stations.filter(
    (s) => s.deletedAt === null && s.isActive
  );
  const cashierStation = active.find(
    (s) => resolveEffectiveStationRole(s) === "cashier"
  );
  if (cashierStation) {
    return cashierStation.paperSize;
  }
  if (active[0]) {
    return active[0].paperSize;
  }
  return params.prefs.defaultPaperSize;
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
 * Menyaring daftar station printer aktif sesuai tombol & preferensi tujuan auto-cetak:
 * - `"cashier_paid"` (`/kasir` pembayaran): hanya 1 station Kasir (cetak 1 struk pelanggan).
 * - `"open_bill"` (tombol Open Bill): mencetak checker ke Dapur/Bar/Checker & Kasir.
 * - `"paid"` (`/order-manual` Terima Pembayaran): Kasir (struk kasir + checker) & Dapur (checker).
 */
export function resolveTargetStationsForAutoPrint(params: {
  stations: ReadonlyArray<PrinterStationView>;
  prefs: CashierPrintPreferences;
  trigger: AutoPrintTrigger;
}): PrinterStationView[] {
  const active = params.stations.filter(
    (s) => s.deletedAt === null && s.isActive
  );

  if (params.trigger === "cashier_paid") {
    const cashierStations = active.filter(
      (s) => resolveEffectiveStationRole(s) === "cashier"
    );
    return cashierStations.slice(0, 1);
  }

  if (params.trigger === "open_bill") {
    if (
      params.prefs.autoPrintScope === "custom" &&
      params.prefs.customStationIds.length > 0
    ) {
      const selected = new Set(params.prefs.customStationIds);
      const matched = active.filter((s) => selected.has(s.id));
      if (matched.length > 0) return matched;
    }
    return active;
  }

  if (params.prefs.autoPrintScope === "stations_only") {
    return active.filter((s) => resolveEffectiveStationRole(s) !== "cashier");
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

function resolveStationSlipSpecForTrigger(
  effectiveRole: PrinterStationView["stationRole"],
  trigger?: AutoPrintTrigger
): {
  mode: ReceiptPrintMode;
  ticketRole: PrinterStationView["stationRole"];
  onlyLatestBatchAllowed: boolean;
} {
  if (trigger === "cashier_paid") {
    if (effectiveRole === "cashier") {
      return {
        mode: "customer",
        ticketRole: "cashier",
        onlyLatestBatchAllowed: false,
      };
    }
  } else if (trigger === "open_bill") {
    if (effectiveRole === "bar") {
      return { mode: "bar", ticketRole: "bar", onlyLatestBatchAllowed: true };
    }
    return {
      mode: "checker",
      ticketRole: "checker",
      onlyLatestBatchAllowed: true,
    };
  } else if (trigger === "paid") {
    if (effectiveRole === "cashier") {
      return {
        mode: "both",
        ticketRole: "checker",
        onlyLatestBatchAllowed: false,
      };
    }
    if (effectiveRole === "bar") {
      return { mode: "bar", ticketRole: "bar", onlyLatestBatchAllowed: true };
    }
    return {
      mode: "checker",
      ticketRole: "checker",
      onlyLatestBatchAllowed: true,
    };
  }

  const fallbackMode: ReceiptPrintMode =
    effectiveRole === "cashier"
      ? "customer"
      : effectiveRole === "bar"
        ? "bar"
        : effectiveRole === "checker"
          ? "checker"
          : "kitchen";
  return {
    mode: fallbackMode,
    ticketRole: effectiveRole,
    onlyLatestBatchAllowed: effectiveRole !== "cashier",
  };
}

/**
 * Membentuk daftar job ESC/POS per station yang siap dikirim ke antrean printer Bluetooth.
 */
export function buildStationPrintJobsForOrder(params: {
  receipt: OrderReceiptDetail;
  stations: ReadonlyArray<PrinterStationView>;
  onlyLatestKitchenBatch?: boolean;
  trigger?: AutoPrintTrigger;
  paperSizeOverride?: ReceiptPaperSize;
}): Array<{
  stationId: string;
  stationName: string;
  btDeviceId: string | null;
  btDeviceName: string | null;
  bytes: Uint8Array;
}> {
  return params.stations.map((station) => {
    const effectiveRole = resolveEffectiveStationRole(station);
    const spec = resolveStationSlipSpecForTrigger(effectiveRole, params.trigger);
    const effectivePaperSize = params.paperSizeOverride ?? station.paperSize;

    return {
      stationId: station.id,
      stationName: station.stationName,
      btDeviceId: station.btDeviceId,
      btDeviceName: station.btDeviceName,
      bytes: buildOrderReceiptEscPosBytes(params.receipt, {
        paperSize: effectivePaperSize,
        mode: spec.mode,
        stationName: station.stationName,
        stationRole: spec.ticketRole,
        printTemplate: station.printTemplate,
        onlyLatestKitchenBatch:
          spec.onlyLatestBatchAllowed && Boolean(params.onlyLatestKitchenBatch),
      }),
    };
  });
}
