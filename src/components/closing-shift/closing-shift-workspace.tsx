"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ArrowDownCircle,
  ArrowUpCircle,
  Bluetooth,
  BookOpen,
  CalendarRange,
  ClipboardCheck,
  ClipboardList,
  Clock,
  Edit3,
  FileText,
  History,
  Lock,
  LockOpen,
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
import {
  ClosingShiftSubmenuNav,
  type ClosingShiftView,
} from "@/components/closing-shift/closing-shift-submenu-nav";
import { TablePagination } from "@/components/shared/table-pagination";
import { formatStockQty, roundStockQty } from "@/lib/central-warehouse";
import { toast } from "sonner";
import { DateRangeFilter } from "@/components/dashboard/date-range-filter";
import { MenuSalesReportCard } from "@/components/shared/menu-sales-report-card";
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
  getAllStationPrinterStates,
  getBluetoothPrinterState,
  printEscPosForStation,
  printEscPosOverBluetooth,
  reconnectStationPrintersWithReport,
  subscribeAllStationPrinterStates,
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
import {
  LEGACY_RECEIPT_PAPER_SIZE_STORAGE_KEY,
  loadCashierPrintPreferences,
  resolvePreferredPaperSizeForStations,
  syncLocalReceiptPaperPreference,
} from "@/lib/print-preferences";
import {
  BOOKKEEPING_CAPITAL_CATEGORIES,
  BOOKKEEPING_INCOME_CATEGORIES,
  groupBookkeepingEntriesByDate,
  type BookkeepingDirection,
  type BookkeepingEntryView,
  type BookkeepingMethod,
} from "@/lib/bookkeeping";
import { formatRupiah } from "@/lib/money";
import {
  buildShiftClosingEscPosInputData,
  calculateShiftCashSummary,
  filterBookkeepingEntriesForShiftWindow,
  getDefaultMonthToDateRangeWIB,
  getDefaultTodayRangeWIB,
  groupShiftCashAdjustmentsByDate,
  isValidExpenseCategoryName,
  pickCashierPrinterStation,
  summarizeShiftBookkeepingEntries,
  summarizeShiftExpensesByCategory,
  type ClosedShiftAdjustmentSource,
  type ShiftCashAdjustmentKind,
  type ShiftClosingPrintableSource,
  type ShiftExpenseCategory,
  type ShiftExpenseCategoryOption,
  type TransferBookkeepingEntryView,
} from "@/lib/shift-closing";
import {
  createBookkeepingEntryAction,
  createShiftExpenseCategoryAction,
  deleteBookkeepingEntryAction,
  deleteShiftExpenseCategoryAction,
  getShiftCashAdjustmentsByRangeAction,
  getShiftClosingHistoryByRangeAction,
  getShiftClosingPreviewAction,
  getTransferBookkeepingByRangeAction,
  saveShiftClosingReportAction,
  saveShiftDraftAction,
  submitShiftStockOpnameAction,
  updateBookkeepingEntryAction,
  type SavedShiftClosingReport,
  type ShiftCashIncomeItem,
  type ShiftClosingWorkspaceData,
  type ShiftExpenseItem,
  type ShiftTransactionMetrics,
} from "@/server/cashier-shift";

export type { ClosingShiftView };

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

function toWibYmd(isoOrDate: Date | string = new Date()): string {
  const d = typeof isoOrDate === "string" ? new Date(isoOrDate) : isoOrDate;
  return new Date(d.getTime() + 7 * 60 * 60 * 1000).toISOString().slice(0, 10);
}

function formatDateHeadingWIB(ymd: string): string {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(ymd)) return ymd;
  const parsed = new Date(`${ymd}T12:00:00+07:00`);
  return parsed.toLocaleDateString("id-ID", {
    timeZone: "Asia/Jakarta",
    weekday: "long",
    day: "2-digit",
    month: "short",
    year: "numeric",
  });
}

function toLocalDatetimeInputWIB(isoString: string): string {
  const d = new Date(isoString);
  const wibMs = d.getTime() + 7 * 60 * 60 * 1000;
  return new Date(wibMs).toISOString().slice(0, 16);
}

function fromLocalDatetimeInputWIB(localValue: string): string {
  if (!localValue || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/.test(localValue)) {
    return new Date().toISOString();
  }
  const parsed = new Date(`${localValue.slice(0, 16)}:00+07:00`);
  if (Number.isNaN(parsed.getTime())) {
    return new Date().toISOString();
  }
  return parsed.toISOString();
}

export function ClosingShiftWorkspace({
  initialData,
  activeView = "all",
}: {
  initialData: ShiftClosingWorkspaceData;
  activeView?: ClosingShiftView;
}) {
  const router = useRouter();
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
  const [salesMetrics, setSalesMetrics] = React.useState<ShiftTransactionMetrics>(
    initialData.salesMetrics ?? initialData.currentMetrics
  );
  const [recentReports, setRecentReports] = React.useState<
    SavedShiftClosingReport[]
  >(initialData.recentReports);
  const [historyRangeStart, setHistoryRangeStart] = React.useState<string>(
    initialData.recentReportsRange.startDate
  );
  const [historyRangeEnd, setHistoryRangeEnd] = React.useState<string>(
    initialData.recentReportsRange.endDate
  );
  const [isLoadingHistoryRange, setIsLoadingHistoryRange] =
    React.useState(false);
  const [historyPageSize, setHistoryPageSize] = React.useState<number>(5);
  const [historyPage, setHistoryPage] = React.useState<number>(1);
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

  // Input Pembukuan 2 Arah (Masuk & Keluar — masuk ke accounting_journals, persisten lintas hari & bisa diedit)
  const [bookkeepingEntries, setBookkeepingEntries] = React.useState<
    BookkeepingEntryView[]
  >(initialData.bookkeepingEntries);
  const [shiftBookkeepingEntries, setShiftBookkeepingEntries] = React.useState<
    BookkeepingEntryView[]
  >(initialData.shiftBookkeepingEntries);
  const [tfRangeStart, setTfRangeStart] = React.useState<string>(
    initialData.bookkeepingRange.startDate
  );
  const [tfRangeEnd, setTfRangeEnd] = React.useState<string>(
    initialData.bookkeepingRange.endDate
  );
  const [isLoadingTfRange, setIsLoadingTfRange] = React.useState(false);
  const [newBkDirection, setNewBkDirection] = React.useState<BookkeepingDirection>(
    activeView === "pembukuan-masuk" ? "income" : "expense"
  );
  const [newBkMethod, setNewBkMethod] =
    React.useState<BookkeepingMethod>("cash");
  const [isShiftOpen, setIsShiftOpen] = React.useState<boolean>(
    initialData.outlet.isShiftOpen
  );
  const [soCounts, setSoCounts] = React.useState<Record<string, string>>(() => {
    const map: Record<string, string> = {};
    for (const item of initialData.shiftOpnameItems ?? []) {
      map[item.id] = String(item.currentStock);
    }
    return map;
  });
  const [soSearch, setSoSearch] = React.useState("");
  const [soNotes, setSoNotes] = React.useState("");
  const [soPageSize, setSoPageSize] = React.useState<number>(5);
  const [soPage, setSoPage] = React.useState<number>(1);
  const [isSavingSo, setIsSavingSo] = React.useState(false);

  React.useEffect(() => {
    if (activeView === "pembukuan-masuk") {
      setNewBkDirection("income");
      setNewTfCategory(BOOKKEEPING_INCOME_CATEGORIES[0]);
    } else if (activeView === "pembukuan-keluar") {
      setNewBkDirection("expense");
      setNewTfCategory("");
    }
  }, [activeView]);

  // Riwayat Pemasukan & Pengeluaran Kas Shift dengan filter tanggal WIB (default: Hari Ini)
  const [closedAdjustmentShifts, setClosedAdjustmentShifts] = React.useState<
    ClosedShiftAdjustmentSource[]
  >(initialData.cashAdjustmentClosedShifts);
  const [adjRangeStart, setAdjRangeStart] = React.useState<string>(
    initialData.cashAdjustmentRange.startDate
  );
  const [adjRangeEnd, setAdjRangeEnd] = React.useState<string>(
    initialData.cashAdjustmentRange.endDate
  );
  const [isLoadingAdjRange, setIsLoadingAdjRange] = React.useState(false);
  const [newTfDate, setNewTfDate] = React.useState<string>(() => toWibYmd());
  const [newTfCategory, setNewTfCategory] = React.useState<string>("");
  const [newTfDesc, setNewTfDesc] = React.useState<string>("");
  const [newTfAmount, setNewTfAmount] = React.useState<string>("");
  const [editingTfId, setEditingTfId] = React.useState<string | null>(null);
  const [editBkDirection, setEditBkDirection] =
    React.useState<BookkeepingDirection>("expense");
  const [editBkMethod, setEditBkMethod] =
    React.useState<BookkeepingMethod>("transfer");
  const [editTfDate, setEditTfDate] = React.useState<string>("");
  const [editTfCategory, setEditTfCategory] = React.useState<string>("");
  const [editTfDesc, setEditTfDesc] = React.useState<string>("");
  const [editTfAmount, setEditTfAmount] = React.useState<string>("");
  const [confirmDeleteTfId, setConfirmDeleteTfId] = React.useState<string | null>(
    null
  );
  const [loadedReportTransferEntries, setLoadedReportTransferEntries] =
    React.useState<TransferBookkeepingEntryView[] | null>(null);
  const [loadedReportBookkeeping, setLoadedReportBookkeeping] =
    React.useState<{
      cashIn: BookkeepingEntryView[];
      cashOut: BookkeepingEntryView[];
      tfIn: BookkeepingEntryView[];
    } | null>(null);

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

  const cashierStation = React.useMemo(
    () => pickCashierPrinterStation(initialData.printerStations ?? []),
    [initialData.printerStations]
  );

  const [btPaperSize, setBtPaperSize] = React.useState<ReceiptPaperSize>(
    () => cashierStation?.paperSize ?? "58mm"
  );

  React.useEffect(() => {
    const prefs = loadCashierPrintPreferences();
    let legacySize: string | null = null;
    try {
      legacySize = window.localStorage.getItem(
        LEGACY_RECEIPT_PAPER_SIZE_STORAGE_KEY
      );
    } catch {
      // Abaikan error storage
    }
    const resolved = resolvePreferredPaperSizeForStations({
      stations: initialData.printerStations ?? [],
      prefs,
      legacyReceiptSize: legacySize,
    });
    setBtPaperSize(resolved);
  }, [initialData.printerStations]);

  function handleSelectBtPaperSize(nextSize: ReceiptPaperSize) {
    setBtPaperSize(nextSize);
    syncLocalReceiptPaperPreference(nextSize);
  }
  const [btPrinterState, setBtPrinterState] =
    React.useState<BluetoothPrinterState>(() => getBluetoothPrinterState());
  const [stationBtStates, setStationBtStates] = React.useState<
    Record<string, BluetoothPrinterState>
  >(() => getAllStationPrinterStates());
  const [printDialogSource, setPrintDialogSource] =
    React.useState<SavedShiftClosingReport | null>(null);
  const [selectedHistoryReport, setSelectedHistoryReport] =
    React.useState<SavedShiftClosingReport | null>(
      activeView === "riwayat" ? (initialData.recentReports[0] ?? null) : null
    );
  const [printDialogFeedback, setPrintDialogFeedback] = React.useState<{
    type: "success" | "info" | "error";
    text: string;
  } | null>(null);

  const effectiveBtState = React.useMemo(() => {
    if (cashierStation) {
      const stationState = stationBtStates[cashierStation.id];
      if (stationState && stationState.status !== "disconnected") {
        return stationState;
      }
    }
    return btPrinterState;
  }, [cashierStation, stationBtStates, btPrinterState]);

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
    setSalesMetrics(initialData.salesMetrics ?? initialData.currentMetrics);
    setRecentReports(initialData.recentReports);
    setHistoryRangeStart(initialData.recentReportsRange.startDate);
    setHistoryRangeEnd(initialData.recentReportsRange.endDate);
    setHistoryPage(1);
    setBookkeepingEntries(initialData.bookkeepingEntries);
    setShiftBookkeepingEntries(initialData.shiftBookkeepingEntries);
    setTfRangeStart(initialData.bookkeepingRange.startDate);
    setTfRangeEnd(initialData.bookkeepingRange.endDate);
    setClosedAdjustmentShifts(initialData.cashAdjustmentClosedShifts);
    setAdjRangeStart(initialData.cashAdjustmentRange.startDate);
    setAdjRangeEnd(initialData.cashAdjustmentRange.endDate);
    setLoadedReportTransferEntries(null);
    setLoadedReportBookkeeping(null);
    setSelectedHistoryReport((prev) => {
      if (activeView === "riwayat") {
        if (prev) {
          const matched = initialData.recentReports.find(
            (r) => r.reportId === prev.reportId || r.reportNo === prev.reportNo
          );
          if (matched) return matched;
        }
        return initialData.recentReports[0] ?? null;
      }
      return null;
    });
    setExpenseCategories(initialData.expenseCategories);
  }, [initialData, activeView]);

  React.useEffect(() => {
    const unsubDefault = subscribeBluetoothPrinterState(setBtPrinterState);
    const unsubStations = subscribeAllStationPrinterStates(setStationBtStates);

    const reconnectPrinters = () => {
      if (cashierStation) {
        void reconnectStationPrintersWithReport([
          {
            stationId: cashierStation.id,
            btDeviceId: cashierStation.btDeviceId,
            btDeviceName: cashierStation.btDeviceName,
          },
        ]);
      }
      void tryReconnectSavedBluetoothPrinter();
    };

    reconnectPrinters();
    const retryTimer = window.setTimeout(reconnectPrinters, 900);

    const onVisibilityOrFocus = () => {
      if (!document.hidden) {
        reconnectPrinters();
      }
    };
    document.addEventListener("visibilitychange", onVisibilityOrFocus);
    window.addEventListener("focus", onVisibilityOrFocus);

    return () => {
      window.clearTimeout(retryTimer);
      unsubDefault();
      unsubStations();
      document.removeEventListener("visibilitychange", onVisibilityOrFocus);
      window.removeEventListener("focus", onVisibilityOrFocus);
    };
  }, [cashierStation]);

  const expenseCategorySummary = React.useMemo(
    () =>
      summarizeShiftExpensesByCategory(
        expenses,
        expenseCategories.map((cat) => cat.name)
      ),
    [expenses, expenseCategories]
  );

  const filteredBookkeepingEntries = React.useMemo(() => {
    if (activeView === "pembukuan-masuk") {
      return bookkeepingEntries.filter(
        (e) => e.direction === "income" || e.direction === "capital"
      );
    }
    if (activeView === "pembukuan-keluar") {
      return bookkeepingEntries.filter((e) => e.direction === "expense");
    }
    return bookkeepingEntries;
  }, [bookkeepingEntries, activeView]);

  const bookkeepingSummary = React.useMemo(
    () => groupBookkeepingEntriesByDate(filteredBookkeepingEntries, "desc"),
    [filteredBookkeepingEntries]
  );

  const filteredShiftOpnameItems = React.useMemo(() => {
    const items = initialData.shiftOpnameItems ?? [];
    const q = soSearch.trim().toLowerCase();
    if (!q) return items;
    return items.filter(
      (i) =>
        i.name.toLowerCase().includes(q) ||
        i.category.toLowerCase().includes(q)
    );
  }, [initialData.shiftOpnameItems, soSearch]);

  const paginatedShiftOpnameItems = React.useMemo(() => {
    const start = (Math.max(1, soPage) - 1) * soPageSize;
    return filteredShiftOpnameItems.slice(start, start + soPageSize);
  }, [filteredShiftOpnameItems, soPage, soPageSize]);

  const isOwnerStaff = initialData.staff.role === "owner";

  const bookkeepingExpenseOptions = React.useMemo(() => {
    const base = expenseCategories.map((c) => c.name);
    for (const extra of ["Sewa Tempat", "Listrik, Air & Gas", "Pembelian Aset"]) {
      if (!base.some((x) => x.toLowerCase() === extra.toLowerCase())) {
        base.push(extra);
      }
    }
    return base;
  }, [expenseCategories]);

  const activeDraftAdjustmentSource = React.useMemo(
    () =>
      activeReportNo === "DRAFT"
        ? {
            shiftStartIso: fromLocalDatetimeInputWIB(shiftStartLocal),
            shiftEndIso: hasExplicitEndTime
              ? fromLocalDatetimeInputWIB(shiftEndLocal)
              : null,
            updatedAt: draftUpdatedAt,
            shiftInCashierName,
            shiftOutCashierName,
            incomes,
            expenses,
          }
        : {
            shiftStartIso: initialData.activeDraft.shiftStartIso,
            shiftEndIso: initialData.activeDraft.shiftEndIso,
            updatedAt: initialData.activeDraft.updatedAt,
            shiftInCashierName: initialData.activeDraft.shiftInCashierName,
            shiftOutCashierName: initialData.activeDraft.shiftOutCashierName,
            incomes: initialData.activeDraft.incomes,
            expenses: initialData.activeDraft.expenses,
          },
    [
      activeReportNo,
      shiftStartLocal,
      shiftEndLocal,
      hasExplicitEndTime,
      draftUpdatedAt,
      shiftInCashierName,
      shiftOutCashierName,
      incomes,
      expenses,
      initialData.activeDraft,
    ]
  );

  const incomeHistorySummary = React.useMemo(
    () =>
      groupShiftCashAdjustmentsByDate({
        kind: "income",
        closedShifts: closedAdjustmentShifts,
        activeDraft: activeDraftAdjustmentSource,
        startDate: adjRangeStart,
        endDate: adjRangeEnd,
      }),
    [
      closedAdjustmentShifts,
      activeDraftAdjustmentSource,
      adjRangeStart,
      adjRangeEnd,
    ]
  );

  const expenseHistorySummary = React.useMemo(
    () =>
      groupShiftCashAdjustmentsByDate({
        kind: "expense",
        closedShifts: closedAdjustmentShifts,
        activeDraft: activeDraftAdjustmentSource,
        startDate: adjRangeStart,
        endDate: adjRangeEnd,
      }),
    [
      closedAdjustmentShifts,
      activeDraftAdjustmentSource,
      adjRangeStart,
      adjRangeEnd,
    ]
  );

  const activeShiftBookkeepingSummary = React.useMemo(() => {
    if (loadedReportBookkeeping !== null) {
      const tfOut = loadedReportTransferEntries ?? [];
      return {
        cashIncomes: loadedReportBookkeeping.cashIn,
        cashExpenses: loadedReportBookkeeping.cashOut,
        transferIncomes: loadedReportBookkeeping.tfIn,
        transferExpenses: tfOut,
        totalCashIncome: loadedReportBookkeeping.cashIn.reduce(
          (sum, e) => sum + e.amount,
          0
        ),
        totalCashExpense: loadedReportBookkeeping.cashOut.reduce(
          (sum, e) => sum + e.amount,
          0
        ),
        totalTransferIncome: loadedReportBookkeeping.tfIn.reduce(
          (sum, e) => sum + e.amount,
          0
        ),
        totalTransferExpense: tfOut.reduce((sum, e) => sum + e.amount, 0),
      };
    }

    const scoped = filterBookkeepingEntriesForShiftWindow(
      shiftBookkeepingEntries,
      metrics.shiftStartIso,
      metrics.shiftEndIso
    );
    const breakdown = summarizeShiftBookkeepingEntries(scoped);
    return {
      cashIncomes: breakdown.cashIncomes,
      cashExpenses: breakdown.cashExpenses,
      transferIncomes: breakdown.transferIncomes,
      transferExpenses: breakdown.transferExpenses.map((e) => ({
        id: e.id,
        journalNo: e.journalNo,
        entryDate: e.entryDate,
        category: e.category,
        description: e.description,
        amount: e.amount,
        createdAt: e.createdAt,
        actorName: e.actorName,
      })),
      totalCashIncome: breakdown.totalCashIncome,
      totalCashExpense: breakdown.totalCashExpense,
      totalTransferIncome: breakdown.totalTransferIncome,
      totalTransferExpense: breakdown.totalTransferExpense,
    };
  }, [
    loadedReportBookkeeping,
    loadedReportTransferEntries,
    shiftBookkeepingEntries,
    metrics.shiftStartIso,
    metrics.shiftEndIso,
  ]);

  const shiftTransferEntries = activeShiftBookkeepingSummary.transferExpenses;
  const totalTransferExpenses =
    activeShiftBookkeepingSummary.totalTransferExpense;
  const totalBookkeepingCashIn = activeShiftBookkeepingSummary.totalCashIncome;
  const totalBookkeepingCashOut =
    activeShiftBookkeepingSummary.totalCashExpense;
  const totalTransferIncomes =
    activeShiftBookkeepingSummary.totalTransferIncome;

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
        bookkeepingCashInTotal: totalBookkeepingCashIn,
        bookkeepingCashOutTotal: totalBookkeepingCashOut,
        actualClosingCash: actualClosingOverride,
      }),
    [
      openingCash,
      metrics.cashRevenue,
      metrics.cashRefundTotal,
      incomes,
      expenses,
      totalBookkeepingCashIn,
      totalBookkeepingCashOut,
      actualClosingOverride,
    ]
  );

  async function persistDraftToServer(overrides?: {
    incomes?: ShiftCashIncomeItem[];
    expenses?: ShiftExpenseItem[];
    shiftStartIso?: string;
    shiftEndIso?: string | null;
    markShiftOpen?: boolean;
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
        markShiftOpen: overrides?.markShiftOpen,
      });

      if (!res.ok) {
        toast.error(res.message);
        return false;
      }

      if (res.draft) {
        setShiftInCashierName(res.draft.shiftInCashierName);
        setShiftOutCashierName(res.draft.shiftOutCashierName);
        setDraftUpdatedAt(res.draft.updatedAt);
        setDraftUpdatedBy(res.draft.updatedByName);
      }
      if (res.metrics) {
        setMetrics(res.metrics);
      }
      if (typeof res.isShiftOpen === "boolean") {
        setIsShiftOpen(res.isShiftOpen);
      }
      setActiveReportNo("DRAFT");
      router.refresh();
      toast.success(overrides?.successMessage ?? res.message);
      return true;
    } finally {
      setIsSavingDraft(false);
    }
  }

  async function handleSubmitShiftOpname(e: React.FormEvent) {
    e.preventDefault();
    const items = initialData.shiftOpnameItems ?? [];
    if (items.length === 0) {
      toast.error("Belum ada barang bahan baku di outlet ini.");
      return;
    }
    setIsSavingSo(true);
    try {
      const res = await submitShiftStockOpnameAction({
        notes: soNotes.trim() || undefined,
        counts: items.map((item) => ({
          ingredientId: item.id,
          physicalQty: Math.max(
            0,
            roundStockQty(
              Number(soCounts[item.id] ?? item.currentStock) || 0
            )
          ),
        })),
      });
      if (!res.ok) {
        toast.error(res.message);
        return;
      }
      toast.success(res.message);
      setSoNotes("");
    } finally {
      setIsSavingSo(false);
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
      if (res.shiftBookkeepingEntries) {
        setShiftBookkeepingEntries(res.shiftBookkeepingEntries);
      }
      setLoadedReportTransferEntries(null);
      setLoadedReportBookkeeping(null);
      setSelectedHistoryReport(null);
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

  async function handleSaveShiftStaffAndWindow() {
    if (!shiftInCashierName.trim() || !shiftOutCashierName.trim()) {
      toast.error("Nama Kasir Shift In dan Shift Out wajib diisi.");
      return;
    }
    const ok = await persistDraftToServer({
      successMessage: `Petugas shift (${shiftInCashierName.trim()} → ${shiftOutCashierName.trim()}) & jam shift tersimpan ke draft.`,
    });
    if (ok) {
      await handleRefreshMetrics();
    }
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

  async function handleApplyTfDateRange(start: string, end: string) {
    if (!start || !end) return;
    const [resolvedStart, resolvedEnd] =
      start <= end ? [start, end] : [end, start];
    setTfRangeStart(resolvedStart);
    setTfRangeEnd(resolvedEnd);
    setIsLoadingTfRange(true);
    try {
      const res = await getTransferBookkeepingByRangeAction({
        startDate: resolvedStart,
        endDate: resolvedEnd,
      });
      if (!res.ok) {
        toast.error(res.message);
        return;
      }
      if (res.bookkeepingEntries) setBookkeepingEntries(res.bookkeepingEntries);
    } finally {
      setIsLoadingTfRange(false);
    }
  }

  async function handleApplyCashAdjustmentDateRange(
    start: string,
    end: string
  ) {
    if (!start || !end) return;
    const [resolvedStart, resolvedEnd] =
      start <= end ? [start, end] : [end, start];
    setAdjRangeStart(resolvedStart);
    setAdjRangeEnd(resolvedEnd);
    setIsLoadingAdjRange(true);
    try {
      const res = await getShiftCashAdjustmentsByRangeAction({
        startDate: resolvedStart,
        endDate: resolvedEnd,
      });
      if (!res.ok || !res.closedShifts) {
        toast.error(res.message);
        return;
      }
      setClosedAdjustmentShifts(res.closedShifts);
    } finally {
      setIsLoadingAdjRange(false);
    }
  }

  async function handleApplyHistoryDateRange(start: string, end: string) {
    if (!start || !end) return;
    const [resolvedStart, resolvedEnd] =
      start <= end ? [start, end] : [end, start];
    setHistoryRangeStart(resolvedStart);
    setHistoryRangeEnd(resolvedEnd);
    setIsLoadingHistoryRange(true);
    try {
      const res = await getShiftClosingHistoryByRangeAction({
        startDate: resolvedStart,
        endDate: resolvedEnd,
      });
      if (!res.ok || !res.reports) {
        toast.error(res.message);
        return;
      }
      setRecentReports(res.reports);
      setHistoryPage(1);
      setSelectedHistoryReport((prev) => {
        if (prev) {
          const matched = res.reports?.find(
            (r) => r.reportId === prev.reportId || r.reportNo === prev.reportNo
          );
          if (matched) return matched;
        }
        return res.reports?.[0] ?? null;
      });
    } finally {
      setIsLoadingHistoryRange(false);
    }
  }

  async function refreshHistoryReportsSilent() {
    try {
      const res = await getShiftClosingHistoryByRangeAction({
        startDate: historyRangeStart,
        endDate: historyRangeEnd,
      });
      if (res.ok && res.reports) {
        setRecentReports(res.reports);
        setSelectedHistoryReport((prev) => {
          if (!prev) return activeView === "riwayat" ? (res.reports?.[0] ?? null) : null;
          return (
            res.reports?.find(
              (r) => r.reportId === prev.reportId || r.reportNo === prev.reportNo
            ) ?? (res.reports?.[0] ?? null)
          );
        });
      }
    } catch {
      // Abaikan kegagalan sinkronisasi riwayat di latar belakang
    }
  }

  function handleStartEditTfEntry(entry: BookkeepingEntryView) {
    setEditingTfId(entry.id);
    setEditBkDirection(entry.direction);
    setEditBkMethod(entry.method);
    setEditTfDate(entry.entryDate);
    setEditTfCategory(entry.category);
    setEditTfDesc(entry.description);
    setEditTfAmount(String(entry.amount));
    setConfirmDeleteTfId(null);
  }

  async function handleSaveEditTfEntry(id: string) {
    const desc = editTfDesc.trim();
    const amt = Number.parseInt(editTfAmount.replace(/[^\d]/g, ""), 10) || 0;
    if (!/^\d{4}-\d{2}-\d{2}$/.test(editTfDate)) {
      toast.error("Pilih tanggal yang valid.");
      return;
    }
    if (!editTfCategory.trim()) {
      toast.error("Pilih kategori pembukuan yang valid.");
      return;
    }
    if (desc.length < 2) {
      toast.error("Keterangan pembukuan minimal 2 karakter.");
      return;
    }
    if (amt <= 0) {
      toast.error("Nominal harus lebih dari Rp 0.");
      return;
    }

    setIsSavingTf(true);
    try {
      const res = await updateBookkeepingEntryAction({
        id,
        entryDate: editTfDate,
        direction: editBkDirection,
        method: editBkMethod,
        category: editTfCategory,
        description: desc,
        amount: amt,
      });
      if (!res.ok || !res.entry) {
        toast.error(res.message);
        return;
      }
      const updated = res.entry;
      setBookkeepingEntries((prev) =>
        prev
          .map((item) => (item.id === id ? updated : item))
          .filter(
            (item) =>
              item.entryDate >= tfRangeStart && item.entryDate <= tfRangeEnd
          )
      );
      setShiftBookkeepingEntries((prev) =>
        prev.map((item) => (item.id === id ? updated : item))
      );
      setEditingTfId(null);
      void refreshHistoryReportsSilent();
      toast.success(res.message);
    } finally {
      setIsSavingTf(false);
    }
  }

  async function handleDeleteTfEntry(id: string) {
    setIsSavingTf(true);
    try {
      const res = await deleteBookkeepingEntryAction({ id });
      if (!res.ok) {
        toast.error(res.message);
        return;
      }
      setBookkeepingEntries((prev) => prev.filter((item) => item.id !== id));
      setShiftBookkeepingEntries((prev) => prev.filter((item) => item.id !== id));
      setConfirmDeleteTfId(null);
      if (editingTfId === id) {
        setEditingTfId(null);
      }
      void refreshHistoryReportsSilent();
      toast.success(res.message);
    } finally {
      setIsSavingTf(false);
    }
  }

  async function handleSaveTransferBookkeeping() {
    const desc = newTfDesc.trim();
    const amt = Number.parseInt(newTfAmount.replace(/[^\d]/g, ""), 10) || 0;

    if (!newTfCategory.trim()) {
      toast.error("Pilih kategori pembukuan terlebih dahulu.");
      return;
    }
    if (desc.length < 2) {
      toast.error(
        "Masukkan keterangan pembukuan (minimal 2 karakter)."
      );
      return;
    }
    if (amt <= 0) {
      toast.error("Masukkan nominal Rupiah yang valid (> Rp 0).");
      return;
    }

    setIsSavingTf(true);
    try {
      const res = await createBookkeepingEntryAction({
        entryDate: newTfDate,
        direction: newBkDirection,
        method: newBkMethod,
        category: newTfCategory,
        description: desc,
        amount: amt,
      });
      if (!res.ok || !res.entry) {
        toast.error(res.message);
        return;
      }
      const created = res.entry;
      setShiftBookkeepingEntries((prev) => [created, ...prev]);
      if (created.entryDate >= tfRangeStart && created.entryDate <= tfRangeEnd) {
        setBookkeepingEntries((prev) => [created, ...prev]);
      } else {
        const nextStart =
          created.entryDate < tfRangeStart ? created.entryDate : tfRangeStart;
        const nextEnd =
          created.entryDate > tfRangeEnd ? created.entryDate : tfRangeEnd;
        setTfRangeStart(nextStart);
        setTfRangeEnd(nextEnd);
        await handleApplyTfDateRange(nextStart, nextEnd);
      }
      setNewTfCategory("");
      setNewTfDesc("");
      setNewTfAmount("");
      void refreshHistoryReportsSilent();
      toast.success(res.message);
    } finally {
      setIsSavingTf(false);
    }
  }

  const fallbackMenuSalesSummary = React.useMemo(() => {
    if (salesMetrics.menuSalesSummary) {
      return salesMetrics.menuSalesSummary;
    }
    const items = salesMetrics.soldItemsSummary.map((s) => ({
      productName: s.productName,
      categoryName: s.categoryName ?? undefined,
      totalQty: s.totalQty,
      avgUnitPrice:
        s.avgUnitPrice ??
        (s.totalQty > 0 ? Math.floor(s.totalAmount / s.totalQty) : 0),
      totalBillAmount: s.totalAmount,
      rawLineTotal: s.totalAmount,
    }));
    const totalQty = items.reduce((sum, i) => sum + i.totalQty, 0);
    const totalPayment = items.reduce((sum, i) => sum + i.totalBillAmount, 0);
    return {
      items,
      categories: salesMetrics.menuCategories,
      totalQty,
      totalPayment,
      paidBillsCount: salesMetrics.paidOrders.length,
      entertainQty: 0,
      entertainAmount: salesMetrics.entertainTotal ?? 0,
    };
  }, [salesMetrics]);

  async function handleApplySalesDateRange(range: {
    startDate: string;
    endDate: string;
  }) {
    const startIso = new Date(`${range.startDate}T00:00:00+07:00`).toISOString();
    const endIso = new Date(`${range.endDate}T23:59:59.999+07:00`).toISOString();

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
      setSalesMetrics(res.metrics);
      toast.success(
        `Menampilkan penjualan ${range.startDate} s/d ${range.endDate}.`
      );
    } finally {
      setIsLoadingMetrics(false);
    }
  }

  async function handleApplySalesShiftPreset(
    preset: "today" | "morning" | "evening"
  ) {
    const now = new Date();
    const wibMs = now.getTime() + 7 * 60 * 60 * 1000;
    const wibDateStr = new Date(wibMs).toISOString().slice(0, 10);
    const nowLocalStr = new Date(wibMs).toISOString().slice(0, 16);

    let startIso = new Date(`${wibDateStr}T00:00:00+07:00`).toISOString();
    let endIso = new Date(`${nowLocalStr}:59+07:00`).toISOString();

    if (preset === "morning") {
      startIso = new Date(`${wibDateStr}T07:00:00+07:00`).toISOString();
      endIso = new Date(`${wibDateStr}T15:00:00+07:00`).toISOString();
    } else if (preset === "evening") {
      startIso = new Date(`${wibDateStr}T15:00:00+07:00`).toISOString();
      endIso = new Date(`${nowLocalStr}:59+07:00`).toISOString();
    }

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
      setSalesMetrics(res.metrics);
      toast.success("Data penjualan menu berhasil diperbarui.");
    } finally {
      setIsLoadingMetrics(false);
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
      // Pertahankan seluruh entri pembukuan TF lintas hari agar tidak ikut hilang setelah tutup shift
      setLoadedReportTransferEntries(
        Array.isArray(res.report.transferBookkeepingEntries)
          ? res.report.transferBookkeepingEntries
          : []
      );
      setLoadedReportBookkeeping({
        cashIn: Array.isArray(res.report.bookkeepingCashInEntries)
          ? res.report.bookkeepingCashInEntries
          : [],
        cashOut: Array.isArray(res.report.bookkeepingCashOutEntries)
          ? res.report.bookkeepingCashOutEntries
          : [],
        tfIn: Array.isArray(res.report.transferIncomeEntries)
          ? res.report.transferIncomeEntries
          : [],
      });
      setRecentReports((prev) => [res.report!, ...prev.slice(0, 14)]);
      setDraftUpdatedAt(null);
      setDraftUpdatedBy(null);
      setIsShiftOpen(false);
      toast.success(res.message);

      if (shouldPrint) {
        const savedReport = res.report;
        setPrintDialogSource(savedReport);

        const latestStationState = cashierStation
          ? getAllStationPrinterStates()[cashierStation.id]
          : undefined;
        const latestDefaultState = getBluetoothPrinterState();
        const hasConnectedBluetooth =
          latestStationState?.status === "connected" ||
          latestDefaultState.status === "connected";

        if (hasConnectedBluetooth) {
          const printed = await executeBluetoothPrintForSource(savedReport, {
            silentFeedbackOnModal: true,
          });
          if (!printed) {
            setPrintDialogFeedback({
              type: "info",
              text: "Laporan berhasil disimpan. Pilih metode cetak (Bluetooth / RawBT / Browser) di bawah ini.",
            });
          }
        } else {
          setPrintDialogFeedback({
            type: "info",
            text: "Laporan tersimpan. Pilih metode cetak struk di perangkat ini (Bluetooth, RawBT Android, atau Browser/PDF).",
          });
        }
      }
    } finally {
      setIsSaving(false);
    }
  }

  function handleLoadSavedReport(
    report: SavedShiftClosingReport,
    openPrintModal = false
  ) {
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
    setLoadedReportTransferEntries(
      Array.isArray(report.transferBookkeepingEntries)
        ? report.transferBookkeepingEntries
        : []
    );
    setLoadedReportBookkeeping({
      cashIn: Array.isArray(report.bookkeepingCashInEntries)
        ? report.bookkeepingCashInEntries
        : [],
      cashOut: Array.isArray(report.bookkeepingCashOutEntries)
        ? report.bookkeepingCashOutEntries
        : [],
      tfIn: Array.isArray(report.transferIncomeEntries)
        ? report.transferIncomeEntries
        : [],
    });
    setMetrics(report.metrics);
    setActiveReportNo(report.reportNo);
    setSelectedHistoryReport(report);
    if (openPrintModal) {
      setPrintDialogSource(report);
      setPrintDialogFeedback({
        type: "info",
        text: `Struk #${report.reportNo} siap dicetak via Bluetooth, RawBT Android, atau Browser/PDF.`,
      });
    } else if (activeView !== "riwayat") {
      toast.info(`Laporan #${report.reportNo} dimuat ke pratinjau struk.`);
    }
  }

  function handleSelectHistoryReport(report: SavedShiftClosingReport) {
    setSelectedHistoryReport(report);
    handleLoadSavedReport(report, false);
  }

  function handleAppendTfSummaryToClosingNotes() {
    if (shiftTransferEntries.length === 0) return;
    const summaryLine = `[Info TF Non-Laci]: ${shiftTransferEntries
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

  function buildCurrentPrintableSource(): ShiftClosingPrintableSource {
    return {
      reportNo: activeReportNo,
      outletName: initialData.outlet.name,
      outletAddress: initialData.outlet.address,
      shiftInCashierName,
      shiftOutCashierName,
      shiftStartIso: metrics.shiftStartIso,
      shiftEndIso: metrics.shiftEndIso,
      openingCash,
      actualClosingCash,
      cashDifference,
      totalIncomes,
      totalExpenses,
      expectedClosingCash,
      incomes,
      expenses,
      bookkeepingCashInEntries: activeShiftBookkeepingSummary.cashIncomes,
      bookkeepingCashOutEntries: activeShiftBookkeepingSummary.cashExpenses,
      transferIncomeEntries: activeShiftBookkeepingSummary.transferIncomes,
      transferBookkeepingEntries: shiftTransferEntries,
      totalBookkeepingCashIn,
      totalBookkeepingCashOut,
      closingNotes,
      metrics,
    };
  }

  function buildShiftEscPosBytes(source: ShiftClosingPrintableSource): Uint8Array {
    return buildShiftClosingEscPosBytes(
      buildShiftClosingEscPosInputData(source, btPaperSize)
    );
  }

  async function executeBluetoothPrintForSource(
    source: ShiftClosingPrintableSource,
    options?: { silentFeedbackOnModal?: boolean }
  ): Promise<boolean> {
    try {
      const payload = buildShiftEscPosBytes(source);
      const latestStationConnected = cashierStation
        ? getAllStationPrinterStates()[cashierStation.id]?.status === "connected"
        : false;
      const latestDefaultConnected =
        getBluetoothPrinterState().status === "connected";

      const res =
        cashierStation && (latestStationConnected || !latestDefaultConnected)
          ? await printEscPosForStation(cashierStation.id, payload, {
              promptIfDisconnected: true,
              btDeviceId: cashierStation.btDeviceId,
              btDeviceName: cashierStation.btDeviceName,
            })
          : await printEscPosOverBluetooth(payload);

      const msg = `Struk Closing Shift #${source.reportNo} (${btPaperSize}) dikirim ke printer Bluetooth ${res.deviceName}.`;
      toast.success(msg);
      if (options?.silentFeedbackOnModal || printDialogSource) {
        setPrintDialogFeedback({ type: "success", text: msg });
      }
      return true;
    } catch (err) {
      const msg =
        err instanceof Error
          ? err.message
          : "Gagal mencetak struk Closing Shift via Bluetooth.";
      toast.error(msg);
      if (options?.silentFeedbackOnModal || printDialogSource) {
        setPrintDialogFeedback({ type: "error", text: msg });
      }
      return false;
    }
  }

  async function handlePrintShiftBluetooth(
    source: ShiftClosingPrintableSource = buildCurrentPrintableSource()
  ) {
    await executeBluetoothPrintForSource(source);
  }

  function handlePrintShiftRawBt(
    source: ShiftClosingPrintableSource = buildCurrentPrintableSource()
  ) {
    const payload = buildShiftEscPosBytes(source);
    triggerRawBtPrint(payload);
    const msg = `Struk Closing Shift #${source.reportNo} (${btPaperSize}) dikirim ke RawBT Android.`;
    toast.success(msg);
    if (printDialogSource) {
      setPrintDialogFeedback({ type: "success", text: msg });
    }
  }

  function handlePrintShiftBrowser() {
    window.setTimeout(() => {
      window.print();
    }, 60);
  }

  function renderReceiptPreview(target?: SavedShiftClosingReport | null) {
    const src = target ?? null;
    const resolvedIncomes = src?.incomes ?? incomes;
    const resolvedExpenses = src?.expenses ?? expenses;
    const resolvedMetrics = src?.metrics ?? metrics;
    const resolvedBkCashIn = src
      ? (src.bookkeepingCashInEntries ?? [])
      : activeShiftBookkeepingSummary.cashIncomes;
    const resolvedBkCashOut = src
      ? (src.bookkeepingCashOutEntries ?? [])
      : activeShiftBookkeepingSummary.cashExpenses;
    const resolvedTfIncomes = src
      ? (src.transferIncomeEntries ?? [])
      : activeShiftBookkeepingSummary.transferIncomes;
    const resolvedTransfer =
      src?.transferBookkeepingEntries ?? shiftTransferEntries;

    const resolvedBkCashInTotal =
      src?.totalBookkeepingCashIn ??
      resolvedBkCashIn.reduce((sum, item) => sum + item.amount, 0);
    const resolvedBkCashOutTotal =
      src?.totalBookkeepingCashOut ??
      resolvedBkCashOut.reduce((sum, item) => sum + item.amount, 0);

    const resolvedSummary = calculateShiftCashSummary({
      openingCash: src?.openingCash ?? openingCash,
      cashRevenue: resolvedMetrics.cashRevenue,
      cashRefundTotal: resolvedMetrics.cashRefundTotal,
      incomes: resolvedIncomes,
      expenses: resolvedExpenses,
      bookkeepingCashInTotal: resolvedBkCashInTotal,
      bookkeepingCashOutTotal: resolvedBkCashOutTotal,
      actualClosingCash: src?.actualClosingCash ?? actualClosingCash,
    });

    return (
      <ClosingShiftReceiptPreview
        outletName={src?.outletName ?? initialData.outlet.name}
        outletAddress={src?.outletAddress ?? initialData.outlet.address}
        reportNo={src?.reportNo ?? activeReportNo}
        shiftInCashierName={src?.shiftInCashierName ?? shiftInCashierName}
        shiftOutCashierName={src?.shiftOutCashierName ?? shiftOutCashierName}
        openingCash={src?.openingCash ?? openingCash}
        actualClosingCash={src?.actualClosingCash ?? actualClosingCash}
        expectedClosingCash={
          src?.expectedClosingCash ?? resolvedSummary.expectedClosingCash
        }
        cashDifference={src?.cashDifference ?? resolvedSummary.cashDifference}
        totalIncomes={src?.totalIncomes ?? resolvedSummary.totalIncomes}
        totalExpenses={src?.totalExpenses ?? resolvedSummary.totalExpenses}
        closingNotes={src?.closingNotes ?? closingNotes}
        incomes={resolvedIncomes}
        expenses={resolvedExpenses}
        bookkeepingCashInEntries={resolvedBkCashIn}
        bookkeepingCashOutEntries={resolvedBkCashOut}
        transferIncomeEntries={resolvedTfIncomes}
        transferEntries={resolvedTransfer}
        metrics={resolvedMetrics}
      />
    );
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
          <div className="flex flex-wrap items-center gap-2">
            <Button
              type="button"
              size="sm"
              disabled={isSavingDraft || isLoadingMetrics}
              onClick={() => void handleSaveShiftStaffAndWindow()}
              className="min-h-10 bg-[#1B5E86] text-white hover:bg-[#154B6B] font-semibold"
            >
              <Save className="mr-1.5 h-3.5 w-3.5" />
              {isSavingDraft ? "Menyimpan..." : "Simpan Petugas & Jam Shift"}
            </Button>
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
        </div>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div className="space-y-1.5">
            <div className="flex items-center justify-between gap-2">
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                Kasir Shift In (Masuk)
              </label>
              {initialData.staffNames.length > 0 && (
                <select
                  aria-label="Pilih Kasir Shift In"
                  value={
                    initialData.staffNames.includes(shiftInCashierName)
                      ? shiftInCashierName
                      : ""
                  }
                  onChange={(e) => {
                    if (e.target.value) setShiftInCashierName(e.target.value);
                  }}
                  className="h-7 max-w-[170px] rounded-md border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-2 text-[11px] text-slate-700 dark:text-slate-200"
                >
                  <option value="">-- Pilih Staf --</option>
                  {initialData.staffNames.map((n) => (
                    <option key={`in-${n}`} value={n}>
                      {n}
                    </option>
                  ))}
                </select>
              )}
            </div>
            <Input
              list="closing-shift-staff-list"
              value={shiftInCashierName}
              onChange={(e) => setShiftInCashierName(e.target.value)}
              placeholder="Nama kasir pembuka"
              className="min-h-11"
            />
          </div>
          <div className="space-y-1.5">
            <div className="flex items-center justify-between gap-2">
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                Kasir Shift Out (Penutup)
              </label>
              {initialData.staffNames.length > 0 && (
                <select
                  aria-label="Pilih Kasir Shift Out"
                  value={
                    initialData.staffNames.includes(shiftOutCashierName)
                      ? shiftOutCashierName
                      : ""
                  }
                  onChange={(e) => {
                    if (e.target.value) setShiftOutCashierName(e.target.value);
                  }}
                  className="h-7 max-w-[170px] rounded-md border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-2 text-[11px] text-slate-700 dark:text-slate-200"
                >
                  <option value="">-- Pilih Staf --</option>
                  {initialData.staffNames.map((n) => (
                    <option key={`out-${n}`} value={n}>
                      {n}
                    </option>
                  ))}
                </select>
              )}
            </div>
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

  const _renderIncomesCard = () => (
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

        {renderShiftCashAdjustmentHistorySection("income")}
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

  const _renderExpensesCard = () => (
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

        {renderShiftCashAdjustmentHistorySection("expense")}
      </CardContent>
    </Card>
  );

  const renderShiftCashAdjustmentHistorySection = (
    kind: ShiftCashAdjustmentKind
  ) => {
    const isIncome = kind === "income";
    const summary = isIncome ? incomeHistorySummary : expenseHistorySummary;
    const todayRange = getDefaultTodayRangeWIB();
    const todayYmd = todayRange.startDate;
    const sevenDaysStart = toWibYmd(
      new Date(Date.now() - 6 * 24 * 60 * 60 * 1000)
    );
    const monthRange = getDefaultMonthToDateRangeWIB();
    const isDefaultToday =
      adjRangeStart === todayYmd && adjRangeEnd === todayYmd;

    return (
      <div className="space-y-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-950/30 p-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h4 className="flex items-center gap-2 text-sm font-bold text-slate-900 dark:text-slate-100">
              <History
                className={`h-4 w-4 ${isIncome ? "text-emerald-600" : "text-rose-600"}`}
              />
              {isIncome
                ? "Riwayat & Filter Tanggal Pemasukan Kas Shift"
                : "Riwayat & Filter Tanggal Pengeluaran Kas Shift"}
            </h4>
            <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
              Menampilkan gabungan catatan draft shift aktif dan laporan closing
              shift pada rentang tanggal WIB terpilih.
            </p>
          </div>
          <div
            className={`rounded-xl border px-3.5 py-2 text-right ${
              isIncome
                ? "border-emerald-200 dark:border-emerald-800/70 bg-emerald-50 dark:bg-emerald-950/40"
                : "border-rose-200 dark:border-rose-800/70 bg-rose-50 dark:bg-rose-950/40"
            }`}
          >
            <div className="text-[11px] font-semibold text-slate-600 dark:text-slate-300">
              Total Periode ({adjRangeStart} s/d {adjRangeEnd})
            </div>
            <div
              className={`text-base font-extrabold tabular-nums ${
                isIncome
                  ? "text-emerald-700 dark:text-emerald-300"
                  : "text-rose-700 dark:text-rose-300"
              }`}
            >
              {isIncome ? "+ " : "- "}
              {formatRupiah(summary.grandTotal)}
            </div>
            <div className="text-[10px] text-slate-500 dark:text-slate-400">
              {summary.totalCount} item • {summary.daysCount} hari tercatat
            </div>
          </div>
        </div>

        {/* Preset & Custom Rentang Tanggal */}
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-3">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="inline-flex items-center gap-1 text-xs font-semibold text-slate-600 dark:text-slate-300">
              <CalendarRange className="h-3.5 w-3.5 text-[#1E88E5]" />
              Periode:
            </span>
            <Button
              type="button"
              size="sm"
              disabled={isLoadingAdjRange}
              variant={isDefaultToday ? "default" : "outline"}
              onClick={() =>
                void handleApplyCashAdjustmentDateRange(todayYmd, todayYmd)
              }
              className="min-h-11 text-xs"
            >
              Hari Ini
            </Button>
            <Button
              type="button"
              size="sm"
              disabled={isLoadingAdjRange}
              variant={
                adjRangeStart === sevenDaysStart && adjRangeEnd === todayYmd
                  ? "default"
                  : "outline"
              }
              onClick={() =>
                void handleApplyCashAdjustmentDateRange(sevenDaysStart, todayYmd)
              }
              className="min-h-11 text-xs"
            >
              7 Hari
            </Button>
            <Button
              type="button"
              size="sm"
              disabled={isLoadingAdjRange}
              variant={
                adjRangeStart === monthRange.startDate &&
                adjRangeEnd === monthRange.endDate &&
                monthRange.startDate !== todayYmd
                  ? "default"
                  : "outline"
              }
              onClick={() =>
                void handleApplyCashAdjustmentDateRange(
                  monthRange.startDate,
                  monthRange.endDate
                )
              }
              className="min-h-11 text-xs"
            >
              Bulan Ini (Tgl 1–Hari Ini)
            </Button>
          </div>

          <DateRangeFilter
            startDate={adjRangeStart}
            endDate={adjRangeEnd}
            hasActiveCustomRange={!isDefaultToday}
            disabled={isLoadingAdjRange}
            onApply={(range) =>
              void handleApplyCashAdjustmentDateRange(
                range.startDate,
                range.endDate
              )
            }
            onReset={() =>
              void handleApplyCashAdjustmentDateRange(todayYmd, todayYmd)
            }
          />
        </div>

        {!isIncome && summary.categorySummary.length > 0 && (
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-3">
            <p className="mb-2 text-xs font-bold text-slate-600 dark:text-slate-300">
              Rekap Pengeluaran Periode Ini per Kategori
            </p>
            <div className="flex flex-wrap gap-2">
              {summary.categorySummary.map((item) => (
                <span
                  key={item.category}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3 py-1 text-xs"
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

        {summary.dailyGroups.length === 0 ? (
          <div className="rounded-xl border border-dashed border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 py-8 text-center text-xs text-slate-500 dark:text-slate-400">
            {isIncome
              ? `Belum ada pemasukan kas shift pada rentang ${adjRangeStart} s/d ${adjRangeEnd}.`
              : `Belum ada pengeluaran kas shift pada rentang ${adjRangeStart} s/d ${adjRangeEnd}.`}
          </div>
        ) : (
          <div className="space-y-3">
            {summary.dailyGroups.map((group) => (
              <div
                key={group.entryDate}
                className="overflow-hidden rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900"
              >
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 dark:border-slate-800 bg-slate-100/80 dark:bg-slate-800/80 px-4 py-2.5">
                  <div className="flex items-center gap-2">
                    <span className="text-xs sm:text-sm font-bold text-slate-900 dark:text-slate-100">
                      {formatDateHeadingWIB(group.entryDate)}
                    </span>
                    <Badge variant="outline" className="text-[10px]">
                      {group.itemCount} item
                    </Badge>
                  </div>
                  <div
                    className={`text-xs sm:text-sm font-extrabold tabular-nums ${
                      isIncome
                        ? "text-emerald-700 dark:text-emerald-400"
                        : "text-rose-600 dark:text-rose-400"
                    }`}
                  >
                    Subtotal Harian: {isIncome ? "+ " : "- "}
                    {formatRupiah(group.dailySubtotal)}
                  </div>
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full text-sm">
                    <thead className="border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900 text-xs text-slate-500 dark:text-slate-400">
                      <tr>
                        <th className="px-4 py-2 text-left font-semibold">
                          Shift / Petugas
                        </th>
                        {!isIncome && (
                          <th className="px-4 py-2 text-left font-semibold">
                            Kategori
                          </th>
                        )}
                        <th className="px-4 py-2 text-left font-semibold">
                          Keterangan &amp; Qty
                        </th>
                        <th className="px-4 py-2 text-right font-semibold">
                          Nominal
                        </th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                      {group.entries.map((entry) => (
                        <tr key={entry.key}>
                          <td className="px-4 py-2.5">
                            <div className="flex flex-wrap items-center gap-1.5">
                              {entry.sourceStatus === "draft" ? (
                                <Badge variant="success" className="text-[10px]">
                                  Shift Aktif (Draft)
                                </Badge>
                              ) : (
                                <Badge variant="outline" className="text-[10px] font-mono">
                                  #{entry.reportNo || "SHIFT"}
                                </Badge>
                              )}
                            </div>
                            <div className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
                              {entry.cashierLabel} •{" "}
                              {formatDateTimeWIB(entry.timestampIso)}
                            </div>
                          </td>
                          {!isIncome && (
                            <td className="px-4 py-2.5">
                              <span className="inline-flex items-center rounded-md bg-slate-100 dark:bg-slate-800 px-2 py-0.5 text-xs font-medium text-slate-700 dark:text-slate-200">
                                {entry.category ?? "Operasional"}
                              </span>
                            </td>
                          )}
                          <td className="px-4 py-2.5">
                            <div className="font-semibold text-slate-900 dark:text-slate-100">
                              {entry.itemName}
                            </div>
                            <div className="text-xs text-slate-500 dark:text-slate-400">
                              {entry.qtyLabel}
                            </div>
                          </td>
                          <td
                            className={`px-4 py-2.5 text-right font-bold tabular-nums ${
                              isIncome
                                ? "text-emerald-700 dark:text-emerald-400"
                                : "text-rose-600 dark:text-rose-400"
                            }`}
                          >
                            {isIncome ? "+ " : "- "}
                            {formatRupiah(entry.amount)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    );
  };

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
                  markShiftOpen: true,
                  successMessage: `Kas Awal (${formatRupiah(openingCash)}) tersimpan! Shift & pesanan outlet kini DIBUKA.`,
                })
              }
              className="min-h-11 w-full border-emerald-400 bg-emerald-50 text-emerald-900 hover:bg-emerald-100 dark:border-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-200 font-bold"
            >
              <Save className="mr-1.5 h-4 w-4" />
              {isSavingDraft ? "Menyimpan..." : "Simpan Kas Awal & Buka Shift"}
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
            <span>
              (+) Pemasukan Kas Shift (
              {incomes.length +
                activeShiftBookkeepingSummary.cashIncomes.length}{" "}
              item masuk)
            </span>
            <span className="font-semibold">
              + {formatRupiah(totalIncomes + totalBookkeepingCashIn)}
            </span>
          </div>
          {activeShiftBookkeepingSummary.cashIncomes.length > 0 && (
            <div className="pl-4 space-y-0.5 text-[11px] text-emerald-700/90 dark:text-emerald-300/90">
              {activeShiftBookkeepingSummary.cashIncomes.map((item) => (
                <div key={item.id} className="flex justify-between gap-2">
                  <span>
                    • {item.description} [{item.category}]
                  </span>
                  <span>+ {formatRupiah(item.amount)}</span>
                </div>
              ))}
            </div>
          )}
          <div className="flex justify-between text-sky-700 dark:text-sky-400">
            <span>
              (i) Pembayaran QRIS Masuk ({metrics.qrisOrderCount} order —
              Non-Laci)
            </span>
            <span className="font-semibold">
              {formatRupiah(metrics.qrisRevenue)}
            </span>
          </div>
          {activeShiftBookkeepingSummary.transferIncomes.length > 0 && (
            <div className="flex justify-between text-sky-700 dark:text-sky-400">
              <span>
                (i) Pembukuan Masuk / Event TF (
                {activeShiftBookkeepingSummary.transferIncomes.length} item —
                Non-Laci)
              </span>
              <span className="font-semibold">
                + {formatRupiah(totalTransferIncomes)}
              </span>
            </div>
          )}
          {((metrics.entertainCount ?? 0) > 0 ||
            (metrics.entertainTotal ?? 0) > 0) && (
            <div className="flex justify-between text-violet-700 dark:text-violet-300">
              <span>
                (i) Entertain / Menu Gratis ({metrics.entertainCount ?? 0} order
                — Non-Kas)
              </span>
              <span className="font-semibold">
                {formatRupiah(metrics.entertainTotal ?? 0)}
              </span>
            </div>
          )}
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
              (-) Pengeluaran Kas Shift (
              {expenses.length +
                activeShiftBookkeepingSummary.cashExpenses.length}{" "}
              item belanja)
            </span>
            <span className="font-semibold">
              - {formatRupiah(totalExpenses + totalBookkeepingCashOut)}
            </span>
          </div>
          {activeShiftBookkeepingSummary.cashExpenses.length > 0 && (
            <div className="pl-4 space-y-0.5 text-[11px] text-rose-600/90 dark:text-rose-300/90">
              {activeShiftBookkeepingSummary.cashExpenses.map((item) => (
                <div key={item.id} className="flex justify-between gap-2">
                  <span>
                    • {item.description} [{item.category}]
                  </span>
                  <span>- {formatRupiah(item.amount)}</span>
                </div>
              ))}
            </div>
          )}
          <div className="flex justify-between text-sky-700 dark:text-sky-400">
            <span>
              (i) Pembukuan Keluar TF Shift Ini ({shiftTransferEntries.length}{" "}
              item — Non-Laci)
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

        {shiftTransferEntries.length > 0 && (
          <div className="rounded-xl border border-sky-200 dark:border-sky-800/80 bg-sky-50/70 dark:bg-sky-950/30 p-3.5 space-y-2 text-xs">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="font-bold text-sky-900 dark:text-sky-200">
                Info Pengeluaran TF Shift Ini ({shiftTransferEntries.length}{" "}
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
              {shiftTransferEntries.map((entry) => (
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

  const renderTransferBookkeepingCard = (
    lockedDirection?: "income" | "expense"
  ) => {
    const todayYmd = toWibYmd();
    const monthRange = getDefaultMonthToDateRangeWIB();
    const sevenDaysStart = toWibYmd(
      new Date(Date.now() - 6 * 24 * 60 * 60 * 1000)
    );
    const cardTitle =
      lockedDirection === "income"
        ? "Pembukuan Uang Masuk (Pendapatan Lain & Modal)"
        : lockedDirection === "expense"
          ? "Pembukuan Uang Keluar (Biaya & Belanja)"
          : "Pembukuan Harian (Uang Masuk & Uang Keluar)";

    return (
      <Card className="border-sky-200 dark:border-sky-900/70 shadow-2xs">
        <CardHeader className="pb-3">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <CardTitle className="flex items-center gap-2 text-base font-bold">
                <BookOpen className="h-4 w-4 text-[#1B5E86]" />
                {cardTitle}
              </CardTitle>
              <CardDescription className="text-xs">
                Tersimpan permanen lintas hari &amp; otomatis tersinkron ke Laporan Keuangan{" "}
                (<strong>Pendapatan Lain / Reservasi</strong> langsung masuk ke Total Pendapatan &amp; Laba Rugi).
              </CardDescription>
            </div>
            <div className="grid grid-cols-3 gap-2 text-right">
              <div className="rounded-xl border border-emerald-200 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-950/40 px-3 py-2">
                <div className="text-[10px] font-semibold text-emerald-700 dark:text-emerald-300">
                  Total Masuk
                </div>
                <div className="text-sm sm:text-base font-extrabold text-emerald-700 dark:text-emerald-300 tabular-nums">
                  {formatRupiah(bookkeepingSummary.grandTotalIncome)}
                </div>
              </div>
              <div className="rounded-xl border border-rose-200 dark:border-rose-800 bg-rose-50 dark:bg-rose-950/40 px-3 py-2">
                <div className="text-[10px] font-semibold text-rose-700 dark:text-rose-300">
                  Total Keluar
                </div>
                <div className="text-sm sm:text-base font-extrabold text-rose-700 dark:text-rose-300 tabular-nums">
                  {formatRupiah(bookkeepingSummary.grandTotalExpense)}
                </div>
              </div>
              <div className="rounded-xl border border-sky-200 dark:border-sky-800 bg-sky-50 dark:bg-sky-950/40 px-3 py-2">
                <div className="text-[10px] font-semibold text-sky-800 dark:text-sky-300">
                  Selisih ({bookkeepingSummary.daysCount} hr)
                </div>
                <div
                  className={`text-sm sm:text-base font-extrabold tabular-nums ${
                    bookkeepingSummary.grandNet >= 0
                      ? "text-[#1B5E86] dark:text-sky-200"
                      : "text-rose-700 dark:text-rose-300"
                  }`}
                >
                  {bookkeepingSummary.grandNet >= 0 ? "+" : "-"}
                  {formatRupiah(Math.abs(bookkeepingSummary.grandNet))}
                </div>
              </div>
            </div>
          </div>
        </CardHeader>
        <CardContent className="space-y-4">
          {/* Filter Rentang Tanggal + Preset Cepat */}
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/40 p-3">
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="inline-flex items-center gap-1 text-xs font-semibold text-slate-600 dark:text-slate-300">
                <CalendarRange className="h-3.5 w-3.5 text-[#1B5E86]" />
                Periode:
              </span>
              <Button
                type="button"
                size="sm"
                disabled={isLoadingTfRange}
                variant={
                  tfRangeStart === todayYmd && tfRangeEnd === todayYmd
                    ? "default"
                    : "outline"
                }
                onClick={() => void handleApplyTfDateRange(todayYmd, todayYmd)}
                className="min-h-11 text-xs"
              >
                Hari Ini
              </Button>
              <Button
                type="button"
                size="sm"
                disabled={isLoadingTfRange}
                variant={
                  tfRangeStart === sevenDaysStart && tfRangeEnd === todayYmd
                    ? "default"
                    : "outline"
                }
                onClick={() =>
                  void handleApplyTfDateRange(sevenDaysStart, todayYmd)
                }
                className="min-h-11 text-xs"
              >
                7 Hari
              </Button>
              <Button
                type="button"
                size="sm"
                disabled={isLoadingTfRange}
                variant={
                  tfRangeStart === monthRange.startDate &&
                  tfRangeEnd === monthRange.endDate &&
                  monthRange.startDate !== todayYmd
                    ? "default"
                    : "outline"
                }
                onClick={() =>
                  void handleApplyTfDateRange(
                    monthRange.startDate,
                    monthRange.endDate
                  )
                }
                className="min-h-11 text-xs"
              >
                Bulan Ini (Tgl 1 – Hari Ini)
              </Button>
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              <input
                type="date"
                aria-label="Tanggal mulai pembukuan"
                value={tfRangeStart}
                onChange={(e) => setTfRangeStart(e.target.value)}
                className="min-h-9 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2 text-xs text-slate-900 dark:text-slate-100"
              />
              <span className="text-xs text-slate-400">s/d</span>
              <input
                type="date"
                aria-label="Tanggal akhir pembukuan"
                value={tfRangeEnd}
                onChange={(e) => setTfRangeEnd(e.target.value)}
                className="min-h-9 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2 text-xs text-slate-900 dark:text-slate-100"
              />
              <Button
                type="button"
                size="sm"
                variant="outline"
                disabled={isLoadingTfRange}
                onClick={() =>
                  void handleApplyTfDateRange(tfRangeStart, tfRangeEnd)
                }
                className="min-h-9 text-xs"
              >
                {isLoadingTfRange ? "Memuat..." : "Terapkan"}
              </Button>
            </div>
          </div>

          {/* Form Tambah Input Pembukuan 2 Arah (Masuk & Keluar) */}
          <div className="space-y-3 rounded-xl border border-slate-200 dark:border-slate-800 p-3.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-1.5">
                {lockedDirection !== "expense" && (
                  <Button
                    type="button"
                    size="sm"
                    variant={newBkDirection === "income" ? "default" : "outline"}
                    onClick={() => {
                      setNewBkDirection("income");
                      setNewTfCategory(BOOKKEEPING_INCOME_CATEGORIES[0]);
                    }}
                    className={`min-h-10 text-xs font-bold ${
                      newBkDirection === "income"
                        ? "bg-emerald-600 text-white hover:bg-emerald-700"
                        : ""
                    }`}
                  >
                    <ArrowDownCircle className="mr-1.5 h-3.5 w-3.5" />
                    Uang Masuk (Pendapatan Lain)
                  </Button>
                )}
                {lockedDirection !== "income" && (
                  <Button
                    type="button"
                    size="sm"
                    variant={newBkDirection === "expense" ? "default" : "outline"}
                    onClick={() => {
                      setNewBkDirection("expense");
                      setNewTfCategory("");
                    }}
                    className={`min-h-10 text-xs font-bold ${
                      newBkDirection === "expense"
                        ? "bg-rose-600 text-white hover:bg-rose-700"
                        : ""
                    }`}
                  >
                    <ArrowUpCircle className="mr-1.5 h-3.5 w-3.5" />
                    Uang Keluar (Biaya / Belanja)
                  </Button>
                )}
                {isOwnerStaff && lockedDirection !== "expense" && (
                  <Button
                    type="button"
                    size="sm"
                    variant={newBkDirection === "capital" ? "default" : "outline"}
                    onClick={() => {
                      setNewBkDirection("capital");
                      setNewTfCategory(BOOKKEEPING_CAPITAL_CATEGORIES[0]);
                    }}
                    className={`min-h-10 text-xs font-bold ${
                      newBkDirection === "capital"
                        ? "bg-sky-700 text-white hover:bg-sky-800"
                        : ""
                    }`}
                  >
                    <Wallet className="mr-1.5 h-3.5 w-3.5" />
                    Modal Pemilik
                  </Button>
                )}
              </div>

              <div className="inline-flex rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 p-0.5">
                <button
                  type="button"
                  onClick={() => setNewBkMethod("transfer")}
                  className={`min-h-9 rounded-md px-3 text-xs font-semibold cursor-pointer ${
                    newBkMethod === "transfer"
                      ? "bg-[#1B5E86] text-white"
                      : "text-slate-600 dark:text-slate-300"
                  }`}
                >
                  Transfer (Non-Laci)
                </button>
                <button
                  type="button"
                  onClick={() => setNewBkMethod("cash")}
                  className={`min-h-9 rounded-md px-3 text-xs font-semibold cursor-pointer ${
                    newBkMethod === "cash"
                      ? "bg-[#1B5E86] text-white"
                      : "text-slate-600 dark:text-slate-300"
                  }`}
                >
                  Kas Tunai (Laci Shift)
                </button>
              </div>
            </div>

            {newBkDirection === "expense" ? (
              renderExpenseCategorySelector({
                ariaLabel: "Kategori Pengeluaran Pembukuan",
                placeholder: "-- Pilih Kategori Uang Keluar --",
                value: newTfCategory,
                disabled: isSavingTf,
                onChange: setNewTfCategory,
              })
            ) : (
              <select
                aria-label="Kategori Uang Masuk / Modal"
                value={newTfCategory}
                disabled={isSavingTf}
                onChange={(e) => setNewTfCategory(e.target.value)}
                className="min-h-11 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 text-xs sm:text-sm text-slate-900 dark:text-slate-100"
              >
                {(newBkDirection === "capital"
                  ? BOOKKEEPING_CAPITAL_CATEGORIES
                  : BOOKKEEPING_INCOME_CATEGORIES
                ).map((cat) => (
                  <option key={cat} value={cat}>
                    {cat}
                  </option>
                ))}
              </select>
            )}

            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-12">
              <div className="sm:col-span-3">
                <input
                  type="date"
                  aria-label="Tanggal Pembukuan"
                  value={newTfDate}
                  disabled={isSavingTf}
                  onChange={(e) => setNewTfDate(e.target.value)}
                  className="min-h-11 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 text-xs sm:text-sm text-slate-900 dark:text-slate-100"
                />
              </div>
              <div className="sm:col-span-4">
                <Input
                  placeholder={
                    newBkDirection === "income"
                      ? "Keterangan (cth: Reservasi Wedding a.n Budi)"
                      : newBkDirection === "capital"
                        ? "Keterangan setoran modal cabang"
                        : "Keterangan (cth: Supplier daging, Listrik PLN)"
                  }
                  value={newTfDesc}
                  disabled={isSavingTf}
                  onChange={(e) => setNewTfDesc(e.target.value)}
                  className="min-h-11"
                />
              </div>
              <div className="sm:col-span-5 flex gap-2">
                <Input
                  type="number"
                  min={0}
                  step={1000}
                  placeholder="Nominal (Rp)"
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
                  {isSavingTf ? "Menyimpan..." : "Simpan"}
                </Button>
              </div>
            </div>
          </div>

          {/* Daftar Dikelompokkan Per Hari + Sub Total Masuk, Keluar & Selisih */}
          {bookkeepingSummary.dailyGroups.length === 0 ? (
            <div className="rounded-xl border border-dashed border-slate-200 dark:border-slate-700 py-8 text-center text-xs text-slate-500 dark:text-slate-400">
              Belum ada catatan Pembukuan pada rentang {tfRangeStart} s/d{" "}
              {tfRangeEnd}.
            </div>
          ) : (
            <div className="space-y-4">
              {bookkeepingSummary.dailyGroups.map((group) => (
                <div
                  key={group.entryDate}
                  className="overflow-hidden rounded-xl border border-slate-200 dark:border-slate-800"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 dark:border-slate-800 bg-slate-100/80 dark:bg-slate-800/80 px-4 py-2.5">
                    <div className="flex items-center gap-2">
                      <span className="text-xs sm:text-sm font-bold text-slate-900 dark:text-slate-100">
                        {formatDateHeadingWIB(group.entryDate)}
                      </span>
                      <Badge variant="outline" className="text-[10px]">
                        {group.entries.length} entri
                      </Badge>
                    </div>
                    <div className="flex flex-wrap items-center gap-3 text-xs font-bold tabular-nums">
                      <span className="text-emerald-700 dark:text-emerald-300">
                        Masuk: {formatRupiah(group.dailyIncome)}
                      </span>
                      <span className="text-rose-700 dark:text-rose-300">
                        Keluar: {formatRupiah(group.dailyExpense)}
                      </span>
                      <span className="text-[#1B5E86] dark:text-sky-300">
                        Selisih: {group.dailyNet >= 0 ? "+" : "-"}
                        {formatRupiah(Math.abs(group.dailyNet))}
                      </span>
                    </div>
                  </div>

                  <div className="divide-y divide-slate-200 dark:divide-slate-800 bg-white dark:bg-slate-900">
                    {group.entries.map((entry) => {
                      const isEditing = editingTfId === entry.id;
                      const isConfirmDelete = confirmDeleteTfId === entry.id;

                      if (isEditing) {
                        const editCatOptions =
                          editBkDirection === "income"
                            ? Array.from(BOOKKEEPING_INCOME_CATEGORIES)
                            : editBkDirection === "capital"
                              ? Array.from(BOOKKEEPING_CAPITAL_CATEGORIES)
                              : bookkeepingExpenseOptions;
                        return (
                          <div
                            key={entry.id}
                            className="space-y-2.5 bg-sky-50/50 dark:bg-sky-950/20 p-3.5"
                          >
                            <div className="flex flex-wrap items-center justify-between gap-2 text-xs font-bold text-sky-900 dark:text-sky-200">
                              <span>Edit Entri {entry.journalNo}</span>
                              <div className="flex items-center gap-1.5">
                                <select
                                  value={editBkDirection}
                                  onChange={(e) => {
                                    const dir = e.target.value as BookkeepingDirection;
                                    setEditBkDirection(dir);
                                    if (dir === "income") {
                                      setEditTfCategory(BOOKKEEPING_INCOME_CATEGORIES[0]);
                                    } else if (dir === "capital") {
                                      setEditTfCategory(BOOKKEEPING_CAPITAL_CATEGORIES[0]);
                                    } else if (bookkeepingExpenseOptions[0]) {
                                      setEditTfCategory(bookkeepingExpenseOptions[0]);
                                    }
                                  }}
                                  className="min-h-8 rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2 text-xs"
                                >
                                  <option value="income">Uang Masuk</option>
                                  <option value="expense">Uang Keluar</option>
                                  {isOwnerStaff && (
                                    <option value="capital">Modal Pemilik</option>
                                  )}
                                </select>
                                <select
                                  value={editBkMethod}
                                  onChange={(e) =>
                                    setEditBkMethod(e.target.value as BookkeepingMethod)
                                  }
                                  className="min-h-8 rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2 text-xs"
                                >
                                  <option value="transfer">Transfer (Non-Laci)</option>
                                  <option value="cash">Kas Tunai (Laci Shift)</option>
                                </select>
                                <button
                                  type="button"
                                  onClick={() => setEditingTfId(null)}
                                  className="text-slate-500 hover:text-slate-800 dark:hover:text-slate-200 cursor-pointer"
                                >
                                  Batal
                                </button>
                              </div>
                            </div>
                            <div className="grid grid-cols-1 gap-2 sm:grid-cols-12">
                              <input
                                type="date"
                                value={editTfDate}
                                onChange={(e) => setEditTfDate(e.target.value)}
                                className="sm:col-span-3 min-h-10 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 text-xs"
                              />
                              <select
                                value={editTfCategory}
                                onChange={(e) =>
                                  setEditTfCategory(e.target.value)
                                }
                                className="sm:col-span-3 min-h-10 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 text-xs"
                              >
                                {!editCatOptions.includes(editTfCategory) && (
                                  <option value={editTfCategory}>
                                    {editTfCategory}
                                  </option>
                                )}
                                {editCatOptions.map((cat) => (
                                  <option key={cat} value={cat}>
                                    {cat}
                                  </option>
                                ))}
                              </select>
                              <Input
                                value={editTfDesc}
                                onChange={(e) => setEditTfDesc(e.target.value)}
                                className="sm:col-span-3 min-h-10 text-xs"
                              />
                              <Input
                                type="number"
                                min={1}
                                value={editTfAmount}
                                onChange={(e) =>
                                  setEditTfAmount(e.target.value)
                                }
                                className="sm:col-span-3 min-h-10 text-xs tabular-nums"
                              />
                            </div>
                            <div className="flex justify-end gap-2">
                              <Button
                                type="button"
                                size="sm"
                                variant="outline"
                                disabled={isSavingTf}
                                onClick={() => setEditingTfId(null)}
                                className="min-h-9 text-xs"
                              >
                                Batal
                              </Button>
                              <Button
                                type="button"
                                size="sm"
                                disabled={isSavingTf}
                                onClick={() =>
                                  void handleSaveEditTfEntry(entry.id)
                                }
                                className="min-h-9 bg-emerald-700 text-white hover:bg-emerald-800 text-xs font-semibold"
                              >
                                <Save className="mr-1 h-3.5 w-3.5" />
                                Simpan Perubahan
                              </Button>
                            </div>
                          </div>
                        );
                      }

                      return (
                        <div
                          key={entry.id}
                          className="flex flex-wrap items-center justify-between gap-2 px-4 py-3 text-sm"
                        >
                          <div className="min-w-0 space-y-0.5">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <span
                                className={`inline-flex items-center rounded-full px-2 py-0.5 text-[10px] font-bold ${
                                  entry.direction === "income"
                                    ? "bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300"
                                    : entry.direction === "capital"
                                      ? "bg-sky-100 text-sky-800 dark:bg-sky-950/60 dark:text-sky-300"
                                      : "bg-rose-100 text-rose-800 dark:bg-rose-950/60 dark:text-rose-300"
                                }`}
                              >
                                {entry.direction === "income"
                                  ? "Masuk"
                                  : entry.direction === "capital"
                                    ? "Modal"
                                    : "Keluar"}
                              </span>
                              <Badge
                                variant="outline"
                                className={`text-[10px] ${
                                  entry.method === "cash"
                                    ? "border-emerald-300 bg-emerald-50 text-emerald-800 dark:border-emerald-800 dark:bg-emerald-950/50 dark:text-emerald-300"
                                    : "border-amber-300 bg-amber-50 text-amber-800 dark:border-amber-800 dark:bg-amber-950/50 dark:text-amber-300"
                                }`}
                              >
                                {entry.method === "cash"
                                  ? "Kas Tunai • Laci Shift"
                                  : "Transfer • Non-Laci"}
                              </Badge>
                              <Badge variant="secondary" className="text-[11px]">
                                {entry.category}
                              </Badge>
                              <span className="font-mono text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                                {entry.journalNo}
                              </span>
                            </div>
                            <p className="font-semibold text-slate-900 dark:text-slate-100">
                              {entry.description}
                            </p>
                            <p className="text-[11px] text-slate-500 dark:text-slate-400">
                              Input: {formatDateTimeWIB(entry.createdAt)} • Oleh:{" "}
                              {entry.actorName}
                            </p>
                          </div>

                          <div className="flex items-center gap-2 shrink-0">
                            <span
                              className={`text-sm font-extrabold tabular-nums ${
                                entry.direction === "income"
                                  ? "text-emerald-700 dark:text-emerald-300"
                                  : entry.direction === "capital"
                                    ? "text-sky-700 dark:text-sky-300"
                                    : "text-rose-700 dark:text-rose-300"
                              }`}
                            >
                              {entry.direction === "expense" ? "- " : "+ "}
                              {formatRupiah(entry.amount)}
                            </span>
                            <Button
                              type="button"
                              size="sm"
                              variant="outline"
                              disabled={isSavingTf}
                              onClick={() => handleStartEditTfEntry(entry)}
                              className="min-h-9 px-2.5 text-xs"
                            >
                              <Edit3 className="mr-1 h-3.5 w-3.5" />
                              Edit
                            </Button>
                            {isConfirmDelete ? (
                              <div className="flex items-center gap-1">
                                <Button
                                  type="button"
                                  size="sm"
                                  variant="destructive"
                                  disabled={isSavingTf}
                                  onClick={() =>
                                    void handleDeleteTfEntry(entry.id)
                                  }
                                  className="min-h-9 px-2.5 text-xs"
                                >
                                  Konfirmasi Hapus
                                </Button>
                                <Button
                                  type="button"
                                  size="sm"
                                  variant="ghost"
                                  onClick={() => setConfirmDeleteTfId(null)}
                                  className="min-h-9 px-2 text-xs"
                                >
                                  Batal
                                </Button>
                              </div>
                            ) : (
                              <Button
                                type="button"
                                size="sm"
                                variant="ghost"
                                disabled={isSavingTf}
                                onClick={() => setConfirmDeleteTfId(entry.id)}
                                className="min-h-9 px-2 text-rose-600 hover:text-rose-700"
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                              </Button>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>
    );
  };

  const renderRecentHistoryCard = () => {
    const todayWibYmd = toWibYmd();
    const todayReports = recentReports.filter(
      (rep) => toWibYmd(rep.closedAtIso) === todayWibYmd
    );

    return (
      <Card className="border-slate-200 dark:border-slate-800 shadow-2xs">
        <CardHeader className="pb-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <CardTitle className="flex items-center gap-2 text-base font-bold">
              <History className="h-4 w-4 text-slate-600 dark:text-slate-400" />
              Riwayat Closing Shift Hari Ini ({todayReports.length})
            </CardTitle>
            <Link
              href="/closing-shift/riwayat"
              className="inline-flex min-h-9 items-center gap-1 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/70 px-2.5 py-1 text-xs font-semibold text-[#1B5E86] dark:text-sky-300 hover:bg-slate-100 dark:hover:bg-slate-800"
            >
              Semua Riwayat &rarr;
            </Link>
          </div>
          <CardDescription className="text-xs">
            Hanya menampilkan tutup shift hari ini (WIB) agar halaman ringan.
          </CardDescription>
        </CardHeader>
        <CardContent>
          {todayReports.length === 0 ? (
            <div className="rounded-xl border border-dashed border-slate-200 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-900/50 p-4 text-center space-y-2.5">
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Belum ada laporan closing shift yang ditutup hari ini.
              </p>
              <Link
                href="/closing-shift/riwayat"
                className="inline-flex min-h-10 items-center gap-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-1.5 text-xs font-bold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <History className="h-3.5 w-3.5" />
                Lihat Riwayat Tanggal Sebelumnya
              </Link>
            </div>
          ) : (
            <div className="divide-y divide-slate-200 dark:divide-slate-800 rounded-xl border border-slate-200 dark:border-slate-800">
              {todayReports.map((rep) => {
                const isSelected =
                  selectedHistoryReport?.reportNo === rep.reportNo ||
                  activeReportNo === rep.reportNo;
                return (
                  <div
                    key={rep.reportId}
                    role="button"
                    tabIndex={0}
                    onClick={() => handleSelectHistoryReport(rep)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter" || e.key === " ") {
                        e.preventDefault();
                        handleSelectHistoryReport(rep);
                      }
                    }}
                    className={`flex flex-wrap items-center justify-between gap-2 p-3 text-xs cursor-pointer transition-colors ${
                      isSelected
                        ? "bg-sky-50/80 dark:bg-sky-950/35 border-l-4 border-l-[#1B5E86]"
                        : "hover:bg-slate-50/70 dark:hover:bg-slate-900/50"
                    }`}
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
                      onClick={(e) => {
                        e.stopPropagation();
                        handleLoadSavedReport(rep, true);
                      }}
                      className="min-h-10"
                    >
                      <Printer className="mr-1.5 h-3.5 w-3.5" />
                      Lihat &amp; Cetak Struk
                    </Button>
                  </div>
                );
              })}
            </div>
          )}
        </CardContent>
      </Card>
    );
  };

  const renderClosingShiftHistoryCard = () => {
    const todayRange = getDefaultTodayRangeWIB();
    const todayYmd = todayRange.startDate;
    const sevenDaysStart = toWibYmd(
      new Date(Date.now() - 6 * 24 * 60 * 60 * 1000)
    );
    const monthRange = getDefaultMonthToDateRangeWIB();
    const isDefaultToday =
      historyRangeStart === todayYmd && historyRangeEnd === todayYmd;

    const totalActualClosingCash = recentReports.reduce(
      (sum, rep) => sum + (rep.actualClosingCash ?? 0),
      0
    );
    const totalPages = Math.max(
      1,
      Math.ceil(recentReports.length / Math.max(1, historyPageSize))
    );
    const safePage = Math.min(Math.max(1, historyPage), totalPages);
    const paginatedReports = recentReports.slice(
      (safePage - 1) * historyPageSize,
      safePage * historyPageSize
    );

    return (
      <Card className="border-slate-200 dark:border-slate-800 shadow-2xs">
        <CardHeader className="pb-3">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <CardTitle className="flex items-center gap-2 text-base font-bold">
                <History className="h-4 w-4 text-[#1B5E86]" />
                Riwayat Closing Shift ({recentReports.length})
              </CardTitle>
              <CardDescription className="mt-0.5 text-xs">
                Default menampilkan closing shift hari ini (WIB) agar pemuatan
                data ringan. Pilih rentang tanggal untuk melihat riwayat tutup
                shift sebelumnya.
              </CardDescription>
            </div>
            <div className="rounded-xl border border-sky-200 dark:border-sky-800/70 bg-sky-50/70 dark:bg-sky-950/30 px-3.5 py-2 text-right">
              <div className="text-[11px] font-semibold text-slate-600 dark:text-slate-300">
                Total Kas Akhir ({historyRangeStart} s/d {historyRangeEnd})
              </div>
              <div className="text-base font-extrabold tabular-nums text-[#1B5E86] dark:text-sky-300">
                {formatRupiah(totalActualClosingCash)}
              </div>
              <div className="text-[10px] text-slate-500 dark:text-slate-400">
                {recentReports.length} laporan tutup shift
              </div>
            </div>
          </div>
        </CardHeader>

        <CardContent className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-950/30 p-3">
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="inline-flex items-center gap-1 text-xs font-semibold text-slate-600 dark:text-slate-300">
                <CalendarRange className="h-3.5 w-3.5 text-[#1E88E5]" />
                Periode:
              </span>
              <Button
                type="button"
                size="sm"
                variant={isDefaultToday ? "default" : "outline"}
                disabled={isLoadingHistoryRange}
                onClick={() => void handleApplyHistoryDateRange(todayYmd, todayYmd)}
                className="min-h-10 text-xs"
              >
                Hari Ini
              </Button>
              <Button
                type="button"
                size="sm"
                variant={
                  historyRangeStart === sevenDaysStart &&
                  historyRangeEnd === todayYmd
                    ? "default"
                    : "outline"
                }
                disabled={isLoadingHistoryRange}
                onClick={() =>
                  void handleApplyHistoryDateRange(sevenDaysStart, todayYmd)
                }
                className="min-h-10 text-xs"
              >
                7 Hari
              </Button>
              <Button
                type="button"
                size="sm"
                variant={
                  historyRangeStart === monthRange.startDate &&
                  historyRangeEnd === monthRange.endDate &&
                  monthRange.startDate !== todayYmd
                    ? "default"
                    : "outline"
                }
                disabled={isLoadingHistoryRange}
                onClick={() =>
                  void handleApplyHistoryDateRange(
                    monthRange.startDate,
                    monthRange.endDate
                  )
                }
                className="min-h-10 text-xs"
              >
                Bulan Ini
              </Button>
            </div>

            <DateRangeFilter
              startDate={historyRangeStart}
              endDate={historyRangeEnd}
              hasActiveCustomRange={!isDefaultToday}
              disabled={isLoadingHistoryRange}
              onApply={(range) =>
                void handleApplyHistoryDateRange(range.startDate, range.endDate)
              }
              onReset={() => void handleApplyHistoryDateRange(todayYmd, todayYmd)}
            />
          </div>

          {isLoadingHistoryRange ? (
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 p-6 text-center text-xs text-slate-500 dark:text-slate-400">
              Memuat riwayat closing shift ({historyRangeStart} s/d{" "}
              {historyRangeEnd})...
            </div>
          ) : paginatedReports.length === 0 ? (
            <div className="rounded-xl border border-dashed border-slate-200 dark:border-slate-700 bg-slate-50/50 dark:bg-slate-900/40 p-6 text-center text-xs text-slate-500 dark:text-slate-400">
              Belum ada laporan closing shift pada rentang tanggal{" "}
              <strong>
                {historyRangeStart} s/d {historyRangeEnd}
              </strong>
              .
            </div>
          ) : (
            <div className="divide-y divide-slate-200 dark:divide-slate-800 rounded-xl border border-slate-200 dark:border-slate-800">
              {paginatedReports.map((rep) => {
                const isSelected =
                  selectedHistoryReport?.reportId === rep.reportId ||
                  activeReportNo === rep.reportNo;
                const combinedCashOut =
                  rep.totalExpenses + (rep.totalBookkeepingCashOut ?? 0);
                const diffLabel =
                  rep.cashDifference === 0
                    ? "Pas"
                    : rep.cashDifference > 0
                      ? `+${formatRupiah(rep.cashDifference)}`
                      : `-${formatRupiah(Math.abs(rep.cashDifference))}`;
                const diffBadgeClass =
                  rep.cashDifference === 0
                    ? "bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/50 dark:text-emerald-300 dark:border-emerald-800"
                    : rep.cashDifference > 0
                      ? "bg-sky-50 text-sky-700 border-sky-200 dark:bg-sky-950/50 dark:text-sky-300 dark:border-sky-800"
                      : "bg-rose-50 text-rose-700 border-rose-200 dark:bg-rose-950/50 dark:text-rose-300 dark:border-rose-800";

                return (
                  <div
                    key={rep.reportId}
                    role="button"
                    tabIndex={0}
                    onClick={() => handleSelectHistoryReport(rep)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter" || e.key === " ") {
                        e.preventDefault();
                        handleSelectHistoryReport(rep);
                      }
                    }}
                    className={`flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 p-3.5 text-xs cursor-pointer transition-colors ${
                      isSelected
                        ? "bg-sky-50/80 dark:bg-sky-950/35 border-l-4 border-l-[#1B5E86]"
                        : "hover:bg-slate-50/70 dark:hover:bg-slate-900/50"
                    }`}
                  >
                    <div className="space-y-1 min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-extrabold text-slate-900 dark:text-slate-100">
                          #{rep.reportNo}
                        </span>
                        <span className="text-slate-600 dark:text-slate-300 font-semibold">
                          {rep.shiftInCashierName} &rarr; {rep.shiftOutCashierName}
                        </span>
                        <span
                          className={`inline-flex items-center rounded-full border px-2 py-0.5 text-[11px] font-bold tabular-nums ${diffBadgeClass}`}
                        >
                          Selisih: {diffLabel}
                        </span>
                      </div>
                      <p className="text-slate-500 dark:text-slate-400 tabular-nums">
                        Ditutup: {formatDateTimeWIB(rep.closedAtIso)} &bull;
                        Kas Awal: {formatRupiah(rep.openingCash)} &bull; Kas
                        Akhir: <strong>{formatRupiah(rep.actualClosingCash)}</strong>
                      </p>
                      <p className="text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                        Omzet Tunai: {formatRupiah(rep.metrics.cashRevenue)}{" "}
                        &bull; QRIS: {formatRupiah(rep.metrics.qrisRevenue)}{" "}
                        &bull; Keluar Kas: {formatRupiah(combinedCashOut)}
                        {(rep.totalTransferExpenses ?? 0) > 0
                          ? ` • TF Keluar: ${formatRupiah(rep.totalTransferExpenses ?? 0)}`
                          : ""}
                      </p>
                    </div>

                    <Button
                      type="button"
                      size="sm"
                      variant={isSelected ? "default" : "outline"}
                      onClick={(e) => {
                        e.stopPropagation();
                        handleLoadSavedReport(rep, true);
                      }}
                      className="min-h-11 shrink-0"
                    >
                      <Printer className="mr-1.5 h-3.5 w-3.5" />
                      Lihat &amp; Cetak Struk
                    </Button>
                  </div>
                );
              })}
            </div>
          )}

          <TablePagination
            totalItems={recentReports.length}
            pageSize={historyPageSize}
            onPageSizeChange={setHistoryPageSize}
            currentPage={safePage}
            onPageChange={setHistoryPage}
            itemLabel="laporan closing shift"
          />
        </CardContent>
      </Card>
    );
  };

  return (
    <div className="mx-auto max-w-7xl space-y-5 font-sans">
      {/* CSS Khusus Cetak agar Saat Klik Print Hanya Struk Closing Shift yang Tercetak Penuh Lintas Halaman */}
      <style>{`
        @media print {
          @page {
            size: ${btPaperSize} auto;
            margin: 0;
          }
          html,
          body {
            width: ${btPaperSize} !important;
            min-width: 0 !important;
            max-width: ${btPaperSize} !important;
            margin: 0 !important;
            padding: 0 !important;
            overflow: visible !important;
            background: #ffffff !important;
          }
          #shift-closing-printable {
            position: static !important;
            width: 100% !important;
            max-width: ${btPaperSize} !important;
            margin: 0 !important;
            padding: ${btPaperSize === "80mm" ? "2mm 2.5mm" : "1.5mm"} !important;
            box-sizing: border-box !important;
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
              <span
                className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-bold border ${
                  isShiftOpen
                    ? "bg-emerald-50 border-emerald-300 text-emerald-800 dark:bg-emerald-950/40 dark:border-emerald-800 dark:text-emerald-300"
                    : "bg-rose-50 border-rose-300 text-rose-800 dark:bg-rose-950/40 dark:border-rose-800 dark:text-rose-300"
                }`}
              >
                {isShiftOpen ? (
                  <LockOpen className="h-3 w-3" />
                ) : (
                  <Lock className="h-3 w-3" />
                )}
                {isShiftOpen
                  ? "Shift Dibuka (Pesanan Aktif)"
                  : "Shift Ditutup (Pesanan Nonaktif)"}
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
                onClick={() => handleSelectBtPaperSize("58mm")}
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
                onClick={() => handleSelectBtPaperSize("80mm")}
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
                effectiveBtState.status === "connecting" ||
                effectiveBtState.status === "printing"
              }
              onClick={() => void handlePrintShiftBluetooth()}
              className="min-h-10 bg-[#1B5E86] text-white hover:bg-[#154B6B]"
            >
              <Bluetooth className="mr-1.5 h-4 w-4" />
              {effectiveBtState.status === "printing"
                ? "Mencetak..."
                : effectiveBtState.status === "connected"
                  ? `Cetak BT (${effectiveBtState.deviceName})`
                  : cashierStation?.btDeviceName
                    ? `Cetak BT (${cashierStation.btDeviceName})`
                    : "Cetak Bluetooth"}
            </Button>
            <Button
              type="button"
              size="sm"
              variant="outline"
              disabled={isSaving}
              onClick={() => handlePrintShiftRawBt()}
              className="min-h-10"
            >
              <Smartphone className="mr-1.5 h-4 w-4" />
              RawBT
            </Button>
            <Button
              type="button"
              size="sm"
              variant="outline"
              disabled={isSaving}
              onClick={handlePrintShiftBrowser}
              className="min-h-10"
            >
              <Printer className="mr-1.5 h-4 w-4" />
              Browser / PDF
            </Button>
          </div>
        </div>

        {/* Submenu Bar Website */}
        <ClosingShiftSubmenuNav activeView={activeView} />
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
              QRIS (Non-Laci): {formatRupiah(metrics.qrisRevenue)} &bull; Omzet:{" "}
              {formatRupiah(metrics.netSales)}
            </p>
          </CardHeader>
        </Card>
        <Card className="border-slate-200 dark:border-slate-800 shadow-2xs">
          <CardHeader className="pb-2">
            <CardDescription className="text-xs font-medium">
              Arus Kas &amp; Pembukuan Shift
            </CardDescription>
            <CardTitle className="text-base font-bold text-slate-900 dark:text-slate-100 tabular-nums">
              +{formatRupiah(totalIncomes + totalBookkeepingCashIn)} / -
              {formatRupiah(totalExpenses + totalBookkeepingCashOut)}
            </CardTitle>
            <p className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
              TF Masuk: {formatRupiah(totalTransferIncomes)} &bull; TF Keluar:{" "}
              {formatRupiah(totalTransferExpenses)}
            </p>
            {(metrics.entertainCount ?? 0) > 0 && (
              <p className="text-[11px] font-semibold text-violet-700 dark:text-violet-300 tabular-nums">
                Entertain ({metrics.entertainCount}x):{" "}
                {formatRupiah(metrics.entertainTotal ?? 0)}
              </p>
            )}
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
            {renderTransferBookkeepingCard()}
            {renderRecentHistoryCard()}
          </div>
          <div className="xl:col-span-5">
            <div className="sticky top-20 print:static">
              {renderReceiptPreview(
                printDialogSource ??
                  (activeReportNo !== "DRAFT" ? selectedHistoryReport : null)
              )}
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
            {renderReceiptPreview(
              printDialogSource ??
                (activeReportNo !== "DRAFT" ? selectedHistoryReport : null)
            )}
          </div>
        </div>
      )}

      {activeView === "riwayat" && (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12 print:block">
          <div className="space-y-4 lg:col-span-7 print:hidden">
            {renderClosingShiftHistoryCard()}
          </div>
          <div className="space-y-4 lg:col-span-5">
            {renderReceiptPreview(selectedHistoryReport ?? printDialogSource)}
          </div>
        </div>
      )}

      {(activeView === "pembukuan-masuk" || activeView === "pemasukan") && (
        <div className="space-y-4 print:hidden">
          {renderTransferBookkeepingCard("income")}
        </div>
      )}

      {(activeView === "pembukuan-keluar" || activeView === "pengeluaran") && (
        <div className="space-y-4 print:hidden">
          {renderTransferBookkeepingCard("expense")}
        </div>
      )}

      {activeView === "pembukuan" && (
        <div className="space-y-4 print:hidden">
          {renderTransferBookkeepingCard()}
        </div>
      )}

      {activeView === "so-shift" && (
        <form onSubmit={handleSubmitShiftOpname} className="space-y-4 print:hidden">
          <Card className="border-slate-200 dark:border-slate-800 shadow-2xs">
            <CardHeader className="pb-3">
              <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
                <div>
                  <CardTitle className="flex items-center gap-2 text-base font-bold">
                    <ClipboardList className="h-4 w-4 text-[#1B5E86]" />
                    Stock Opname Shift (SO Shift) — {initialData.outlet.name}
                  </CardTitle>
                  <CardDescription className="text-xs">
                    Hitung stok fisik barang yang tersedia pada shift ini. Menyimpan SO Shift otomatis memperbarui stok bahan baku &amp; stok Menu Kedai.
                  </CardDescription>
                </div>
                <Button
                  type="submit"
                  disabled={isSavingSo}
                  className="min-h-11 bg-[#1B5E86] hover:bg-[#154B6B] text-white font-bold shrink-0"
                >
                  <Save className="mr-1.5 h-4 w-4" />
                  {isSavingSo ? "Menyimpan SO..." : "Simpan SO Shift & Sinkron Stok"}
                </Button>
              </div>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <Input
                  value={soSearch}
                  onChange={(e) => {
                    setSoSearch(e.target.value);
                    setSoPage(1);
                  }}
                  placeholder="Cari nama barang / kategori..."
                  className="min-h-11"
                />
                <Input
                  value={soNotes}
                  onChange={(e) => setSoNotes(e.target.value)}
                  placeholder="Catatan SO Shift (opsional, mis. cek barang sebelum tutup)"
                  className="min-h-11"
                />
              </div>

              <div className="overflow-x-auto rounded-xl border border-slate-200 dark:border-slate-800">
                <table className="w-full border-collapse text-left text-xs sm:text-sm">
                  <thead>
                    <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/70 text-xs font-bold text-slate-500">
                      <th className="px-3 py-3">Nama Barang</th>
                      <th className="px-3 py-3 text-right">Stok Sistem</th>
                      <th className="px-3 py-3 text-right">Stok Aktual (Shift Ini)</th>
                      <th className="px-3 py-3 text-right">Selisih</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {paginatedShiftOpnameItems.length === 0 ? (
                      <tr>
                        <td colSpan={4} className="py-8 text-center text-slate-400">
                          Belum ada data bahan baku pada outlet ini.
                        </td>
                      </tr>
                    ) : (
                      paginatedShiftOpnameItems.map((item) => {
                        const rawVal = soCounts[item.id] ?? String(item.currentStock);
                        const numVal = Number(rawVal || 0);
                        const diff = roundStockQty(numVal - item.currentStock);
                        return (
                          <tr key={item.id}>
                            <td className="px-3 py-2.5">
                              <div className="font-bold text-slate-900 dark:text-slate-100">
                                {item.name}
                              </div>
                              <div className="text-[11px] text-slate-400">
                                {item.category}
                              </div>
                            </td>
                            <td className="px-3 py-2.5 text-right font-semibold text-slate-600 dark:text-slate-300 tabular-nums">
                              {formatStockQty(item.currentStock)} {item.unit}
                            </td>
                            <td className="px-3 py-2.5 text-right">
                              <Input
                                type="number"
                                step="0.001"
                                min="0"
                                value={rawVal}
                                onChange={(e) =>
                                  setSoCounts((prev) => ({
                                    ...prev,
                                    [item.id]: e.target.value,
                                  }))
                                }
                                className="ml-auto w-28 min-h-10 text-right font-bold tabular-nums"
                              />
                            </td>
                            <td
                              className={`px-3 py-2.5 text-right font-extrabold tabular-nums ${
                                diff > 0
                                  ? "text-emerald-600"
                                  : diff < 0
                                    ? "text-rose-600"
                                    : "text-slate-400"
                              }`}
                            >
                              {diff > 0 ? "+" : ""}
                              {formatStockQty(diff)} {item.unit}
                            </td>
                          </tr>
                        );
                      })
                    )}
                  </tbody>
                </table>
              </div>

              <TablePagination
                totalItems={filteredShiftOpnameItems.length}
                pageSize={soPageSize}
                onPageSizeChange={setSoPageSize}
                currentPage={soPage}
                onPageChange={setSoPage}
                itemLabel="item barang"
              />
            </CardContent>
          </Card>
        </form>
      )}

      {activeView === "penjualan" && (
        <div
          className={`space-y-4 ${printDialogSource ? "print:hidden" : ""}`}
        >
          <div className="flex flex-wrap items-center justify-between gap-2.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-3.5 shadow-2xs print:hidden">
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="text-xs font-semibold text-slate-500 dark:text-slate-400">
                Ganti Shift / Hari:
              </span>
              <Button
                type="button"
                size="sm"
                variant={
                  toWibYmd(salesMetrics.shiftStartIso) === toWibYmd() &&
                  toWibYmd(salesMetrics.shiftEndIso) === toWibYmd() &&
                  !toLocalDatetimeInputWIB(salesMetrics.shiftStartIso).endsWith("07:00") &&
                  !toLocalDatetimeInputWIB(salesMetrics.shiftStartIso).endsWith("15:00")
                    ? "default"
                    : "outline"
                }
                disabled={isLoadingMetrics}
                onClick={() => void handleApplySalesShiftPreset("today")}
                className="min-h-10 text-xs"
              >
                Hari Ini
              </Button>
              <Button
                type="button"
                size="sm"
                variant={
                  toLocalDatetimeInputWIB(salesMetrics.shiftStartIso) ===
                  `${toWibYmd()}T07:00`
                    ? "default"
                    : "outline"
                }
                disabled={isLoadingMetrics}
                onClick={() => void handleApplySalesShiftPreset("morning")}
                className="min-h-10 text-xs"
              >
                Shift Pagi
              </Button>
              <Button
                type="button"
                size="sm"
                variant={
                  toLocalDatetimeInputWIB(salesMetrics.shiftStartIso) ===
                  `${toWibYmd()}T15:00`
                    ? "default"
                    : "outline"
                }
                disabled={isLoadingMetrics}
                onClick={() => void handleApplySalesShiftPreset("evening")}
                className="min-h-10 text-xs"
              >
                Shift Sore
              </Button>
              <Button
                type="button"
                size="sm"
                variant={
                  toWibYmd(salesMetrics.shiftStartIso) ===
                    toWibYmd(new Date(Date.now() - 6 * 24 * 60 * 60 * 1000)) &&
                  toWibYmd(salesMetrics.shiftEndIso) === toWibYmd()
                    ? "default"
                    : "outline"
                }
                disabled={isLoadingMetrics}
                onClick={() =>
                  void handleApplySalesDateRange({
                    startDate: toWibYmd(
                      new Date(Date.now() - 6 * 24 * 60 * 60 * 1000)
                    ),
                    endDate: toWibYmd(),
                  })
                }
                className="min-h-10 text-xs"
              >
                7 Hari
              </Button>
              <Button
                type="button"
                size="sm"
                variant={
                  toWibYmd(salesMetrics.shiftStartIso) ===
                    getDefaultMonthToDateRangeWIB().startDate &&
                  toWibYmd(salesMetrics.shiftEndIso) ===
                    getDefaultMonthToDateRangeWIB().endDate &&
                  getDefaultMonthToDateRangeWIB().startDate !== toWibYmd()
                    ? "default"
                    : "outline"
                }
                disabled={isLoadingMetrics}
                onClick={() =>
                  void handleApplySalesDateRange(getDefaultMonthToDateRangeWIB())
                }
                className="min-h-10 text-xs"
              >
                Bulan Ini (Tgl 1–Hari Ini)
              </Button>
            </div>

            <DateRangeFilter
              startDate={toWibYmd(salesMetrics.shiftStartIso)}
              endDate={toWibYmd(salesMetrics.shiftEndIso)}
              disabled={isLoadingMetrics}
              onApply={(range) => void handleApplySalesDateRange(range)}
              onReset={() => void handleApplySalesShiftPreset("today")}
            />
          </div>

          <MenuSalesReportCard
            outletName={initialData.outlet.name}
            periodLabel={`${toWibYmd(salesMetrics.shiftStartIso)} s/d ${toWibYmd(salesMetrics.shiftEndIso)}`}
            summary={fallbackMenuSalesSummary}
            dailySummary={salesMetrics.menuSalesDailySummary}
            dailyOrders={salesMetrics.menuOrderInputs}
            categoryOptions={salesMetrics.menuCategories}
            paperSize={btPaperSize}
          />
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
      {/* Pratinjau cetak tersembunyi bila dialog cetak dibuka dari submenu tab tanpa kolom kanan */}
      {activeView !== "all" &&
        activeView !== "kas" &&
        activeView !== "riwayat" && (
        <div className="hidden print:block">
          {renderReceiptPreview(printDialogSource)}
        </div>
      )}

      {/* Modal Pilihan Cetak Struk Closing Shift (Bluetooth / RawBT Android / Browser PDF) */}
      {printDialogSource && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 backdrop-blur-xs p-4 print:hidden"
          onClick={() => setPrintDialogSource(null)}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="closing-shift-print-dialog-title"
            className="w-full max-w-md rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 shadow-2xl space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3 border-b border-slate-100 dark:border-slate-800 pb-3">
              <div>
                <h3
                  id="closing-shift-print-dialog-title"
                  className="text-base font-extrabold text-slate-900 dark:text-slate-100 flex items-center gap-2"
                >
                  <Printer className="h-4 w-4 text-emerald-700" />
                  <span>Cetak Struk Closing Shift</span>
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  Laporan <strong>#{printDialogSource.reportNo}</strong> &bull;{" "}
                  {printDialogSource.shiftInCashierName} &rarr;{" "}
                  {printDialogSource.shiftOutCashierName}
                </p>
              </div>
              <button
                type="button"
                aria-label="Tutup dialog cetak closing shift"
                onClick={() => setPrintDialogSource(null)}
                className="h-9 w-9 rounded-lg flex items-center justify-center text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/50 p-3 text-xs space-y-1.5 tabular-nums">
              <div className="flex justify-between">
                <span className="text-slate-500">Kas Akhir Aktual</span>
                <span className="font-bold text-slate-900 dark:text-slate-100">
                  {formatRupiah(printDialogSource.actualClosingCash)}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500">Selisih Laci</span>
                <span className="font-bold text-slate-900 dark:text-slate-100">
                  {printDialogSource.cashDifference === 0
                    ? "Pas (Rp 0)"
                    : printDialogSource.cashDifference > 0
                      ? `+${formatRupiah(printDialogSource.cashDifference)}`
                      : `-${formatRupiah(Math.abs(printDialogSource.cashDifference))}`}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500">
                  Omzet Bersih ({printDialogSource.metrics.paidOrders.length} order)
                </span>
                <span className="font-bold text-emerald-700 dark:text-emerald-400">
                  {formatRupiah(printDialogSource.metrics.netSales)}
                </span>
              </div>
            </div>

            {printDialogFeedback && (
              <div
                className={`rounded-xl border px-3 py-2.5 text-xs font-medium ${
                  printDialogFeedback.type === "success"
                    ? "border-emerald-300 bg-emerald-50 text-emerald-950 dark:border-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-200"
                    : printDialogFeedback.type === "error"
                      ? "border-rose-300 bg-rose-50 text-rose-950 dark:border-rose-800 dark:bg-rose-950/40 dark:text-rose-200"
                      : "border-sky-300 bg-sky-50 text-sky-950 dark:border-sky-800 dark:bg-sky-950/40 dark:text-sky-200"
                }`}
              >
                {printDialogFeedback.text}
              </div>
            )}

            <div className="flex items-center justify-between gap-2 text-xs">
              <span className="font-semibold text-slate-600 dark:text-slate-300">
                Ukuran Kertas Thermal:
              </span>
              <div className="flex rounded-lg border border-slate-200 dark:border-slate-700 overflow-hidden">
                {(["58mm", "80mm"] as const).map((sz) => (
                  <button
                    key={sz}
                    type="button"
                    onClick={() => handleSelectBtPaperSize(sz)}
                    className={`min-h-9 px-3 text-xs font-semibold cursor-pointer ${
                      btPaperSize === sz
                        ? "bg-slate-900 text-white dark:bg-sky-600"
                        : "bg-white text-slate-700 dark:bg-slate-900 dark:text-slate-300"
                    }`}
                  >
                    {sz}
                  </button>
                ))}
              </div>
            </div>

            <div className="space-y-2">
              <Button
                type="button"
                disabled={
                  effectiveBtState.status === "connecting" ||
                  effectiveBtState.status === "printing"
                }
                onClick={() => void handlePrintShiftBluetooth(printDialogSource)}
                className="w-full min-h-12 bg-[#1B5E86] text-white hover:bg-[#154B6B] font-bold"
              >
                <Bluetooth className="mr-2 h-4 w-4" />
                {effectiveBtState.status === "printing"
                  ? "Mengirim ke Printer Bluetooth..."
                  : effectiveBtState.status === "connected"
                    ? `Cetak Bluetooth (${effectiveBtState.deviceName})`
                    : cashierStation?.btDeviceName
                      ? `Sambungkan & Cetak Bluetooth (${cashierStation.btDeviceName})`
                      : "Sambungkan & Cetak Bluetooth"}
              </Button>

              <Button
                type="button"
                variant="outline"
                onClick={() => handlePrintShiftRawBt(printDialogSource)}
                className="w-full min-h-12 border-emerald-600 text-emerald-800 hover:bg-emerald-50 dark:border-emerald-700 dark:text-emerald-300 dark:hover:bg-emerald-950/30 font-bold"
              >
                <Smartphone className="mr-2 h-4 w-4" />
                Cetak via RawBT (Android)
              </Button>

              <div className="grid grid-cols-2 gap-2">
                <Button
                  type="button"
                  variant="outline"
                  onClick={handlePrintShiftBrowser}
                  className="min-h-11 font-semibold"
                >
                  <Printer className="mr-1.5 h-4 w-4" />
                  Browser / PDF
                </Button>
                <Button
                  type="button"
                  variant="ghost"
                  onClick={() => setPrintDialogSource(null)}
                  className="min-h-11 font-semibold"
                >
                  Tutup
                </Button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
