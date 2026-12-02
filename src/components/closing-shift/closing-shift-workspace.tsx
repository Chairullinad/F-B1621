"use client";

import * as React from "react";
import Link from "next/link";
import {
  ArrowDownCircle,
  ArrowUpCircle,
  Bluetooth,
  BookOpen,
  CheckCircle2,
  ClipboardCheck,
  Clock,
  FileText,
  History,
  LayoutGrid,
  Plus,
  Printer,
  RefreshCw,
  Save,
  Smartphone,
  Tag,
  Trash2,
  Wallet,
  X,
} from "lucide-react";
import { toast } from "sonner";
import { ClosingShiftReceiptPreview } from "@/components/closing-shift/closing-shift-receipt-preview";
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
import { formatDateTimeWIB } from "@/lib/datetime";
import {
  buildShiftClosingEscPosBytes,
  type ReceiptPaperSize,
} from "@/lib/escpos";
import { formatRupiah } from "@/lib/money";
import {
  calculateShiftCashSummary,
  isValidExpenseCategoryName,
  summarizeShiftExpensesByCategory,
  type ShiftExpenseCategory,
  type ShiftExpenseCategoryOption,
  type TransferBookkeepingEntryView,
} from "@/lib/shift-closing";
import {
  createShiftExpenseCategoryAction,
  createTransferBookkeepingExpenseAction,
  deleteShiftExpenseCategoryAction,
  getShiftClosingPreviewAction,
  saveShiftClosingReportAction,
  saveShiftDraftAction,
  type SavedShiftClosingReport,
  type ShiftCashIncomeItem,
  type ShiftClosingWorkspaceData,
  type ShiftExpenseItem,
  type ShiftTransactionMetrics,
} from "@/server/cashier-shift";

export type ClosingShiftView =
  | "all"
  | "kas"
  | "pemasukan"
  | "pengeluaran"
  | "pembukuan";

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

const SUBMENU_TABS: ReadonlyArray<{
  key: ClosingShiftView;
  href: string;
  label: string;
}> = [
  { key: "all", href: "/closing-shift", label: "All (Ringkasan & Struk)" },
  {
    key: "kas",
    href: "/closing-shift/kas",
    label: "Kas Awal, Kas Akhir & Penutup",
  },
  {
    key: "pemasukan",
    href: "/closing-shift/pemasukan",
    label: "Pemasukan Kas",
  },
  {
    key: "pengeluaran",
    href: "/closing-shift/pengeluaran",
    label: "Pengeluaran Kas",
  },
  {
    key: "pembukuan",
    href: "/closing-shift/pembukuan",
    label: "Input Pembukuan",
  },
];

function toLocalDatetimeInputWIB(isoString: string): string {
  const d = new Date(isoString);
  const wibMs = d.getTime() + 7 * 60 * 60 * 1000;
  return new Date(wibMs).toISOString().slice(0, 16);
}

function fromLocalDatetimeInputWIB(localValue: string): string {
  if (!localValue) return new Date().toISOString();
  return new Date(`${localValue}:00+07:00`).toISOString();
}

export function ClosingShiftWorkspace({
  initialData,
  activeView = "all",
}: {
  initialData: ShiftClosingWorkspaceData;
  activeView?: ClosingShiftView;
}) {
  const draft = initialData.activeDraft;

  const [shiftInCashierName, setShiftInCashierName] = React.useState(
    draft.shiftInCashierName
  );
  const [shiftOutCashierName, setShiftOutCashierName] = React.useState(
    draft.shiftOutCashierName
  );
  const [shiftStartLocal, setShiftStartLocal] = React.useState(() =>
    toLocalDatetimeInputWIB(draft.shiftStartIso)
  );
  const [shiftEndLocal, setShiftEndLocal] = React.useState(() =>
    toLocalDatetimeInputWIB(
      draft.shiftEndIso ?? initialData.currentMetrics.shiftEndIso
    )
  );
  const [hasExplicitEndTime, setHasExplicitEndTime] = React.useState<boolean>(
    Boolean(draft.shiftEndIso)
  );

  const [metrics, setMetrics] = React.useState<ShiftTransactionMetrics>(
    initialData.currentMetrics
  );
  const [recentReports, setRecentReports] = React.useState<
    SavedShiftClosingReport[]
  >(initialData.recentReports);
  const [activeReportNo, setActiveReportNo] = React.useState<string>("DRAFT");
  const [draftUpdatedAt, setDraftUpdatedAt] = React.useState<string | null>(
    draft.updatedAt
  );
  const [draftUpdatedBy, setDraftUpdatedBy] = React.useState<string | null>(
    draft.updatedByName
  );

  const [openingCashInput, setOpeningCashInput] = React.useState<string>(
    String(draft.openingCash ?? 0)
  );
  const [actualClosingCashInput, setActualClosingCashInput] =
    React.useState<string>(
      draft.actualClosingCash !== null ? String(draft.actualClosingCash) : ""
    );
  const [closingNotes, setClosingNotes] = React.useState<string>(
    draft.closingNotes
  );

  // Pemasukan Kas di Shift Ini
  const [incomes, setIncomes] = React.useState<ShiftCashIncomeItem[]>(
    draft.incomes
  );
  const [newIncName, setNewIncName] = React.useState<string>("");
  const [newIncQty, setNewIncQty] = React.useState<string>("");
  const [newIncAmount, setNewIncAmount] = React.useState<string>("");

  // Pengeluaran Kas di Shift Ini
  const [expenses, setExpenses] = React.useState<ShiftExpenseItem[]>(
    draft.expenses
  );
  const [newExpCategory, setNewExpCategory] = React.useState<string>("");
  const [newExpName, setNewExpName] = React.useState<string>("");
  const [newExpQty, setNewExpQty] = React.useState<string>("");
  const [newExpAmount, setNewExpAmount] = React.useState<string>("");

  // Input Pembukuan (Transfer / TF — masuk ke accounting_journals, tidak memotong laci)
  const [transferEntries, setTransferEntries] = React.useState<
    TransferBookkeepingEntryView[]
  >(initialData.transferBookkeepingEntries);
  const [newTfCategory, setNewTfCategory] = React.useState<string>("");
  const [newTfDesc, setNewTfDesc] = React.useState<string>("");
  const [newTfAmount, setNewTfAmount] = React.useState<string>("");

  const [isLoadingMetrics, setIsLoadingMetrics] = React.useState(false);
  const [isSavingDraft, setIsSavingDraft] = React.useState(false);
  const [isSaving, setIsSaving] = React.useState(false);
  const [isSavingTf, setIsSavingTf] = React.useState(false);

  const [expenseCategories, setExpenseCategories] = React.useState<
    ShiftExpenseCategoryOption[]
  >(initialData.expenseCategories);
  const [showExpenseCategoryModal, setShowExpenseCategoryModal] =
    React.useState(false);
  const [newExpenseCategoryName, setNewExpenseCategoryName] =
    React.useState("");
  const [isManagingExpenseCategory, setIsManagingExpenseCategory] =
    React.useState(false);

  const [btPaperSize, setBtPaperSize] =
    React.useState<ReceiptPaperSize>("58mm");
  const [btPrinterState, setBtPrinterState] =
    React.useState<BluetoothPrinterState>(() => getBluetoothPrinterState());

  // Sinkronkan state ketika navigasi antar submenu memuat server prop baru
  React.useEffect(() => {
    const nextDraft = initialData.activeDraft;
    setShiftInCashierName(nextDraft.shiftInCashierName);
    setShiftOutCashierName(nextDraft.shiftOutCashierName);
    setShiftStartLocal(toLocalDatetimeInputWIB(nextDraft.shiftStartIso));
    setShiftEndLocal(
      toLocalDatetimeInputWIB(
        nextDraft.shiftEndIso ?? initialData.currentMetrics.shiftEndIso
      )
    );
    setHasExplicitEndTime(Boolean(nextDraft.shiftEndIso));
    setOpeningCashInput(String(nextDraft.openingCash ?? 0));
    setActualClosingCashInput(
      nextDraft.actualClosingCash !== null
        ? String(nextDraft.actualClosingCash)
        : ""
    );
    setClosingNotes(nextDraft.closingNotes);
    setIncomes(nextDraft.incomes);
    setExpenses(nextDraft.expenses);
    setDraftUpdatedAt(nextDraft.updatedAt);
    setDraftUpdatedBy(nextDraft.updatedByName);
    setMetrics(initialData.currentMetrics);
    setRecentReports(initialData.recentReports);
    setTransferEntries(initialData.transferBookkeepingEntries);
    setExpenseCategories(initialData.expenseCategories);
  }, [initialData]);

  React.useEffect(() => {
    const unsub = subscribeBluetoothPrinterState(setBtPrinterState);
    void tryReconnectSavedBluetoothPrinter();
    return unsub;
  }, []);

  const expenseCategorySummary = React.useMemo(
    () =>
      summarizeShiftExpensesByCategory(
        expenses,
        expenseCategories.map((cat) => cat.name)
      ),
    [expenses, expenseCategories]
  );

  const totalTransferExpenses = React.useMemo(
    () => transferEntries.reduce((sum, item) => sum + item.amount, 0),
    [transferEntries]
  );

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

  async function persistDraftToServer(overrides?: {
    incomes?: ShiftCashIncomeItem[];
    expenses?: ShiftExpenseItem[];
    shiftStartIso?: string;
    shiftEndIso?: string | null;
    successMessage?: string;
  }) {
    setIsSavingDraft(true);
    try {
      const startIso =
        overrides?.shiftStartIso ?? fromLocalDatetimeInputWIB(shiftStartLocal);
      const endIso =
        overrides?.shiftEndIso !== undefined
          ? overrides.shiftEndIso
          : hasExplicitEndTime
            ? fromLocalDatetimeInputWIB(shiftEndLocal)
            : null;

      const res = await saveShiftDraftAction({
        shiftInCashierName: shiftInCashierName.trim(),
        shiftOutCashierName: shiftOutCashierName.trim(),
        shiftStartIso: startIso,
        shiftEndIso: endIso,
        openingCash,
        actualClosingCash: actualClosingOverride,
        closingNotes: closingNotes.trim(),
        incomes: overrides?.incomes ?? incomes,
        expenses: overrides?.expenses ?? expenses,
      });

      if (!res.ok) {
        toast.error(res.message);
        return false;
      }

      if (res.draft) {
        setDraftUpdatedAt(res.draft.updatedAt);
        setDraftUpdatedBy(res.draft.updatedByName);
      }
      if (res.metrics) {
        setMetrics(res.metrics);
      }
      setActiveReportNo("DRAFT");
      toast.success(overrides?.successMessage ?? res.message);
      return true;
    } finally {
      setIsSavingDraft(false);
    }
  }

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
    let explicitEnd = false;

    if (preset === "morning") {
      startStr = `${wibDateStr}T07:00`;
      endStr = `${wibDateStr}T15:00`;
      explicitEnd = true;
    } else if (preset === "evening") {
      startStr = `${wibDateStr}T15:00`;
      endStr = nowLocalStr;
      explicitEnd = false;
    }

    setShiftStartLocal(startStr);
    setShiftEndLocal(endStr);
    setHasExplicitEndTime(explicitEnd);
    void handleRefreshMetrics(startStr, endStr);
  }

  async function handleAddIncome() {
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

    const nextIncomes: ShiftCashIncomeItem[] = [
      ...incomes,
      {
        id: `inc-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
        itemName: name,
        qtyLabel: qty,
        amount: amt,
      },
    ];
    const prevIncomes = incomes;
    setIncomes(nextIncomes);
    setNewIncName("");
    setNewIncQty("");
    setNewIncAmount("");

    if (initialData.draftTableReady) {
      const ok = await persistDraftToServer({
        incomes: nextIncomes,
        successMessage: `Pemasukan "${name}" (${formatRupiah(amt)}) disimpan ke draft shift.`,
      });
      if (!ok) {
        setIncomes(prevIncomes);
      }
    } else {
      toast.info(
        `Pemasukan "${name}" ditambahkan ke daftar sementara (jalankan migrasi 0019 agar tersimpan permanen di draft).`
      );
    }
  }

  async function handleRemoveIncome(id: string) {
    const prevIncomes = incomes;
    const nextIncomes = incomes.filter((item) => item.id !== id);
    setIncomes(nextIncomes);
    if (initialData.draftTableReady) {
      const ok = await persistDraftToServer({
        incomes: nextIncomes,
        successMessage: "Item pemasukan kas dihapus dari draft shift.",
      });
      if (!ok) {
        setIncomes(prevIncomes);
      }
    }
  }

  async function handleAddExpense() {
    const name = newExpName.trim();
    const qty = newExpQty.trim() || "1 pcs";
    const amt = Number.parseInt(newExpAmount.replace(/[^\d]/g, ""), 10) || 0;

    if (!isValidExpenseCategoryName(newExpCategory)) {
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

    const nextExpenses: ShiftExpenseItem[] = [
      ...expenses,
      {
        id: `exp-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
        category: newExpCategory,
        itemName: name,
        qtyLabel: qty,
        amount: amt,
      },
    ];
    const prevExpenses = expenses;
    setExpenses(nextExpenses);
    setNewExpCategory("");
    setNewExpName("");
    setNewExpQty("");
    setNewExpAmount("");

    if (initialData.draftTableReady) {
      const ok = await persistDraftToServer({
        expenses: nextExpenses,
        successMessage: `Pengeluaran "${name}" (${formatRupiah(amt)}) disimpan ke draft shift.`,
      });
      if (!ok) {
        setExpenses(prevExpenses);
      }
    } else {
      toast.info(
        `Pengeluaran "${name}" ditambahkan ke daftar sementara (jalankan migrasi 0019 agar tersimpan permanen di draft).`
      );
    }
  }

  async function handleRemoveExpense(id: string) {
    const prevExpenses = expenses;
    const nextExpenses = expenses.filter((item) => item.id !== id);
    setExpenses(nextExpenses);
    if (initialData.draftTableReady) {
      const ok = await persistDraftToServer({
        expenses: nextExpenses,
        successMessage: "Item pengeluaran kas dihapus dari draft shift.",
      });
      if (!ok) {
        setExpenses(prevExpenses);
      }
    }
  }

  async function handleSaveTransferBookkeeping() {
    const desc = newTfDesc.trim();
    const amt = Number.parseInt(newTfAmount.replace(/[^\d]/g, ""), 10) || 0;

    if (!isValidExpenseCategoryName(newTfCategory)) {
      toast.error("Pilih kategori pengeluaran pembukuan terlebih dahulu.");
      return;
    }
    if (desc.length < 2) {
      toast.error(
        "Masukkan keterangan pengeluaran transfer (minimal 2 karakter)."
      );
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

  async function handleCreateExpenseCategory(e: React.FormEvent) {
    e.preventDefault();
    const trimmed = newExpenseCategoryName.trim();
    if (!trimmed) {
      toast.error("Masukkan nama kategori pengeluaran terlebih dahulu.");
      return;
    }

    setIsManagingExpenseCategory(true);
    try {
      const res = await createShiftExpenseCategoryAction({ name: trimmed });
      if (!res.ok) {
        toast.error(res.message);
        return;
      }
      if (res.categories) {
        setExpenseCategories(res.categories);
      } else if (res.category) {
        setExpenseCategories((prev) => [...prev, res.category!]);
      }
      setNewExpenseCategoryName("");
      toast.success(res.message);
    } finally {
      setIsManagingExpenseCategory(false);
    }
  }

  async function handleDeleteExpenseCategory(cat: ShiftExpenseCategoryOption) {
    setIsManagingExpenseCategory(true);
    try {
      const res = await deleteShiftExpenseCategoryAction({ id: cat.id });
      if (!res.ok) {
        toast.error(res.message);
        return;
      }
      if (res.categories) {
        setExpenseCategories(res.categories);
      } else {
        setExpenseCategories((prev) => prev.filter((item) => item.id !== cat.id));
      }
      if (newExpCategory === cat.name) {
        setNewExpCategory("");
      }
      if (newTfCategory === cat.name) {
        setNewTfCategory("");
      }
      toast.success(res.message);
    } finally {
      setIsManagingExpenseCategory(false);
    }
  }

  async function handleSaveAndPrint(shouldPrint: boolean) {
    if (!shiftInCashierName.trim() || !shiftOutCashierName.trim()) {
      toast.error("Nama Kasir Shift In dan Shift Out wajib diisi.");
      return;
    }

    if (expenses.some((item) => !isValidExpenseCategoryName(item.category))) {
      toast.error(
        "Semua item pengeluaran wajib memiliki kategori yang valid sebelum disimpan."
      );
      return;
    }

    setIsSaving(true);
    try {
      const startIso = fromLocalDatetimeInputWIB(shiftStartLocal);
      const endIso = hasExplicitEndTime
        ? fromLocalDatetimeInputWIB(shiftEndLocal)
        : new Date().toISOString();

      const res = await saveShiftClosingReportAction({
        shiftInCashierName: shiftInCashierName.trim(),
        shiftOutCashierName: shiftOutCashierName.trim(),
        shiftStartIso: startIso,
        shiftEndIso: endIso,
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
      if (Array.isArray(res.report.transferBookkeepingEntries)) {
        setTransferEntries(res.report.transferBookkeepingEntries);
      }
      setRecentReports((prev) => [res.report!, ...prev.slice(0, 14)]);
      setDraftUpdatedAt(null);
      setDraftUpdatedBy(null);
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
    setHasExplicitEndTime(true);
    setOpeningCashInput(String(report.openingCash));
    setActualClosingCashInput(String(report.actualClosingCash));
    setClosingNotes(report.closingNotes);
    setIncomes(Array.isArray(report.incomes) ? report.incomes : []);
    setExpenses(Array.isArray(report.expenses) ? report.expenses : []);
    setTransferEntries(
      Array.isArray(report.transferBookkeepingEntries)
        ? report.transferBookkeepingEntries
        : []
    );
    setMetrics(report.metrics);
    setActiveReportNo(report.reportNo);
    toast.info(`Laporan #${report.reportNo} dimuat ke pratinjau struk.`);
  }

  function handleAppendTfSummaryToClosingNotes() {
    if (transferEntries.length === 0) return;
    const summaryLine = `[Info TF Non-Laci]: ${transferEntries
      .map((e) => `${e.description} (${formatRupiah(e.amount)})`)
      .join(", ")} • Total TF: ${formatRupiah(totalTransferExpenses)}`;
    if (closingNotes.includes(summaryLine)) {
      toast.info("Ringkasan TF sudah tercantum di Catatan Penutup Shift.");
      return;
    }
    const base = closingNotes.trim();
    setClosingNotes(base ? `${base}\n${summaryLine}` : summaryLine);
    toast.success("Ringkasan pengeluaran TF ditambahkan ke Catatan Penutup.");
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
        `Struk Closing Shift (${btPaperSize}) dikirim ke printer Bluetooth ${res.deviceName}.`
      );
    } catch (err) {
      toast.error(
        err instanceof Error
          ? err.message
          : "Gagal mencetak struk Closing Shift via Bluetooth."
      );
    }
  }

  function handlePrintShiftRawBt() {
    const payload = buildCurrentShiftEscPosPayload();
    triggerRawBtPrint(payload);
    toast.success(`Struk Closing Shift (${btPaperSize}) dikirim ke RawBT Android.`);
  }

  // ---- Sub-komponen kartu yang digunakan ulang secara konsisten ----
  const renderShiftStaffAndWindowCard = () => (
    <Card className="border-slate-200 dark:border-slate-800 shadow-2xs">
      <CardHeader className="pb-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <CardTitle className="flex items-center gap-2 text-base font-bold">
              <Clock className="h-4 w-4 text-[#1B5E86]" />
              Petugas &amp; Rentang Waktu Shift
            </CardTitle>
            <CardDescription className="text-xs">
              Pilih kasir Shift In/Out dan rentang jam shift untuk menghitung
              transaksi outlet ini.
            </CardDescription>
          </div>
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={isLoadingMetrics}
            onClick={() => void handleRefreshMetrics()}
            className="min-h-10"
          >
            <RefreshCw
              className={`mr-1.5 h-3.5 w-3.5 ${isLoadingMetrics ? "animate-spin" : ""}`}
            />
            Muat Ulang Transaksi
          </Button>
        </div>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div className="space-y-1.5">
            <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
              Kasir Shift In (Masuk)
            </label>
            <Input
              list="closing-shift-staff-list"
              value={shiftInCashierName}
              onChange={(e) => setShiftInCashierName(e.target.value)}
              placeholder="Nama kasir pembuka"
              className="min-h-11"
            />
          </div>
          <div className="space-y-1.5">
            <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
              Kasir Shift Out (Penutup)
            </label>
            <Input
              list="closing-shift-staff-list"
              value={shiftOutCashierName}
              onChange={(e) => setShiftOutCashierName(e.target.value)}
              placeholder="Nama kasir penutup"
              className="min-h-11"
            />
          </div>
          <datalist id="closing-shift-staff-list">
            {initialData.staffNames.map((n) => (
              <option key={n} value={n} />
            ))}
          </datalist>
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div className="space-y-1.5">
            <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
              Mulai Shift (WIB)
            </label>
            <Input
              type="datetime-local"
              value={shiftStartLocal}
              onChange={(e) => setShiftStartLocal(e.target.value)}
              className="min-h-11 tabular-nums"
            />
          </div>
          <div className="space-y-1.5">
            <div className="flex items-center justify-between">
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                Tutup Shift (WIB)
              </label>
              <span className="text-[11px] font-medium text-slate-500">
                {hasExplicitEndTime ? "Waktu terkunci" : "Mode Live"}
              </span>
            </div>
            <Input
              type="datetime-local"
              value={shiftEndLocal}
              onChange={(e) => {
                setShiftEndLocal(e.target.value);
                setHasExplicitEndTime(true);
              }}
              className="min-h-11 tabular-nums"
            />
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <span className="text-xs font-semibold text-slate-500 dark:text-slate-400">
            Preset Shift:
          </span>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => handleApplyShiftPreset("today")}
            className="min-h-10"
          >
            Hari Ini (00:00 - Skrg)
          </Button>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => handleApplyShiftPreset("morning")}
            className="min-h-10"
          >
            Shift Pagi (07:00 - 15:00)
          </Button>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => handleApplyShiftPreset("evening")}
            className="min-h-10"
          >
            Shift Sore (15:00 - Skrg)
          </Button>
        </div>
      </CardContent>
    </Card>
  );

  const renderIncomesCard = () => (
    <Card className="border-slate-200 dark:border-slate-800 shadow-2xs">
      <CardHeader className="pb-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <CardTitle className="flex items-center gap-2 text-base font-bold">
              <ArrowDownCircle className="h-4 w-4 text-emerald-600" />
              Pemasukan Kas di Shift Ini
            </CardTitle>
            <CardDescription className="text-xs">
              Catat uang tunai tambahan yang dimasukkan ke laci (contoh: modal
              receh, pelunasan kas). Otomatis tersimpan ke draft &amp; menambah
              ekspektasi kas laci.
            </CardDescription>
          </div>
          <Badge variant="success" className="tabular-nums">
            Total: + {formatRupiah(totalIncomes)}
          </Badge>
        </div>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-12">
          <div className="sm:col-span-5">
            <Input
              placeholder="Keterangan (cth: Tambahan Modal Receh)"
              value={newIncName}
              disabled={isSavingDraft}
              onChange={(e) => setNewIncName(e.target.value)}
              className="min-h-11"
            />
          </div>
          <div className="sm:col-span-3">
            <Input
              placeholder="Catatan / Jml (cth: 1x)"
              value={newIncQty}
              disabled={isSavingDraft}
              onChange={(e) => setNewIncQty(e.target.value)}
              className="min-h-11"
            />
          </div>
          <div className="sm:col-span-4 flex gap-2">
            <Input
              type="number"
              min={0}
              step={1000}
              placeholder="Nominal Rp"
              value={newIncAmount}
              disabled={isSavingDraft}
              onChange={(e) => setNewIncAmount(e.target.value)}
              className="min-h-11 tabular-nums"
            />
            <Button
              type="button"
              disabled={isSavingDraft}
              onClick={() => void handleAddIncome()}
              className="min-h-11 shrink-0 bg-emerald-700 text-white hover:bg-emerald-800"
            >
              <Plus className="mr-1 h-4 w-4" />
              Tambah
            </Button>
          </div>
        </div>

        {incomes.length === 0 ? (
          <div className="rounded-xl border border-dashed border-slate-200 dark:border-slate-700 py-6 text-center text-xs text-slate-500 dark:text-slate-400">
            Belum ada pemasukan kas tambahan di shift ini.
          </div>
        ) : (
          <div className="overflow-x-auto rounded-xl border border-slate-200 dark:border-slate-800">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/70 text-xs text-slate-500 dark:text-slate-400">
                <tr>
                  <th className="px-4 py-2.5 font-semibold">Keterangan</th>
                  <th className="px-4 py-2.5 font-semibold">Catatan</th>
                  <th className="px-4 py-2.5 text-right font-semibold">
                    Nominal
                  </th>
                  <th className="px-4 py-2.5 text-right font-semibold">Aksi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                {incomes.map((inc) => (
                  <tr key={inc.id}>
                    <td className="px-4 py-2.5 font-semibold text-slate-900 dark:text-slate-100">
                      {inc.itemName}
                    </td>
                    <td className="px-4 py-2.5 text-xs text-slate-500 dark:text-slate-400">
                      {inc.qtyLabel}
                    </td>
                    <td className="px-4 py-2.5 text-right font-bold text-emerald-700 dark:text-emerald-400 tabular-nums">
                      + {formatRupiah(inc.amount)}
                    </td>
                    <td className="px-4 py-2.5 text-right">
                      <button
                        type="button"
                        disabled={isSavingDraft}
                        onClick={() => void handleRemoveIncome(inc.id)}
                        className="inline-flex h-9 w-9 items-center justify-center rounded-lg text-slate-400 hover:bg-red-50 dark:hover:bg-red-950/50 hover:text-red-600"
                        aria-label={`Hapus ${inc.itemName}`}
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </CardContent>
    </Card>
  );

  const renderExpenseCategorySelector = (params: {
    ariaLabel: string;
    placeholder: string;
    value: string;
    disabled: boolean;
    onChange: (nextValue: string) => void;
  }) => (
    <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
      <select
        aria-label={params.ariaLabel}
        value={params.value}
        disabled={params.disabled}
        onChange={(e) => params.onChange(e.target.value)}
        className="h-11 flex-1 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 text-sm text-slate-900 dark:text-slate-100"
      >
        <option value="">{params.placeholder}</option>
        {expenseCategories.map((category) => (
          <option key={category.id} value={category.name}>
            {category.name}
          </option>
        ))}
      </select>
      <Button
        type="button"
        variant="outline"
        onClick={() => setShowExpenseCategoryModal(true)}
        className="min-h-11 shrink-0 cursor-pointer border-slate-300 dark:border-slate-700"
      >
        <Tag className="mr-1.5 h-4 w-4 text-[#1E88E5]" />
        Kelola Kategori
      </Button>
    </div>
  );

  const renderExpensesCard = () => (
    <Card className="border-slate-200 dark:border-slate-800 shadow-2xs">
      <CardHeader className="pb-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <CardTitle className="flex items-center gap-2 text-base font-bold">
              <ArrowUpCircle className="h-4 w-4 text-rose-600" />
              Pengeluaran Kas di Shift Ini
            </CardTitle>
            <CardDescription className="text-xs">
              Catat belanja mendadak memakai uang tunai dari laci kasir.
              Otomatis tersimpan ke draft &amp; mengurangi ekspektasi kas laci.
            </CardDescription>
          </div>
          <Badge variant="secondary" className="tabular-nums">
            Total: - {formatRupiah(totalExpenses)}
          </Badge>
        </div>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="text-xs font-semibold text-slate-500 dark:text-slate-400">
            Isi Cepat:
          </span>
          {SHIFT_EXPENSE_PRESETS.map((preset) => (
            <button
              key={preset.name}
              type="button"
              onClick={() => {
                setNewExpCategory(
                  expenseCategories.some((c) => c.name === preset.category)
                    ? preset.category
                    : ""
                );
                setNewExpName(preset.name);
                setNewExpQty(preset.qty);
                setNewExpAmount(preset.amount);
              }}
              className="min-h-9 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-700"
            >
              + {preset.name} ({preset.qty})
            </button>
          ))}
        </div>

        <div className="space-y-2.5">
          {renderExpenseCategorySelector({
            ariaLabel: "Kategori Pengeluaran Kas",
            placeholder: "-- Pilih Kategori Pengeluaran --",
            value: newExpCategory,
            disabled: isSavingDraft,
            onChange: setNewExpCategory,
          })}

          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-12">
            <div className="sm:col-span-5">
              <Input
                placeholder="Nama barang (cth: Es Batu, Sayur)"
                value={newExpName}
                disabled={isSavingDraft}
                onChange={(e) => setNewExpName(e.target.value)}
                className="min-h-11"
              />
            </div>
            <div className="sm:col-span-3">
              <Input
                placeholder="Jumlah (cth: 3 bar)"
                value={newExpQty}
                disabled={isSavingDraft}
                onChange={(e) => setNewExpQty(e.target.value)}
                className="min-h-11"
              />
            </div>
            <div className="sm:col-span-4 flex gap-2">
              <Input
                type="number"
                min={0}
                step={1000}
                placeholder="Nominal Rp"
                value={newExpAmount}
                disabled={isSavingDraft}
                onChange={(e) => setNewExpAmount(e.target.value)}
                className="min-h-11 tabular-nums"
              />
              <Button
                type="button"
                disabled={isSavingDraft}
                onClick={() => void handleAddExpense()}
                className="min-h-11 shrink-0 bg-[#1B5E86] text-white hover:bg-[#154B6B]"
              >
                <Plus className="mr-1 h-4 w-4" />
                Tambah
              </Button>
            </div>
          </div>
        </div>

        {expenses.length === 0 ? (
          <div className="rounded-xl border border-dashed border-slate-200 dark:border-slate-700 py-6 text-center text-xs text-slate-500 dark:text-slate-400">
            Belum ada pengeluaran kas tunai di shift ini.
          </div>
        ) : (
          <div className="space-y-3">
            <div className="overflow-x-auto rounded-xl border border-slate-200 dark:border-slate-800">
              <table className="w-full text-left text-sm">
                <thead className="border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/70 text-xs text-slate-500 dark:text-slate-400">
                  <tr>
                    <th className="px-4 py-2.5 font-semibold">Kategori</th>
                    <th className="px-4 py-2.5 font-semibold">Item</th>
                    <th className="px-4 py-2.5 text-right font-semibold">
                      Nominal
                    </th>
                    <th className="px-4 py-2.5 text-right font-semibold">
                      Aksi
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                  {expenses.map((exp) => (
                    <tr key={exp.id}>
                      <td className="px-4 py-2.5">
                        <Badge variant="secondary" className="text-[11px]">
                          {exp.category ?? "Tanpa Kategori"}
                        </Badge>
                      </td>
                      <td className="px-4 py-2.5">
                        <p className="font-semibold text-slate-900 dark:text-slate-100">
                          {exp.itemName}
                        </p>
                        <p className="text-xs text-slate-500 dark:text-slate-400">
                          {exp.qtyLabel}
                        </p>
                      </td>
                      <td className="px-4 py-2.5 text-right font-bold text-rose-600 dark:text-rose-400 tabular-nums">
                        - {formatRupiah(exp.amount)}
                      </td>
                      <td className="px-4 py-2.5 text-right">
                        <button
                          type="button"
                          disabled={isSavingDraft}
                          onClick={() => void handleRemoveExpense(exp.id)}
                          className="inline-flex h-9 w-9 items-center justify-center rounded-lg text-slate-400 hover:bg-red-50 dark:hover:bg-red-950/50 hover:text-red-600"
                          aria-label={`Hapus ${exp.itemName}`}
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {expenseCategorySummary.length > 0 && (
              <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/40 p-3">
                <p className="mb-2 text-xs font-bold text-slate-600 dark:text-slate-300">
                  Rekap Pengeluaran per Kategori
                </p>
                <div className="flex flex-wrap gap-2">
                  {expenseCategorySummary.map((item) => (
                    <span
                      key={item.category}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-1 text-xs"
                    >
                      <span className="font-medium text-slate-700 dark:text-slate-200">
                        {item.category} ({item.count}x)
                      </span>
                      <span className="font-bold text-rose-600 dark:text-rose-400 tabular-nums">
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
  );

  const renderKasReconciliationCard = () => (
    <Card className="border-slate-200 dark:border-slate-800 shadow-2xs">
      <CardHeader className="pb-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <CardTitle className="flex items-center gap-2 text-base font-bold">
              <Wallet className="h-4 w-4 text-[#1B5E86]" />
              Perhitungan Kas Awal, Kas Akhir &amp; Catatan Penutup
            </CardTitle>
            <CardDescription className="text-xs">
              Anda bisa menyimpan <strong>Kas Awal</strong> terlebih dahulu di
              awal shift, lalu melengkapi <strong>Kas Akhir Aktual</strong> dan{" "}
              <strong>Catatan Penutup</strong> di akhir shift.
            </CardDescription>
          </div>
          {draftUpdatedAt && (
            <Badge variant="outline" className="text-[11px] tabular-nums">
              Draft terakhir: {formatDateTimeWIB(draftUpdatedAt)}
            </Badge>
          )}
        </div>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div className="space-y-2 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-900/50 p-3.5">
            <label className="block text-xs font-bold text-slate-700 dark:text-slate-300">
              Kas Awal / Modal Laci (Rp)
            </label>
            <Input
              type="number"
              min={0}
              step={10000}
              value={openingCashInput}
              onChange={(e) => setOpeningCashInput(e.target.value)}
              className="min-h-11 bg-white dark:bg-slate-900 tabular-nums"
            />
            <div className="flex flex-wrap gap-1.5">
              {[0, 100000, 300000, 500000].map((val) => (
                <button
                  key={val}
                  type="button"
                  onClick={() => setOpeningCashInput(String(val))}
                  className="min-h-8 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-2.5 py-1 text-xs font-medium text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-700 tabular-nums"
                >
                  {formatRupiah(val)}
                </button>
              ))}
            </div>
            <Button
              type="button"
              variant="outline"
              disabled={isSavingDraft}
              onClick={() =>
                void persistDraftToServer({
                  successMessage: `Kas Awal (${formatRupiah(openingCash)}) tersimpan ke draft shift.`,
                })
              }
              className="min-h-11 w-full border-sky-300 bg-white text-sky-800 hover:bg-sky-50 dark:border-sky-800 dark:bg-slate-900 dark:text-sky-300"
            >
              <Save className="mr-1.5 h-4 w-4" />
              {isSavingDraft ? "Menyimpan..." : "Simpan Kas Awal (Draft)"}
            </Button>
          </div>

          <div className="space-y-2 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-900/50 p-3.5">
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
              className="min-h-11 bg-white dark:bg-slate-900 tabular-nums"
            />
            <button
              type="button"
              onClick={() =>
                setActualClosingCashInput(String(expectedClosingCash))
              }
              className="min-h-8 rounded-md border border-emerald-200 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-950/50 px-2.5 py-1 text-xs font-semibold text-emerald-800 dark:text-emerald-300 hover:bg-emerald-100 dark:hover:bg-emerald-900/60 tabular-nums"
            >
              Isi Sesuai Ekspektasi ({formatRupiah(expectedClosingCash)})
            </button>
            <p className="text-[11px] text-slate-500 dark:text-slate-400">
              Kosongkan dahulu jika masih di awal/tengah shift.
            </p>
          </div>
        </div>

        {/* Ringkasan Angka Kas Laci */}
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/80 dark:bg-slate-800/50 p-4 space-y-2 text-sm tabular-nums">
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
            <span>(+) Pemasukan Kas Shift ({incomes.length} item masuk)</span>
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
          <div className="flex justify-between text-rose-600 dark:text-rose-400">
            <span>
              (-) Pengeluaran Kas Shift ({expenses.length} item belanja)
            </span>
            <span className="font-semibold">
              - {formatRupiah(totalExpenses)}
            </span>
          </div>
          <div className="flex justify-between text-sky-700 dark:text-sky-400">
            <span>
              (i) Input Pembukuan TF ({transferEntries.length} item — Non-Laci)
            </span>
            <span className="font-semibold">
              {formatRupiah(totalTransferExpenses)}
            </span>
          </div>
          <div className="flex justify-between border-t border-slate-200 dark:border-slate-700 pt-2.5 font-bold text-slate-900 dark:text-slate-100">
            <span>Total Kas Akhir Seharusnya di Laci</span>
            <span>{formatRupiah(expectedClosingCash)}</span>
          </div>
          <div className="flex justify-between font-bold text-slate-900 dark:text-slate-100">
            <span>Total Kas Fisik Aktual di Laci</span>
            <span>{formatRupiah(actualClosingCash)}</span>
          </div>
          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-200 dark:border-slate-700 pt-2.5">
            <span className="font-bold text-slate-900 dark:text-slate-100">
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
              className="text-xs font-bold tabular-nums"
            >
              {cashDifference === 0
                ? "PAS / TIDAK ADA SELISIH (Rp 0)"
                : cashDifference > 0
                  ? `SELISIH LEBIH (+ ${formatRupiah(cashDifference)})`
                  : `SELISIH KURANG (- ${formatRupiah(Math.abs(cashDifference))})`}
            </Badge>
          </div>
        </div>

        {transferEntries.length > 0 && (
          <div className="rounded-xl border border-sky-200 dark:border-sky-800/80 bg-sky-50/70 dark:bg-sky-950/30 p-3.5 space-y-2 text-xs">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="font-bold text-sky-900 dark:text-sky-200">
                Info Pengeluaran TF Masuk Pembukuan ({transferEntries.length}{" "}
                item — Non-Laci): {formatRupiah(totalTransferExpenses)}
              </span>
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={handleAppendTfSummaryToClosingNotes}
                className="min-h-9 border-sky-300 bg-white text-sky-800 hover:bg-sky-100 dark:border-sky-700 dark:bg-slate-900 dark:text-sky-300"
              >
                + Sisipkan ke Catatan Penutup
              </Button>
            </div>
            <ul className="space-y-1 text-slate-700 dark:text-slate-300 tabular-nums">
              {transferEntries.map((entry) => (
                <li key={entry.id} className="flex justify-between gap-2">
                  <span>
                    • {entry.description}{" "}
                    <span className="text-slate-500">[{entry.category}]</span>
                  </span>
                  <span className="font-semibold shrink-0">
                    {formatRupiah(entry.amount)}
                  </span>
                </li>
              ))}
            </ul>
          </div>
        )}

        <div className="space-y-1.5">
          <label className="block text-xs font-bold text-slate-700 dark:text-slate-300">
            Catatan Penutup Shift
          </label>
          <textarea
            rows={2}
            value={closingNotes}
            onChange={(e) => setClosingNotes(e.target.value)}
            placeholder="Tulis catatan serah terima shift, kendala, atau keterangan selisih..."
            className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 p-3 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400"
          />
        </div>

        <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
          <Button
            type="button"
            variant="outline"
            disabled={isSavingDraft || isSaving}
            onClick={() => void persistDraftToServer()}
            className="min-h-12 font-semibold"
          >
            <Save className="mr-1.5 h-4 w-4" />
            {isSavingDraft ? "Menyimpan..." : "Simpan Sementara (Draft)"}
          </Button>
          <Button
            type="button"
            disabled={isSaving}
            onClick={() => void handleSaveAndPrint(false)}
            className="min-h-12 bg-slate-900 text-white hover:bg-slate-800 dark:bg-sky-700 dark:hover:bg-sky-600 font-semibold"
          >
            <FileText className="mr-1.5 h-4 w-4" />
            {isSaving ? "Menyimpan..." : "Finalisasi & Tutup Shift"}
          </Button>
          <Button
            type="button"
            disabled={isSaving}
            onClick={() => void handleSaveAndPrint(true)}
            className="min-h-12 bg-emerald-700 text-white hover:bg-emerald-800 font-semibold"
          >
            <Printer className="mr-1.5 h-4 w-4" />
            Finalisasi &amp; Cetak Struk
          </Button>
        </div>
      </CardContent>
    </Card>
  );

  const renderTransferBookkeepingCard = () => (
    <Card className="border-sky-200 dark:border-sky-900/70 shadow-2xs">
      <CardHeader className="pb-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <CardTitle className="flex items-center gap-2 text-base font-bold">
              <BookOpen className="h-4 w-4 text-[#1B5E86]" />
              Input Pembukuan (Pengeluaran Transfer / TF)
            </CardTitle>
            <CardDescription className="text-xs">
              Khusus pengeluaran via <strong>Transfer (TF)</strong>. Data
              langsung tercatat ke Backend Admin (Jurnal, Laba Rugi, Arus Kas)
              dan <strong>tidak memengaruhi</strong> perhitungan kas laci maupun
              nominal penerimaan order.
            </CardDescription>
          </div>
          <Badge
            variant="outline"
            className="border-sky-300 text-sky-800 dark:border-sky-700 dark:text-sky-300 tabular-nums"
          >
            Total TF: {formatRupiah(totalTransferExpenses)}
          </Badge>
        </div>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="space-y-2.5">
          {renderExpenseCategorySelector({
            ariaLabel: "Kategori Input Pembukuan Transfer",
            placeholder: "-- Pilih Kategori Pengeluaran (TF) --",
            value: newTfCategory,
            disabled: isSavingTf,
            onChange: setNewTfCategory,
          })}

          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-12">
            <div className="sm:col-span-6">
              <Input
                placeholder="Keterangan transfer (cth: Supplier daging, Listrik)"
                value={newTfDesc}
                disabled={isSavingTf}
                onChange={(e) => setNewTfDesc(e.target.value)}
                className="min-h-11"
              />
            </div>
            <div className="sm:col-span-6 flex gap-2">
              <Input
                type="number"
                min={0}
                step={1000}
                placeholder="Nominal TF (Rp)"
                value={newTfAmount}
                disabled={isSavingTf}
                onChange={(e) => setNewTfAmount(e.target.value)}
                className="min-h-11 tabular-nums"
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
          <div className="rounded-xl border border-dashed border-slate-200 dark:border-slate-700 py-6 text-center text-xs text-slate-500 dark:text-slate-400">
            Belum ada Input Pembukuan (TF) hari ini untuk outlet ini.
          </div>
        ) : (
          <div className="overflow-x-auto rounded-xl border border-slate-200 dark:border-slate-800">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/70 text-xs text-slate-500 dark:text-slate-400">
                <tr>
                  <th className="px-4 py-2.5 font-semibold">No. Jurnal</th>
                  <th className="px-4 py-2.5 font-semibold">
                    Kategori &amp; Keterangan
                  </th>
                  <th className="px-4 py-2.5 font-semibold">Waktu &amp; Pelaku</th>
                  <th className="px-4 py-2.5 text-right font-semibold">
                    Nominal TF
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                {transferEntries.map((entry) => (
                  <tr key={entry.id}>
                    <td className="px-4 py-2.5 font-mono text-xs font-semibold text-sky-700 dark:text-sky-400 whitespace-nowrap">
                      {entry.journalNo}
                    </td>
                    <td className="px-4 py-2.5">
                      <Badge variant="secondary" className="mb-1 text-[11px]">
                        {entry.category}
                      </Badge>
                      <p className="font-semibold text-slate-900 dark:text-slate-100">
                        {entry.description}
                      </p>
                    </td>
                    <td className="px-4 py-2.5 text-xs text-slate-500 dark:text-slate-400 whitespace-nowrap">
                      <div>{formatDateTimeWIB(entry.createdAt)}</div>
                      <div>Oleh: {entry.actorName}</div>
                    </td>
                    <td className="px-4 py-2.5 text-right font-bold text-slate-900 dark:text-slate-100 tabular-nums whitespace-nowrap">
                      {formatRupiah(entry.amount)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </CardContent>
    </Card>
  );

  const renderRecentHistoryCard = () =>
    recentReports.length > 0 ? (
      <Card className="border-slate-200 dark:border-slate-800 shadow-2xs">
        <CardHeader className="pb-3">
          <CardTitle className="flex items-center gap-2 text-base font-bold">
            <History className="h-4 w-4 text-slate-600 dark:text-slate-400" />
            Riwayat Closing Shift Terakhir ({recentReports.length})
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
                  <p className="text-slate-500 dark:text-slate-400 tabular-nums">
                    Ditutup: {formatDateTimeWIB(rep.closedAtIso)} &bull; Kas
                    Akhir: {formatRupiah(rep.actualClosingCash)} (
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
                  className="min-h-10"
                >
                  <CheckCircle2 className="mr-1.5 h-3.5 w-3.5" />
                  Lihat &amp; Cetak Struk
                </Button>
              </div>
            ))}
          </div>
        </CardContent>
      </Card>
    ) : null;

  return (
    <div className="mx-auto max-w-7xl space-y-5 font-sans">
      {/* CSS Khusus Cetak agar Saat Klik Print Hanya Struk Closing Shift yang Tercetak */}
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

      {/* HEADER WEBSITE VIEW + NAVIGASI SUBMENU CLOSING SHIFT */}
      <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 sm:p-5 shadow-2xs space-y-4 print:hidden">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <ClipboardCheck className="h-5 w-5 text-[#1B5E86]" />
              <h1 className="text-xl font-bold tracking-tight text-slate-900 dark:text-slate-100">
                CLOSING SHIFT
              </h1>
              <span className="inline-flex items-center rounded-full bg-sky-50 dark:bg-sky-950/60 border border-sky-200 dark:border-sky-800 px-2.5 py-0.5 text-xs font-semibold text-[#1B5E86] dark:text-sky-300">
                {initialData.outlet.name}
              </span>
              {draftUpdatedAt && (
                <span className="inline-flex items-center rounded-full bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200 dark:border-emerald-800 px-2.5 py-0.5 text-xs font-medium text-emerald-700 dark:text-emerald-300 tabular-nums">
                  Draft tersimpan {formatDateTimeWIB(draftUpdatedAt)}
                  {draftUpdatedBy ? ` (${draftUpdatedBy})` : ""}
                </span>
              )}
            </div>
            <p className="mt-1 text-xs sm:text-sm text-slate-600 dark:text-slate-400">
              Kelola modal kas awal, pemasukan/pengeluaran laci shift, input
              pembukuan transfer, dan cetak struk tutup shift secara bertahap.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="flex rounded-lg border border-slate-200 dark:border-slate-700 overflow-hidden">
              <button
                type="button"
                onClick={() => setBtPaperSize("58mm")}
                className={`min-h-10 px-3 text-xs font-semibold ${
                  btPaperSize === "58mm"
                    ? "bg-slate-900 text-white dark:bg-sky-600"
                    : "bg-white text-slate-700 dark:bg-slate-900 dark:text-slate-300"
                }`}
              >
                58mm
              </button>
              <button
                type="button"
                onClick={() => setBtPaperSize("80mm")}
                className={`min-h-10 px-3 text-xs font-semibold ${
                  btPaperSize === "80mm"
                    ? "bg-slate-900 text-white dark:bg-sky-600"
                    : "bg-white text-slate-700 dark:bg-slate-900 dark:text-slate-300"
                }`}
              >
                80mm
              </button>
            </div>
            <Button
              type="button"
              size="sm"
              disabled={
                isSaving ||
                btPrinterState.status === "connecting" ||
                btPrinterState.status === "printing"
              }
              onClick={() => void handlePrintShiftBluetooth()}
              className="min-h-10 bg-[#1B5E86] text-white hover:bg-[#154B6B]"
            >
              <Bluetooth className="mr-1.5 h-4 w-4" />
              {btPrinterState.status === "printing"
                ? "Mencetak..."
                : btPrinterState.status === "connected"
                  ? `Cetak BT (${btPrinterState.deviceName})`
                  : "Cetak Bluetooth"}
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
              RawBT
            </Button>
          </div>
        </div>

        {/* Submenu Bar Website */}
        <nav
          aria-label="Navigasi Submenu Closing Shift"
          className="flex flex-wrap items-center gap-2 border-t border-slate-100 dark:border-slate-800 pt-3"
        >
          {SUBMENU_TABS.map((tab) => {
            const isActive = activeView === tab.key;
            return (
              <Link
                key={tab.key}
                href={tab.href}
                className={`inline-flex min-h-11 items-center gap-2 rounded-xl px-4 py-2 text-xs sm:text-sm font-semibold transition-colors ${
                  isActive
                    ? "bg-[#1B5E86] text-white shadow-xs"
                    : "bg-slate-100 text-slate-700 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:hover:bg-slate-700"
                }`}
              >
                {tab.key === "all" && <LayoutGrid className="h-4 w-4" />}
                {tab.key === "kas" && <Wallet className="h-4 w-4" />}
                {tab.key === "pemasukan" && (
                  <ArrowDownCircle className="h-4 w-4" />
                )}
                {tab.key === "pengeluaran" && (
                  <ArrowUpCircle className="h-4 w-4" />
                )}
                {tab.key === "pembukuan" && <BookOpen className="h-4 w-4" />}
                <span>{tab.label}</span>
              </Link>
            );
          })}
        </nav>
      </div>

      {!initialData.draftTableReady && (
        <div className="rounded-xl border border-amber-300 bg-amber-50 px-4 py-3 text-xs text-amber-950 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-200 print:hidden">
          <p className="font-bold">
            Tabel draft <code>cashier_shift_drafts</code> belum dibuat di
            database.
          </p>
          <p className="mt-1">
            Jalankan migrasi{" "}
            <code>supabase/migrations/20261202000019_cashier_shift_drafts.sql</code>{" "}
            di Supabase SQL Editor agar fitur simpan kas awal / pemasukan /
            pengeluaran bertahap tersimpan permanen lintas sesi.
          </p>
        </div>
      )}

      {/* KPI STRIP RINGKAS */}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4 print:hidden">
        <Card className="border-slate-200 dark:border-slate-800 shadow-2xs">
          <CardHeader className="pb-2">
            <CardDescription className="text-xs font-medium">
              Kas Awal (Modal Laci)
            </CardDescription>
            <CardTitle className="text-xl font-bold text-slate-900 dark:text-slate-100 tabular-nums">
              {formatRupiah(openingCash)}
            </CardTitle>
          </CardHeader>
        </Card>
        <Card className="border-slate-200 dark:border-slate-800 shadow-2xs">
          <CardHeader className="pb-2">
            <CardDescription className="text-xs font-medium">
              Penjualan Tunai &amp; QRIS Shift
            </CardDescription>
            <CardTitle className="text-xl font-bold text-emerald-700 dark:text-emerald-400 tabular-nums">
              {formatRupiah(metrics.cashRevenue)}
            </CardTitle>
            <p className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
              QRIS (Non-Laci): {formatRupiah(metrics.qrisRevenue)}
            </p>
          </CardHeader>
        </Card>
        <Card className="border-slate-200 dark:border-slate-800 shadow-2xs">
          <CardHeader className="pb-2">
            <CardDescription className="text-xs font-medium">
              Arus Kas Laci Lainnya
            </CardDescription>
            <CardTitle className="text-base font-bold text-slate-900 dark:text-slate-100 tabular-nums">
              +{formatRupiah(totalIncomes)} / -{formatRupiah(totalExpenses)}
            </CardTitle>
            <p className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
              Pembukuan TF (Non-Laci): {formatRupiah(totalTransferExpenses)}
            </p>
          </CardHeader>
        </Card>
        <Card className="border-2 border-[#1B5E86]/40 bg-sky-50/40 dark:bg-sky-950/20 shadow-2xs">
          <CardHeader className="pb-2">
            <CardDescription className="text-xs font-semibold text-[#1B5E86] dark:text-sky-300">
              Ekspektasi Kas Laci
            </CardDescription>
            <CardTitle className="text-xl font-bold text-slate-900 dark:text-slate-100 tabular-nums">
              {formatRupiah(expectedClosingCash)}
            </CardTitle>
            <p className="text-xs text-slate-600 dark:text-slate-400 tabular-nums">
              Selisih:{" "}
              {cashDifference === 0
                ? "Pas (Rp 0)"
                : cashDifference > 0
                  ? `+${formatRupiah(cashDifference)}`
                  : `-${formatRupiah(Math.abs(cashDifference))}`}
            </p>
          </CardHeader>
        </Card>
      </div>

      {/* KONTEN SESUAI SUBMENU AKTIF */}
      {activeView === "all" && (
        <div className="grid grid-cols-1 gap-6 xl:grid-cols-12 print:block">
          <div className="space-y-4 xl:col-span-7 print:hidden">
            {renderShiftStaffAndWindowCard()}
            {renderKasReconciliationCard()}
            {renderIncomesCard()}
            {renderExpensesCard()}
            {renderTransferBookkeepingCard()}
            {renderRecentHistoryCard()}
          </div>
          <div className="xl:col-span-5">
            <div className="sticky top-20">
              <ClosingShiftReceiptPreview
                outletName={initialData.outlet.name}
                outletAddress={initialData.outlet.address}
                reportNo={activeReportNo}
                shiftInCashierName={shiftInCashierName}
                shiftOutCashierName={shiftOutCashierName}
                openingCash={openingCash}
                actualClosingCash={actualClosingCash}
                expectedClosingCash={expectedClosingCash}
                cashDifference={cashDifference}
                totalIncomes={totalIncomes}
                totalExpenses={totalExpenses}
                closingNotes={closingNotes}
                incomes={incomes}
                expenses={expenses}
                transferEntries={transferEntries}
                metrics={metrics}
              />
            </div>
          </div>
        </div>
      )}

      {activeView === "kas" && (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12 print:block">
          <div className="space-y-4 lg:col-span-7 print:hidden">
            {renderShiftStaffAndWindowCard()}
            {renderKasReconciliationCard()}
          </div>
          <div className="space-y-4 lg:col-span-5">
            <div className="print:hidden">{renderRecentHistoryCard()}</div>
            <ClosingShiftReceiptPreview
              outletName={initialData.outlet.name}
              outletAddress={initialData.outlet.address}
              reportNo={activeReportNo}
              shiftInCashierName={shiftInCashierName}
              shiftOutCashierName={shiftOutCashierName}
              openingCash={openingCash}
              actualClosingCash={actualClosingCash}
              expectedClosingCash={expectedClosingCash}
              cashDifference={cashDifference}
              totalIncomes={totalIncomes}
              totalExpenses={totalExpenses}
              closingNotes={closingNotes}
              incomes={incomes}
              expenses={expenses}
              transferEntries={transferEntries}
              metrics={metrics}
            />
          </div>
        </div>
      )}

      {activeView === "pemasukan" && (
        <div className="space-y-4 print:hidden">{renderIncomesCard()}</div>
      )}

      {activeView === "pengeluaran" && (
        <div className="space-y-4 print:hidden">{renderExpensesCard()}</div>
      )}

      {activeView === "pembukuan" && (
        <div className="space-y-4 print:hidden">
          {renderTransferBookkeepingCard()}
        </div>
      )}

      {/* Modal Kelola Kategori Pengeluaran (identik gaya modal Kelola Kategori Menu) */}
      {showExpenseCategoryModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 backdrop-blur-xs p-4 print:hidden">
          <div className="w-full max-w-md rounded-xl bg-white dark:bg-slate-900 p-6 shadow-xl border border-slate-200 dark:border-slate-800 space-y-4">
            <div className="flex items-center justify-between border-b border-slate-100 dark:border-slate-800 pb-3">
              <div>
                <h3 className="text-[16px] font-bold text-slate-800 dark:text-slate-100">
                  Kelola Kategori Pengeluaran
                </h3>
                <p className="text-[12px] text-slate-500 dark:text-slate-400">
                  Tambah atau hapus kategori pengeluaran untuk cabang ini.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowExpenseCategoryModal(false)}
                aria-label="Tutup modal kategori pengeluaran"
                className="h-9 w-9 rounded-lg flex items-center justify-center text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {!initialData.expenseCategoryTableReady && (
              <div className="rounded-lg border border-amber-300 bg-amber-50 dark:border-amber-800 dark:bg-amber-950/30 px-3 py-2 text-xs text-amber-800 dark:text-amber-300">
                Migrasi database <code>0020</code> belum dijalankan di Supabase.
                Daftar sementara menampilkan 7 kategori bawaan.
              </div>
            )}

            <form onSubmit={handleCreateExpenseCategory} className="flex gap-2">
              <input
                type="text"
                required
                maxLength={80}
                placeholder="Nama kategori baru (misal: Listrik, Bahan Baku)..."
                value={newExpenseCategoryName}
                disabled={isManagingExpenseCategory}
                onChange={(e) => setNewExpenseCategoryName(e.target.value)}
                className="flex-1 h-11 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 text-[13px] text-slate-900 dark:text-slate-100 outline-hidden focus:border-[#1E88E5]"
              />
              <button
                type="submit"
                disabled={isManagingExpenseCategory}
                className="inline-flex h-11 items-center gap-1 rounded-lg bg-[#1E88E5] px-4 text-[13px] font-semibold text-white hover:bg-[#1976D2] disabled:opacity-50 cursor-pointer shrink-0"
              >
                <Plus className="h-4 w-4" />
                <span>Tambah</span>
              </button>
            </form>

            <div className="max-h-60 overflow-y-auto divide-y divide-slate-100 dark:divide-slate-800 rounded-lg border border-slate-200 dark:border-slate-800">
              {expenseCategories.length === 0 ? (
                <div className="px-3.5 py-6 text-center text-[13px] text-slate-500 dark:text-slate-400">
                  Belum ada kategori pengeluaran. Tambahkan kategori baru di atas.
                </div>
              ) : (
                expenseCategories.map((cat) => (
                  <div
                    key={cat.id}
                    className="flex items-center justify-between px-3.5 py-2.5 text-[13px]"
                  >
                    <span className="font-semibold text-slate-800 dark:text-slate-100">
                      {cat.name}
                    </span>
                    <button
                      type="button"
                      disabled={isManagingExpenseCategory}
                      onClick={() => void handleDeleteExpenseCategory(cat)}
                      className="min-h-9 px-2 text-rose-600 hover:text-rose-700 disabled:opacity-50 text-[12px] font-medium cursor-pointer"
                    >
                      Hapus
                    </button>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
