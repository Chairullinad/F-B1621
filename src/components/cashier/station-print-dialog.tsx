"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Bluetooth,
  BluetoothConnected,
  BluetoothOff,
  CheckCircle2,
  ChefHat,
  ExternalLink,
  Loader2,
  Printer,
  Receipt,
  RefreshCw,
  Settings,
  Smartphone,
  SlidersHorizontal,
  X,
} from "lucide-react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  connectBluetoothPrinter,
  connectBluetoothPrinterForStation,
  getAllStationPrinterStates,
  getBluetoothPrintCapabilities,
  getBluetoothPrinterState,
  getKnownMemoryStationIds,
  getManuallyDisconnectedStationIds,
  loadSavedStationPrinterMeta,
  printEscPosForStation,
  printEscPosOverBluetooth,
  printOrderToStations,
  reconnectStationPrintersWithReport,
  subscribeAllStationPrinterStates,
  subscribeBluetoothPrinterState,
  triggerRawBtPrint,
  tryReconnectSavedBluetoothPrinter,
  type BluetoothPrinterState,
  type StationPrintOutcome,
} from "@/lib/bluetooth-printer";
import {
  buildOrderReceiptEscPosBytes,
  buildOrderReceiptPreviewLines,
  type ReceiptPaperSize,
  type ReceiptPrintMode,
} from "@/lib/escpos";
import {
  buildStationPrintJobsForOrder,
  DEFAULT_CASHIER_PRINT_PREFERENCES,
  LEGACY_RECEIPT_PAPER_SIZE_STORAGE_KEY,
  loadCashierPrintPreferences,
  resolveAutoPrintPaperSizeOverride,
  resolveEffectiveStationRole,
  resolvePreferredPaperSizeForStations,
  resolveTargetStationsForAutoPrint,
  saveCashierPrintPreferences,
  syncLocalReceiptPaperPreference,
  type AutoPrintScope,
  type AutoPrintTrigger,
  type CashierPrintPreferences,
  type PaperSizeMode,
} from "@/lib/print-preferences";
import {
  PRINTER_STATION_ROLE_SHORT_LABELS,
  collectDisconnectedReconnectTargets,
  filterFailedStationTargets,
  resolveStationsForSlipMode,
  type PrinterStationView,
} from "@/lib/printers";
import {
  getOrderReceiptDetail,
  recordReceiptReprintAction,
  type OrderReceiptDetail,
} from "@/server/cashier";
import { bindPrinterBluetoothDeviceAction } from "@/server/printers";

const SLIP_MODE_OPTIONS: ReadonlyArray<{
  mode: ReceiptPrintMode;
  label: string;
  desc: string;
}> = [
  {
    mode: "both",
    label: "Depan + Dapur",
    desc: "Struk harga pelanggan + tiket dapur/station",
  },
  {
    mode: "customer",
    label: "Struk Kasir",
    desc: "Struk rincian harga pelanggan",
  },
  {
    mode: "kitchen",
    label: "Tiket Kitchen / Bar / Checker",
    desc: "Daftar menu & catatan tanpa harga untuk Dapur, Bar, & Checker",
  },
];

function renderSlipModeIcon(mode: ReceiptPrintMode) {
  if (mode === "customer") return <Receipt className="h-3.5 w-3.5" />;
  if (mode === "kitchen" || mode === "bar" || mode === "checker") {
    return <ChefHat className="h-3.5 w-3.5" />;
  }
  return <Printer className="h-3.5 w-3.5" />;
}

export interface FailedPrintStationInfo {
  id: string;
  stationName: string;
  btDeviceName: string | null;
}

export interface AutoPrintDispatchResult {
  attempted: boolean;
  ok: boolean;
  summaryText: string;
  failedStations?: FailedPrintStationInfo[];
  receipt?: OrderReceiptDetail | null;
  trigger?: AutoPrintTrigger;
  onlyLatestKitchenBatch?: boolean;
}

function summarizeMultiStationOutcomes(
  outcomes: ReadonlyArray<StationPrintOutcome>,
  prefix: string
): {
  allOk: boolean;
  anyOk: boolean;
  text: string;
} {
  const succeeded = outcomes.filter((o) => o.ok);
  const failed = outcomes.filter((o) => !o.ok);
  const okNames = succeeded.map((o) =>
    o.deviceName ? `${o.stationName} (${o.deviceName})` : o.stationName
  );
  const failNames = failed.map((o) => o.stationName);

  if (failed.length === 0 && succeeded.length > 0) {
    return {
      allOk: true,
      anyOk: true,
      text: `${prefix} terkirim ke: ${okNames.join(" + ")}.`,
    };
  }
  if (succeeded.length > 0 && failed.length > 0) {
    return {
      allOk: false,
      anyOk: true,
      text: `${prefix} terkirim ke ${okNames.join(" + ")}, TETAPI belum tercetak di: ${failNames.join(", ")}.`,
    };
  }
  return {
    allOk: false,
    anyOk: false,
    text: `${prefix} gagal ke: ${failNames.join(", ")}. Pastikan printer Bluetooth tersambung di perangkat ini.`,
  };
}

/**
 * Hook bersama untuk Layar Kasir & Order Manual:
 * - Menjaga reconnect otomatis semua station Bluetooth saat layar aktif / kembali terlihat
 * - Menyimpan preferensi auto-cetak perangkat (`localStorage`)
 * - Mengeksekusi auto-cetak langsung ke Depan + Dapur / Bar / Checker setelah bayar atau Open Bill
 */
export function useCashierPrintController(
  printerStations: ReadonlyArray<PrinterStationView>
) {
  const [prefs, setPrefs] = useState<CashierPrintPreferences>(
    DEFAULT_CASHIER_PRINT_PREFERENCES
  );
  const [stationBtStates, setStationBtStates] = useState<
    Record<string, BluetoothPrinterState>
  >({});
  const [defaultBtState, setDefaultBtState] = useState<BluetoothPrinterState>({
    status: "disconnected",
    deviceId: null,
    deviceName: null,
  });
  const [isAutoPrinting, setIsAutoPrinting] = useState(false);

  const stationsRef = useRef(printerStations);
  stationsRef.current = printerStations;
  const isAutoPrintingRef = useRef(false);
  isAutoPrintingRef.current = isAutoPrinting;

  const reconnectAll = useCallback(async (interactive = false) => {
    const active = stationsRef.current.filter(
      (s) => s.deletedAt === null && s.isActive
    );
    if (active.length > 0) {
      const report = await reconnectStationPrintersWithReport(
        active.map((s) => ({
          stationId: s.id,
          btDeviceId: s.btDeviceId,
          btDeviceName: s.btDeviceName,
        }))
      );
      if (interactive) {
        if (report.savedTargetCount === 0) {
          toast.info(
            "Belum ada printer yang dipasangkan di station aktif. Ketuk Atur Station -> Hubungkan."
          );
        } else if (report.connectedCount >= report.savedTargetCount) {
          toast.success(
            `Semua printer (${report.connectedCount}/${report.savedTargetCount}) berhasil tersambung.`
          );
        } else if (
          !report.browserSupportsGetDevices ||
          report.permittedDeviceCount === 0
        ) {
          toast.warning(
            "Setelah refresh penuh, Chrome memutus izin otomatis Bluetooth. Ketuk tombol sambung 1x di toolbar ini."
          );
        } else {
          toast.warning(
            `Baru ${report.connectedCount}/${report.savedTargetCount} station tersambung. Ketuk tombol station yang terputus di bawah.`
          );
        }
      }
      return;
    }

    const state = await tryReconnectSavedBluetoothPrinter();
    if (interactive) {
      if (state.status === "connected") {
        toast.success(
          `Terhubung ke ${state.deviceName ?? "Printer Bluetooth"}.`
        );
      } else {
        toast.warning(
          "Printer belum tersambung otomatis setelah refresh. Ketuk tombol Hubungkan BT."
        );
      }
    }
  }, []);

  useEffect(() => {
    setPrefs(loadCashierPrintPreferences());
    setStationBtStates(getAllStationPrinterStates());
    setDefaultBtState(getBluetoothPrinterState());

    const unsubMulti = subscribeAllStationPrinterStates(setStationBtStates);
    const unsubDefault = subscribeBluetoothPrinterState(setDefaultBtState);

    void reconnectAll(false);
    const delayedRetryTimer = window.setTimeout(() => {
      void reconnectAll(false);
    }, 900);

    const onVisibilityOrFocus = () => {
      if (!document.hidden) {
        void reconnectAll(false);
      }
    };
    document.addEventListener("visibilitychange", onVisibilityOrFocus);
    window.addEventListener("focus", onVisibilityOrFocus);

    const periodicReconnectTimer = window.setInterval(() => {
      if (document.hidden || isAutoPrintingRef.current) return;

      const active = stationsRef.current.filter(
        (s) => s.deletedAt === null && s.isActive
      );
      const manualIds = getManuallyDisconnectedStationIds();

      if (active.length > 0) {
        const savedLocalMetaByStationId: Record<string, unknown> = {};
        for (const st of active) {
          const meta = loadSavedStationPrinterMeta(st.id);
          if (meta) {
            savedLocalMetaByStationId[st.id] = meta;
          }
        }
        const candidates = collectDisconnectedReconnectTargets({
          stations: active,
          stationStates: getAllStationPrinterStates(),
          manualDisconnectedIds: manualIds,
          savedLocalMetaByStationId,
          knownMemoryStationIds: getKnownMemoryStationIds(),
        });
        if (candidates.length > 0) {
          void reconnectStationPrintersWithReport(
            candidates.map((s) => ({
              stationId: s.id,
              btDeviceId: s.btDeviceId,
              btDeviceName: s.btDeviceName,
            }))
          );
        }
        return;
      }

      const defaultState = getBluetoothPrinterState();
      if (
        defaultState.status === "disconnected" &&
        !manualIds.has("__default__") &&
        (loadSavedStationPrinterMeta("__default__") ||
          getKnownMemoryStationIds().has("__default__"))
      ) {
        void tryReconnectSavedBluetoothPrinter();
      }
    }, 10_000);

    return () => {
      window.clearTimeout(delayedRetryTimer);
      window.clearInterval(periodicReconnectTimer);
      unsubMulti();
      unsubDefault();
      document.removeEventListener("visibilitychange", onVisibilityOrFocus);
      window.removeEventListener("focus", onVisibilityOrFocus);
    };
  }, [reconnectAll]);

  const updatePrefs = useCallback(
    (
      updater:
        | CashierPrintPreferences
        | ((prev: CashierPrintPreferences) => CashierPrintPreferences)
    ) => {
      setPrefs((prev) => {
        const next = typeof updater === "function" ? updater(prev) : updater;
        saveCashierPrintPreferences(next);
        return next;
      });
    },
    []
  );

  const executeStationJobs = useCallback(
    async (params: {
      receipt: OrderReceiptDetail;
      stations: ReadonlyArray<PrinterStationView>;
      trigger: AutoPrintTrigger;
      onlyLatestKitchenBatch?: boolean;
      failurePrefix: string;
    }): Promise<AutoPrintDispatchResult> => {
      const currentPrefs = loadCashierPrintPreferences();
      const jobs = buildStationPrintJobsForOrder({
        receipt: params.receipt,
        stations: params.stations,
        onlyLatestKitchenBatch: params.onlyLatestKitchenBatch,
        trigger: params.trigger,
        paperSizeOverride: resolveAutoPrintPaperSizeOverride(currentPrefs),
      });

      const res = await printOrderToStations(jobs);
      const summary = summarizeMultiStationOutcomes(
        res.outcomes,
        params.failurePrefix
      );
      const failedList = filterFailedStationTargets(
        params.stations,
        res.outcomes
      ).map((st) => ({
        id: st.id,
        stationName: st.stationName,
        btDeviceName: st.btDeviceName,
      }));

      if (summary.anyOk) {
        void recordReceiptReprintAction({
          orderId: params.receipt.orderId,
        }).catch(() => undefined);
        if (summary.allOk) {
          toast.success(summary.text);
        } else {
          toast.warning(summary.text);
        }
        return {
          attempted: true,
          ok: summary.allOk,
          summaryText: summary.text,
          failedStations: failedList,
          receipt: params.receipt,
          trigger: params.trigger,
          onlyLatestKitchenBatch: params.onlyLatestKitchenBatch,
        };
      }

      toast.error(summary.text);
      return {
        attempted: true,
        ok: false,
        summaryText:
          failedList.length > 0
            ? summary.text
            : "Station printer Bluetooth belum tersambung di tablet ini — gunakan tombol di bawah untuk menyambungkan atau cetak via Browser/RawBT.",
        failedStations: failedList,
        receipt: params.receipt,
        trigger: params.trigger,
        onlyLatestKitchenBatch: params.onlyLatestKitchenBatch,
      };
    },
    []
  );

  const dispatchAutoPrint = useCallback(
    async (params: {
      orderId: string;
      trigger: AutoPrintTrigger;
      onlyLatestKitchenBatch?: boolean;
      receipt?: OrderReceiptDetail | null;
    }): Promise<AutoPrintDispatchResult> => {
      const currentPrefs = loadCashierPrintPreferences();
      const enabled =
        params.trigger === "open_bill"
          ? currentPrefs.autoPrintOnOpenBill
          : currentPrefs.autoPrintOnPaid;

      if (!enabled) {
        return {
          attempted: false,
          ok: true,
          summaryText: "",
        };
      }

      setIsAutoPrinting(true);
      try {
        const receipt =
          params.receipt ?? (await getOrderReceiptDetail(params.orderId));
        if (!receipt) {
          return {
            attempted: true,
            ok: false,
            summaryText: "Data struk order tidak ditemukan untuk auto-cetak.",
          };
        }

        const activeStations = stationsRef.current.filter(
          (s) => s.deletedAt === null && s.isActive
        );

        if (activeStations.length > 0) {
          const targetStations = resolveTargetStationsForAutoPrint({
            stations: activeStations,
            prefs: currentPrefs,
            trigger: params.trigger,
          });

          if (targetStations.length === 0) {
            return {
              attempted: false,
              ok: true,
              summaryText: "",
            };
          }

          return await executeStationJobs({
            receipt,
            stations: targetStations,
            trigger: params.trigger,
            onlyLatestKitchenBatch: params.onlyLatestKitchenBatch,
            failurePrefix: "Auto-cetak",
          });
        }

        // Mode printer tunggal (belum ada Multi-Station di Pengaturan Printer)
        const btState = getBluetoothPrinterState();
        if (btState.status === "connected" || btState.deviceId) {
          const mode: ReceiptPrintMode =
            params.trigger === "cashier_paid"
              ? "customer"
              : params.trigger === "open_bill"
                ? "checker"
                : "both";
          const bytes = buildOrderReceiptEscPosBytes(receipt, {
            paperSize: currentPrefs.defaultPaperSize,
            mode,
            stationRole: mode === "checker" || mode === "both" ? "checker" : undefined,
            onlyLatestKitchenBatch: params.onlyLatestKitchenBatch,
          });
          const printed = await printEscPosOverBluetooth(bytes);
          void recordReceiptReprintAction({ orderId: receipt.orderId }).catch(
            () => undefined
          );
          const msg = `Auto-cetak Bluetooth terkirim ke ${printed.deviceName}.`;
          toast.success(msg);
          return { attempted: true, ok: true, summaryText: msg };
        }

        return {
          attempted: false,
          ok: false,
          summaryText:
            "Auto-cetak aktif, tetapi printer Bluetooth belum dihubungkan di perangkat ini.",
        };
      } catch (err) {
        return {
          attempted: true,
          ok: false,
          summaryText:
            err instanceof Error
              ? err.message
              : "Auto-cetak Bluetooth gagal dijalankan.",
        };
      } finally {
        setIsAutoPrinting(false);
      }
    },
    [executeStationJobs]
  );

  const retryFailedStations = useCallback(
    async (params: {
      receipt: OrderReceiptDetail;
      stationIds: ReadonlyArray<string>;
      trigger: AutoPrintTrigger;
      onlyLatestKitchenBatch?: boolean;
    }): Promise<AutoPrintDispatchResult> => {
      const activeStations = stationsRef.current.filter(
        (s) => s.deletedAt === null && s.isActive
      );
      const idSet = new Set(params.stationIds);
      const targetStations = activeStations.filter((s) => idSet.has(s.id));
      if (targetStations.length === 0) {
        return {
          attempted: false,
          ok: false,
          summaryText: "Station tujuan cetak ulang tidak ditemukan.",
        };
      }

      setIsAutoPrinting(true);
      try {
        return await executeStationJobs({
          receipt: params.receipt,
          stations: targetStations,
          trigger: params.trigger,
          onlyLatestKitchenBatch: params.onlyLatestKitchenBatch,
          failurePrefix: "Cetak ulang",
        });
      } finally {
        setIsAutoPrinting(false);
      }
    },
    [executeStationJobs]
  );

  return {
    prefs,
    updatePrefs,
    stationBtStates,
    defaultBtState,
    isAutoPrinting,
    reconnectAll,
    dispatchAutoPrint,
    retryFailedStations,
  };
}

/**
 * Bar status printer & kontrol Auto-Cetak Depan + Dapur untuk ditempatkan di Kasir / Order Manual.
 */
export function CashierPrinterToolbar({
  printerStations,
  prefs,
  updatePrefs,
  stationBtStates,
  defaultBtState,
  isAutoPrinting,
  onReconnectAll,
}: {
  printerStations: ReadonlyArray<PrinterStationView>;
  prefs: CashierPrintPreferences;
  updatePrefs: (
    updater:
      | CashierPrintPreferences
      | ((prev: CashierPrintPreferences) => CashierPrintPreferences)
  ) => void;
  stationBtStates: Record<string, BluetoothPrinterState>;
  defaultBtState: BluetoothPrinterState;
  isAutoPrinting: boolean;
  onReconnectAll: (interactive?: boolean) => Promise<void>;
}) {
  const [expanded, setExpanded] = useState(false);
  const [connectingSlot, setConnectingSlot] = useState<string | null>(null);
  const [hasMounted, setHasMounted] = useState(false);

  useEffect(() => {
    setHasMounted(true);
  }, []);

  const activeStations = useMemo(
    () => printerStations.filter((s) => s.deletedAt === null && s.isActive),
    [printerStations]
  );

  const connectedCount = useMemo(
    () =>
      activeStations.filter(
        (s) => stationBtStates[s.id]?.status === "connected"
      ).length,
    [activeStations, stationBtStates]
  );

  const disconnectedSavedStations = useMemo(() => {
    return activeStations.filter((s) => {
      if (stationBtStates[s.id]?.status === "connected") return false;
      const hasLocalMeta = hasMounted && Boolean(loadSavedStationPrinterMeta(s.id));
      return Boolean(s.btDeviceId || s.btDeviceName || hasLocalMeta);
    });
  }, [activeStations, stationBtStates, hasMounted]);

  const savedDefaultPrinter = useMemo(() => {
    if (!hasMounted || activeStations.length > 0) return null;
    if (defaultBtState.status === "connected") return null;
    return loadSavedStationPrinterMeta("__default__");
  }, [hasMounted, activeStations.length, defaultBtState.status]);

  const supportsGetDevices = useMemo(
    () => (hasMounted ? getBluetoothPrintCapabilities().supportsGetDevices : true),
    [hasMounted]
  );

  async function handleConnectStation(station: PrinterStationView) {
    setConnectingSlot(station.id);
    try {
      const bt = await connectBluetoothPrinterForStation(station.id);
      await bindPrinterBluetoothDeviceAction({
        stationId: station.id,
        btDeviceId: bt.deviceId,
        btDeviceName: bt.deviceName,
      });
      toast.success(
        `${station.stationName} terhubung ke ${bt.deviceName ?? "Printer Bluetooth"}.`
      );
    } catch (err) {
      toast.error(
        err instanceof Error
          ? err.message
          : `Gagal menghubungkan ${station.stationName}.`
      );
    } finally {
      setConnectingSlot(null);
    }
  }

  async function handleConnectDefault() {
    setConnectingSlot("__default__");
    try {
      const bt = await connectBluetoothPrinter();
      toast.success(
        `Terhubung ke ${bt.deviceName ?? "Printer Thermal Bluetooth"}.`
      );
    } catch (err) {
      toast.error(
        err instanceof Error ? err.message : "Gagal menghubungkan Bluetooth."
      );
    } finally {
      setConnectingSlot(null);
    }
  }

  return (
    <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-3 py-2.5 shadow-2xs">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex items-center gap-1.5 text-xs font-bold text-slate-800 dark:text-slate-100">
            <Bluetooth className="h-3.5 w-3.5 text-[#1E88E5]" />
            <span>Printer Bluetooth:</span>
          </div>

          {activeStations.length > 0 ? (
            <span
              className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${
                connectedCount === activeStations.length
                  ? "bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300"
                  : connectedCount > 0
                    ? "bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300"
                    : "bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-400"
              }`}
            >
              {connectedCount}/{activeStations.length} station siap
            </span>
          ) : (
            <span
              className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${
                defaultBtState.status === "connected"
                  ? "bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300"
                  : "bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-400"
              }`}
            >
              {defaultBtState.status === "connected"
                ? defaultBtState.deviceName ?? "Terhubung"
                : "Belum Terhubung"}
            </span>
          )}

          {isAutoPrinting && (
            <span className="inline-flex items-center gap-1 rounded-full bg-sky-100 px-2 py-0.5 text-[11px] font-semibold text-sky-800 dark:bg-sky-950/60 dark:text-sky-300">
              <Loader2 className="h-3 w-3 animate-spin" />
              Mencetak Otomatis...
            </span>
          )}

          {(prefs.paperSizeMode === "58mm" || prefs.paperSizeMode === "80mm") && (
            <span className="inline-flex items-center gap-1 rounded-full bg-sky-100 px-2 py-0.5 text-[11px] font-semibold text-sky-800 dark:bg-sky-950/60 dark:text-sky-300">
              Kertas: {prefs.paperSizeMode}
            </span>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <Button
            type="button"
            size="sm"
            variant={prefs.autoPrintOnPaid ? "default" : "outline"}
            onClick={() =>
              updatePrefs((prev) => ({
                ...prev,
                autoPrintOnPaid: !prev.autoPrintOnPaid,
              }))
            }
            className={`min-h-10 text-xs font-semibold ${
              prefs.autoPrintOnPaid
                ? "bg-emerald-700 text-white hover:bg-emerald-800"
                : ""
            }`}
          >
            <Printer className="mr-1.5 h-3.5 w-3.5" />
            Auto-Cetak Bayar: {prefs.autoPrintOnPaid ? "AKTIF" : "MATI"}
          </Button>

          <Button
            type="button"
            size="sm"
            variant={prefs.autoPrintOnOpenBill ? "default" : "outline"}
            onClick={() =>
              updatePrefs((prev) => ({
                ...prev,
                autoPrintOnOpenBill: !prev.autoPrintOnOpenBill,
              }))
            }
            className={`min-h-10 text-xs font-semibold ${
              prefs.autoPrintOnOpenBill
                ? "bg-[#1E88E5] text-white hover:bg-[#1976D2]"
                : ""
            }`}
          >
            <ChefHat className="mr-1.5 h-3.5 w-3.5" />
            Auto Open Bill: {prefs.autoPrintOnOpenBill ? "AKTIF" : "MATI"}
          </Button>

          <Button
            type="button"
            size="sm"
            variant="outline"
            onClick={() => void onReconnectAll(true)}
            title="Segarkan & sambungkan ulang semua printer Bluetooth"
            className="min-h-10 text-xs"
          >
            <RefreshCw className="mr-1 h-3.5 w-3.5" />
            Reconnect
          </Button>

          <Button
            type="button"
            size="sm"
            variant="outline"
            onClick={() => setExpanded((prev) => !prev)}
            className="min-h-10 text-xs"
          >
            <SlidersHorizontal className="mr-1 h-3.5 w-3.5" />
            {expanded ? "Tutup Pengaturan" : "Atur Station"}
          </Button>
        </div>
      </div>

      {(disconnectedSavedStations.length > 0 || savedDefaultPrinter !== null) && (
        <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-amber-200 dark:border-amber-900/60 bg-amber-50/80 dark:bg-amber-950/35 px-3 py-2 text-xs">
          <div className="min-w-0">
            <p className="font-bold text-amber-950 dark:text-amber-200">
              Printer terputus (biasanya setelah refresh browser) — ketuk 1x untuk sambung ulang:
            </p>
            <p className="text-[11px] text-amber-800 dark:text-amber-300">
              Agar tidak putus saat cek order di tablet, gunakan tombol{" "}
              <strong>Refresh Pesanan</strong> atau tarik layar ke bawah di tab Pesanan.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-1.5">
            {disconnectedSavedStations.map((station) => (
              <Button
                key={station.id}
                type="button"
                size="sm"
                disabled={connectingSlot === station.id}
                onClick={() => void handleConnectStation(station)}
                className="min-h-10 bg-amber-600 text-white hover:bg-amber-700 font-bold text-xs"
              >
                {connectingSlot === station.id ? (
                  <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Bluetooth className="mr-1.5 h-3.5 w-3.5" />
                )}
                {connectingSlot === station.id
                  ? "Menyambung..."
                  : `Sambungkan ${station.stationName}${station.btDeviceName ? ` (${station.btDeviceName})` : ""}`}
              </Button>
            ))}
            {savedDefaultPrinter && (
              <Button
                type="button"
                size="sm"
                disabled={connectingSlot === "__default__"}
                onClick={() => void handleConnectDefault()}
                className="min-h-10 bg-amber-600 text-white hover:bg-amber-700 font-bold text-xs"
              >
                {connectingSlot === "__default__" ? (
                  <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Bluetooth className="mr-1.5 h-3.5 w-3.5" />
                )}
                {connectingSlot === "__default__"
                  ? "Menyambung..."
                  : `Sambungkan ${savedDefaultPrinter.deviceName}`}
              </Button>
            )}
          </div>
        </div>
      )}

      {expanded && (
        <div className="mt-3 space-y-3 border-t border-slate-100 dark:border-slate-800 pt-3">
          {/* Ukuran Kertas Perangkat / Station */}
          <div className="space-y-1.5">
            <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
              Ukuran Kertas Printer Kasir
            </p>
            <div className="flex flex-wrap gap-1.5">
              {(
                [
                  { mode: "station" as PaperSizeMode, label: "Ikuti Pengaturan Station" },
                  { mode: "58mm" as PaperSizeMode, label: "58mm (32 kolom)" },
                  { mode: "80mm" as PaperSizeMode, label: "80mm (48 kolom)" },
                ] as const
              ).map((opt) => {
                const currentMode: PaperSizeMode =
                  prefs.paperSizeMode ?? "station";
                return (
                  <button
                    key={opt.mode}
                    type="button"
                    onClick={() => {
                      const fallbackPaper =
                        activeStations.find(
                          (s) => resolveEffectiveStationRole(s) === "cashier"
                        )?.paperSize ?? activeStations[0]?.paperSize;
                      const updated = syncLocalReceiptPaperPreference(
                        opt.mode,
                        fallbackPaper
                      );
                      updatePrefs(updated);
                    }}
                    className={`min-h-10 rounded-lg border px-3 py-1.5 text-xs font-semibold transition cursor-pointer ${
                      currentMode === opt.mode
                        ? "border-[#1E88E5] bg-sky-50 text-[#1E88E5] dark:bg-sky-950/60 dark:text-sky-300"
                        : "border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-300"
                    }`}
                  >
                    {opt.label}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Tujuan Auto-Cetak */}
          <div className="space-y-1.5">
            <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
              Tujuan Auto-Cetak Setelah Pembayaran
            </p>
            <div className="flex flex-wrap gap-1.5">
              {(
                [
                  {
                    scope: "front_and_kitchen" as AutoPrintScope,
                    label: "Otomatis Depan (Kasir/Bar/Checker) + Dapur",
                  },
                  {
                    scope: "stations_only" as AutoPrintScope,
                    label: "Bar / Checker + Dapur Saja (Tanpa Struk Harga)",
                  },
                  {
                    scope: "custom" as AutoPrintScope,
                    label: "Pilih Station Tertentu",
                  },
                ] as const
              ).map((opt) => (
                <button
                  key={opt.scope}
                  type="button"
                  onClick={() =>
                    updatePrefs((prev) => ({
                      ...prev,
                      autoPrintScope: opt.scope,
                    }))
                  }
                  className={`min-h-10 rounded-lg border px-3 py-1.5 text-xs font-semibold transition cursor-pointer ${
                    prefs.autoPrintScope === opt.scope
                      ? "border-[#1E88E5] bg-sky-50 text-[#1E88E5] dark:bg-sky-950/60 dark:text-sky-300"
                      : "border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-300"
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>

          {/* Status & Pairing Cepat Per Station */}
          {activeStations.length > 0 ? (
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">
              {activeStations.map((station) => {
                const stState = stationBtStates[station.id];
                const isConnected = stState?.status === "connected";
                const effectiveRole = resolveEffectiveStationRole(station);
                const isSelectedCustom =
                  prefs.customStationIds.length === 0 ||
                  prefs.customStationIds.includes(station.id);

                return (
                  <div
                    key={station.id}
                    className="flex items-center justify-between gap-2 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/60 p-2"
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5">
                        {prefs.autoPrintScope === "custom" && (
                          <input
                            type="checkbox"
                            checked={isSelectedCustom}
                            aria-label={`Sertakan ${station.stationName} dalam auto-cetak`}
                            onChange={(e) => {
                              const checked = e.target.checked;
                              updatePrefs((prev) => {
                                const base =
                                  prev.customStationIds.length === 0
                                    ? activeStations.map((s) => s.id)
                                    : prev.customStationIds;
                                const nextIds = checked
                                  ? Array.from(new Set([...base, station.id]))
                                  : base.filter((id) => id !== station.id);
                                return { ...prev, customStationIds: nextIds };
                              });
                            }}
                            className="h-4 w-4 rounded border-slate-300"
                          />
                        )}
                        <span className="truncate text-xs font-bold text-slate-900 dark:text-slate-100">
                          {station.stationName}
                        </span>
                        <Badge variant="outline" className="text-[10px] px-1.5 py-0">
                          {PRINTER_STATION_ROLE_SHORT_LABELS[effectiveRole]}
                        </Badge>
                      </div>
                      <p className="mt-0.5 truncate text-[11px] text-slate-500 dark:text-slate-400">
                        {isConnected
                          ? `Terhubung: ${stState?.deviceName ?? "BT"}`
                          : station.btDeviceName
                            ? `Tersimpan: ${station.btDeviceName}`
                            : "Belum di-pair"}
                      </p>
                    </div>

                    <Button
                      type="button"
                      size="sm"
                      variant={isConnected ? "outline" : "default"}
                      disabled={connectingSlot === station.id}
                      onClick={() => void handleConnectStation(station)}
                      className="min-h-9 shrink-0 text-[11px]"
                    >
                      {isConnected ? (
                        <BluetoothConnected className="mr-1 h-3 w-3 text-emerald-600" />
                      ) : (
                        <Bluetooth className="mr-1 h-3 w-3" />
                      )}
                      {isConnected ? "Ganti" : "Hubungkan"}
                    </Button>
                  </div>
                );
              })}
            </div>
          ) : (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/60 p-2.5 text-xs">
              <div className="flex items-center gap-2">
                {defaultBtState.status === "connected" ? (
                  <BluetoothConnected className="h-4 w-4 text-emerald-600" />
                ) : (
                  <BluetoothOff className="h-4 w-4 text-slate-400" />
                )}
                <span>
                  {defaultBtState.status === "connected"
                    ? `Printer Bluetooth aktif: ${defaultBtState.deviceName ?? "Thermal"}`
                    : "Belum ada station terdaftar. Hubungkan printer default atau atur multi-printer."}
                </span>
              </div>
              <div className="flex flex-wrap items-center gap-1.5">
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  disabled={connectingSlot === "__default__"}
                  onClick={() => void handleConnectDefault()}
                  className="min-h-9 text-xs"
                >
                  <Bluetooth className="mr-1 h-3.5 w-3.5" />
                  {defaultBtState.status === "connected"
                    ? "Ganti Printer"
                    : "Hubungkan BT"}
                </Button>
                <Link href="/dashboard/printer">
                  <Button type="button" size="sm" variant="outline" className="min-h-9 text-xs">
                    <Settings className="mr-1 h-3.5 w-3.5" />
                    Atur Multi-Printer
                  </Button>
                </Link>
              </div>
            </div>
          )}

          <div className="rounded-lg border border-sky-200 dark:border-sky-900/60 bg-sky-50/70 dark:bg-sky-950/30 px-3 py-2 text-[11px] text-sky-950 dark:text-sky-200 space-y-1">
            <p className="font-bold">
              Tips Tablet Agar Printer Tidak Putus Terus Saat Refresh:
            </p>
            <p>
              1. Untuk cek order baru, tekan <strong>Refresh Pesanan</strong> / tarik layar di tab Pesanan (bukan ikon reload Chrome).
            </p>
            <p>
              2. Agar auto-reconnect berjalan otomatis pasca-refresh di Chrome Android: buka{" "}
              <code className="rounded bg-white/80 dark:bg-slate-900 px-1 py-0.5 font-mono text-[10px]">
                chrome://flags/#enable-web-bluetooth-new-permissions-backend
              </code>{" "}
              &rarr; pilih <strong>Enabled</strong>, lalu tambahkan web ke Layar Utama (PWA).
              {!supportsGetDevices
                ? " (Browser saat ini belum mengekspos API persistent getDevices.)"
                : ""}
            </p>
          </div>
        </div>
      )}
    </div>
  );
}

/**
 * Dialog Pilihan Cetak Struk & Station sebelum mencetak dari Kasir / Order Manual:
 * - Memilih APA yang dicetak (Depan + Dapur, Struk Kasir, atau Tiket Kitchen / Bar / Checker)
 * - Memilih KEMANA dicetak (Printer Station tertentu atau Cetak Otomatis ke semua station terkait)
 */
export function StationPrintDialog({
  open,
  orderId,
  orderNo,
  isOpenBill = false,
  printerStations,
  stationBtStates,
  onClose,
}: {
  open: boolean;
  orderId: string | null;
  orderNo: string;
  isOpenBill?: boolean;
  printerStations: ReadonlyArray<PrinterStationView>;
  stationBtStates: Record<string, BluetoothPrinterState>;
  onClose: () => void;
}) {
  const [receipt, setReceipt] = useState<OrderReceiptDetail | null>(null);
  const [loading, setLoading] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [slipMode, setSlipMode] = useState<ReceiptPrintMode>(
    isOpenBill ? "kitchen" : "both"
  );
  const [paperSize, setPaperSize] = useState<ReceiptPaperSize>("58mm");
  const [hasDialogPaperOverride, setHasDialogPaperOverride] = useState(false);
  const [onlyLatestBatch, setOnlyLatestBatch] = useState<boolean>(isOpenBill);
  const [busyAction, setBusyAction] = useState<string | null>(null);
  const [statusMessage, setStatusMessage] = useState<{
    type: "success" | "error";
    text: string;
  } | null>(null);
  const [outcomes, setOutcomes] = useState<StationPrintOutcome[]>([]);

  const activeStations = useMemo(
    () => printerStations.filter((s) => s.deletedAt === null && s.isActive),
    [printerStations]
  );
  const activeStationsRef = useRef(activeStations);
  activeStationsRef.current = activeStations;

  useEffect(() => {
    if (!open || !orderId) return;
    let cancelled = false;
    setLoading(true);
    setLoadError(null);
    setStatusMessage(null);
    setOutcomes([]);
    setSlipMode(isOpenBill ? "kitchen" : "both");
    setOnlyLatestBatch(Boolean(isOpenBill));

    const prefs = loadCashierPrintPreferences();
    const legacySize =
      typeof window !== "undefined"
        ? window.localStorage.getItem(LEGACY_RECEIPT_PAPER_SIZE_STORAGE_KEY)
        : null;
    setPaperSize(
      resolvePreferredPaperSizeForStations({
        stations: activeStationsRef.current,
        prefs,
        legacyReceiptSize: legacySize,
      })
    );
    setHasDialogPaperOverride(
      prefs.paperSizeMode === "58mm" || prefs.paperSizeMode === "80mm"
    );

    void getOrderReceiptDetail(orderId)
      .then((res) => {
        if (cancelled) return;
        if (!res) {
          setLoadError("Data struk order tidak ditemukan.");
          setReceipt(null);
        } else {
          setReceipt(res);
        }
      })
      .catch((err) => {
        if (!cancelled) {
          setLoadError(
            err instanceof Error ? err.message : "Gagal memuat data struk."
          );
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [open, orderId, isOpenBill]);

  const previewLines = useMemo(() => {
    if (!receipt) return [];
    return buildOrderReceiptPreviewLines(receipt, {
      paperSize,
      mode: slipMode,
      onlyLatestKitchenBatch: slipMode === "customer" ? false : onlyLatestBatch,
    });
  }, [receipt, paperSize, slipMode, onlyLatestBatch]);

  const targetStationsForSlip = useMemo(
    () => (receipt ? resolveStationsForSlipMode(activeStations, slipMode) : []),
    [receipt, activeStations, slipMode]
  );

  if (!open || !orderId) return null;

  const hasBatchHistory =
    Boolean(receipt?.isOpenBill) && (receipt?.currentKitchenBatch ?? 1) > 1;

  const stationPaperOverride: ReceiptPaperSize | undefined =
    hasDialogPaperOverride ||
    resolveAutoPrintPaperSizeOverride(loadCashierPrintPreferences()) !==
      undefined
      ? paperSize
      : undefined;

  function handleSelectDialogPaperSize(nextSize: ReceiptPaperSize) {
    setPaperSize(nextSize);
    setHasDialogPaperOverride(true);
    syncLocalReceiptPaperPreference(nextSize);
  }

  async function handleAutoPrintAllStations(includeCashier: boolean) {
    if (!receipt) return;
    setBusyAction("auto-all");
    setStatusMessage(null);
    setOutcomes([]);

    try {
      const targetStations = includeCashier
        ? activeStations
        : activeStations.filter((s) => s.stationRole !== "cashier");

      if (targetStations.length > 0) {
        const jobs = buildStationPrintJobsForOrder({
          receipt,
          stations: targetStations,
          onlyLatestKitchenBatch: onlyLatestBatch,
          paperSizeOverride: stationPaperOverride ?? paperSize,
        });
        const res = await printOrderToStations(jobs);
        setOutcomes(res.outcomes);
        const summary = summarizeMultiStationOutcomes(
          res.outcomes,
          "Cetak otomatis"
        );
        if (summary.anyOk) {
          void recordReceiptReprintAction({ orderId: receipt.orderId }).catch(
            () => undefined
          );
          setStatusMessage({
            type: summary.allOk ? "success" : "error",
            text: summary.text,
          });
          if (summary.allOk) {
            toast.success(summary.text);
          } else {
            toast.warning(summary.text);
          }
        } else {
          setStatusMessage({
            type: "error",
            text: "Belum ada printer station yang tersambung. Klik Hubungkan BT di station tujuan atau gunakan RawBT / Browser.",
          });
          toast.error(summary.text);
        }
        return;
      }

      // Single fallback bila station belum diatur
      const payload = buildOrderReceiptEscPosBytes(receipt, {
        paperSize,
        mode: includeCashier ? "both" : "kitchen",
        onlyLatestKitchenBatch: onlyLatestBatch,
      });
      const printed = await printEscPosOverBluetooth(payload);
      void recordReceiptReprintAction({ orderId: receipt.orderId }).catch(
        () => undefined
      );
      const msg = `Struk berhasil dicetak ke ${printed.deviceName}.`;
      setStatusMessage({ type: "success", text: msg });
      toast.success(msg);
    } catch (err) {
      const msg =
        err instanceof Error
          ? err.message
          : "Gagal menjalankan cetak otomatis Bluetooth.";
      setStatusMessage({ type: "error", text: msg });
      toast.error(msg);
    } finally {
      setBusyAction(null);
    }
  }

  async function handlePrintToSpecificStation(station: PrinterStationView) {
    if (!receipt) return;
    setBusyAction(station.id);
    setStatusMessage(null);
    try {
      const effectiveRole = resolveEffectiveStationRole(station);
      const effectivePaper = stationPaperOverride ?? station.paperSize;
      const payload = buildOrderReceiptEscPosBytes(receipt, {
        paperSize: effectivePaper,
        mode: slipMode,
        stationName: station.stationName,
        stationRole: effectiveRole,
        printTemplate: station.printTemplate,
        onlyLatestKitchenBatch:
          slipMode === "customer" ? false : onlyLatestBatch,
      });

      const res = await printEscPosForStation(station.id, payload, {
        btDeviceId: station.btDeviceId,
        btDeviceName: station.btDeviceName,
      });
      void recordReceiptReprintAction({ orderId: receipt.orderId }).catch(
        () => undefined
      );
      const msg = `Slip "${SLIP_MODE_OPTIONS.find((o) => o.mode === slipMode)?.label ?? slipMode}" terkirim ke ${station.stationName} (${res.deviceName}).`;
      setStatusMessage({ type: "success", text: msg });
      toast.success(msg);
    } catch (err) {
      const msg =
        err instanceof Error
          ? err.message
          : `Gagal mencetak ke ${station.stationName}.`;
      setStatusMessage({ type: "error", text: msg });
      toast.error(msg);
    } finally {
      setBusyAction(null);
    }
  }

  async function handlePrintDefaultMode() {
    if (!receipt) return;
    setBusyAction("default-bt");
    setStatusMessage(null);
    setOutcomes([]);
    try {
      if (targetStationsForSlip.length > 0) {
        const jobs =
          slipMode === "both"
            ? buildStationPrintJobsForOrder({
                receipt,
                stations: targetStationsForSlip,
                onlyLatestKitchenBatch: onlyLatestBatch,
                paperSizeOverride: stationPaperOverride,
              })
            : targetStationsForSlip.map((station) => ({
                stationId: station.id,
                stationName: station.stationName,
                btDeviceId: station.btDeviceId,
                btDeviceName: station.btDeviceName,
                bytes: buildOrderReceiptEscPosBytes(receipt, {
                  paperSize: stationPaperOverride ?? station.paperSize,
                  mode: slipMode,
                  stationName: station.stationName,
                  stationRole: resolveEffectiveStationRole(station),
                  printTemplate: station.printTemplate,
                  onlyLatestKitchenBatch:
                    slipMode === "customer" ? false : onlyLatestBatch,
                }),
              }));

        const res = await printOrderToStations(jobs);
        setOutcomes(res.outcomes);
        const summary = summarizeMultiStationOutcomes(res.outcomes, "Cetak slip");
        if (summary.anyOk) {
          void recordReceiptReprintAction({ orderId: receipt.orderId }).catch(
            () => undefined
          );
        }
        setStatusMessage({
          type: summary.allOk ? "success" : "error",
          text: summary.text,
        });
        if (summary.allOk) {
          toast.success(summary.text);
        } else if (summary.anyOk) {
          toast.warning(summary.text);
        } else {
          toast.error(summary.text);
        }
        return;
      }

      const payload = buildOrderReceiptEscPosBytes(receipt, {
        paperSize,
        mode: slipMode,
        onlyLatestKitchenBatch:
          slipMode === "customer" ? false : onlyLatestBatch,
      });
      const res = await printEscPosOverBluetooth(payload);
      void recordReceiptReprintAction({ orderId: receipt.orderId }).catch(
        () => undefined
      );
      const msg = `Slip terpilih berhasil dicetak ke ${res.deviceName} (${paperSize}).`;
      setStatusMessage({ type: "success", text: msg });
      toast.success(msg);
    } catch (err) {
      const msg =
        err instanceof Error
          ? err.message
          : "Gagal mencetak ke printer Bluetooth.";
      setStatusMessage({ type: "error", text: msg });
      toast.error(msg);
    } finally {
      setBusyAction(null);
    }
  }

  function handleRawBtSelectedMode() {
    if (!receipt) return;
    const payload = buildOrderReceiptEscPosBytes(receipt, {
      paperSize,
      mode: slipMode,
      onlyLatestKitchenBatch:
        slipMode === "customer" ? false : onlyLatestBatch,
    });
    triggerRawBtPrint(payload);
    void recordReceiptReprintAction({ orderId: receipt.orderId }).catch(
      () => undefined
    );
    setStatusMessage({
      type: "success",
      text: `Perintah cetak (${SLIP_MODE_OPTIONS.find((o) => o.mode === slipMode)?.label ?? slipMode}) dikirim ke RawBT Android.`,
    });
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/65 p-3 backdrop-blur-xs"
      onClick={() => {
        if (!busyAction) onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="station-print-dialog-title"
        className="flex max-h-[92vh] w-full max-w-2xl flex-col overflow-hidden rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between gap-2 border-b border-slate-100 dark:border-slate-800 px-4 py-3">
          <div>
            <h3
              id="station-print-dialog-title"
              className="text-base font-extrabold text-slate-900 dark:text-slate-100"
            >
              Pilihan Cetak Struk &amp; Station (#{orderNo})
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Pilih jenis slip (Kasir, Bar, Checker, atau Kitchen) serta printer tujuan sebelum mencetak.
            </p>
          </div>
          <Button
            type="button"
            size="sm"
            variant="ghost"
            disabled={Boolean(busyAction)}
            onClick={onClose}
            className="h-9 w-9 p-0"
          >
            <X className="h-4 w-4" />
          </Button>
        </div>

        <div className="flex-1 space-y-4 overflow-y-auto p-4">
          {loading ? (
            <div className="flex items-center justify-center py-12 text-sm text-slate-500">
              <Loader2 className="mr-2 h-5 w-5 animate-spin" />
              Memuat rincian struk...
            </div>
          ) : loadError || !receipt ? (
            <div className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-900 dark:border-red-900/60 dark:bg-red-950/40 dark:text-red-200">
              {loadError ?? "Data struk tidak tersedia."}
            </div>
          ) : (
            <>
              {/* Aksi Utama: Cetak Otomatis Serentak Depan + Dapur */}
              <div className="rounded-xl border border-sky-200 dark:border-sky-900/60 bg-sky-50/70 dark:bg-sky-950/30 p-3 space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <p className="text-xs font-bold text-sky-950 dark:text-sky-200">
                      Cetak Otomatis Cepat
                    </p>
                    <p className="text-[11px] text-sky-800 dark:text-sky-300">
                      Langsung mencetak sesuai peran masing-masing station Bluetooth yang aktif.
                    </p>
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    <Button
                      type="button"
                      size="sm"
                      disabled={Boolean(busyAction)}
                      onClick={() => void handleAutoPrintAllStations(true)}
                      className="min-h-10 bg-emerald-700 text-white hover:bg-emerald-800 font-bold"
                    >
                      <Printer className="mr-1.5 h-3.5 w-3.5" />
                      {busyAction === "auto-all"
                        ? "Mencetak..."
                        : "Cetak Otomatis Depan + Dapur"}
                    </Button>
                    {activeStations.some((s) => s.stationRole !== "cashier") && (
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        disabled={Boolean(busyAction)}
                        onClick={() => void handleAutoPrintAllStations(false)}
                        className="min-h-10 font-semibold"
                      >
                        <ChefHat className="mr-1.5 h-3.5 w-3.5" />
                        Kirim ke Bar/Checker/Dapur Saja
                      </Button>
                    )}
                  </div>
                </div>

                {outcomes.length > 0 && (
                  <div className="flex flex-wrap gap-1.5 pt-1">
                    {outcomes.map((o) => (
                      <span
                        key={o.stationId}
                        className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-semibold ${
                          o.ok
                            ? "bg-emerald-100 text-emerald-800 dark:bg-emerald-950/70 dark:text-emerald-300"
                            : "bg-rose-100 text-rose-800 dark:bg-rose-950/70 dark:text-rose-300"
                        }`}
                      >
                        {o.ok && <CheckCircle2 className="h-3 w-3" />}
                        {o.stationName}: {o.ok ? o.deviceName : o.error}
                      </span>
                    ))}
                  </div>
                )}
              </div>

              {/* Pilihan 1: Apa yang dicetak */}
              <div className="space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs font-bold uppercase tracking-wider text-slate-600 dark:text-slate-300">
                    1. Pilih Jenis Struk / Daftar Menu
                  </span>
                  <div className="flex items-center gap-1">
                    {(["58mm", "80mm"] as const).map((sz) => (
                      <Button
                        key={sz}
                        type="button"
                        size="sm"
                        variant={paperSize === sz ? "default" : "outline"}
                        onClick={() => handleSelectDialogPaperSize(sz)}
                        className="h-8 px-2.5 text-xs"
                      >
                        {sz}
                      </Button>
                    ))}
                  </div>
                </div>

                <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                  {SLIP_MODE_OPTIONS.map((opt) => {
                    const selected =
                      opt.mode === "kitchen"
                        ? slipMode === "kitchen" ||
                          slipMode === "bar" ||
                          slipMode === "checker"
                        : slipMode === opt.mode;
                    return (
                      <button
                        key={opt.mode}
                        type="button"
                        onClick={() => setSlipMode(opt.mode)}
                        className={`min-h-11 rounded-xl border p-2.5 text-left transition cursor-pointer ${
                          selected
                            ? "border-2 border-[#1E88E5] bg-sky-50 dark:bg-sky-950/50 text-sky-950 dark:text-sky-100"
                            : "border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-800 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800"
                        }`}
                      >
                        <div className="flex items-center gap-1.5 text-xs font-bold">
                          {renderSlipModeIcon(opt.mode)}
                          <span>{opt.label}</span>
                        </div>
                        <p className="mt-0.5 text-[10px] leading-snug text-slate-500 dark:text-slate-400">
                          {opt.desc}
                        </p>
                      </button>
                    );
                  })}
                </div>

                {hasBatchHistory && slipMode !== "customer" && (
                  <label className="flex items-center gap-2 rounded-lg border border-emerald-200 dark:border-emerald-900 bg-emerald-50/70 dark:bg-emerald-950/30 px-3 py-2 text-xs font-semibold text-emerald-900 dark:text-emerald-200 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={onlyLatestBatch}
                      onChange={(e) => setOnlyLatestBatch(e.target.checked)}
                      className="h-4 w-4 rounded border-emerald-400"
                    />
                    <span>
                      Khusus Open Bill Tambahan (Batch #{receipt.currentKitchenBatch}): hanya cetak item tambahan terbaru ke Bar/Checker/Dapur
                    </span>
                  </label>
                )}
              </div>

              {/* Pilihan 2: Kemana Dicetak */}
              <div className="space-y-2">
                <span className="block text-xs font-bold uppercase tracking-wider text-slate-600 dark:text-slate-300">
                  2. Pilih Printer / Tujuan Cetak
                </span>

                {activeStations.length > 0 && (
                  <div className="space-y-1.5">
                    {activeStations.map((station) => {
                      const bt = stationBtStates[station.id];
                      const connected = bt?.status === "connected";
                      const effectiveRole = resolveEffectiveStationRole(station);

                      return (
                        <div
                          key={station.id}
                          className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/50 p-2.5"
                        >
                          <div className="min-w-0">
                            <div className="flex items-center gap-1.5">
                              <span className="text-xs font-bold text-slate-900 dark:text-slate-100">
                                {station.stationName}
                              </span>
                              <Badge variant="outline" className="text-[10px]">
                                {PRINTER_STATION_ROLE_SHORT_LABELS[effectiveRole]} •{" "}
                                {stationPaperOverride ?? station.paperSize}
                              </Badge>
                              {connected && (
                                <span className="inline-flex items-center gap-1 text-[10px] font-semibold text-emerald-700 dark:text-emerald-400">
                                  <BluetoothConnected className="h-3 w-3" />
                                  {bt?.deviceName ?? "Siap"}
                                </span>
                              )}
                            </div>
                          </div>

                          <div className="flex items-center gap-1.5">
                            <Button
                              type="button"
                              size="sm"
                              disabled={Boolean(busyAction)}
                              onClick={() =>
                                void handlePrintToSpecificStation(station)
                              }
                              className="min-h-9 text-xs font-semibold"
                            >
                              <Printer className="mr-1 h-3.5 w-3.5" />
                              {busyAction === station.id
                                ? "Mencetak..."
                                : `Cetak ke ${station.stationName}`}
                            </Button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}

                {activeStations.length === 0 && (
                  <div className="rounded-lg border border-amber-200 dark:border-amber-900/60 bg-amber-50/70 dark:bg-amber-950/30 px-3 py-2 text-[11px] text-amber-900 dark:text-amber-200 flex flex-wrap items-center justify-between gap-2">
                    <span>
                      Belum ada station aktif di cabang ini (cetak default hanya mengirim ke 1 printer).
                    </span>
                    <Link
                      href="/dashboard/printer"
                      className="font-bold underline hover:text-amber-950 dark:hover:text-amber-100"
                    >
                      Atur Multi-Printer &rarr;
                    </Link>
                  </div>
                )}

                <div className="flex flex-wrap gap-2 pt-1">
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    disabled={Boolean(busyAction)}
                    onClick={() => void handlePrintDefaultMode()}
                    className="min-h-10 text-xs"
                  >
                    <Bluetooth className="mr-1.5 h-3.5 w-3.5 text-[#1E88E5]" />
                    {busyAction === "default-bt"
                      ? "Mencetak..."
                      : targetStationsForSlip.length > 0
                        ? `Cetak Bluetooth (${targetStationsForSlip.map((s) => s.stationName).join(" + ")})`
                        : "Cetak Bluetooth (Printer Default)"}
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={handleRawBtSelectedMode}
                    className="min-h-10 text-xs"
                  >
                    <Smartphone className="mr-1.5 h-3.5 w-3.5" />
                    Cetak via RawBT (Android)
                  </Button>
                  <Link href={`/struk/${receipt.orderId}?mode=${slipMode}&size=${paperSize}`}>
                    <Button type="button" size="sm" variant="outline" className="min-h-10 text-xs">
                      <ExternalLink className="mr-1.5 h-3.5 w-3.5" />
                      Buka Preview / Cetak Browser
                    </Button>
                  </Link>
                </div>
              </div>

              {statusMessage && (
                <div
                  className={`rounded-xl border p-3 text-xs font-semibold ${
                    statusMessage.type === "success"
                      ? "border-emerald-200 bg-emerald-50 text-emerald-900 dark:border-emerald-900 dark:bg-emerald-950/40 dark:text-emerald-200"
                      : "border-rose-200 bg-rose-50 text-rose-900 dark:border-rose-900 dark:bg-rose-950/40 dark:text-rose-200"
                  }`}
                >
                  {statusMessage.text}
                </div>
              )}

              {/* Preview Teks Thermal Cepat */}
              <div className="space-y-1">
                <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                  Pratinjau Isi Cetakan ({paperSize} •{" "}
                  {paperSize === "80mm" ? "48 kolom" : "32 kolom"})
                </p>
                <div className="max-h-60 overflow-y-auto rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 p-3 text-slate-900 dark:text-slate-100">
                  <div
                    className={`mx-auto space-y-0.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-3 font-mono ${
                      paperSize === "80mm" ? "max-w-[390px]" : "max-w-[270px]"
                    }`}
                  >
                    {previewLines.map((entry, idx) => {
                      if (entry.kind === "blank") {
                        return <div key={idx} className="h-2" />;
                      }
                      if (entry.kind === "kitchen_banner") {
                        return (
                          <div
                            key={idx}
                            className="py-0.5 text-center font-sans text-base font-extrabold uppercase tracking-wide text-slate-950 dark:text-white"
                          >
                            {entry.text}
                          </div>
                        );
                      }
                      if (entry.kind === "kitchen_item") {
                        return (
                          <div
                            key={idx}
                            className={`pt-0.5 font-sans font-extrabold leading-snug text-slate-950 dark:text-white whitespace-pre-wrap break-words ${
                              paperSize === "80mm" ? "text-base" : "text-[15px]"
                            }`}
                          >
                            {entry.text}
                          </div>
                        );
                      }
                      if (entry.kind === "kitchen_note") {
                        return (
                          <div
                            key={idx}
                            className="my-0.5 border-l-2 border-slate-800 dark:border-slate-400 pl-2 font-sans text-xs font-semibold leading-snug text-slate-700 dark:text-slate-300 whitespace-pre-wrap break-words"
                          >
                            {entry.text.trim()}
                          </div>
                        );
                      }
                      if (entry.kind === "outlet_header") {
                        return (
                          <div
                            key={idx}
                            className="text-center font-sans text-sm font-extrabold uppercase tracking-wide text-slate-950 dark:text-white"
                          >
                            {entry.text}
                          </div>
                        );
                      }
                      if (entry.kind === "center_bold") {
                        return (
                          <div
                            key={idx}
                            className="text-center text-xs font-bold leading-snug whitespace-pre-wrap"
                          >
                            {entry.text}
                          </div>
                        );
                      }
                      if (entry.kind === "divider") {
                        return (
                          <div
                            key={idx}
                            className="overflow-hidden text-xs leading-none text-slate-400 dark:text-slate-600 whitespace-pre select-none"
                          >
                            {entry.text}
                          </div>
                        );
                      }
                      return (
                        <div
                          key={idx}
                          className={`overflow-x-auto text-xs leading-relaxed whitespace-pre ${
                            entry.kind === "bold" ? "font-bold" : "font-normal"
                          }`}
                        >
                          {entry.text}
                        </div>
                      );
                    })}
                  </div>
                </div>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
