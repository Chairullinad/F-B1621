"use client";

import * as React from "react";
import {
  Bluetooth,
  BookOpen,
  CheckCircle2,
  ClipboardCheck,
  Clock,
  FileText,
  History,
  Plus,
  Printer,
  RefreshCw,
  Smartphone,
  Trash2,
  Wallet,
} from "lucide-react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import {
  getBluetoothPrinterState,
  printEscPosOverBluetooth,
  subscribeBluetoothPrinterState,
  triggerRawBtPrint,
  tryReconnectSavedBluetoothPrinter,
  type BluetoothPrinterState,
} from "@/lib/bluetooth-printer";
import { formatDateTimeWIB, formatTimeWIB } from "@/lib/datetime";
import {
  buildShiftClosingEscPosBytes,
  type ReceiptPaperSize,
} from "@/lib/escpos";
import { formatRupiah } from "@/lib/money";
import {
  SHIFT_EXPENSE_CATEGORIES,
  calculateShiftCashSummary,
  isValidShiftExpenseCategory,
  summarizeShiftExpensesByCategory,
  type ShiftExpenseCategory,
  type TransferBookkeepingEntryView,
} from "@/lib/shift-closing";

const SHIFT_EXPENSE_PRESETS: ReadonlyArray<{
  name: string;
  qty: string;
  amount: string;
  category: ShiftExpenseCategory;
}> = [
  {
    name: "Es Batu",
    qty: "3 bar",
    amount: "30000",
    category: "Operasional Bahan Bar",
  },
  {
    name: "Sayur Segar",
    qty: "2 ikat",
    amount: "20000",
    category: "Operasional Bahan Kitchen",
  },
  {
    name: "Air Galon",
    qty: "2 galon",
    amount: "40000",
    category: "Operasional Floor/Kasir",
  },
  {
    name: "Gas LPG 3kg",
    qty: "1 tabung",
    amount: "22000",
    category: "Operasional Bahan Kitchen",
  },
  {
    name: "Plastik / Kemasan",
    qty: "1 pack",
    amount: "15000",
    category: "Operasional Floor/Kasir",
  },
];
import {
  createTransferBookkeepingExpenseAction,
  getShiftClosingPreviewAction,
  saveShiftClosingReportAction,
  type SavedShiftClosingReport,
  type ShiftCashIncomeItem,
  type ShiftClosingWorkspaceData,
  type ShiftExpenseItem,
  type ShiftTransactionMetrics,
} from "@/server/cashier-shift";

function toLocalDatetimeInputWIB(isoString: string): string {
  const d = new Date(isoString);
  const wibMs = d.getTime() + 7 * 60 * 60 * 1000;
  const wib = new Date(wibMs);
  return wib.toISOString().slice(0, 16);
}

function fromLocalDatetimeInputWIB(localValue: string): string {
  if (!localValue) return new Date().toISOString();
  return new Date(`${localValue}:00+07:00`).toISOString();
}

export function ShiftClosingManager({
  initialData,
}: {
  initialData: ShiftClosingWorkspaceData;
}) {
  const [shiftInCashierName, setShiftInCashierName] = React.useState(
    initialData.staff.fullName
  );
  const [shiftOutCashierName, setShiftOutCashierName] = React.useState(
    initialData.staffNames.find((n) => n !== initialData.staff.fullName) ??
      initialData.staff.fullName
  );

  const [shiftStartLocal, setShiftStartLocal] = React.useState(() =>
    toLocalDatetimeInputWIB(initialData.currentMetrics.shiftStartIso)
  );
  const [shiftEndLocal, setShiftEndLocal] = React.useState(() =>
    toLocalDatetimeInputWIB(initialData.currentMetrics.shiftEndIso)
  );

  const [metrics, setMetrics] = React.useState<ShiftTransactionMetrics>(
    initialData.currentMetrics
  );
  const [recentReports, setRecentReports] = React.useState<
    SavedShiftClosingReport[]
  >(initialData.recentReports);
  const [activeReportNo, setActiveReportNo] = React.useState<string>("DRAFT");

  const [openingCashInput, setOpeningCashInput] =
    React.useState<string>("0");
  const [actualClosingCashInput, setActualClosingCashInput] =
    React.useState<string>("");
  const [closingNotes, setClosingNotes] = React.useState<string>(
    "Laci kasir, tablet POS, dan area kasir diserahkan dalam kondisi baik."
  );

  // Input Pembukuan (Pengeluaran Transfer / TF - langsung masuk Backend Admin, tidak memotong laci kasir)
  const [transferEntries, setTransferEntries] = React.useState<
    TransferBookkeepingEntryView[]
  >(initialData.transferBookkeepingEntries ?? []);
  const [newTfCategory, setNewTfCategory] = React.useState<string>("");
  const [newTfDesc, setNewTfDesc] = React.useState<string>("");
  const [newTfAmount, setNewTfAmount] = React.useState<string>("");
  const [isSavingTf, setIsSavingTf] = React.useState(false);

  const totalTransferExpenses = React.useMemo(
    () => transferEntries.reduce((sum, item) => sum + item.amount, 0),
    [transferEntries]
  );

  // Daftar pemasukan kas tambahan shift (contoh: Tambahan Modal, Uang Receh)
  const [incomes, setIncomes] = React.useState<ShiftCashIncomeItem[]>([]);
  const [newIncName, setNewIncName] = React.useState<string>("");
  const [newIncQty, setNewIncQty] = React.useState<string>("");
  const [newIncAmount, setNewIncAmount] = React.useState<string>("");

  // Daftar pengeluaran shift (contoh: Es Batu, Sayur, dll.)
  const [expenses, setExpenses] = React.useState<ShiftExpenseItem[]>([]);
  const [newExpCategory, setNewExpCategory] = React.useState<string>("");
  const [newExpName, setNewExpName] = React.useState<string>("");
  const [newExpQty, setNewExpQty] = React.useState<string>("");
  const [newExpAmount, setNewExpAmount] = React.useState<string>("");

  const expenseCategorySummary = React.useMemo(
    () => summarizeShiftExpensesByCategory(expenses),
    [expenses]
  );

  const [isLoadingMetrics, setIsLoadingMetrics] = React.useState(false);
  const [isSaving, setIsSaving] = React.useState(false);
  const [btPaperSize, setBtPaperSize] =
    React.useState<ReceiptPaperSize>("58mm");
  const [btPrinterState, setBtPrinterState] =
    React.useState<BluetoothPrinterState>(() => getBluetoothPrinterState());

  React.useEffect(() => {
    const unsub = subscribeBluetoothPrinterState(setBtPrinterState);
    void tryReconnectSavedBluetoothPrinter();
    return unsub;
  }, []);

  const openingCash = React.useMemo(() => {
    const clean = openingCashInput.replace(/[^\d]/g, "");
    return clean ? Number.parseInt(clean, 10) : 0;
  }, [openingCashInput]);

  const actualClosingOverride = React.useMemo(() => {
    const clean = actualClosingCashInput.replace(/[^\d]/g, "");
    return clean ? Number.parseInt(clean, 10) : null;
  }, [actualClosingCashInput]);

  const {
    totalIncomes,
    totalExpenses,
    expectedClosingCash,
    actualClosingCash,
    cashDifference,
  } = React.useMemo(
    () =>
      calculateShiftCashSummary({
        openingCash,
        cashRevenue: metrics.cashRevenue,
        cashRefundTotal: metrics.cashRefundTotal,
        incomes,
        expenses,
        actualClosingCash: actualClosingOverride,
      }),
    [
      openingCash,
      metrics.cashRevenue,
      metrics.cashRefundTotal,
      incomes,
      expenses,
      actualClosingOverride,
    ]
  );

  async function handleRefreshMetrics(
    customStartLocal?: string,
    customEndLocal?: string
  ) {
    const startIso = fromLocalDatetimeInputWIB(
      customStartLocal ?? shiftStartLocal
    );
    const endIso = fromLocalDatetimeInputWIB(customEndLocal ?? shiftEndLocal);
    setIsLoadingMetrics(true);
    try {
      const res = await getShiftClosingPreviewAction({
        shiftStartIso: startIso,
        shiftEndIso: endIso,
      });
      if (!res.ok || !res.metrics) {
        toast.error(res.message);
        return;
      }
      setMetrics(res.metrics);
      setActiveReportNo("DRAFT");
      toast.success("Data transaksi shift berhasil diperbarui.");
    } finally {
      setIsLoadingMetrics(false);
    }
  }

  function handleApplyShiftPreset(preset: "today" | "morning" | "evening") {
    const now = new Date();
    const wibMs = now.getTime() + 7 * 60 * 60 * 1000;
    const wibDateStr = new Date(wibMs).toISOString().slice(0, 10);
    const nowLocalStr = new Date(wibMs).toISOString().slice(0, 16);

    let startStr = `${wibDateStr}T00:00`;
    let endStr = nowLocalStr;

    if (preset === "morning") {
      startStr = `${wibDateStr}T07:00`;
      endStr = `${wibDateStr}T15:00`;
    } else if (preset === "evening") {
      startStr = `${wibDateStr}T15:00`;
      endStr = nowLocalStr;
    }

    setShiftStartLocal(startStr);
    setShiftEndLocal(endStr);
    void handleRefreshMetrics(startStr, endStr);
  }

  function handleAddIncome() {
    const name = newIncName.trim();
    const qty = newIncQty.trim() || "1x";
    const amt = Number.parseInt(newIncAmount.replace(/[^\d]/g, ""), 10) || 0;

    if (!name) {
      toast.error(
        "Masukkan sumber/keterangan pemasukan kas terlebih dahulu (contoh: Tambahan Modal Receh)."
      );
      return;
    }
    if (amt <= 0) {
      toast.error("Masukkan nominal pemasukan Rupiah yang valid (> Rp 0).");
      return;
    }

    setIncomes((prev) => [
      ...prev,
      {
        id: `inc-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
        itemName: name,
        qtyLabel: qty,
        amount: amt,
      },
    ]);
    setNewIncName("");
    setNewIncQty("");
    setNewIncAmount("");
  }

  function handleRemoveIncome(id: string) {
    setIncomes((prev) => prev.filter((item) => item.id !== id));
  }

  function handleAddExpense() {
    const name = newExpName.trim();
    const qty = newExpQty.trim() || "1 pcs";
    const amt = Number.parseInt(newExpAmount.replace(/[^\d]/g, ""), 10) || 0;

    if (!isValidShiftExpenseCategory(newExpCategory)) {
      toast.error("Pilih kategori pengeluaran terlebih dahulu.");
      return;
    }
    if (!name) {
      toast.error(
        "Masukkan nama pengeluaran terlebih dahulu (contoh: Es Batu, Sayur)."
      );
      return;
    }
    if (amt <= 0) {
      toast.error("Masukkan nominal pengeluaran Rupiah yang valid (> Rp 0).");
      return;
    }

    setExpenses((prev) => [
      ...prev,
      {
        id: `exp-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
        category: newExpCategory,
        itemName: name,
        qtyLabel: qty,
        amount: amt,
      },
    ]);
    setNewExpCategory("");
    setNewExpName("");
    setNewExpQty("");
    setNewExpAmount("");
  }

  function handleRemoveExpense(id: string) {
    setExpenses((prev) => prev.filter((item) => item.id !== id));
  }

  async function handleSaveTransferBookkeeping() {
    const desc = newTfDesc.trim();
    const amt = Number.parseInt(newTfAmount.replace(/[^\d]/g, ""), 10) || 0;

    if (!isValidShiftExpenseCategory(newTfCategory)) {
      toast.error("Pilih kategori pengeluaran pembukuan terlebih dahulu.");
      return;
    }
    if (desc.length < 2) {
      toast.error("Masukkan keterangan pengeluaran transfer (minimal 2 karakter).");
      return;
    }
    if (amt <= 0) {
      toast.error("Masukkan nominal pengeluaran Rupiah yang valid (> Rp 0).");
      return;
    }

    setIsSavingTf(true);
    try {
      const res = await createTransferBookkeepingExpenseAction({
        category: newTfCategory,
        description: desc,
        amount: amt,
      });
      if (!res.ok || !res.entry) {
        toast.error(res.message);
        return;
      }
      setTransferEntries((prev) => [res.entry!, ...prev]);
      setNewTfCategory("");
      setNewTfDesc("");
      setNewTfAmount("");
      toast.success(res.message);
    } finally {
      setIsSavingTf(false);
    }
  }

  async function handleSaveAndPrint(shouldPrint: boolean) {
    if (!shiftInCashierName.trim() || !shiftOutCashierName.trim()) {
      toast.error("Nama Kasir Shift In dan Shift Out wajib diisi.");
      return;
    }

    if (expenses.some((item) => !isValidShiftExpenseCategory(item.category))) {
      toast.error(
        "Semua item pengeluaran wajib memiliki kategori yang valid sebelum disimpan."
      );
      return;
    }

    setIsSaving(true);
    try {
      const res = await saveShiftClosingReportAction({
        shiftInCashierName: shiftInCashierName.trim(),
        shiftOutCashierName: shiftOutCashierName.trim(),
        shiftStartIso: metrics.shiftStartIso,
        shiftEndIso: metrics.shiftEndIso,
        openingCash,
        actualClosingCash,
        closingNotes: closingNotes.trim(),
        incomes,
        expenses,
      });

      if (!res.ok || !res.report) {
        toast.error(res.message);
        return;
      }

      setActiveReportNo(res.report.reportNo);
      setMetrics(res.report.metrics);
      setRecentReports((prev) => [res.report!, ...prev.slice(0, 14)]);
      toast.success(res.message);

      if (shouldPrint) {
        setTimeout(() => {
          window.print();
        }, 250);
      }
    } finally {
      setIsSaving(false);
    }
  }

  function handleLoadSavedReport(report: SavedShiftClosingReport) {
    setShiftInCashierName(report.shiftInCashierName);
    setShiftOutCashierName(report.shiftOutCashierName);
    setShiftStartLocal(toLocalDatetimeInputWIB(report.shiftStartIso));
    setShiftEndLocal(toLocalDatetimeInputWIB(report.shiftEndIso));
    setOpeningCashInput(String(report.openingCash));
    setActualClosingCashInput(String(report.actualClosingCash));
    setClosingNotes(report.closingNotes);
    setIncomes(Array.isArray(report.incomes) ? report.incomes : []);
    setExpenses(Array.isArray(report.expenses) ? report.expenses : []);
    setMetrics(report.metrics);
    setActiveReportNo(report.reportNo);
    toast.info(`Laporan #${report.reportNo} dimuat ke pratinjau struk.`);
  }

  function buildCurrentShiftEscPosPayload() {
    return buildShiftClosingEscPosBytes({
      paperSize: btPaperSize,
      reportNo: activeReportNo,
      outletName: initialData.outlet.name,
      outletAddress: initialData.outlet.address,
      shiftInCashierName: shiftInCashierName.trim() || "-",
      shiftOutCashierName: shiftOutCashierName.trim() || "-",
      shiftStartIso: metrics.shiftStartIso,
      shiftEndIso: metrics.shiftEndIso,
      openingCash,
      cashRevenue: metrics.cashRevenue,
      qrisRevenue: metrics.qrisRevenue,
      cashRefundTotal: metrics.cashRefundTotal,
      totalIncomes,
      totalExpenses,
      expectedClosingCash,
      actualClosingCash,
      cashDifference,
      paidOrdersCount: metrics.paidOrders.length,
      netSales: metrics.netSales,
      incomes,
      expenses,
      transferBookkeepingEntries: transferEntries,
      closingNotes: closingNotes.trim(),
    });
  }

  async function handlePrintShiftBluetooth() {
    try {
      const payload = buildCurrentShiftEscPosPayload();
      const res = await printEscPosOverBluetooth(payload);
      toast.success(
        `Struk Tutupan Shift (${btPaperSize}) dikirim ke printer Bluetooth ${res.deviceName}.`
      );
    } catch (err) {
      toast.error(
        err instanceof Error
          ? err.message
          : "Gagal mencetak struk Tutupan Shift via Bluetooth."
      );
    }
  }

  function handlePrintShiftRawBt() {
    const payload = buildCurrentShiftEscPosPayload();
    triggerRawBtPrint(payload);
    toast.success(`Struk Tutupan Shift (${btPaperSize}) dikirim ke RawBT Android.`);
  }

  return (
    <div className="space-y-6">
      {/* CSS Khusus Cetak agar Saat Klik Print Hanya Struk Tutupan Shift yang Tercetak */}
      <style>{`
        @media print {
          body * {
            visibility: hidden !important;
          }
          #shift-closing-printable,
          #shift-closing-printable * {
            visibility: visible !important;
          }
          #shift-closing-printable {
            position: absolute !important;
            left: 0 !important;
            top: 0 !important;
            width: 80mm !important;
            max-width: 80mm !important;
            margin: 0 !important;
            padding: 2mm !important;
            border: none !important;
            box-shadow: none !important;
            background: #ffffff !important;
            color: #000000 !important;
          }
        }
      `}</style>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12 print:block">
        {/* KOLOM KIRI: FORM INPUT TUTUPAN SHIFT & PENGELUARAN (DISEMBUNYIKAN SAAT PRINT) */}
        <div className="space-y-4 lg:col-span-7 print:hidden">
          {/* 1. IDENTITAS PETUGAS SHIFT IN / SHIFT OUT & RENTANG WAKTU */}
          <Card>
            <CardHeader className="pb-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <CardTitle className="flex items-center gap-2 text-base">
                    <ClipboardCheck className="h-5 w-5 text-[#1B5E86]" />
                    1. Petugas Kasir Shift In &amp; Shift Out
                  </CardTitle>
                  <CardDescription>
                    Atur nama kasir yang menyerahkan shift (Shift In), kasir
                    penerima/penutup (Shift Out), dan rentang jam shift.
                  </CardDescription>
                </div>
                <Badge variant="outline" className="font-mono">
                  #{activeReportNo}
                </Badge>
              </div>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div className="space-y-1.5">
                  <label className="block text-xs font-bold text-slate-700 dark:text-slate-300">
                    Nama Kasir Shift In (Pembuka Shift)
                  </label>
                  <Input
                    value={shiftInCashierName}
                    onChange={(e) => setShiftInCashierName(e.target.value)}
                    placeholder="Nama kasir shift in..."
                  />
                  {initialData.staffNames.length > 0 && (
                    <div className="flex flex-wrap gap-1 pt-0.5">
                      {initialData.staffNames.map((n) => (
                        <button
                          key={`in-${n}`}
                          type="button"
                          onClick={() => setShiftInCashierName(n)}
                          className="rounded border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-2 py-0.5 text-[11px] font-medium text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-700"
                        >
                          {n}
                        </button>
                      ))}
                    </div>
                  )}
                </div>

                <div className="space-y-1.5">
                  <label className="block text-xs font-bold text-slate-700 dark:text-slate-300">
                    Nama Kasir Shift Out (Penutup / Penerima Shift)
                  </label>
                  <Input
                    value={shiftOutCashierName}
                    onChange={(e) => setShiftOutCashierName(e.target.value)}
                    placeholder="Nama kasir shift out..."
                  />
                  {initialData.staffNames.length > 0 && (
                    <div className="flex flex-wrap gap-1 pt-0.5">
                      {initialData.staffNames.map((n) => (
                        <button
                          key={`out-${n}`}
                          type="button"
                          onClick={() => setShiftOutCashierName(n)}
                          className="rounded border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-2 py-0.5 text-[11px] font-medium text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-700"
                        >
                          {n}
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              </div>

              {/* Pilih Cepat Jam Shift */}
              <div className="space-y-2 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/50 p-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="flex items-center gap-1.5 text-xs font-bold text-slate-700 dark:text-slate-300">
                    <Clock className="h-3.5 w-3.5 text-slate-500 dark:text-slate-400" />
                    Rentang Waktu Shift (WIB)
                  </span>
                  <div className="flex flex-wrap gap-1.5">
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      onClick={() => handleApplyShiftPreset("today")}
                    >
                      Hari Ini Penuh
                    </Button>
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      onClick={() => handleApplyShiftPreset("morning")}
                    >
                      Shift Pagi (07:00-15:00)
                    </Button>
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      onClick={() => handleApplyShiftPreset("evening")}
                    >
                      Shift Sore/Malam (15:00-Kini)
                    </Button>
                  </div>
                </div>

                <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                  <div>
                    <label className="mb-1 block text-[11px] font-medium text-slate-600 dark:text-slate-400">
                      Waktu Shift In (Mulai)
                    </label>
                    <Input
                      type="datetime-local"
                      value={shiftStartLocal}
                      onChange={(e) => setShiftStartLocal(e.target.value)}
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-[11px] font-medium text-slate-600 dark:text-slate-400">
                      Waktu Shift Out (Selesai)
                    </label>
                    <Input
                      type="datetime-local"
                      value={shiftEndLocal}
                      onChange={(e) => setShiftEndLocal(e.target.value)}
                    />
                  </div>
                  <div className="flex items-end">
                    <Button
                      type="button"
                      variant="secondary"
                      disabled={isLoadingMetrics}
                      onClick={() => void handleRefreshMetrics()}
                      className="w-full"
                    >
                      <RefreshCw
                        className={`mr-1.5 h-4 w-4 ${
                          isLoadingMetrics ? "animate-spin" : ""
                        }`}
                      />
                      {isLoadingMetrics ? "Memuat..." : "Tarik Data Shift"}
                    </Button>
                  </div>
                </div>
              </div>
            </CardContent>
          </Card>

          {/* 2. PEMASUKAN KAS TAMBAHAN DI SHIFT INI */}
          <Card>
            <CardHeader className="pb-3">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <CardTitle className="flex items-center gap-2 text-base">
                    <Wallet className="h-5 w-5 text-emerald-700 dark:text-emerald-400" />
                    2. Pemasukan Kas di Shift Ini (Modal Tambahan, Kembalian, dll.)
                  </CardTitle>
                  <CardDescription>
                    Catat uang tunai tambahan yang dimasukkan ke laci kasir di
                    luar transaksi penjualan. Otomatis menambah kas akhir
                    ekspektasi.
                  </CardDescription>
                </div>
                <Badge variant="success">
                  Total: +{formatRupiah(totalIncomes)}
                </Badge>
              </div>
            </CardHeader>
            <CardContent className="space-y-3">
              {/* Preset Cepat Pemasukan Kas */}
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                  Isi Cepat:
                </span>
                {[
                  { name: "Tambahan Modal / Uang Receh", qty: "1x", amount: "100000" },
                  { name: "Sisa Kembalian Belanja", qty: "1x", amount: "15000" },
                  { name: "Setoran Tunai Lainnya", qty: "1x", amount: "50000" },
                  { name: "Pelunasan Titipan / Piutang", qty: "1x", amount: "25000" },
                ].map((preset) => (
                  <button
                    key={preset.name}
                    type="button"
                    onClick={() => {
                      setNewIncName(preset.name);
                      setNewIncQty(preset.qty);
                      setNewIncAmount(preset.amount);
                    }}
                    className="rounded-lg border border-emerald-200 dark:border-emerald-800 bg-emerald-50/70 dark:bg-emerald-950/40 px-2.5 py-1 text-xs font-medium text-emerald-800 dark:text-emerald-300 hover:bg-emerald-100 dark:hover:bg-emerald-900/50"
                  >
                    + {preset.name}
                  </button>
                ))}
              </div>

              <div className="grid grid-cols-1 gap-2 sm:grid-cols-12">
                <div className="sm:col-span-5">
                  <Input
                    placeholder="Keterangan pemasukan (cth: Tambahan Modal Receh)"
                    value={newIncName}
                    onChange={(e) => setNewIncName(e.target.value)}
                  />
                </div>
                <div className="sm:col-span-3">
                  <Input
                    placeholder="Jml / Catatan (cth: 1x)"
                    value={newIncQty}
                    onChange={(e) => setNewIncQty(e.target.value)}
                  />
                </div>
                <div className="sm:col-span-4 flex gap-1.5">
                  <Input
                    type="number"
                    min={0}
                    step={1000}
                    placeholder="Nominal Rp"
                    value={newIncAmount}
                    onChange={(e) => setNewIncAmount(e.target.value)}
                  />
                  <Button
                    type="button"
                    onClick={handleAddIncome}
                    className="min-h-11 shrink-0 bg-emerald-700 text-white hover:bg-emerald-800"
                    aria-label="Tambah Pemasukan Kas"
                  >
                    <Plus className="h-4 w-4" />
                  </Button>
                </div>
              </div>

              {incomes.length === 0 ? (
                <div className="rounded-xl border border-dashed border-slate-200 dark:border-slate-700 py-4 text-center text-xs text-slate-500 dark:text-slate-400">
                  Belum ada pemasukan kas tambahan di shift ini. Tambahkan di
                  atas jika ada penambahan modal receh atau kas masuk lainnya.
                </div>
              ) : (
                <div className="divide-y divide-slate-200 dark:divide-slate-800 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
                  {incomes.map((inc, idx) => (
                    <div
                      key={inc.id}
                      className="flex items-center justify-between gap-2 px-3 py-2 text-sm"
                    >
                      <div>
                        <span className="font-semibold text-slate-900 dark:text-slate-100">
                          {idx + 1}. {inc.itemName}
                        </span>
                        <Badge variant="outline" className="ml-2 text-[11px]">
                          {inc.qtyLabel}
                        </Badge>
                      </div>
                      <div className="flex items-center gap-2">
                        <span className="font-bold text-emerald-700 dark:text-emerald-400">
                          + {formatRupiah(inc.amount)}
                        </span>
                        <button
                          type="button"
                          onClick={() => handleRemoveIncome(inc.id)}
                          className="rounded p-1 text-slate-400 hover:bg-red-50 dark:hover:bg-red-950/50 hover:text-red-600 dark:hover:text-red-400"
                          aria-label={`Hapus ${inc.itemName}`}
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </CardContent>
          </Card>

          {/* 3. PENGELUARAN OPERASIONAL SHIFT (ES BATU, SAYUR, DLL.) */}
          <Card>
            <CardHeader className="pb-3">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <CardTitle className="flex items-center gap-2 text-base">
                    <FileText className="h-5 w-5 text-[#1B5E86]" />
                    3. Pengeluaran Kas di Shift Ini (Es Batu, Sayur, dll.)
                  </CardTitle>
                  <CardDescription>
                    Catat belanja mendadak dari laci kasir selama shift
                    berlangsung. Otomatis memotong kas akhir ekspektasi.
                  </CardDescription>
                </div>
                <Badge variant="secondary">
                  Total: {formatRupiah(totalExpenses)}
                </Badge>
              </div>
            </CardHeader>
            <CardContent className="space-y-3">
              {/* Preset Cepat Pengeluaran */}
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                  Isi Cepat:
                </span>
                {SHIFT_EXPENSE_PRESETS.map((preset) => (
                  <button
                    key={preset.name}
                    type="button"
                    onClick={() => {
                      setNewExpCategory(preset.category);
                      setNewExpName(preset.name);
                      setNewExpQty(preset.qty);
                      setNewExpAmount(preset.amount);
                    }}
                    className="rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-2.5 py-1 text-xs font-medium text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-700"
                  >
                    + {preset.name} ({preset.qty})
                  </button>
                ))}
              </div>

              <div className="space-y-2">
                <select
                  aria-label="Kategori Pengeluaran"
                  value={newExpCategory}
                  onChange={(e) => setNewExpCategory(e.target.value)}
                  className="h-11 w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 text-sm text-slate-900 dark:text-slate-100"
                >
                  <option value="">-- Pilih Kategori Pengeluaran --</option>
                  {SHIFT_EXPENSE_CATEGORIES.map((category) => (
                    <option key={category} value={category}>
                      {category}
                    </option>
                  ))}
                </select>

                <div className="grid grid-cols-1 gap-2 sm:grid-cols-12">
                  <div className="sm:col-span-5">
                    <Input
                      placeholder="Nama barang (cth: Es Batu, Sayur)"
                      value={newExpName}
                      onChange={(e) => setNewExpName(e.target.value)}
                    />
                  </div>
                  <div className="sm:col-span-3">
                    <Input
                      placeholder="Jml (cth: 3 bar / 2 kg)"
                      value={newExpQty}
                      onChange={(e) => setNewExpQty(e.target.value)}
                    />
                  </div>
                  <div className="sm:col-span-4 flex gap-1.5">
                    <Input
                      type="number"
                      min={0}
                      step={1000}
                      placeholder="Nominal Rp"
                      value={newExpAmount}
                      onChange={(e) => setNewExpAmount(e.target.value)}
                    />
                    <Button
                      type="button"
                      onClick={handleAddExpense}
                      className="shrink-0 bg-[#1B5E86] text-white hover:bg-[#154B6B]"
                    >
                      <Plus className="h-4 w-4" />
                    </Button>
                  </div>
                </div>
              </div>

              {expenses.length === 0 ? (
                <div className="rounded-xl border border-dashed border-slate-200 dark:border-slate-700 py-4 text-center text-xs text-slate-500 dark:text-slate-400">
                  Belum ada pengeluaran kas di shift ini. Pilih kategori di
                  atas lalu tambahkan jika kasir membeli es batu, sayur,
                  transportasi, atau kebutuhan operasional lainnya.
                </div>
              ) : (
                <div className="space-y-2.5">
                  <div className="divide-y divide-slate-200 dark:divide-slate-800 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
                    {expenses.map((exp, idx) => (
                      <div
                        key={exp.id}
                        className="flex items-center justify-between gap-2 px-3 py-2 text-sm"
                      >
                        <div className="min-w-0">
                          {exp.category && (
                            <Badge
                              variant="secondary"
                              className="mr-2 mb-0.5 text-[11px]"
                            >
                              {exp.category}
                            </Badge>
                          )}
                          <span className="font-semibold text-slate-900 dark:text-slate-100">
                            {idx + 1}. {exp.itemName}
                          </span>
                          <Badge variant="outline" className="ml-2 text-[11px]">
                            {exp.qtyLabel}
                          </Badge>
                        </div>
                        <div className="flex shrink-0 items-center gap-2">
                          <span className="font-bold text-red-600 dark:text-red-400">
                            - {formatRupiah(exp.amount)}
                          </span>
                          <button
                            type="button"
                            onClick={() => handleRemoveExpense(exp.id)}
                            className="rounded p-1 text-slate-400 hover:bg-red-50 dark:hover:bg-red-950/50 hover:text-red-600 dark:hover:text-red-400"
                            aria-label={`Hapus ${exp.itemName}`}
                          >
                            <Trash2 className="h-4 w-4" />
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>

                  {expenseCategorySummary.length > 0 && (
                    <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/40 px-3 py-2.5">
                      <p className="mb-1.5 text-[11px] font-bold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                        Ringkasan per Kategori
                      </p>
                      <div className="flex flex-wrap gap-1.5">
                        {expenseCategorySummary.map((item) => (
                          <span
                            key={item.category}
                            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 py-1 text-xs text-slate-700 dark:text-slate-200"
                          >
                            <span className="font-medium">{item.category}</span>
                            <span className="text-[11px] text-slate-500 dark:text-slate-400">
                              ({item.count}x)
                            </span>
                            <span className="font-bold text-red-600 dark:text-red-400">
                              {formatRupiah(item.totalAmount)}
                            </span>
                          </span>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              )}
            </CardContent>
          </Card>

          {/* 4. REKONSILIASI KAS AWAL, KAS AKHIR, SELISIH & CATATAN PENUTUP */}
          <Card>
            <CardHeader className="pb-3">
              <CardTitle className="flex items-center gap-2 text-base">
                <Wallet className="h-5 w-5 text-[#1B5E86]" />
                4. Perhitungan Kas Awal, Kas Akhir &amp; Catatan Penutup
              </CardTitle>
              <CardDescription>
                Masukkan modal kas awal dan uang tunai fisik di laci saat tutup
                shift untuk melihat apakah ada selisih.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div className="space-y-1.5">
                  <label className="block text-xs font-bold text-slate-700 dark:text-slate-300">
                    Kas Awal / Modal Laci (Rp)
                  </label>
                  <Input
                    type="number"
                    min={0}
                    step={10000}
                    value={openingCashInput}
                    onChange={(e) => setOpeningCashInput(e.target.value)}
                  />
                  <div className="flex flex-wrap gap-1">
                    {[0, 100000, 300000, 500000].map((val) => (
                      <button
                        key={val}
                        type="button"
                        onClick={() => setOpeningCashInput(String(val))}
                        className="rounded border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-2 py-0.5 text-[11px] font-medium text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-700"
                      >
                        {formatRupiah(val)}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="space-y-1.5">
                  <label className="block text-xs font-bold text-slate-700 dark:text-slate-300">
                    Kas Akhir Aktual (Uang Fisik di Laci)
                  </label>
                  <Input
                    type="number"
                    min={0}
                    step={1000}
                    placeholder={String(expectedClosingCash)}
                    value={actualClosingCashInput}
                    onChange={(e) => setActualClosingCashInput(e.target.value)}
                  />
                  <button
                    type="button"
                    onClick={() =>
                      setActualClosingCashInput(String(expectedClosingCash))
                    }
                    className="rounded border border-emerald-200 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-950/50 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-800 dark:text-emerald-300 hover:bg-emerald-100 dark:hover:bg-emerald-900/60"
                  >
                    Isi Sesuai Ekspektasi ({formatRupiah(expectedClosingCash)})
                  </button>
                </div>
              </div>

              {/* Ringkasan Angka Kas & Selisih */}
              <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/80 dark:bg-slate-800/60 p-3.5 space-y-2 text-sm">
                <div className="flex justify-between text-slate-600 dark:text-slate-400">
                  <span>Kas Awal (Modal Laci)</span>
                  <span className="font-semibold text-slate-900 dark:text-slate-100">
                    {formatRupiah(openingCash)}
                  </span>
                </div>
                <div className="flex justify-between text-emerald-700 dark:text-emerald-400">
                  <span>
                    (+) Pembayaran Tunai Masuk ({metrics.cashOrderCount} order)
                  </span>
                  <span className="font-semibold">
                    + {formatRupiah(metrics.cashRevenue)}
                  </span>
                </div>
                <div className="flex justify-between text-emerald-700 dark:text-emerald-400">
                  <span>
                    (+) Pemasukan Kas Shift ({incomes.length} item masuk)
                  </span>
                  <span className="font-semibold">
                    + {formatRupiah(totalIncomes)}
                  </span>
                </div>
                <div className="flex justify-between text-sky-700 dark:text-sky-400">
                  <span>
                    (i) Pembayaran QRIS Masuk ({metrics.qrisOrderCount} order —
                    Non-Laci)
                  </span>
                  <span className="font-semibold">
                    {formatRupiah(metrics.qrisRevenue)}
                  </span>
                </div>
                {metrics.cashRefundTotal > 0 && (
                  <div className="flex justify-between text-red-600 dark:text-red-400">
                    <span>(-) Refund Tunai Pembatalan</span>
                    <span className="font-semibold">
                      - {formatRupiah(metrics.cashRefundTotal)}
                    </span>
                  </div>
                )}
                <div className="flex justify-between text-red-600 dark:text-red-400">
                  <span>
                    (-) Pengeluaran Shift ({expenses.length} item belanja)
                  </span>
                  <span className="font-semibold">
                    - {formatRupiah(totalExpenses)}
                  </span>
                </div>
                <div className="flex justify-between border-t border-slate-200 dark:border-slate-700 pt-2 font-bold text-slate-900 dark:text-slate-100">
                  <span>Total Kas Akhir Seharusnya di Laci</span>
                  <span>{formatRupiah(expectedClosingCash)}</span>
                </div>
                <div className="flex justify-between font-bold text-slate-900 dark:text-slate-100">
                  <span>Total Kas Fisik Aktual di Laci</span>
                  <span>{formatRupiah(actualClosingCash)}</span>
                </div>
                <div className="flex items-center justify-between border-t border-slate-200 dark:border-slate-700 pt-2">
                  <span className="font-extrabold text-slate-900 dark:text-slate-100">
                    Status Selisih Kas Laci
                  </span>
                  <Badge
                    variant={
                      cashDifference === 0
                        ? "success"
                        : cashDifference > 0
                          ? "warning"
                          : "destructive"
                    }
                    className="text-xs font-extrabold"
                  >
                    {cashDifference === 0
                      ? "PAS / TIDAK ADA SELISIH (Rp 0)"
                      : cashDifference > 0
                        ? `SELISIH LEBIH (+ ${formatRupiah(cashDifference)})`
                        : `SELISIH KURANG (- ${formatRupiah(Math.abs(cashDifference))})`}
                  </Badge>
                </div>
              </div>

              <div className="space-y-1.5">
                <label className="block text-xs font-bold text-slate-700 dark:text-slate-300">
                  Catatan Penutup Shift
                </label>
                <textarea
                  rows={2}
                  value={closingNotes}
                  onChange={(e) => setClosingNotes(e.target.value)}
                  placeholder="Tulis catatan serah terima shift, kendala, atau keterangan selisih..."
                  className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 p-2.5 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500"
                />
              </div>

              <div className="space-y-2">
                <div className="flex flex-col gap-2 sm:flex-row">
                  <Button
                    type="button"
                    disabled={isSaving}
                    onClick={() => void handleSaveAndPrint(true)}
                    className="min-h-12 flex-1 bg-emerald-700 text-sm font-bold text-white hover:bg-emerald-800"
                  >
                    <Printer className="mr-2 h-4 w-4" />
                    {isSaving
                      ? "Menyimpan..."
                      : "Simpan Tutupan Shift & Cetak Struk"}
                  </Button>
                  <Button
                    type="button"
                    variant="outline"
                    disabled={isSaving}
                    onClick={() => window.print()}
                    className="min-h-12"
                  >
                    <Printer className="mr-1.5 h-4 w-4" />
                    Cetak Browser / PDF
                  </Button>
                </div>

                {/* Cetak Thermal Bluetooth & RawBT untuk Struk Tutupan Shift */}
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/40 p-2.5">
                  <div className="flex items-center gap-1.5">
                    <Button
                      type="button"
                      size="sm"
                      variant={btPaperSize === "58mm" ? "default" : "outline"}
                      className="min-h-10"
                      onClick={() => setBtPaperSize("58mm")}
                    >
                      58mm
                    </Button>
                    <Button
                      type="button"
                      size="sm"
                      variant={btPaperSize === "80mm" ? "default" : "outline"}
                      className="min-h-10"
                      onClick={() => setBtPaperSize("80mm")}
                    >
                      80mm
                    </Button>
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5">
                    <Button
                      type="button"
                      size="sm"
                      disabled={
                        isSaving ||
                        btPrinterState.status === "connecting" ||
                        btPrinterState.status === "printing"
                      }
                      onClick={() => void handlePrintShiftBluetooth()}
                      className="min-h-10 bg-blue-600 text-white hover:bg-blue-700"
                    >
                      <Bluetooth className="mr-1.5 h-4 w-4" />
                      {btPrinterState.status === "printing"
                        ? "Mencetak..."
                        : btPrinterState.status === "connected"
                          ? `Cetak Bluetooth (${btPrinterState.deviceName})`
                          : "Hubungkan & Cetak Bluetooth"}
                    </Button>
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      disabled={isSaving}
                      onClick={handlePrintShiftRawBt}
                      className="min-h-10"
                    >
                      <Smartphone className="mr-1.5 h-4 w-4" />
                      RawBT (Android)
                    </Button>
                  </div>
                </div>
              </div>
            </CardContent>
          </Card>

          {/* 4. RIWAYAT TUTUPAN SHIFT SEBELUMNYA */}
          {recentReports.length > 0 && (
            <Card>
              <CardHeader className="pb-3">
                <CardTitle className="flex items-center gap-2 text-base">
                  <History className="h-4 w-4 text-slate-600 dark:text-slate-400" />
                  Riwayat Tutupan Shift Terakhir ({recentReports.length})
                </CardTitle>
              </CardHeader>
              <CardContent>
                <div className="divide-y divide-slate-200 dark:divide-slate-800 rounded-xl border border-slate-200 dark:border-slate-800">
                  {recentReports.map((rep) => (
                    <div
                      key={rep.reportId}
                      className="flex flex-wrap items-center justify-between gap-2 p-3 text-xs"
                    >
                      <div>
                        <p className="font-bold text-slate-900 dark:text-slate-100">
                          #{rep.reportNo} &bull; {rep.shiftInCashierName} &rarr;{" "}
                          {rep.shiftOutCashierName}
                        </p>
                        <p className="text-slate-500 dark:text-slate-400">
                          Ditutup: {formatDateTimeWIB(rep.closedAtIso)} &bull;
                          Kas Akhir: {formatRupiah(rep.actualClosingCash)} (
                          {rep.cashDifference === 0
                            ? "Pas"
                            : rep.cashDifference > 0
                              ? `+${formatRupiah(rep.cashDifference)}`
                              : `-${formatRupiah(Math.abs(rep.cashDifference))}`}
                          )
                        </p>
                      </div>
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        onClick={() => handleLoadSavedReport(rep)}
                      >
                        <CheckCircle2 className="mr-1.5 h-3.5 w-3.5" />
                        Lihat &amp; Cetak Struk
                      </Button>
                    </div>
                  ))}
                </div>
              </CardContent>
            </Card>
          )}

          {/* 5. INPUT PEMBUKUAN (PENGELUARAN VIA TRANSFER / TF — LANGSUNG KE BACKEND ADMIN, TIDAK MEMOTONG KAS LACI) */}
          <Card className="border-sky-200 dark:border-sky-900/70">
            <CardHeader className="pb-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <CardTitle className="flex items-center gap-2 text-base">
                    <BookOpen className="h-5 w-5 text-[#1B5E86]" />
                    5. Input Pembukuan (Pengeluaran Transfer / TF)
                  </CardTitle>
                  <CardDescription>
                    Khusus pengeluaran lewat <strong>Transfer (TF)</strong>. Langsung
                    tersimpan ke Pembukuan Backend Admin (Jurnal, Laba Rugi, Arus Kas)
                    dan <strong>tidak memengaruhi hitungan kas laci</strong> di Bagian 4.
                  </CardDescription>
                </div>
                <Badge variant="outline" className="border-sky-300 text-sky-800 dark:border-sky-700 dark:text-sky-300">
                  Total TF: {formatRupiah(totalTransferExpenses)}
                </Badge>
              </div>
            </CardHeader>
            <CardContent className="space-y-3">
              <div className="space-y-2">
                <select
                  aria-label="Kategori Input Pembukuan Transfer"
                  value={newTfCategory}
                  onChange={(e) => setNewTfCategory(e.target.value)}
                  disabled={isSavingTf}
                  className="h-11 w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 text-sm text-slate-900 dark:text-slate-100"
                >
                  <option value="">-- Pilih Kategori Pengeluaran (TF) --</option>
                  {SHIFT_EXPENSE_CATEGORIES.map((category) => (
                    <option key={category} value={category}>
                      {category}
                    </option>
                  ))}
                </select>

                <div className="grid grid-cols-1 gap-2 sm:grid-cols-12">
                  <div className="sm:col-span-6">
                    <Input
                      placeholder="Keterangan transfer (cth: Belanja supplier daging, Listrik)"
                      value={newTfDesc}
                      disabled={isSavingTf}
                      onChange={(e) => setNewTfDesc(e.target.value)}
                    />
                  </div>
                  <div className="sm:col-span-6 flex gap-1.5">
                    <Input
                      type="number"
                      min={0}
                      step={1000}
                      placeholder="Nominal TF (Rp)"
                      value={newTfAmount}
                      disabled={isSavingTf}
                      onChange={(e) => setNewTfAmount(e.target.value)}
                    />
                    <Button
                      type="button"
                      disabled={isSavingTf}
                      onClick={() => void handleSaveTransferBookkeeping()}
                      className="min-h-11 shrink-0 bg-[#1B5E86] text-white hover:bg-[#154B6B]"
                    >
                      <Plus className="mr-1.5 h-4 w-4" />
                      {isSavingTf ? "Menyimpan..." : "Simpan ke Pembukuan"}
                    </Button>
                  </div>
                </div>
              </div>

              {transferEntries.length === 0 ? (
                <div className="rounded-xl border border-dashed border-slate-200 dark:border-slate-700 py-4 text-center text-xs text-slate-500 dark:text-slate-400">
                  Belum ada Input Pembukuan (TF) hari ini. Setiap simpan langsung masuk ke Backend Admin tanpa mengubah nominal penerimaan maupun kas laci.
                </div>
              ) : (
                <div className="divide-y divide-slate-200 dark:divide-slate-800 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
                  {transferEntries.map((entry) => (
                    <div
                      key={entry.id}
                      className="flex flex-wrap items-center justify-between gap-2 px-3 py-2.5 text-sm"
                    >
                      <div className="min-w-0 space-y-0.5">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <Badge variant="secondary" className="text-[11px]">
                            {entry.category}
                          </Badge>
                          <span className="font-mono text-[11px] font-semibold text-sky-700 dark:text-sky-400">
                            {entry.journalNo}
                          </span>
                        </div>
                        <p className="font-semibold text-slate-900 dark:text-slate-100">
                          {entry.description}
                        </p>
                        <p className="text-[11px] text-slate-500 dark:text-slate-400">
                          {formatDateTimeWIB(entry.createdAt)} &bull; Oleh:{" "}
                          {entry.actorName}
                        </p>
                      </div>
                      <span className="font-bold text-slate-900 dark:text-slate-100">
                        {formatRupiah(entry.amount)}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </CardContent>
          </Card>
        </div>

        {/* KOLOM KANAN: PRATINJAU STRUK TUTUPAN SHIFT THERMAL (TERCETAK SAAT PRINT) */}
        <div className="lg:col-span-5">
          <div
            id="shift-closing-printable"
            className="mx-auto w-full max-w-[380px] rounded-2xl border-2 border-slate-900 dark:border-slate-700 bg-white p-5 font-mono text-xs text-black shadow-md"
          >
            {/* HEADER STRUK TUTUPAN SHIFT */}
            <div className="border-b-2 border-dashed border-black pb-3 text-center">
              <p className="text-sm font-black uppercase tracking-wider">
                1621 GROUP — {initialData.outlet.name}
              </p>
              {initialData.outlet.address && (
                <p className="mt-0.5 text-[10px] leading-snug">
                  {initialData.outlet.address}
                </p>
              )}
              <div className="mt-2 inline-block rounded border border-black px-2.5 py-0.5 text-[11px] font-black uppercase">
                STRUK LAPORAN TUTUPAN SHIFT
              </div>
              <p className="mt-1 text-[10px]">No: #{activeReportNo}</p>
            </div>

            {/* BAGIAN 1: PETUGAS SHIFT IN & SHIFT OUT */}
            <div className="space-y-1 border-b border-dashed border-black py-2.5 text-[11px]">
              <div className="flex justify-between">
                <span>Kasir Shift In:</span>
                <strong className="text-right">
                  {shiftInCashierName || "-"}
                </strong>
              </div>
              <div className="flex justify-between">
                <span>Kasir Shift Out:</span>
                <strong className="text-right">
                  {shiftOutCashierName || "-"}
                </strong>
              </div>
              <div className="flex justify-between">
                <span>Mulai Shift:</span>
                <span>{formatDateTimeWIB(metrics.shiftStartIso)}</span>
              </div>
              <div className="flex justify-between">
                <span>Tutup Shift:</span>
                <span>{formatDateTimeWIB(metrics.shiftEndIso)}</span>
              </div>
            </div>

            {/* BAGIAN 2: REKONSILIASI KAS LACI & SELISIH */}
            <div className="space-y-1 border-b border-dashed border-black py-2.5 text-[11px]">
              <p className="font-black uppercase underline">
                A. PERHITUNGAN KAS &amp; PEMBAYARAN
              </p>
              <div className="flex justify-between">
                <span>Kas Awal (Modal Laci):</span>
                <span>{formatRupiah(openingCash)}</span>
              </div>
              <div className="flex justify-between">
                <span>(+) Bayar Tunai ({metrics.cashOrderCount}x):</span>
                <span>{formatRupiah(metrics.cashRevenue)}</span>
              </div>
              <div className="flex justify-between">
                <span>(+) Pemasukan Kas Shift ({incomes.length}x):</span>
                <span>{formatRupiah(totalIncomes)}</span>
              </div>
              <div className="flex justify-between">
                <span>(i) Bayar QRIS ({metrics.qrisOrderCount}x):</span>
                <span>{formatRupiah(metrics.qrisRevenue)}</span>
              </div>
              {metrics.cashRefundTotal > 0 && (
                <div className="flex justify-between">
                  <span>(-) Refund Tunai:</span>
                  <span>-{formatRupiah(metrics.cashRefundTotal)}</span>
                </div>
              )}
              <div className="flex justify-between">
                <span>(-) Pengeluaran Shift ({expenses.length}x):</span>
                <span>-{formatRupiah(totalExpenses)}</span>
              </div>

              <div className="mt-1.5 border-t border-dotted border-black pt-1.5">
                <div className="flex justify-between font-bold">
                  <span>Total Kas Akhir (Sistem):</span>
                  <span>{formatRupiah(expectedClosingCash)}</span>
                </div>
                <div className="flex justify-between font-bold">
                  <span>Kas Akhir Fisik (Aktual):</span>
                  <span>{formatRupiah(actualClosingCash)}</span>
                </div>
                <div className="flex justify-between font-black">
                  <span>Selisih Kas Laci:</span>
                  <span>
                    {cashDifference === 0
                      ? "PAS (Rp 0)"
                      : cashDifference > 0
                        ? `LEBIH +${formatRupiah(cashDifference)}`
                        : `KURANG -${formatRupiah(Math.abs(cashDifference))}`}
                  </span>
                </div>
              </div>
            </div>

            {/* BAGIAN 3: PEMBAYARAN SELF-ORDER VS ORDER MANUAL KASIR */}
            <div className="space-y-1 border-b border-dashed border-black py-2.5 text-[11px]">
              <p className="font-black uppercase underline">
                B. SELF-ORDER MEJA VS KASIR MANUAL
              </p>
              <div className="flex justify-between font-bold">
                <span>1. Self-Order QR ({metrics.selfOrderCount} trx):</span>
                <span>{formatRupiah(metrics.selfOrderTotal)}</span>
              </div>
              <div className="flex justify-between pl-3 text-[10px]">
                <span>- via QRIS Meja:</span>
                <span>{formatRupiah(metrics.selfOrderQrisTotal)}</span>
              </div>
              <div className="flex justify-between pl-3 text-[10px]">
                <span>- via Tunai Kasir:</span>
                <span>{formatRupiah(metrics.selfOrderCashTotal)}</span>
              </div>

              <div className="flex justify-between pt-1 font-bold">
                <span>2. Order Manual ({metrics.manualOrderCount} trx):</span>
                <span>{formatRupiah(metrics.manualOrderTotal)}</span>
              </div>
              <div className="flex justify-between pl-3 text-[10px]">
                <span>- via QRIS Kasir:</span>
                <span>{formatRupiah(metrics.manualOrderQrisTotal)}</span>
              </div>
              <div className="flex justify-between pl-3 text-[10px]">
                <span>- via Tunai Kasir:</span>
                <span>{formatRupiah(metrics.manualOrderCashTotal)}</span>
              </div>

              <div className="mt-1 flex justify-between border-t border-dotted border-black pt-1 font-black">
                <span>
                  TOTAL OMZET BERSIH ({metrics.paidOrders.length} trx):
                </span>
                <span>{formatRupiah(metrics.netSales)}</span>
              </div>
            </div>

            {/* BAGIAN 4A: RINCIAN PEMASUKAN KAS SHIFT */}
            <div className="space-y-1 border-b border-dashed border-black py-2.5 text-[11px]">
              <p className="font-black uppercase underline">
                C. PEMASUKAN KAS DI SHIFT INI ({incomes.length})
              </p>
              {incomes.length === 0 ? (
                <p className="text-[10px] italic">
                  Tidak ada pemasukan kas tambahan di shift ini.
                </p>
              ) : (
                <>
                  {incomes.map((inc, idx) => (
                    <div key={inc.id} className="flex justify-between">
                      <span>
                        {idx + 1}. {inc.itemName} ({inc.qtyLabel})
                      </span>
                      <span>+{formatRupiah(inc.amount)}</span>
                    </div>
                  ))}
                  <div className="flex justify-between border-t border-dotted border-black pt-1 font-bold">
                    <span>Total Pemasukan Kas Shift:</span>
                    <span>+{formatRupiah(totalIncomes)}</span>
                  </div>
                </>
              )}
            </div>

            {/* BAGIAN 4B: RINCIAN PENGELUARAN SHIFT (ES BATU, SAYUR, DLL.) */}
            <div className="space-y-1 border-b border-dashed border-black py-2.5 text-[11px]">
              <p className="font-black uppercase underline">
                D. PENGELUARAN DI SHIFT INI ({expenses.length})
              </p>
              {expenses.length === 0 ? (
                <p className="text-[10px] italic">
                  Tidak ada pengeluaran kas di shift ini.
                </p>
              ) : (
                <>
                  {expenses.map((exp, idx) => (
                    <div key={exp.id} className="space-y-0.5">
                      <div className="flex justify-between">
                        <span>
                          {idx + 1}. {exp.itemName} ({exp.qtyLabel})
                        </span>
                        <span>{formatRupiah(exp.amount)}</span>
                      </div>
                      {exp.category && (
                        <div className="pl-3 text-[10px] text-zinc-700">
                          Kategori: {exp.category}
                        </div>
                      )}
                    </div>
                  ))}
                  {expenseCategorySummary.length > 0 && (
                    <div className="mt-1 border-t border-dotted border-black pt-1 text-[10px]">
                      <p className="font-bold">Rekap per Kategori:</p>
                      {expenseCategorySummary.map((cat) => (
                        <div key={cat.category} className="flex justify-between">
                          <span>
                            - {cat.category} ({cat.count}x)
                          </span>
                          <span>{formatRupiah(cat.totalAmount)}</span>
                        </div>
                      ))}
                    </div>
                  )}
                  <div className="flex justify-between border-t border-dotted border-black pt-1 font-bold">
                    <span>Total Pengeluaran Shift:</span>
                    <span>{formatRupiah(totalExpenses)}</span>
                  </div>
                </>
              )}
            </div>

            {transferEntries.length > 0 && (
              <div className="space-y-1 border-b border-dashed border-black py-2.5 text-[11px]">
                <p className="font-black uppercase underline">
                  INFO PENGELUARAN TF — NON-LACI ({transferEntries.length})
                </p>
                <p className="text-[10px] italic text-zinc-700">
                  Masuk Pembukuan Admin, tidak memotong kas laci.
                </p>
                {transferEntries.map((entry, idx) => (
                  <div key={entry.id} className="space-y-0.5">
                    <div className="flex justify-between">
                      <span>
                        {idx + 1}. {entry.description}
                      </span>
                      <span>{formatRupiah(entry.amount)}</span>
                    </div>
                    <div className="pl-3 text-[10px] text-zinc-700">
                      [{entry.category}] &bull; {entry.journalNo}
                    </div>
                  </div>
                ))}
                <div className="flex justify-between border-t border-dotted border-black pt-1 font-bold">
                  <span>Total Pengeluaran TF (Non-Laci):</span>
                  <span>{formatRupiah(totalTransferExpenses)}</span>
                </div>
              </div>
            )}

            {/* BAGIAN 5: RINGKASAN SEMUA TRANSAKSI SHIFT */}
            <div className="space-y-1 border-b border-dashed border-black py-2.5 text-[11px]">
              <p className="font-black uppercase underline">
                E. RINGKASAN TRANSAKSI ({metrics.paidOrders.length} ORDER)
              </p>
              {metrics.paidOrders.length === 0 ? (
                <p className="text-[10px] italic">
                  Belum ada transaksi lunas pada rentang shift ini.
                </p>
              ) : (
                <div className="space-y-1.5">
                  {metrics.paidOrders.map((ord) => (
                    <div
                      key={ord.id}
                      className="border-b border-dotted border-slate-300 pb-1 last:border-none"
                    >
                      <div className="flex justify-between font-bold">
                        <span>
                          #{ord.orderNo.slice(-4)} • {ord.tableName} (
                          {ord.source === "customer_qr" ? "Self" : "Kasir"}/
                          {ord.paymentMethod.toUpperCase()})
                        </span>
                        <span>{formatRupiah(ord.total)}</span>
                      </div>
                      <p className="text-[10px] leading-tight text-slate-700">
                        {formatTimeWIB(ord.createdAt)} — {ord.itemsSummary}
                      </p>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* BAGIAN 6: DAFTAR PEMBATALAN / REFUND (JIKA ADA) */}
            <div className="space-y-1 border-b border-dashed border-black py-2.5 text-[11px]">
              <p className="font-black uppercase underline">
                F. PEMBATALAN &amp; REFUND ({metrics.cancelledOrders.length})
              </p>
              {metrics.cancelledOrders.length === 0 ? (
                <p className="text-[10px] italic">
                  Tidak ada pembatalan pesanan di shift ini.
                </p>
              ) : (
                <div className="space-y-1.5">
                  {metrics.cancelledOrders.map((canc) => (
                    <div
                      key={canc.id}
                      className="border-b border-dotted border-slate-300 pb-1 last:border-none"
                    >
                      <div className="flex justify-between font-bold">
                        <span>
                          #{canc.orderNo.slice(-4)} • {canc.tableName} (
                          {canc.status.toUpperCase()})
                        </span>
                        <span>{formatRupiah(canc.total)}</span>
                      </div>
                      <p className="text-[10px] leading-tight">
                        Alasan: {canc.cancelReason}
                        {canc.refundAmount > 0
                          ? ` • Refund: ${formatRupiah(canc.refundAmount)}`
                          : ""}
                      </p>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* BAGIAN 7: CATATAN PENUTUP & TANDA TANGAN SERAH TERIMA */}
            <div className="space-y-2 pt-2.5 text-[11px]">
              <div>
                <p className="font-black uppercase underline">
                  G. CATATAN PENUTUP SHIFT:
                </p>
                <p className="mt-0.5 text-[10px] leading-snug">
                  {closingNotes || "-"}
                </p>
              </div>

              <div className="grid grid-cols-2 gap-4 pt-4 text-center text-[10px]">
                <div>
                  <p className="font-bold">Kasir Shift In</p>
                  <div className="h-12" />
                  <p className="border-t border-black pt-1 font-bold">
                    ({shiftInCashierName || "................"})
                  </p>
                </div>
                <div>
                  <p className="font-bold">Kasir Shift Out</p>
                  <div className="h-12" />
                  <p className="border-t border-black pt-1 font-bold">
                    ({shiftOutCashierName || "................"})
                  </p>
                </div>
              </div>

              <p className="pt-2 text-center text-[10px]">
                Dicetak: {formatDateTimeWIB(new Date().toISOString())} WIB
              </p>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

