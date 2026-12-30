"use client";

import Link from "next/link";
import { useEffect, useMemo, useRef, useState } from "react";
import {
  AlertCircle,
  ArrowLeft,
  Bluetooth,
  BluetoothConnected,
  BluetoothOff,
  CheckCircle2,
  ChefHat,
  ChevronDown,
  ChevronUp,
  Printer,
  Receipt,
  Settings,
  Smartphone,
} from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import {
  connectBluetoothPrinter,
  connectBluetoothPrinterForStation,
  disconnectBluetoothPrinter,
  disconnectBluetoothPrinterForStation,
  getAllStationPrinterStates,
  getBluetoothPrintCapabilities,
  getBluetoothPrinterState,
  printEscPosForStation,
  printEscPosOverBluetooth,
  printOrderToStations,
  subscribeAllStationPrinterStates,
  subscribeBluetoothPrinterState,
  triggerRawBtPrint,
  tryReconnectSavedBluetoothPrinter,
  tryReconnectStationPrinters,
  type BluetoothPrintCapabilities,
  type BluetoothPrinterState,
  type StationPrintOutcome,
} from "@/lib/bluetooth-printer";
import { formatDateTimeWIB } from "@/lib/datetime";
import {
  buildBluetoothTestPrintEscPosBytes,
  buildOrderReceiptEscPosBytes,
  type ReceiptPaperSize,
  type ReceiptPrintMode,
} from "@/lib/escpos";
import { formatRupiah } from "@/lib/money";
import {
  buildStationPrintJobsForOrder,
  LEGACY_RECEIPT_PAPER_SIZE_STORAGE_KEY,
  loadCashierPrintPreferences,
  resolveAutoPrintPaperSizeOverride,
  resolveEffectiveStationRole,
  resolvePreferredPaperSizeForStations,
  syncLocalReceiptPaperPreference,
} from "@/lib/print-preferences";
import {
  PRINTER_STATION_ROLE_SHORT_LABELS,
  PRINTER_TEMPLATE_LABELS,
  type PrinterStationView,
} from "@/lib/printers";
import {
  recordReceiptReprintAction,
  type OrderReceiptDetail,
} from "@/server/cashier";
import { recordKitchenTicketPrintAction } from "@/server/kitchen-waiter";
import { bindPrinterBluetoothDeviceAction } from "@/server/printers";

const PAPER_SIZE_STORAGE_KEY = LEGACY_RECEIPT_PAPER_SIZE_STORAGE_KEY;
const PRINT_MODE_STORAGE_KEY = "1621_receipt_print_mode";

export function ReceiptPrintView({
  receipt,
  printerStations = [],
  kitchenOnly = false,
  backHref = "/kasir",
  backLabel = "Kembali ke Kasir",
}: {
  receipt: OrderReceiptDetail;
  printerStations?: PrinterStationView[];
  kitchenOnly?: boolean;
  backHref?: string;
  backLabel?: string;
}) {
  const applicableStations = useMemo(
    () =>
      kitchenOnly
        ? printerStations.filter((s) => s.stationRole !== "cashier")
        : printerStations,
    [kitchenOnly, printerStations]
  );
  const hasMultiStations = applicableStations.length > 0;

  const [paperSize, setPaperSize] = useState<ReceiptPaperSize>("58mm");
  const [printMode, setPrintMode] = useState<ReceiptPrintMode>(
    kitchenOnly ? "kitchen" : "both"
  );
  const [printCount, setPrintCount] = useState(0);
  const [auditNotice, setAuditNotice] = useState<string | null>(null);
  const [printerState, setPrinterState] = useState<BluetoothPrinterState>({
    status: "disconnected",
    deviceId: null,
    deviceName: null,
  });
  const [stationBtStates, setStationBtStates] = useState<
    Record<string, BluetoothPrinterState>
  >(() => getAllStationPrinterStates());
  const [stationOutcomes, setStationOutcomes] = useState<
    StationPrintOutcome[]
  >([]);
  const [busyStationId, setBusyStationId] = useState<string | null>(null);
  const [isMultiPrinting, setIsMultiPrinting] = useState(false);
  const [capabilities, setCapabilities] =
    useState<BluetoothPrintCapabilities | null>(null);
  const [printerError, setPrinterError] = useState<string | null>(null);
  const [printerSuccess, setPrinterSuccess] = useState<string | null>(null);
  const [showBluetoothPanel, setShowBluetoothPanel] = useState(false);
  const autoprintHandledRef = useRef(false);
  const paperOverrideRef = useRef<ReceiptPaperSize | undefined>(undefined);

  function buildPayloadForStation(
    station: PrinterStationView,
    overridePaperSize: ReceiptPaperSize | undefined = paperOverrideRef.current
  ): Uint8Array {
    const [job] = buildStationPrintJobsForOrder({
      receipt,
      stations: [station],
      onlyLatestKitchenBatch: kitchenOnly || Boolean(receipt.isOpenBill),
      paperSizeOverride: overridePaperSize,
    });
    return (
      job?.bytes ??
      buildOrderReceiptEscPosBytes(receipt, {
        paperSize: overridePaperSize ?? station.paperSize,
        mode: station.stationRole === "cashier" ? "customer" : "kitchen",
        stationName: station.stationName,
        stationRole: resolveEffectiveStationRole(station),
        printTemplate: station.printTemplate,
      })
    );
  }

  async function recordPrintAudit(): Promise<void> {
    try {
      const res = kitchenOnly
        ? await recordKitchenTicketPrintAction({
            orderId: receipt.orderId,
          })
        : await recordReceiptReprintAction({
            orderId: receipt.orderId,
          });
      if (res.ok) {
        setPrintCount((c) => c + 1);
        setAuditNotice(res.message);
      }
    } catch {
      // Tetap lanjutkan proses cetak meski audit UI gagal ter-update
    }
  }

  function updatePaperSize(next: ReceiptPaperSize) {
    setPaperSize(next);
    paperOverrideRef.current = next;
    syncLocalReceiptPaperPreference(next);
  }

  function updatePrintMode(next: ReceiptPrintMode) {
    setPrintMode(next);
    try {
      window.localStorage.setItem(PRINT_MODE_STORAGE_KEY, next);
    } catch {
      // Abaikan error storage
    }
  }

  useEffect(() => {
    setCapabilities(getBluetoothPrintCapabilities());
    const unsubscribeDefault = subscribeBluetoothPrinterState(setPrinterState);
    const unsubscribeStations =
      subscribeAllStationPrinterStates(setStationBtStates);

    const prefs = loadCashierPrintPreferences();
    let savedPaper: string | null = null;
    let resolvedMode: ReceiptPrintMode = kitchenOnly ? "kitchen" : "both";

    try {
      savedPaper = window.localStorage.getItem(PAPER_SIZE_STORAGE_KEY);
      if (!kitchenOnly) {
        const savedMode = window.localStorage.getItem(PRINT_MODE_STORAGE_KEY);
        if (
          savedMode === "both" ||
          savedMode === "customer" ||
          savedMode === "kitchen"
        ) {
          resolvedMode = savedMode;
          setPrintMode(savedMode);
        } else if (savedMode === "bar" || savedMode === "checker") {
          resolvedMode = "kitchen";
          setPrintMode("kitchen");
        }
      }
    } catch {
      // Gunakan default
    }

    const params = new URLSearchParams(window.location.search);
    const modeParam = params.get("mode");
    if (
      !kitchenOnly &&
      (modeParam === "both" ||
        modeParam === "kitchen" ||
        modeParam === "bar" ||
        modeParam === "checker" ||
        modeParam === "customer")
    ) {
      resolvedMode = modeParam;
      setPrintMode(modeParam);
    }

    const sizeParam = params.get("size");
    const resolvedPaper = resolvePreferredPaperSizeForStations({
      stations: applicableStations,
      prefs,
      urlSizeParam: sizeParam,
      legacyReceiptSize: savedPaper,
    });
    const explicitOverride: ReceiptPaperSize | undefined =
      sizeParam === "58mm" || sizeParam === "80mm"
        ? sizeParam
        : resolveAutoPrintPaperSizeOverride(prefs) ??
          (savedPaper === "58mm" || savedPaper === "80mm"
            ? savedPaper
            : undefined);
    paperOverrideRef.current = explicitOverride;
    setPaperSize(resolvedPaper);

    let cancelled = false;
    const isAutoprint = params.get("autoprint") === "1";

    void (async () => {
      if (applicableStations.length > 0) {
        await tryReconnectStationPrinters(
          applicableStations.map((s) => ({
            stationId: s.id,
            btDeviceId: s.btDeviceId,
            btDeviceName: s.btDeviceName,
          }))
        );

        if (cancelled || !isAutoprint || autoprintHandledRef.current) return;
        autoprintHandledRef.current = true;

        const jobs = applicableStations.map((station) => ({
          stationId: station.id,
          stationName: station.stationName,
          btDeviceId: station.btDeviceId,
          btDeviceName: station.btDeviceName,
          bytes: buildPayloadForStation(station, explicitOverride),
        }));

        const latestStates = getAllStationPrinterStates();
        const readyJobs = jobs.filter(
          (j) => latestStates[j.stationId]?.status === "connected"
        );

        if (readyJobs.length > 0) {
          const result = await printOrderToStations(readyJobs);
          if (!cancelled) {
            setStationOutcomes(result.outcomes);
            if (result.successCount > 0) {
              const printedNames = result.outcomes
                .filter((o) => o.ok)
                .map((o) => `${o.stationName} (${o.deviceName})`)
                .join(" + ");
              setPrinterSuccess(
                `Struk #${receipt.orderNo} otomatis dicetak ke: ${printedNames}.`
              );
              toast.success(`Otomatis tercetak ke ${result.successCount} printer.`);
              await recordPrintAudit();
            }
          }
          if (readyJobs.length === jobs.length && result.failureCount === 0) {
            return;
          }
          if (!cancelled && readyJobs.length < jobs.length) {
            setShowBluetoothPanel(true);
            setPrinterError(
              "Sebagian printer belum tersambung otomatis di browser ini. Silakan klik Hubungkan BT pada panel printer di bawah."
            );
          }
          return;
        }
      } else {
        await tryReconnectSavedBluetoothPrinter();
        if (cancelled || !isAutoprint || autoprintHandledRef.current) return;
        autoprintHandledRef.current = true;

        const currentBt = getBluetoothPrinterState();
        if (currentBt.status === "connected") {
          try {
            const payload = buildOrderReceiptEscPosBytes(receipt, {
              paperSize: resolvedPaper,
              mode: resolvedMode,
            });
            const result = await printEscPosOverBluetooth(payload);
            if (!cancelled) {
              setPrinterSuccess(
                `Struk #${receipt.orderNo} otomatis dicetak ke Bluetooth (${result.deviceName}).`
              );
              toast.success(
                `Struk dikirim ke printer Bluetooth (${result.deviceName}).`
              );
              await recordPrintAudit();
            }
            return;
          } catch {
            // Jatuhkan ke window.print() bila auto Bluetooth gagal
          }
        }
      }

      setTimeout(() => {
        if (!cancelled) {
          window.print();
        }
      }, 300);
    })();

    return () => {
      cancelled = true;
      unsubscribeDefault();
      unsubscribeStations();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [receipt.orderId]);

  async function handleConnectBluetooth() {
    setPrinterError(null);
    setPrinterSuccess(null);
    try {
      const state = await connectBluetoothPrinter();
      const label = state.deviceName ?? "Printer Thermal Bluetooth";
      setPrinterSuccess(`Berhasil terhubung ke ${label}.`);
      toast.success(`Terhubung ke printer ${label}`);
    } catch (err) {
      const msg =
        err instanceof Error
          ? err.message
          : "Gagal menghubungkan printer Bluetooth.";
      setPrinterError(msg);
      toast.error(msg);
    }
  }

  function handleDisconnectBluetooth() {
    disconnectBluetoothPrinter();
    setPrinterError(null);
    setPrinterSuccess("Koneksi printer Bluetooth diputuskan.");
  }

  async function handlePrintBluetooth() {
    setPrinterError(null);
    setPrinterSuccess(null);
    setStationOutcomes([]);

    if (hasMultiStations) {
      setIsMultiPrinting(true);
      try {
        const result = await printOrderToStations(
          applicableStations.map((station) => ({
            stationId: station.id,
            stationName: station.stationName,
            btDeviceId: station.btDeviceId,
            btDeviceName: station.btDeviceName,
            bytes: buildPayloadForStation(station),
          }))
        );
        setStationOutcomes(result.outcomes);

        const successes = result.outcomes.filter((o) => o.ok);
        const failures = result.outcomes.filter((o) => !o.ok);

        if (successes.length > 0) {
          await recordPrintAudit();
          const labelList = successes
            .map((o) => `${o.stationName} (${o.deviceName})`)
            .join(", ");
          setPrinterSuccess(
            `Berhasil cetak ke ${successes.length}/${applicableStations.length} printer: ${labelList}.`
          );
          toast.success(
            `Tercetak ke ${successes.length} printer (${successes.map((s) => s.stationName).join(" + ")}).`
          );
        }

        if (failures.length > 0) {
          setShowBluetoothPanel(true);
          const failMsg = failures
            .map((f) => `${f.stationName}: ${f.error ?? "belum terhubung"}`)
            .join(" | ");
          setPrinterError(failMsg);
          toast.error(
            failures.length === applicableStations.length
              ? "Printer belum terhubung di perangkat ini. Hubungkan di panel Pengaturan Printer di bawah."
              : `Sebagian printer gagal: ${failures.map((f) => f.stationName).join(", ")}.`
          );
        }
      } finally {
        setIsMultiPrinting(false);
      }
      return;
    }

    try {
      const payload = buildOrderReceiptEscPosBytes(receipt, {
        paperSize,
        mode: printMode,
      });
      const result = await printEscPosOverBluetooth(payload);
      await recordPrintAudit();
      const msg = `Struk #${receipt.orderNo} berhasil dicetak ke ${result.deviceName} (${paperSize}).`;
      setPrinterSuccess(msg);
      toast.success(msg);
    } catch (err) {
      const msg =
        err instanceof Error
          ? err.message
          : "Gagal mencetak ke printer Bluetooth.";
      setPrinterError(msg);
      toast.error(msg);
    }
  }

  async function handleConnectSingleStation(station: PrinterStationView) {
    setPrinterError(null);
    setPrinterSuccess(null);
    setBusyStationId(station.id);
    try {
      const btState = await connectBluetoothPrinterForStation(station.id);
      const bindRes = await bindPrinterBluetoothDeviceAction({
        stationId: station.id,
        btDeviceId: btState.deviceId,
        btDeviceName: btState.deviceName,
      });
      const devLabel = btState.deviceName ?? "Printer Thermal";
      if (bindRes.ok) {
        setPrinterSuccess(
          `Station "${station.stationName}" terhubung & tersimpan ke ${devLabel}.`
        );
        toast.success(`${station.stationName} -> ${devLabel}`);
      } else {
        setPrinterSuccess(`Station "${station.stationName}" terhubung ke ${devLabel}.`);
        toast.success(`Terhubung ke ${devLabel}`);
      }
    } catch (err) {
      const msg =
        err instanceof Error
          ? err.message
          : `Gagal menghubungkan printer ${station.stationName}.`;
      setPrinterError(msg);
      toast.error(msg);
    } finally {
      setBusyStationId(null);
    }
  }

  async function handlePrintSingleStation(station: PrinterStationView) {
    setPrinterError(null);
    setPrinterSuccess(null);
    setBusyStationId(station.id);
    try {
      const payload = buildPayloadForStation(station);
      const res = await printEscPosForStation(station.id, payload, {
        btDeviceId: station.btDeviceId,
        btDeviceName: station.btDeviceName,
      });
      await recordPrintAudit();
      const msg = `Cetak ke ${station.stationName} (${res.deviceName}) berhasil!`;
      setPrinterSuccess(msg);
      toast.success(msg);
    } catch (err) {
      const msg =
        err instanceof Error
          ? err.message
          : `Gagal mencetak ke ${station.stationName}.`;
      setPrinterError(msg);
      toast.error(msg);
    } finally {
      setBusyStationId(null);
    }
  }

  async function handleTestPrintBluetooth() {
    setPrinterError(null);
    setPrinterSuccess(null);
    try {
      const payload = buildBluetoothTestPrintEscPosBytes(
        paperSize,
        printerState.deviceName ?? undefined
      );
      const result = await printEscPosOverBluetooth(payload);
      const msg = `Tes cetak (${paperSize}) berhasil dikirim ke ${result.deviceName}.`;
      setPrinterSuccess(msg);
      toast.success(msg);
    } catch (err) {
      const msg =
        err instanceof Error
          ? err.message
          : "Gagal mengirim tes cetak ke printer Bluetooth.";
      setPrinterError(msg);
      toast.error(msg);
    }
  }

  async function handleRawBtPrint() {
    setPrinterError(null);
    setPrinterSuccess(null);
    const payload = buildOrderReceiptEscPosBytes(receipt, {
      paperSize,
      mode: printMode,
    });
    triggerRawBtPrint(payload);
    await recordPrintAudit();
    setPrinterSuccess(
      `Perintah cetak ESC/POS (${paperSize}) dikirim ke aplikasi RawBT Android.`
    );
  }

  async function handleBrowserPrint() {
    await recordPrintAudit();
    window.print();
  }

  const totalQty = receipt.items.reduce((acc, item) => acc + item.qty, 0);
  const isBtBusy =
    printerState.status === "connecting" ||
    printerState.status === "printing" ||
    isMultiPrinting ||
    busyStationId !== null;
  const isBtConnected = printerState.status === "connected";
  const connectedStationCount = applicableStations.filter(
    (s) => stationBtStates[s.id]?.status === "connected"
  ).length;
  const multiPrintButtonLabel =
    isMultiPrinting
      ? `Mencetak (${applicableStations.length} Printer)...`
      : hasMultiStations
        ? applicableStations.length > 1
          ? `Cetak ${applicableStations.map((s) => s.stationName).join(" + ")}`
          : `Cetak ${applicableStations[0]?.stationName ?? "Bluetooth"}`
        : printerState.status === "printing"
          ? "Mencetak..."
          : isBtConnected
            ? printCount > 0
              ? "Cetak Ulang Bluetooth"
              : "Cetak Bluetooth"
            : "Hubungkan & Cetak Bluetooth";

  return (
    <div className="mx-auto max-w-2xl space-y-4 px-4 py-6 print:mx-0 print:w-full print:max-w-none print:p-0">
      <style>{`
        @page {
          size: ${paperSize} auto;
          margin: 0;
        }
        @media print {
          html,
          body {
            width: ${paperSize} !important;
            min-width: 0 !important;
            max-width: ${paperSize} !important;
            margin: 0 !important;
            padding: 0 !important;
            overflow: visible !important;
            background: #ffffff !important;
          }
          #receipt-printable-area {
            width: 100% !important;
            max-width: ${paperSize} !important;
            margin: 0 !important;
            padding: ${paperSize === "80mm" ? "2mm 2.5mm" : "1.5mm"} !important;
            box-sizing: border-box !important;
            font-size: ${paperSize === "80mm" ? "13px" : "11px"} !important;
            line-height: 1.38 !important;
          }
        }
      `}</style>

      {/* Toolbar (Disembunyikan saat print browser) */}
      <div className="space-y-3 rounded-xl border border-zinc-200 bg-white p-4 shadow-sm dark:border-slate-800 dark:bg-slate-900 print:hidden">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <Link href={backHref}>
            <Button
              type="button"
              variant="outline"
              className="min-h-[44px]"
            >
              <ArrowLeft className="mr-1.5 h-4 w-4" />
              {backLabel}
            </Button>
          </Link>

          <div className="flex flex-wrap items-center gap-1.5">
            <Button
              type="button"
              variant={paperSize === "58mm" ? "default" : "outline"}
              className="min-h-[44px]"
              onClick={() => updatePaperSize("58mm")}
            >
              58mm
            </Button>
            <Button
              type="button"
              variant={paperSize === "80mm" ? "default" : "outline"}
              className="min-h-[44px]"
              onClick={() => updatePaperSize("80mm")}
            >
              80mm
            </Button>
            <Button
              type="button"
              className="min-h-[44px] bg-blue-600 text-white hover:bg-blue-700"
              disabled={isBtBusy}
              onClick={handlePrintBluetooth}
            >
              <Bluetooth className="mr-1.5 h-4 w-4" />
              {multiPrintButtonLabel}
            </Button>
            <Button
              type="button"
              variant="outline"
              className="min-h-[44px]"
              onClick={handleBrowserPrint}
            >
              <Printer className="mr-1.5 h-4 w-4" />
              Cetak Browser / PDF
            </Button>
          </div>
        </div>

        {/* Panel Koneksi Printer Thermal Bluetooth (Multi-Printer Station / Single Fallback) */}
        <div className="rounded-lg border border-slate-200 bg-slate-50 dark:border-slate-800 dark:bg-slate-950/60">
          <button
            type="button"
            aria-expanded={showBluetoothPanel}
            onClick={() => setShowBluetoothPanel((prev) => !prev)}
            className="flex min-h-[44px] w-full items-center justify-between gap-2 rounded-lg px-3 py-2 text-left text-xs font-semibold text-slate-700 transition hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-900 cursor-pointer"
          >
            <div className="flex flex-wrap items-center gap-2">
              <Bluetooth className="h-3.5 w-3.5 shrink-0 text-slate-500" />
              <span>
                {hasMultiStations
                  ? "Status Multi-Printer Bluetooth (Kasir + Dapur)"
                  : "Pengaturan Printer Bluetooth & RawBT"}
              </span>
              {hasMultiStations ? (
                <span
                  className={`inline-flex items-center rounded-full px-2 py-0.5 text-[11px] font-medium ${
                    connectedStationCount === applicableStations.length
                      ? "bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300"
                      : connectedStationCount > 0
                        ? "bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300"
                        : "bg-slate-200 text-slate-600 dark:bg-slate-800 dark:text-slate-400"
                  }`}
                >
                  {connectedStationCount}/{applicableStations.length} printer siap
                </span>
              ) : (
                <span
                  className={`inline-flex items-center rounded-full px-2 py-0.5 text-[11px] font-medium ${
                    isBtConnected
                      ? "bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300"
                      : "bg-slate-200 text-slate-600 dark:bg-slate-800 dark:text-slate-400"
                  }`}
                >
                  {isBtConnected
                    ? printerState.deviceName ?? "Terhubung"
                    : "Belum terhubung"}
                </span>
              )}
            </div>
            <span className="inline-flex shrink-0 items-center gap-1 text-[11px] font-semibold text-slate-500 dark:text-slate-400">
              <span>{showBluetoothPanel ? "Sembunyikan" : "Extend"}</span>
              {showBluetoothPanel ? (
                <ChevronUp className="h-4 w-4" />
              ) : (
                <ChevronDown className="h-4 w-4" />
              )}
            </span>
          </button>

          {showBluetoothPanel && (
            <div className="space-y-3 border-t border-slate-200 p-3 dark:border-slate-800">
              {hasMultiStations ? (
                <div className="space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <p className="text-[11px] font-medium text-slate-600 dark:text-slate-400">
                      Setiap station mencetak format sesuai perannya dalam 1x klik tombol cetak di atas.
                    </p>
                    <Link
                      href="/dashboard/printer"
                      className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#1E88E5] hover:underline"
                    >
                      <Settings className="h-3.5 w-3.5" />
                      <span>Atur Printer Station</span>
                    </Link>
                  </div>

                  <div className="space-y-2">
                    {applicableStations.map((station) => {
                      const stState = stationBtStates[station.id];
                      const stConnected = stState?.status === "connected";
                      const stBusy = busyStationId === station.id;
                      const lastOutcome = stationOutcomes.find(
                        (o) => o.stationId === station.id
                      );

                      return (
                        <div
                          key={station.id}
                          className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-2.5"
                        >
                          <div className="space-y-0.5">
                            <div className="flex flex-wrap items-center gap-1.5 text-xs font-bold text-slate-800 dark:text-slate-100">
                              <span>{station.stationName}</span>
                              <span className="rounded bg-slate-100 dark:bg-slate-800 px-1.5 py-0.5 text-[10px] font-semibold text-slate-600 dark:text-slate-300">
                                {PRINTER_STATION_ROLE_SHORT_LABELS[station.stationRole]} •{" "}
                                {PRINTER_TEMPLATE_LABELS[station.printTemplate]} ({station.paperSize})
                              </span>
                              {stConnected ? (
                                <span className="inline-flex items-center gap-1 rounded-full bg-emerald-100 dark:bg-emerald-950/60 px-2 py-0.5 text-[10px] font-semibold text-emerald-800 dark:text-emerald-300">
                                  <BluetoothConnected className="h-3 w-3" />
                                  {stState?.deviceName ?? station.btDeviceName ?? "Terhubung"}
                                </span>
                              ) : (
                                <span className="inline-flex items-center gap-1 rounded-full bg-slate-100 dark:bg-slate-800 px-2 py-0.5 text-[10px] font-medium text-slate-600 dark:text-slate-400">
                                  <BluetoothOff className="h-3 w-3" />
                                  {station.btDeviceName
                                    ? `Tersimpan: ${station.btDeviceName}`
                                    : "Belum di-pair"}
                                </span>
                              )}
                            </div>

                            {lastOutcome && (
                              <div
                                className={`flex items-center gap-1 text-[11px] ${
                                  lastOutcome.ok
                                    ? "text-emerald-700 dark:text-emerald-400"
                                    : "text-rose-600 dark:text-rose-400"
                                }`}
                              >
                                {lastOutcome.ok ? (
                                  <>
                                    <CheckCircle2 className="h-3 w-3" />
                                    <span>Tercetak ke {lastOutcome.deviceName}</span>
                                  </>
                                ) : (
                                  <span>{lastOutcome.error}</span>
                                )}
                              </div>
                            )}
                          </div>

                          <div className="flex flex-wrap items-center gap-1.5">
                            <Button
                              type="button"
                              variant="outline"
                              size="sm"
                              disabled={isBtBusy || stBusy}
                              onClick={() =>
                                void handleConnectSingleStation(station)
                              }
                              className="min-h-9 text-xs"
                            >
                              <Bluetooth className="mr-1 h-3.5 w-3.5 text-[#1E88E5]" />
                              {stConnected || station.btDeviceName
                                ? "Ganti BT"
                                : "Hubungkan BT"}
                            </Button>

                            <Button
                              type="button"
                              variant="outline"
                              size="sm"
                              disabled={isBtBusy || stBusy}
                              onClick={() =>
                                void handlePrintSingleStation(station)
                              }
                              className="min-h-9 text-xs"
                            >
                              <Printer className="mr-1 h-3.5 w-3.5" />
                              Cetak Saja
                            </Button>

                            {stConnected && (
                              <Button
                                type="button"
                                variant="ghost"
                                size="sm"
                                disabled={isBtBusy}
                                onClick={() =>
                                  disconnectBluetoothPrinterForStation(station.id)
                                }
                                className="min-h-9 text-xs text-rose-600"
                              >
                                Putus
                              </Button>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              ) : (
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2 text-xs font-medium">
                    {isBtConnected ? (
                      <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-100 px-2.5 py-1 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300">
                        <BluetoothConnected className="h-3.5 w-3.5" />
                        Terhubung: {printerState.deviceName ?? "Printer Thermal"}
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1.5 rounded-full bg-slate-200 px-2.5 py-1 text-slate-700 dark:bg-slate-800 dark:text-slate-300">
                        <BluetoothOff className="h-3.5 w-3.5" />
                        {printerState.status === "connecting"
                          ? "Menghubungkan Bluetooth..."
                          : "Printer Bluetooth belum terhubung"}
                      </span>
                    )}
                    <span className="text-slate-500 dark:text-slate-400">
                      ESC/POS ({paperSize === "58mm" ? "32 kolom" : "48 kolom"})
                    </span>
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5">
                    <Link href="/dashboard/printer">
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        className="min-h-[44px]"
                      >
                        <Settings className="mr-1.5 h-3.5 w-3.5" />
                        Atur Multi-Printer
                      </Button>
                    </Link>

                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      className="min-h-[44px]"
                      disabled={isBtBusy}
                      onClick={handleConnectBluetooth}
                    >
                      <Bluetooth className="mr-1.5 h-3.5 w-3.5" />
                      {isBtConnected ? "Ganti Printer" : "Pilih Printer Bluetooth"}
                    </Button>

                    {isBtConnected && (
                      <>
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          className="min-h-[44px]"
                          disabled={isBtBusy}
                          onClick={handleTestPrintBluetooth}
                        >
                          Test Print
                        </Button>
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          className="min-h-[44px] text-rose-600 hover:text-rose-700"
                          disabled={isBtBusy}
                          onClick={handleDisconnectBluetooth}
                        >
                          Putuskan
                        </Button>
                      </>
                    )}
                  </div>
                </div>
              )}

              <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-200 dark:border-slate-800 pt-2">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="min-h-[44px]"
                  onClick={handleRawBtPrint}
                  title="Untuk printer thermal Bluetooth Classic (SPP) di perangkat Android via aplikasi RawBT"
                >
                  <Smartphone className="mr-1.5 h-3.5 w-3.5" />
                  Cetak via RawBT (Android)
                </Button>
              </div>

              {capabilities && !capabilities.isSecureContext && (
                <p className="text-xs text-amber-700 dark:text-amber-300">
                  Web Bluetooth membutuhkan koneksi HTTPS atau localhost. Di perangkat
                  Android, Anda tetap bisa memakai tombol <strong>Cetak via RawBT</strong> atau{" "}
                  <strong>Cetak Browser / PDF</strong>.
                </p>
              )}

              {capabilities?.isIos && !capabilities.webBluetoothSupported && (
                <p className="text-xs text-slate-600 dark:text-slate-400">
                  Catatan iPhone/iPad: Safari iOS belum mendukung Web Bluetooth secara
                  langsung. Gunakan <strong>Cetak Browser / PDF</strong> (AirPrint/printer
                  Wi-Fi) atau buka halaman kasir melalui aplikasi browser{" "}
                  <strong>Bluefy</strong> untuk cetak Bluetooth BLE langsung.
                </p>
              )}

              {capabilities && !capabilities.isIos && (
                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                  Mendukung pairing langsung printer thermal BLE (58mm/80mm) lewat
                  Chrome/Edge, serta fallback <strong>RawBT</strong> untuk printer
                  Android Bluetooth Classic (SPP).
                </p>
              )}
            </div>
          )}
        </div>

        {/* Pilihan Mode Slip Cetak: Struk Harga + Struk Antrean Kitchen */}
        {!kitchenOnly && (
          <div className="flex flex-wrap items-center gap-1.5 border-t border-slate-100 pt-2.5 dark:border-slate-800">
            <span className="mr-1 text-xs font-semibold text-slate-500 dark:text-slate-400">
              Bagian Cetak:
            </span>
            <Button
              type="button"
              size="sm"
              variant={printMode === "both" ? "default" : "outline"}
              className="min-h-[44px]"
              onClick={() => updatePrintMode("both")}
            >
              <Printer className="mr-1.5 h-3.5 w-3.5" />
              Struk Harga + Antrean Kitchen
            </Button>
            <Button
              type="button"
              size="sm"
              variant={printMode === "customer" ? "default" : "outline"}
              className="min-h-[44px]"
              onClick={() => updatePrintMode("customer")}
            >
              <Receipt className="mr-1.5 h-3.5 w-3.5" />
              Struk Harga Saja
            </Button>
            <Button
              type="button"
              size="sm"
              variant={
                printMode === "kitchen" ||
                printMode === "bar" ||
                printMode === "checker"
                  ? "default"
                  : "outline"
              }
              className="min-h-[44px]"
              onClick={() => updatePrintMode("kitchen")}
            >
              <ChefHat className="mr-1.5 h-3.5 w-3.5" />
              Tiket Kitchen / Bar / Checker
            </Button>
          </div>
        )}
      </div>

      {printerError && (
        <div className="flex items-start gap-2 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2.5 text-xs text-rose-900 dark:border-rose-900/60 dark:bg-rose-950/40 dark:text-rose-200 print:hidden">
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
          <span>{printerError}</span>
        </div>
      )}

      {printerSuccess && (
        <div className="rounded-lg border border-blue-200 bg-blue-50 px-3 py-2 text-xs text-blue-900 dark:border-blue-900/60 dark:bg-blue-950/40 dark:text-blue-200 print:hidden">
          {printerSuccess}
        </div>
      )}

      {auditNotice && (
        <div className="rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs text-emerald-900 dark:border-emerald-900/60 dark:bg-emerald-950/40 dark:text-emerald-200 print:hidden">
          {auditNotice}
        </div>
      )}

      {/* Kertas Struk Thermal 58mm / 80mm */}
      <div
        id="receipt-printable-area"
        className={`mx-auto rounded-xl border border-zinc-300 bg-white p-4 font-mono text-xs text-zinc-950 shadow-sm print:rounded-none print:border-none print:shadow-none ${
          paperSize === "58mm" ? "w-[228px]" : "w-full max-w-[380px] text-[13px]"
        }`}
      >
        {/* ================================================================ */}
        {/* BAGIAN 1: STRUK RINCIAN HARGA PELANGGAN / KASIR                  */}
        {/* ================================================================ */}
        {(printMode === "both" || printMode === "customer") && (
          <div>
            {/* Header Outlet */}
            <div className="border-b border-dashed border-zinc-400 pb-2.5 text-center">
              <div className="mx-auto mb-1.5 flex h-14 w-28 items-center justify-center">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src="/logo-1621group-stacked.png"
                  alt="Logo 1621 Group"
                  className="h-full w-full object-contain"
                />
              </div>
              <h1 className="text-sm font-bold uppercase tracking-wide">
                {receipt.outletName}
              </h1>
              {receipt.outletAddress && (
                <p className="mt-0.5 text-[11px] leading-snug text-zinc-700">
                  {receipt.outletAddress}
                </p>
              )}
            </div>

            {/* Metadata Transaksi */}
            <div className="space-y-0.5 border-b border-dashed border-zinc-400 py-2 text-[11px]">
              <div className="flex justify-between">
                <span>No. Order:</span>
                <span className="font-bold">#{receipt.orderNo}</span>
              </div>
              <div className="flex justify-between">
                <span>Waktu:</span>
                <span>
                  {formatDateTimeWIB(receipt.paidAt ?? receipt.createdAt)}
                </span>
              </div>
              <div className="flex justify-between">
                <span>Kasir:</span>
                <span>{receipt.cashierName}</span>
              </div>
              <div className="flex justify-between">
                <span>Meja / Tipe:</span>
                <span className="font-bold">
                  {receipt.orderType === "takeaway"
                    ? "Takeaway / Bungkus"
                    : receipt.tableName}
                </span>
              </div>
              <div className="flex justify-between">
                <span>Metode Bayar:</span>
                <span className="font-bold uppercase">
                  {receipt.paymentMethod === "split"
                    ? "SPLIT (TUNAI+QRIS)"
                    : receipt.paymentMethod === "qris"
                      ? "QRIS"
                      : "TUNAI"}
                </span>
              </div>
            </div>

            {/* Daftar Item */}
            <div className="space-y-1.5 border-b border-dashed border-zinc-400 py-2.5 text-[11px]">
              {receipt.items.map((item) => (
                <div key={item.id}>
                  <div className="font-semibold">{item.productName}</div>
                  <div className="flex justify-between">
                    <span>
                      {item.qty} x {formatRupiah(item.unitPrice)}
                    </span>
                    <span>{formatRupiah(item.lineTotal)}</span>
                  </div>
                  {item.note && (
                    <div className="italic text-zinc-600">
                      * Catatan: {item.note}
                    </div>
                  )}
                </div>
              ))}
            </div>

            {/* Rincian Angka */}
            <div className="space-y-1 border-b border-dashed border-zinc-400 py-2 text-[11px]">
              <div className="flex justify-between">
                <span>Subtotal</span>
                <span>{formatRupiah(receipt.subtotal)}</span>
              </div>

              {receipt.discount > 0 && (
                <div className="flex justify-between">
                  <span>
                    Diskon
                    {receipt.discountReason
                      ? ` (${receipt.discountReason})`
                      : ""}
                  </span>
                  <span>- {formatRupiah(receipt.discount)}</span>
                </div>
              )}

              {receipt.serviceAmount > 0 && (
                <div className="flex justify-between">
                  <span>
                    {receipt.serviceRate !== null
                      ? `Service (${receipt.serviceRate}%)`
                      : "Biaya Pelayanan"}
                  </span>
                  <span>{formatRupiah(receipt.serviceAmount)}</span>
                </div>
              )}

              {receipt.taxAmount > 0 && receipt.taxRate !== null && (
                <div className="flex justify-between">
                  <span>
                    Pajak ({receipt.taxRate}%
                    {receipt.priceIncludesTax ? " Termasuk" : ""})
                  </span>
                  <span>{formatRupiah(receipt.taxAmount)}</span>
                </div>
              )}

              <div className="flex justify-between border-t border-dashed border-zinc-300 pt-1 text-xs font-bold">
                <span>TOTAL</span>
                <span>{formatRupiah(receipt.total)}</span>
              </div>

              {receipt.isEntertain ? (
                <div className="mt-1.5 border border-zinc-900 p-1.5 text-center text-[10px]">
                  <p className="font-bold uppercase">
                    *** ENTERTAIN (MENU GRATIS) ***
                  </p>
                  {receipt.entertainReason && (
                    <p>Catatan: {receipt.entertainReason}</p>
                  )}
                  <p className="mt-0.5 text-[9px]">
                    Non-Kas (Tidak Ditagih ke Kasir)
                  </p>
                </div>
              ) : receipt.isOpenBill && receipt.status === "pending" ? (
                <div className="mt-1.5 border border-zinc-900 p-1.5 text-center text-[10px]">
                  <p className="font-bold uppercase">
                    *** OPEN BILL (BELUM DIBAYAR) ***
                  </p>
                  <p className="mt-0.5 text-[9px]">
                    Tagihan Sementara Meja
                  </p>
                </div>
              ) : (
                <>
                  <div className="flex justify-between pt-0.5">
                    <span>
                      Bayar (
                      {receipt.paymentMethod === "split"
                        ? "Split Tunai+QRIS"
                        : receipt.paymentMethod === "qris"
                          ? "QRIS"
                          : "Tunai"}
                      )
                    </span>
                    <span>{formatRupiah(receipt.amountReceived)}</span>
                  </div>

                  <div className="flex justify-between font-semibold">
                    <span>Kembali</span>
                    <span>{formatRupiah(receipt.changeAmount)}</span>
                  </div>
                </>
              )}
            </div>

            {/* Informasi Pembatalan / Refund jika ada */}
            {receipt.refund && (
              <div className="my-2 border border-zinc-900 p-1.5 text-center text-[10px]">
                <p className="font-bold uppercase">
                  *** DIBATALKAN / REFUND {formatRupiah(receipt.refund.amount)}{" "}
                  ***
                </p>
                <p>Alasan: {receipt.refund.reason}</p>
              </div>
            )}

            {/* Informasi WiFi Pelanggan (jika diatur per outlet) */}
            {(receipt.wifiName || receipt.wifiPassword) && (
              <div className="border-t border-dashed border-zinc-400 pt-2 pb-1 text-center text-[11px]">
                <p className="font-bold uppercase tracking-wide">
                  WiFi Pelanggan
                </p>
                {receipt.wifiName && (
                  <p>
                    SSID: <span className="font-bold">{receipt.wifiName}</span>
                  </p>
                )}
                {receipt.wifiPassword && (
                  <p>
                    Password:{" "}
                    <span className="font-bold">{receipt.wifiPassword}</span>
                  </p>
                )}
              </div>
            )}

            {/* Footer Struk */}
            <div className="pt-2.5 text-center text-[10px] leading-relaxed text-zinc-700">
              <p>
                {receipt.receiptFooter ??
                  "Terima kasih atas kunjungan Anda di 1621 Group!"}
              </p>
            </div>
          </div>
        )}

        {/* GARIS POTONG ANTARA STRUK HARGA & STRUK KITCHEN */}
        {printMode === "both" && (
          <div className="my-4 border-y-2 border-dashed border-zinc-900 py-1.5 text-center text-[10px] font-bold tracking-widest uppercase">
            --- POTONG UNTUK KITCHEN ---
          </div>
        )}

        {/* ================================================================ */}
        {/* BAGIAN 2: STRUK ANTREAN KITCHEN / BAR / CHECKER                  */}
        {/* ================================================================ */}
        {(printMode === "both" ||
          printMode === "kitchen" ||
          printMode === "bar" ||
          printMode === "checker") && (
          <div>
            <div className="border-b-2 border-zinc-900 pb-2 text-center">
              <p className="text-[11px] font-extrabold tracking-wider uppercase">
                {printMode === "bar"
                  ? "*** DAFTAR MENU BAR ***"
                  : printMode === "checker"
                    ? "*** TIKET CHECKER MEJA ***"
                    : "*** TIKET ANTREAN KITCHEN ***"}
              </p>
              {receipt.isOpenBill && (
                <p className="text-[10px] font-bold uppercase text-zinc-800">
                  {(receipt.currentKitchenBatch ?? 1) > 1
                    ? `OPEN BILL • TAMBAHAN BATCH #${receipt.currentKitchenBatch}`
                    : "OPEN BILL • BAYAR NANTI"}
                </p>
              )}
              <p className="text-[10px] font-semibold uppercase text-zinc-700">
                {receipt.outletName}
              </p>
              <div className="mt-1.5 rounded border-2 border-zinc-900 px-2 py-1.5">
                <p className="font-sans text-base font-extrabold uppercase leading-tight tracking-wide">
                  {receipt.orderType === "takeaway"
                    ? "TAKEAWAY / BUNGKUS"
                    : receipt.tableName}
                </p>
                <p className="mt-0.5 text-xs font-extrabold">
                  ANTREAN #{receipt.orderNo}
                </p>
              </div>
            </div>

            <div className="space-y-0.5 border-b border-dashed border-zinc-400 py-1.5 text-[11px]">
              <div className="flex justify-between">
                <span>Jam Masuk Kitchen:</span>
                <span className="font-bold">
                  {formatDateTimeWIB(receipt.paidAt ?? receipt.createdAt)}
                </span>
              </div>
              <div className="flex justify-between">
                <span>Kasir:</span>
                <span>{receipt.cashierName}</span>
              </div>
              <div className="flex justify-between">
                <span>Total Porsi:</span>
                <span className="font-bold">{totalQty} item</span>
              </div>
            </div>

            {/* Daftar Menu Produksi Kitchen (Tanpa Harga, Font Jelas & Mudah Dibaca) */}
            <div className="space-y-2.5 border-b-2 border-zinc-900 py-2.5 font-sans">
              {receipt.items.map((item) => (
                <div
                  key={`kitchen-${item.id}`}
                  className="border-b border-dashed border-zinc-300 pb-2 last:border-b-0 last:pb-0"
                >
                  <div
                    className={`flex items-start gap-1.5 font-extrabold leading-snug tracking-normal text-zinc-950 ${
                      paperSize === "80mm" ? "text-base" : "text-[15px]"
                    }`}
                  >
                    <span className="shrink-0 font-mono text-sm leading-snug">
                      [ ]
                    </span>
                    <span className="break-words">
                      {item.qty}x {item.productName}
                    </span>
                  </div>
                  {item.note && (
                    <div className="mt-1 border-l-2 border-zinc-900 bg-zinc-100/80 py-0.5 pl-2 text-xs font-semibold leading-snug text-zinc-900 print:bg-transparent">
                      CATATAN KITCHEN: {item.note}
                    </div>
                  )}
                </div>
              ))}
            </div>

            <div className="pt-2 text-center text-[10px] font-bold uppercase">
              <p>
                {printMode === "bar"
                  ? "SIAPKAN MINUMAN SESUAI ANTREAN BAR"
                  : printMode === "checker"
                    ? "VERIFIKASI ITEM MEJA SEBELUM ANTAR"
                    : "CEK KESESUAIAN PESANAN SEBELUM DIANTAR KE MEJA"}
              </p>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
