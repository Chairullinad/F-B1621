"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  Archive,
  Bluetooth,
  BluetoothConnected,
  BluetoothOff,
  ChefHat,
  ClipboardCheck,
  Coffee,
  Edit3,
  Plus,
  Printer,
  Receipt,
  RotateCcw,
  Search,
  Trash2,
  X,
} from "lucide-react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  connectBluetoothPrinterForStation,
  disconnectBluetoothPrinterForStation,
  getAllStationPrinterStates,
  getBluetoothPrintCapabilities,
  printEscPosForStation,
  promoteStationConnectionSlot,
  subscribeAllStationPrinterStates,
  tryReconnectStationPrinters,
  type BluetoothPrintCapabilities,
  type BluetoothPrinterState,
} from "@/lib/bluetooth-printer";
import { buildBluetoothTestPrintEscPosBytes } from "@/lib/escpos";
import { syncLocalReceiptPaperPreference } from "@/lib/print-preferences";
import {
  buildSamplePrinterPreviewLines,
  filterPrinterStations,
  inferStationRoleFromName,
  PRINTER_STATION_ROLE_SHORT_LABELS,
  PRINTER_TEMPLATE_LABELS,
  SUGGESTED_PRINTER_STATIONS,
  type PrinterStationSearchField,
  type PrinterStationView,
} from "@/lib/printers";
import type {
  PrinterPaperSize,
  PrinterPrintTemplate,
  PrinterStationRole,
} from "@/lib/types/database";
import {
  archivePrinterStationAction,
  bindPrinterBluetoothDeviceAction,
  createPrinterStationAction,
  restorePrinterStationAction,
  updatePrinterStationAction,
  type PrinterSettingsPageData,
} from "@/server/printers";

const DRAFT_STATION_SLOT = "__draft_printer_station__";

function renderRoleIcon(role: PrinterStationRole) {
  if (role === "kitchen") return <ChefHat className="h-3.5 w-3.5" />;
  if (role === "bar") return <Coffee className="h-3.5 w-3.5" />;
  if (role === "checker") return <ClipboardCheck className="h-3.5 w-3.5" />;
  return <Receipt className="h-3.5 w-3.5" />;
}

export function PrinterSettingsManager({
  initialData,
}: {
  initialData: PrinterSettingsPageData;
}) {
  const router = useRouter();
  const [isPending, startTransition] = React.useTransition();

  // State Mode Tampilan: List vs Tambah/Edit (sesuai Gambar 1 & Gambar 2)
  const [viewMode, setViewMode] = React.useState<"list" | "form">("list");
  const [editingStation, setEditingStation] =
    React.useState<PrinterStationView | null>(null);

  // Filter daftar printer
  const [searchBy, setSearchBy] =
    React.useState<PrinterStationSearchField>("stationName");
  const [searchQuery, setSearchQuery] = React.useState("");
  const [showArchived, setShowArchived] = React.useState(false);
  const [outletFilterId, setOutletFilterId] = React.useState<string>(
    initialData.selectedOutletId
  );

  // Form Tambah / Edit
  const [formOutletId, setFormOutletId] = React.useState<string>(
    initialData.selectedOutletId !== "ALL"
      ? initialData.selectedOutletId
      : (initialData.outlets[0]?.id ?? initialData.staff.outletId)
  );
  const [stationName, setStationName] = React.useState("");
  const [stationRole, setStationRole] =
    React.useState<PrinterStationRole>("cashier");
  const [printTemplate, setPrintTemplate] =
    React.useState<PrinterPrintTemplate>("standard");
  const [paperSize, setPaperSize] = React.useState<PrinterPaperSize>("58mm");
  const [formBtDeviceId, setFormBtDeviceId] = React.useState<string | null>(
    null
  );
  const [formBtDeviceName, setFormBtDeviceName] = React.useState<string | null>(
    null
  );
  const [formIsActive, setFormIsActive] = React.useState(true);

  // State live Web Bluetooth per station di browser/perangkat saat ini
  const [btStates, setBtStates] = React.useState<
    Record<string, BluetoothPrinterState>
  >(() => getAllStationPrinterStates());
  const [capabilities, setCapabilities] =
    React.useState<BluetoothPrintCapabilities | null>(null);
  const [busyStationId, setBusyStationId] = React.useState<string | null>(null);

  const isOwner = initialData.staff.role === "owner";
  const canManage = initialData.staff.canManageStations;

  React.useEffect(() => {
    setCapabilities(getBluetoothPrintCapabilities());
    const unsub = subscribeAllStationPrinterStates(setBtStates);

    const activeTargets = initialData.stations
      .filter((s) => s.deletedAt === null && s.isActive)
      .map((s) => ({
        stationId: s.id,
        btDeviceId: s.btDeviceId,
        btDeviceName: s.btDeviceName,
      }));

    if (activeTargets.length > 0) {
      void tryReconnectStationPrinters(activeTargets);
    }

    return () => {
      unsub();
    };
  }, [initialData.stations]);

  const activeCount = React.useMemo(
    () => initialData.stations.filter((s) => s.deletedAt === null).length,
    [initialData.stations]
  );
  const archivedCount = React.useMemo(
    () => initialData.stations.filter((s) => s.deletedAt !== null).length,
    [initialData.stations]
  );

  const filteredStations = React.useMemo(
    () =>
      filterPrinterStations(initialData.stations, {
        query: searchQuery,
        searchBy,
        showArchived,
      }),
    [initialData.stations, searchQuery, searchBy, showArchived]
  );

  const previewOutletName = React.useMemo(() => {
    return (
      initialData.outlets.find((o) => o.id === formOutletId)?.name ??
      "Outlet 1621"
    );
  }, [initialData.outlets, formOutletId]);

  const previewLines = React.useMemo(
    () =>
      buildSamplePrinterPreviewLines({
        stationName,
        stationRole,
        printTemplate,
        outletName: previewOutletName,
        paperSize,
      }),
    [stationName, stationRole, printTemplate, previewOutletName, paperSize]
  );

  function openCreateForm() {
    setEditingStation(null);
    setFormOutletId(
      initialData.selectedOutletId !== "ALL"
        ? initialData.selectedOutletId
        : (initialData.outlets[0]?.id ?? initialData.staff.outletId)
    );
    setStationName("");
    setStationRole("kitchen");
    setPrintTemplate("standard");
    setPaperSize("58mm");
    setFormBtDeviceId(null);
    setFormBtDeviceName(null);
    setFormIsActive(true);
    setViewMode("form");
  }

  function openEditForm(station: PrinterStationView) {
    setEditingStation(station);
    setFormOutletId(station.outletId);
    setStationName(station.stationName);
    setStationRole(station.stationRole);
    setPrintTemplate(station.printTemplate);
    setPaperSize(station.paperSize);
    setFormBtDeviceId(station.btDeviceId);
    setFormBtDeviceName(station.btDeviceName);
    setFormIsActive(station.isActive);
    setViewMode("form");
  }

  function closeForm() {
    setEditingStation(null);
    setViewMode("list");
  }

  function handleOutletFilterChange(nextOutletId: string) {
    setOutletFilterId(nextOutletId);
    const params = new URLSearchParams(window.location.search);
    params.set("outletId", nextOutletId);
    router.push(`/dashboard/printer?${params.toString()}`);
  }

  async function handleConnectStationBluetooth(
    station: PrinterStationView
  ): Promise<void> {
    setBusyStationId(station.id);
    try {
      const nextState = await connectBluetoothPrinterForStation(station.id);
      const bindRes = await bindPrinterBluetoothDeviceAction({
        stationId: station.id,
        btDeviceId: nextState.deviceId,
        btDeviceName: nextState.deviceName,
      });
      if (!bindRes.ok) {
        toast.error(bindRes.message);
        return;
      }
      toast.success(
        `Bluetooth "${nextState.deviceName ?? "Printer"}" terhubung & tersimpan untuk ${station.stationName}.`
      );
      router.refresh();
    } catch (err) {
      toast.error(
        err instanceof Error
          ? err.message
          : "Gagal menghubungkan printer Bluetooth."
      );
    } finally {
      setBusyStationId(null);
    }
  }

  async function handlePairBluetoothInForm(): Promise<void> {
    const slotKey = editingStation?.id ?? DRAFT_STATION_SLOT;
    setBusyStationId(slotKey);
    try {
      const nextState = await connectBluetoothPrinterForStation(slotKey);
      setFormBtDeviceId(nextState.deviceId);
      setFormBtDeviceName(nextState.deviceName);
      toast.success(
        `Bluetooth "${nextState.deviceName ?? "Printer"}" siap disimpan ke station ini.`
      );
    } catch (err) {
      toast.error(
        err instanceof Error
          ? err.message
          : "Gagal memilih perangkat Bluetooth."
      );
    } finally {
      setBusyStationId(null);
    }
  }

  async function handleTestPrintInForm(): Promise<void> {
    const slotKey = editingStation?.id ?? DRAFT_STATION_SLOT;
    setBusyStationId(slotKey);
    try {
      const label = `${stationName || "Station"} (${formBtDeviceName ?? "BT"})`;
      const payload = buildBluetoothTestPrintEscPosBytes(paperSize, label);
      const res = await printEscPosForStation(slotKey, payload, {
        btDeviceId: formBtDeviceId,
        btDeviceName: formBtDeviceName,
      });
      toast.success(`Tes cetak berhasil dikirim ke ${res.deviceName}.`);
    } catch (err) {
      toast.error(
        err instanceof Error ? err.message : "Gagal melakukan tes cetak."
      );
    } finally {
      setBusyStationId(null);
    }
  }

  async function handleTestPrintStation(
    station: PrinterStationView
  ): Promise<void> {
    setBusyStationId(station.id);
    try {
      const label = `${station.stationName} - ${station.btDeviceName ?? "Thermal"}`;
      const payload = buildBluetoothTestPrintEscPosBytes(
        station.paperSize,
        label
      );
      const res = await printEscPosForStation(station.id, payload, {
        btDeviceId: station.btDeviceId,
        btDeviceName: station.btDeviceName,
      });

      const liveState = getAllStationPrinterStates()[station.id];
      if (
        liveState?.deviceId &&
        (liveState.deviceId !== station.btDeviceId ||
          liveState.deviceName !== station.btDeviceName)
      ) {
        await bindPrinterBluetoothDeviceAction({
          stationId: station.id,
          btDeviceId: liveState.deviceId,
          btDeviceName: liveState.deviceName,
        });
      }

      toast.success(
        `Tes cetak (${station.paperSize}) sukses terkirim ke ${res.deviceName}!`
      );
      router.refresh();
    } catch (err) {
      toast.error(
        err instanceof Error ? err.message : "Gagal melakukan tes cetak."
      );
    } finally {
      setBusyStationId(null);
    }
  }

  function handleDisconnectInList(station: PrinterStationView) {
    disconnectBluetoothPrinterForStation(station.id);
    toast.info(`Koneksi sesi untuk ${station.stationName} diputuskan.`);
  }

  function handleSaveStationForm(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    startTransition(async () => {
      if (editingStation) {
        const res = await updatePrinterStationAction({
          id: editingStation.id,
          outletId: formOutletId,
          stationName: stationName.trim(),
          stationRole,
          printTemplate,
          paperSize,
          btDeviceId: formBtDeviceId,
          btDeviceName: formBtDeviceName,
          isActive: formIsActive,
        });
        if (!res.ok) {
          toast.error(res.message);
          return;
        }
        if (stationRole === "cashier") {
          syncLocalReceiptPaperPreference("station", paperSize);
        }
        toast.success(res.message);
        closeForm();
        router.refresh();
        return;
      }

      const res = await createPrinterStationAction({
        outletId: formOutletId,
        stationName: stationName.trim(),
        stationRole,
        printTemplate,
        paperSize,
        btDeviceId: formBtDeviceId,
        btDeviceName: formBtDeviceName,
        isActive: formIsActive,
      });
      if (!res.ok) {
        toast.error(res.message);
        return;
      }
      if (stationRole === "cashier") {
        syncLocalReceiptPaperPreference("station", paperSize);
      }
      if (res.stationId) {
        promoteStationConnectionSlot(DRAFT_STATION_SLOT, res.stationId);
      }
      toast.success(res.message);
      closeForm();
      router.refresh();
    });
  }

  function handleArchiveStation(station: PrinterStationView) {
    const confirmed = window.confirm(
      `Arsipkan station printer "${station.stationName}" (${station.outletName})?`
    );
    if (!confirmed) return;

    startTransition(async () => {
      const res = await archivePrinterStationAction({ id: station.id });
      if (!res.ok) {
        toast.error(res.message);
        return;
      }
      toast.success(res.message);
      router.refresh();
    });
  }

  function handleRestoreStation(station: PrinterStationView) {
    startTransition(async () => {
      const res = await restorePrinterStationAction({ id: station.id });
      if (!res.ok) {
        toast.error(res.message);
        return;
      }
      toast.success(res.message);
      router.refresh();
    });
  }

  // =========================================================================
  // RENDER MODE FORM: TAMBAH / EDIT PRINTER (Gaya Gambar 1)
  // =========================================================================
  if (viewMode === "form") {
    const draftSlot = editingStation?.id ?? DRAFT_STATION_SLOT;
    const draftBtState = btStates[draftSlot];
    const isBtPairedHere = draftBtState?.status === "connected";

    return (
      <div className="space-y-4 bg-[#F4F6F9] dark:bg-slate-950 -m-4 md:-m-6 p-4 md:p-6 min-h-screen">
        {/* Breadcrumb */}
        <div className="text-xs font-medium text-slate-400">
          <button
            type="button"
            onClick={closeForm}
            className="hover:text-[#1E88E5] cursor-pointer"
          >
            Pengaturan Printer
          </button>{" "}
          &gt;{" "}
          <button
            type="button"
            onClick={closeForm}
            className="hover:text-[#1E88E5] cursor-pointer"
          >
            Printer
          </button>{" "}
          &gt;{" "}
          <span className="text-slate-700 dark:text-slate-200">
            {editingStation ? "Edit Printer" : "Tambah Printer"}
          </span>
        </div>

        <div className="flex items-center justify-between">
          <h1 className="text-xl font-bold text-slate-900 dark:text-slate-100">
            Pengaturan Printer
          </h1>
        </div>

        <form onSubmit={handleSaveStationForm} className="space-y-4">
          <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 shadow-2xs">
            <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
              {/* Kolom Kiri: Form Pengaturan Station Printer */}
              <div className="space-y-4 lg:col-span-7">
                <h2 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                  {editingStation ? "Ubah Printer Station" : "Tambah Printer"}
                </h2>

                {/* Nama Station + Chip Saran */}
                <div className="space-y-2">
                  <label
                    htmlFor="station-name-input"
                    className="block text-xs font-semibold text-slate-700 dark:text-slate-300"
                  >
                    Nama Station<span className="text-rose-500">*</span>
                  </label>
                  <Input
                    id="station-name-input"
                    value={stationName}
                    onChange={(e) => {
                      const nextName = e.target.value;
                      setStationName(nextName);
                      if (!editingStation) {
                        setStationRole(inferStationRoleFromName(nextName));
                      }
                    }}
                    placeholder="Contoh: Kasir Depan, Dapur Utama, Ramen Belakang"
                    required
                    minLength={2}
                    maxLength={60}
                    className="min-h-11"
                  />

                  <div className="space-y-1.5 pt-0.5">
                    <span className="block text-[11px] font-medium text-slate-500 dark:text-slate-400">
                      Disarankan:
                    </span>
                    <div className="flex flex-wrap gap-2">
                      {SUGGESTED_PRINTER_STATIONS.map((chip) => {
                        const selected =
                          stationName.trim().toLowerCase() ===
                            chip.label.toLowerCase() &&
                          stationRole === chip.role;
                        return (
                          <button
                            key={chip.label}
                            type="button"
                            onClick={() => {
                              setStationName(chip.label);
                              setStationRole(chip.role);
                            }}
                            className={`min-h-9 rounded-full border px-4 py-1 text-xs font-semibold transition cursor-pointer ${
                              selected
                                ? "border-[#1E88E5] bg-[#1E88E5] text-white"
                                : "border-[#1E88E5]/70 bg-white dark:bg-slate-900 text-[#1E88E5] dark:text-sky-400 hover:bg-sky-50 dark:hover:bg-sky-950/40"
                            }`}
                          >
                            {chip.label}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                </div>

                {/* Fungsi Cetakan */}
                <div className="space-y-1.5">
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                    Fungsi Cetakan<span className="text-rose-500">*</span>
                  </label>
                  <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                    {(["cashier", "bar", "checker", "kitchen"] as const).map((role) => {
                      const active = stationRole === role;
                      return (
                        <button
                          key={role}
                          type="button"
                          onClick={() => setStationRole(role)}
                          className={`flex min-h-11 items-center justify-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-semibold transition cursor-pointer ${
                            active
                              ? "border-[#1E88E5] bg-[#EBF5FF] dark:bg-sky-950/60 text-[#1E88E5] dark:text-sky-300"
                              : "border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800"
                          }`}
                        >
                          {renderRoleIcon(role)}
                          <span>{PRINTER_STATION_ROLE_SHORT_LABELS[role]}</span>
                        </button>
                      );
                    })}
                  </div>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400">
                    {stationRole === "cashier"
                      ? "Mencetak Struk Harga & Pembayaran untuk diberikan ke pelanggan."
                      : stationRole === "bar"
                        ? "Mencetak Daftar Menu Bar (tanpa harga) untuk peracikan minuman di depan."
                        : stationRole === "kitchen"
                          ? "Mencetak Tiket Antrean Masak (tanpa harga) untuk tim dapur."
                          : "Mencetak Salinan Verifikasi Item Meja untuk tim checker/antar."}
                  </p>
                </div>

                {/* Cabang */}
                <div className="space-y-1.5">
                  <label
                    htmlFor="printer-branch-select"
                    className="block text-xs font-semibold text-slate-700 dark:text-slate-300"
                  >
                    Cabang<span className="text-rose-500">*</span>
                  </label>
                  {isOwner ? (
                    <select
                      id="printer-branch-select"
                      value={formOutletId}
                      onChange={(e) => setFormOutletId(e.target.value)}
                      required
                      className="min-h-11 w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 text-sm text-slate-900 dark:text-slate-100"
                    >
                      {initialData.outlets.map((out) => (
                        <option key={out.id} value={out.id}>
                          {out.name}
                        </option>
                      ))}
                    </select>
                  ) : (
                    <input
                      id="printer-branch-select"
                      type="text"
                      readOnly
                      value={previewOutletName}
                      className="min-h-11 w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3 text-sm font-semibold text-slate-700 dark:text-slate-200"
                    />
                  )}
                </div>

                {/* Tampilan & Ukuran Kertas */}
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <div className="space-y-1.5">
                    <label
                      htmlFor="printer-template-select"
                      className="block text-xs font-semibold text-slate-700 dark:text-slate-300"
                    >
                      Tampilan<span className="text-rose-500">*</span>
                    </label>
                    <select
                      id="printer-template-select"
                      value={printTemplate}
                      onChange={(e) =>
                        setPrintTemplate(
                          e.target.value === "compact" ? "compact" : "standard"
                        )
                      }
                      className="min-h-11 w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 text-sm text-slate-900 dark:text-slate-100"
                    >
                      <option value="standard">Standar</option>
                      <option value="compact">Ringkas (Hemat Kertas)</option>
                    </select>
                  </div>

                  <div className="space-y-1.5">
                    <label
                      htmlFor="printer-paper-select"
                      className="block text-xs font-semibold text-slate-700 dark:text-slate-300"
                    >
                      Ukuran Kertas<span className="text-rose-500">*</span>
                    </label>
                    <select
                      id="printer-paper-select"
                      value={paperSize}
                      onChange={(e) =>
                        setPaperSize(
                          e.target.value === "80mm" ? "80mm" : "58mm"
                        )
                      }
                      className="min-h-11 w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 text-sm text-slate-900 dark:text-slate-100"
                    >
                      <option value="58mm">58mm (32 kolom)</option>
                      <option value="80mm">80mm (48 kolom)</option>
                    </select>
                  </div>
                </div>

                {/* Pairing Perangkat Bluetooth */}
                <div className="rounded-xl border border-sky-200 dark:border-sky-900/60 bg-sky-50/60 dark:bg-sky-950/20 p-4 space-y-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <p className="text-xs font-bold text-slate-800 dark:text-slate-100 flex items-center gap-1.5">
                        <Bluetooth className="h-4 w-4 text-[#1E88E5]" />
                        <span>Perangkat Bluetooth Thermal</span>
                      </p>
                      <p className="text-[11px] text-slate-600 dark:text-slate-400 mt-0.5">
                        Pasangkan Bluetooth sekali di awal lalu tekan Simpan agar
                        kasir tinggal klik Cetak.
                      </p>
                    </div>
                    {isBtPairedHere ? (
                      <Badge variant="success">
                        Terhubung: {draftBtState?.deviceName ?? formBtDeviceName}
                      </Badge>
                    ) : formBtDeviceName ? (
                      <Badge variant="outline">
                        Tersimpan: {formBtDeviceName}
                      </Badge>
                    ) : (
                      <Badge variant="outline">Belum dipasangkan</Badge>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <Button
                      type="button"
                      variant="outline"
                      className="min-h-11"
                      disabled={busyStationId === draftSlot}
                      onClick={() => void handlePairBluetoothInForm()}
                    >
                      <Bluetooth className="mr-1.5 h-4 w-4 text-[#1E88E5]" />
                      {busyStationId === draftSlot
                        ? "Menghubungkan..."
                        : formBtDeviceName
                          ? "Ganti Perangkat Bluetooth"
                          : "Hubungkan & Simpan Bluetooth"}
                    </Button>

                    {formBtDeviceId && (
                      <>
                        <Button
                          type="button"
                          variant="outline"
                          className="min-h-11"
                          disabled={busyStationId === draftSlot}
                          onClick={() => void handleTestPrintInForm()}
                        >
                          <Printer className="mr-1.5 h-4 w-4" />
                          Test Print
                        </Button>
                        <Button
                          type="button"
                          variant="ghost"
                          className="min-h-11 text-rose-600 hover:text-rose-700"
                          onClick={() => {
                            disconnectBluetoothPrinterForStation(draftSlot);
                            setFormBtDeviceId(null);
                            setFormBtDeviceName(null);
                          }}
                        >
                          <X className="mr-1 h-4 w-4" />
                          Hapus Tautan BT
                        </Button>
                      </>
                    )}
                  </div>
                </div>

                {/* Status Aktif */}
                <label className="flex items-center gap-2.5 text-xs font-medium text-slate-700 dark:text-slate-300 cursor-pointer select-none pt-1">
                  <input
                    type="checkbox"
                    checked={formIsActive}
                    onChange={(e) => setFormIsActive(e.target.checked)}
                    className="h-4 w-4 rounded border-slate-300 text-[#1E88E5] focus:ring-[#1E88E5]"
                  />
                  <span>
                    Aktifkan station printer ini untuk cetak otomatis kasir
                  </span>
                </label>
              </div>

              {/* Kolom Kanan: Preview Tampilan Cetakan Nota (Gaya Gambar 1) */}
              <div className="space-y-2 lg:col-span-5">
                <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                  Tampilan Cetakan Nota
                </h3>
                <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 p-5 flex flex-col items-center justify-center min-h-[320px]">
                  <div className="text-xs font-semibold text-slate-500 dark:text-slate-400 mb-3 text-center">
                    Tampilan Cetakan
                    <div className="text-[11px] font-normal mt-0.5">
                      Contoh 2 Ayam, 1 Nasi ({paperSize})
                    </div>
                  </div>
                  <div
                    className={`rounded-xl border border-slate-200 bg-white px-4 py-4 shadow-sm font-mono text-xs leading-relaxed text-slate-900 overflow-x-auto ${
                      paperSize === "80mm" ? "w-full max-w-[390px]" : "w-[235px]"
                    }`}
                  >
                    {previewLines.map((line, idx) => {
                      const isKitchenMenuLine =
                        stationRole !== "cashier" &&
                        /^\d+\s+\S/.test(line.trim());
                      return (
                        <div
                          key={idx}
                          className={
                            isKitchenMenuLine
                              ? "pt-1 font-sans text-[15px] font-extrabold leading-snug text-slate-950 whitespace-pre-wrap"
                              : "whitespace-pre"
                          }
                        >
                          {line}
                        </div>
                      );
                    })}
                  </div>
                </div>
              </div>
            </div>
          </div>

          {/* Footer Batal & Simpan (Gaya Gambar 1) */}
          <div className="flex items-center justify-between rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-5 py-3 shadow-2xs">
            <Button
              type="button"
              variant="outline"
              onClick={closeForm}
              disabled={isPending}
              className="min-h-11 border-rose-300 text-rose-600 hover:bg-rose-50 dark:border-rose-900 dark:text-rose-400 dark:hover:bg-rose-950/40"
            >
              Batal
            </Button>
            <Button
              type="submit"
              disabled={isPending}
              className="min-h-11 bg-[#F59E0B] hover:bg-[#D97706] text-white font-bold px-6"
            >
              {isPending ? "Menyimpan..." : "Simpan"}
            </Button>
          </div>
        </form>
      </div>
    );
  }

  // =========================================================================
  // RENDER MODE LIST: PENGATURAN PRINTER (Gaya Gambar 2)
  // =========================================================================
  return (
    <div className="space-y-4 bg-[#F4F6F9] dark:bg-slate-950 -m-4 md:-m-6 p-4 md:p-6 min-h-screen">
      {/* Breadcrumb & Header */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <div className="text-xs font-medium text-slate-400">
            <Link href="/kasir" className="hover:text-[#1E88E5]">
              Pengaturan
            </Link>{" "}
            &gt;{" "}
            <span className="text-slate-700 dark:text-slate-200">
              Pengaturan Printer
            </span>
          </div>
          <h1 className="text-xl font-bold text-slate-900 dark:text-slate-100 mt-1">
            Pengaturan Printer
          </h1>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            Atur dan pasangkan printer Bluetooth untuk <strong>Kasir</strong> dan{" "}
            <strong>Dapur</strong> agar kasir cukup klik Cetak sekali untuk
            mencetak keduanya.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button
            type="button"
            variant={showArchived ? "default" : "outline"}
            onClick={() => setShowArchived((v) => !v)}
            className="min-h-11"
          >
            <Archive className="mr-1.5 h-4 w-4" />
            Arsip ({archivedCount})
          </Button>
          {canManage && (
            <Button
              type="button"
              onClick={openCreateForm}
              disabled={initialData.migrationMissing}
              className="min-h-11 bg-[#F59E0B] hover:bg-[#D97706] text-white font-bold"
            >
              <Plus className="mr-1.5 h-4 w-4" />
              Printer
            </Button>
          )}
        </div>
      </div>

      {initialData.migrationMissing && (
        <div className="rounded-xl border border-amber-300 bg-amber-50 p-4 text-xs text-amber-900 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-200">
          Tabel database <code>printer_stations</code> belum tersedia di instance
          Supabase Anda. Jalankan migrasi terbaru{" "}
          <code>20261201000016_printer_stations.sql</code> terlebih dahulu.
        </div>
      )}

      {capabilities && !capabilities.isSecureContext && (
        <div className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-xs text-amber-900 dark:border-amber-900/60 dark:bg-amber-950/40 dark:text-amber-200">
          Web Bluetooth memerlukan koneksi <strong>HTTPS</strong> atau{" "}
          <strong>localhost</strong> untuk pairing langsung dari browser.
        </div>
      )}

      {/* Card Tabel Daftar Printer (Gaya Gambar 2) */}
      <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 shadow-2xs space-y-4">
        {/* Toolbar Filter, Pencarian, & Counter */}
        <div className="flex flex-col gap-2.5 lg:flex-row lg:items-center">
          <div className="flex flex-wrap items-center gap-2">
            <select
              aria-label="Filter kolom pencarian printer"
              value={searchBy}
              onChange={(e) =>
                setSearchBy(e.target.value as PrinterStationSearchField)
              }
              className="min-h-11 rounded-xl border border-sky-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 text-xs font-semibold text-slate-800 dark:text-slate-100"
            >
              <option value="stationName">Nama Printer</option>
              <option value="printTemplate">Mode Cetakan</option>
              <option value="outletName">Cabang</option>
            </select>

            {isOwner && initialData.outlets.length > 1 && (
              <select
                aria-label="Filter cabang printer"
                value={outletFilterId}
                onChange={(e) => handleOutletFilterChange(e.target.value)}
                className="min-h-11 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 text-xs font-semibold text-slate-800 dark:text-slate-100"
              >
                <option value="ALL">Semua Cabang</option>
                {initialData.outlets.map((o) => (
                  <option key={o.id} value={o.id}>
                    {o.name}
                  </option>
                ))}
              </select>
            )}
          </div>

          <div className="relative flex-1">
            <Input
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Cari Berdasarkan Printer"
              className="min-h-11 pr-9"
            />
            <Search className="pointer-events-none absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
          </div>

          <div className="inline-flex min-h-11 items-center justify-center rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-4 text-xs font-semibold text-slate-700 dark:text-slate-200">
            Printer{" "}
            <span className="ml-1.5 font-bold text-slate-900 dark:text-white">
              {showArchived ? archivedCount : activeCount} Item
            </span>
          </div>
        </div>

        {/* Tabel */}
        <div className="overflow-x-auto rounded-xl border border-slate-200 dark:border-slate-800">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 dark:bg-slate-800/80 text-slate-600 dark:text-slate-300 font-semibold border-b border-slate-200 dark:border-slate-800">
              <tr>
                <th className="px-3.5 py-3 w-12">No.</th>
                <th className="px-3.5 py-3">Nama Printer</th>
                <th className="px-3.5 py-3">Mode Cetakan</th>
                <th className="px-3.5 py-3">Cabang</th>
                <th className="px-3.5 py-3">Bluetooth Terpasang</th>
                <th className="px-3.5 py-3 text-right">Aksi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {filteredStations.length === 0 ? (
                <tr>
                  <td
                    colSpan={6}
                    className="px-4 py-10 text-center text-slate-500 dark:text-slate-400"
                  >
                    {showArchived
                      ? "Tidak ada data printer di Arsip."
                      : "Belum ada station printer tersimpan. Klik tombol + Printer untuk menambahkan Printer Kasir & Dapur."}
                  </td>
                </tr>
              ) : (
                filteredStations.map((station, idx) => {
                  const btState = btStates[station.id];
                  const isConnected = btState?.status === "connected";
                  const isBusy = busyStationId === station.id;

                  return (
                    <tr
                      key={station.id}
                      className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40 transition-colors"
                    >
                      <td className="px-3.5 py-3 font-medium text-slate-500">
                        {idx + 1}.
                      </td>
                      <td className="px-3.5 py-3">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-bold text-slate-900 dark:text-slate-100">
                            {station.stationName}
                          </span>
                          <Badge variant="outline" className="gap-1 text-[11px]">
                            {renderRoleIcon(station.stationRole)}
                            {
                              PRINTER_STATION_ROLE_SHORT_LABELS[
                                station.stationRole
                              ]
                            }
                          </Badge>
                          {!station.isActive && !showArchived && (
                            <Badge variant="secondary">Nonaktif</Badge>
                          )}
                        </div>
                      </td>
                      <td className="px-3.5 py-3 text-slate-700 dark:text-slate-300">
                        {PRINTER_TEMPLATE_LABELS[station.printTemplate]}{" "}
                        <span className="text-slate-400">
                          ({station.paperSize})
                        </span>
                      </td>
                      <td className="px-3.5 py-3 font-medium text-slate-700 dark:text-slate-200">
                        {station.outletName}
                      </td>
                      <td className="px-3.5 py-3">
                        <div className="flex flex-wrap items-center gap-1.5">
                          {isConnected ? (
                            <span className="inline-flex items-center gap-1 rounded-full bg-emerald-100 dark:bg-emerald-950/60 px-2.5 py-1 text-[11px] font-semibold text-emerald-800 dark:text-emerald-300">
                              <BluetoothConnected className="h-3.5 w-3.5" />
                              Siap: {btState.deviceName ?? station.btDeviceName}
                            </span>
                          ) : station.btDeviceName ? (
                            <span className="inline-flex items-center gap-1 rounded-full bg-amber-50 dark:bg-amber-950/40 px-2.5 py-1 text-[11px] font-medium text-amber-800 dark:text-amber-300 border border-amber-200 dark:border-amber-800">
                              <Bluetooth className="h-3.5 w-3.5" />
                              Tersimpan: {station.btDeviceName}
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1 rounded-full bg-slate-100 dark:bg-slate-800 px-2.5 py-1 text-[11px] text-slate-500">
                              <BluetoothOff className="h-3.5 w-3.5" />
                              Belum di-pair di browser ini
                            </span>
                          )}
                        </div>
                      </td>
                      <td className="px-3.5 py-3">
                        <div className="flex flex-wrap items-center justify-end gap-1.5">
                          {!showArchived ? (
                            <>
                              <Button
                                type="button"
                                size="sm"
                                variant="outline"
                                disabled={isBusy || isPending}
                                onClick={() =>
                                  void handleConnectStationBluetooth(station)
                                }
                                className="min-h-9 text-xs"
                                title="Pasangkan printer Bluetooth di perangkat kasir ini"
                              >
                                <Bluetooth className="mr-1 h-3.5 w-3.5 text-[#1E88E5]" />
                                {isBusy
                                  ? "Menghubungkan..."
                                  : isConnected || station.btDeviceName
                                    ? "Ganti BT"
                                    : "Hubungkan BT"}
                              </Button>

                              <Button
                                type="button"
                                size="sm"
                                variant="outline"
                                disabled={isBusy || isPending}
                                onClick={() =>
                                  void handleTestPrintStation(station)
                                }
                                className="min-h-9 text-xs"
                                title="Kirim tes cetak ke printer station ini"
                              >
                                <Printer className="mr-1 h-3.5 w-3.5" />
                                Tes Cetak
                              </Button>

                              {isConnected && (
                                <Button
                                  type="button"
                                  size="sm"
                                  variant="ghost"
                                  onClick={() =>
                                    handleDisconnectInList(station)
                                  }
                                  className="min-h-9 text-xs text-slate-500"
                                >
                                  Putus
                                </Button>
                              )}

                              {canManage && (
                                <>
                                  <Button
                                    type="button"
                                    size="sm"
                                    onClick={() => openEditForm(station)}
                                    disabled={isPending}
                                    className="min-h-9 bg-[#1E88E5] hover:bg-[#1976D2] text-white"
                                    aria-label={`Edit ${station.stationName}`}
                                  >
                                    <Edit3 className="h-3.5 w-3.5" />
                                  </Button>
                                  <Button
                                    type="button"
                                    size="sm"
                                    onClick={() => handleArchiveStation(station)}
                                    disabled={isPending}
                                    className="min-h-9 bg-rose-600 hover:bg-rose-700 text-white"
                                    aria-label={`Arsipkan ${station.stationName}`}
                                  >
                                    <Trash2 className="h-3.5 w-3.5" />
                                  </Button>
                                </>
                              )}
                            </>
                          ) : (
                            canManage && (
                              <Button
                                type="button"
                                size="sm"
                                variant="outline"
                                onClick={() => handleRestoreStation(station)}
                                disabled={isPending}
                                className="min-h-9 text-xs"
                              >
                                <RotateCcw className="mr-1 h-3.5 w-3.5" />
                                Pulihkan
                              </Button>
                            )
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>

        <div className="flex items-center justify-between text-[11px] text-slate-500 dark:text-slate-400">
          <span>
            Menampilkan 1–{filteredStations.length} dari {filteredStations.length}{" "}
            data
          </span>
          <span>
            Tip: Buat minimal 1 printer <strong>Kasir</strong> dan 1 printer{" "}
            <strong>Dapur</strong> lalu pasangkan Bluetooth masing-masing agar
            cetak langsung keluar di 2 printer sekaligus.
          </span>
        </div>
      </div>
    </div>
  );
}
