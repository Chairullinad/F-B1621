"use client";

import { useEffect, useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ArrowDownCircle,
  ArrowLeft,
  ArrowUpCircle,
  BarChart3,
  BookOpen,
  Building2,
  Download,
  Edit3,
  Eye,
  EyeOff,
  Receipt,
  Scale,
  Trash2,
  Wallet,
  X,
} from "lucide-react";
import { DailyEmailReportTemplate } from "@/components/dashboard/daily-email-report-template";
import { DateRangeFilter } from "@/components/dashboard/date-range-filter";
import { DailySubtotalCard } from "@/components/shared/daily-subtotal-card";
import { TablePagination } from "@/components/shared/table-pagination";
import {
  BOOKKEEPING_CAPITAL_CATEGORIES,
  BOOKKEEPING_DEFAULT_EXPENSE_CATEGORIES,
  BOOKKEEPING_INCOME_CATEGORIES,
  isEditableManualJournal,
  parseBookkeepingDescription,
  type BookkeepingDirection,
  type BookkeepingMethod,
} from "@/lib/bookkeeping";
import {
  FINANCIAL_PERIOD_OPTIONS,
  toWibDateString,
  type FinancialPeriodKey,
} from "@/lib/datetime";
import { formatRupiah } from "@/lib/money";
import { summarizeAmountByWibDay } from "@/lib/report-daily";
import {
  createManualAccountingEntryAction,
  deleteManualAccountingEntryAction,
  updateManualAccountingEntryAction,
  type FinancialReportData,
} from "@/server/accounting";
import {
  getDailyEmailTemplatePreview,
  type DailyHoldingReportPreview,
} from "@/server/holding-reports";

interface FinancialReportTabsProps {
  initialData: FinancialReportData;
  initialTab?: string;
  dailyEmailPreview?: DailyHoldingReportPreview;
  initialEmailDate?: string;
}

type TabKey = "aruskas" | "jurnal" | "labarugi" | "neraca" | "pajak";

const VALID_TABS: ReadonlyArray<TabKey> = [
  "aruskas",
  "jurnal",
  "labarugi",
  "neraca",
  "pajak",
];

export function FinancialReportTabs({
  initialData,
  initialTab,
  dailyEmailPreview,
  initialEmailDate,
}: FinancialReportTabsProps) {
  const router = useRouter();
  const safeInitialTab: TabKey = VALID_TABS.includes(initialTab as TabKey)
    ? (initialTab as TabKey)
    : "aruskas";
  const [activeTab, setActiveTab] = useState<TabKey>(safeInitialTab);
  const [showEmailTemplatePreview, setShowEmailTemplatePreview] =
    useState(Boolean(dailyEmailPreview));
  const [loadedEmailPreview, setLoadedEmailPreview] =
    useState<DailyHoldingReportPreview | null>(dailyEmailPreview ?? null);
  const [isLoadingPreview, startPreviewTransition] = useTransition();
  const [isPending, startTransition] = useTransition();
  const [feedback, setFeedback] = useState<{
    ok: boolean;
    message: string;
  } | null>(null);

  // Filter Jurnal
  const [journalFilter, setJournalFilter] = useState<string>("all");
  const [showManualModal, setShowManualModal] = useState(false);
  const [editingJournalId, setEditingJournalId] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  // Form Catat Kas Masuk / Keluar / Modal
  const [manualOutletId, setManualOutletId] = useState<string>(() =>
    initialData.selectedOutletId !== "ALL"
      ? initialData.selectedOutletId
      : (initialData.outlets[0]?.id ?? "")
  );

  useEffect(() => {
    const nextTab: TabKey = VALID_TABS.includes(initialTab as TabKey)
      ? (initialTab as TabKey)
      : "aruskas";
    setActiveTab(nextTab);
  }, [initialTab]);

  useEffect(() => {
    if (initialData.selectedOutletId !== "ALL") {
      setManualOutletId(initialData.selectedOutletId);
    }
  }, [initialData.selectedOutletId]);
  const [entryDate, setEntryDate] = useState<string>(() => toWibDateString());
  const [direction, setDirection] = useState<BookkeepingDirection>("expense");
  const [method, setMethod] = useState<BookkeepingMethod>("transfer");
  const [categoryLabel, setCategoryLabel] = useState<string>(
    BOOKKEEPING_DEFAULT_EXPENSE_CATEGORIES[4]
  );
  const [description, setDescription] = useState("");
  const [amount, setAmount] = useState("");
  const [tolPageSize, setTolPageSize] = useState<number>(5);
  const [tolPage, setTolPage] = useState<number>(1);

  const outletNameMap = new Map(
    initialData.outlets.map((o) => [o.id, o.name])
  );

  const filteredJournals = initialData.journals.filter((j) => {
    if (journalFilter === "all") return true;
    return j.source_type === journalFilter;
  });

  const journalDailySummary = summarizeAmountByWibDay(
    filteredJournals,
    (j) => j.entry_date,
    (j) => j.amount
  );

  const revenueDailySummary = summarizeAmountByWibDay(
    initialData.journals.filter(
      (j) => j.source_type === "order_paid" || j.source_type === "other_income"
    ),
    (j) => j.entry_date,
    (j) => j.amount
  );

  const expenseDailySummary = summarizeAmountByWibDay(
    initialData.journals.filter(
      (j) =>
        j.source_type === "expense_salary" ||
        j.source_type === "expense_rent" ||
        j.source_type === "expense_utility" ||
        j.source_type === "expense_other" ||
        j.source_type === "stock_out" ||
        j.source_type === "waste" ||
        j.source_type === "opname"
    ),
    (j) => j.entry_date,
    (j) => j.amount
  );

  const cashFlowDailyDates = Array.from(
    new Set([
      ...revenueDailySummary.days.map((d) => d.dateYmd),
      ...expenseDailySummary.days.map((d) => d.dateYmd),
    ])
  ).sort((a, b) => b.localeCompare(a));

  const revenueByDate = new Map(
    revenueDailySummary.days.map((d) => [d.dateYmd, d.subtotalAmount])
  );
  const expenseByDate = new Map(
    expenseDailySummary.days.map((d) => [d.dateYmd, d.subtotalAmount])
  );

  function buildReportUrl(next: {
    outletId?: string;
    period?: FinancialPeriodKey;
    tab?: TabKey;
    startDate?: string | null;
    endDate?: string | null;
  }) {
    const outlet = next.outletId ?? initialData.selectedOutletId;
    const period = next.period ?? initialData.activePeriod;
    const tab = next.tab ?? activeTab;
    const startDate =
      next.startDate === undefined ? initialData.activeStartDate : next.startDate;
    const endDate =
      next.endDate === undefined ? initialData.activeEndDate : next.endDate;
    const params = new URLSearchParams({
      outletId: outlet,
      period,
      tab,
    });
    if (startDate) params.set("startDate", startDate);
    if (endDate) params.set("endDate", endDate);
    return `/dashboard/keuangan?${params.toString()}`;
  }

  function handleOutletScopeChange(nextOutletId: string) {
    router.push(buildReportUrl({ outletId: nextOutletId }));
  }

  function handlePeriodChange(nextPeriod: FinancialPeriodKey) {
    router.push(buildReportUrl({ period: nextPeriod, startDate: null, endDate: null }));
  }

  function handleDateRangeApply(range: { startDate: string; endDate: string }) {
    router.push(
      buildReportUrl({ startDate: range.startDate, endDate: range.endDate })
    );
  }

  function handleDateRangeReset() {
    router.push(
      buildReportUrl({ period: "today", startDate: null, endDate: null })
    );
  }

  function openCreateManualModal(
    presetDirection: BookkeepingDirection,
    presetCategory: string
  ) {
    setEditingJournalId(null);
    setEntryDate(toWibDateString());
    setDirection(presetDirection);
    setMethod("transfer");
    setCategoryLabel(presetCategory);
    setDescription("");
    setAmount("");
    setShowManualModal(true);
  }

  function openEditManualModal(j: FinancialReportData["journals"][number]) {
    const parsed = parseBookkeepingDescription({
      rawDescription: j.description,
      sourceType: j.source_type,
      debitAccount: j.debit_account,
      creditAccount: j.credit_account,
    });
    setEditingJournalId(j.id);
    setEntryDate(j.entry_date);
    setDirection(parsed.direction);
    setMethod(parsed.method);
    setCategoryLabel(parsed.category);
    setDescription(parsed.description);
    setAmount(String(j.amount));
    setShowManualModal(true);
  }

  function handleCreateManualJournal(e: React.FormEvent) {
    e.preventDefault();
    setFeedback(null);
    startTransition(async () => {
      const res = editingJournalId
        ? await updateManualAccountingEntryAction({
            id: editingJournalId,
            entryDate,
            direction,
            method,
            categoryLabel,
            description: description.trim(),
            amount: Number(amount),
          })
        : await createManualAccountingEntryAction({
            outletId: manualOutletId || undefined,
            entryDate,
            direction,
            method,
            categoryLabel,
            description: description.trim(),
            amount: Number(amount),
          });
      setFeedback(res);
      if (res.ok) {
        setShowManualModal(false);
        setEditingJournalId(null);
        setDescription("");
        setAmount("");
        router.refresh();
      }
    });
  }

  function handleDeleteManualJournal(id: string) {
    setFeedback(null);
    startTransition(async () => {
      const res = await deleteManualAccountingEntryAction({ id });
      setFeedback(res);
      setConfirmDeleteId(null);
      if (res.ok) {
        router.refresh();
      }
    });
  }

  function loadEmailPreview(dateWib?: string) {
    startPreviewTransition(async () => {
      try {
        const preview = await getDailyEmailTemplatePreview(dateWib);
        setLoadedEmailPreview(preview);
        setShowEmailTemplatePreview(true);
      } catch (err) {
        setFeedback({
          ok: false,
          message:
            err instanceof Error
              ? err.message
              : "Gagal memuat preview template email harian.",
        });
      }
    });
  }

  function handleToggleEmailPreview() {
    if (showEmailTemplatePreview) {
      setShowEmailTemplatePreview(false);
      return;
    }
    if (loadedEmailPreview) {
      setShowEmailTemplatePreview(true);
      return;
    }
    loadEmailPreview(initialEmailDate);
  }

  function handleExportCsv() {
    const headers = [
      "No. Jurnal",
      "Tanggal",
      "Keterangan",
      "Akun Debit",
      "Akun Kredit",
      "Nominal (Rp)",
      "Tipe Sumber",
    ];
    const rows = filteredJournals.map((j) => [
      `"${j.journal_no}"`,
      `"${j.entry_date}"`,
      `"${j.description.replace(/"/g, '""')}"`,
      `"${j.debit_account}"`,
      `"${j.credit_account}"`,
      j.amount,
      `"${j.source_type}"`,
    ]);

    const csvContent =
      "data:text/csv;charset=utf-8," +
      [headers.join(","), ...rows.map((r) => r.join(","))].join("\n");
    const encodedUri = encodeURI(csvContent);
    const link = document.createElement("a");
    link.setAttribute("href", encodedUri);
    link.setAttribute(
      "download",
      `fnb1621_jurnal_umum_${new Date().toISOString().slice(0, 10)}.csv`
    );
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  }

  const { kpi, incomeStatement, balanceSheet, cashFlow, taxSummary } =
    initialData;

  return (
    <div className="space-y-5 bg-[#F4F7FA] dark:bg-slate-950 -m-4 md:-m-6 p-4 md:p-6 min-h-screen font-sans text-slate-800 dark:text-slate-100">
      {/* Header & Bar Filter ala ESB POSLite (Seragam dengan Riwayat Transaksi) */}
      <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 md:p-5 shadow-2xs space-y-4">
        <div className="flex flex-col justify-between gap-4 lg:flex-row lg:items-start">
          <div>
            <div className="text-[12px] text-slate-400 font-medium">
              <Link href="/dashboard" className="hover:text-[#1E88E5]">
                {initialData.isHoldingMode ? "Dashboard Owner" : "Beranda"}
              </Link>{" "}
              &gt;{" "}
              <span className="text-slate-600 dark:text-slate-300">
                Pembukuan &amp; Laporan Keuangan
              </span>
            </div>
            <div className="mt-1 flex flex-wrap items-center gap-2">
              <h1 className="text-[20px] font-bold text-slate-800 dark:text-slate-100">
                Laporan Keuangan &amp; Akuntansi ({initialData.periodLabel})
              </h1>
              <span className="inline-flex items-center gap-1 rounded-full bg-sky-50 dark:bg-sky-950/60 border border-sky-200 dark:border-sky-800 px-2.5 py-0.5 text-[11px] font-semibold text-[#1E88E5] dark:text-sky-300">
                <Building2 className="h-3 w-3" />
                <span>{initialData.scopeLabel}</span>
              </span>
            </div>
            <p className="text-[13px] text-slate-500 dark:text-slate-400 mt-0.5">
              Catat Kas Masuk / Kas Keluar harian serta pantau Jurnal Umum, Laba Rugi, Neraca, Arus Kas, dan Pajak per outlet maupun konsolidasi.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleExportCsv}
              className="inline-flex h-11 items-center justify-center gap-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3.5 text-[13px] font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
            >
              <Download className="h-4 w-4 text-slate-500" />
              <span>Export CSV</span>
            </button>
            {initialData.outlets.length > 0 && (
              <button
                type="button"
                disabled={isLoadingPreview}
                onClick={handleToggleEmailPreview}
                className="inline-flex h-11 items-center justify-center gap-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3.5 text-[13px] font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer disabled:opacity-60"
              >
                {showEmailTemplatePreview ? (
                  <EyeOff className="h-4 w-4 text-slate-500" />
                ) : (
                  <Eye className="h-4 w-4 text-slate-500" />
                )}
                <span>
                  {isLoadingPreview
                    ? "Memuat Template..."
                    : showEmailTemplatePreview
                      ? "Tutup Template Email"
                      : "Template Email Harian"}
                </span>
              </button>
            )}
            <button
              type="button"
              onClick={() =>
                openCreateManualModal("income", BOOKKEEPING_INCOME_CATEGORIES[0])
              }
              className="inline-flex h-11 items-center justify-center gap-1.5 rounded-lg border border-emerald-200 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-950/50 px-3.5 text-[13px] font-semibold text-emerald-700 dark:text-emerald-300 hover:bg-emerald-100 dark:hover:bg-emerald-900/60 cursor-pointer"
            >
              <ArrowDownCircle className="h-4 w-4" />
              <span>+ Uang Masuk / Reservasi</span>
            </button>
            <button
              type="button"
              onClick={() =>
                openCreateManualModal(
                  "expense",
                  BOOKKEEPING_DEFAULT_EXPENSE_CATEGORIES[4]
                )
              }
              className="inline-flex h-11 items-center justify-center gap-1.5 rounded-lg bg-[#1E88E5] px-4 text-[13px] font-semibold text-white hover:bg-[#1976D2] cursor-pointer"
            >
              <ArrowUpCircle className="h-4 w-4" />
              <span>+ Uang Keluar / Biaya</span>
            </button>
          </div>
        </div>

        {/* Bar Filter Outlet & Periode (konsisten dengan halaman Laporan Penjualan & Struk) */}
        <div className="flex flex-wrap items-center gap-2 border-t border-slate-100 dark:border-slate-800 pt-3.5">
          {initialData.isHoldingMode && (
            <Link
              href="/dashboard"
              className="inline-flex h-11 items-center justify-center gap-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800"
            >
              <ArrowLeft className="h-3.5 w-3.5 text-slate-500" />
              <span>Dashboard Owner</span>
            </Link>
          )}
          {initialData.outlets.length > 0 && (
            <select
              aria-label="Filter laporan keuangan per outlet"
              value={initialData.selectedOutletId}
              onChange={(e) => handleOutletScopeChange(e.target.value)}
              className="h-11 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 text-[13px] font-semibold text-slate-800 dark:text-slate-100 focus:border-[#1E88E5] focus:outline-none cursor-pointer"
            >
              <option value="ALL">Semua Outlet (Konsolidasi)</option>
              {initialData.outlets.map((o) => (
                <option key={o.id} value={o.id}>
                  Outlet: {o.name}
                </option>
              ))}
            </select>
          )}
          <div className="flex flex-wrap items-center gap-1.5">
            {FINANCIAL_PERIOD_OPTIONS.map((p) => {
              const isActivePeriod =
                !initialData.isCustomRange && initialData.activePeriod === p.key;
              return (
                <button
                  key={p.key}
                  type="button"
                  onClick={() => handlePeriodChange(p.key)}
                  className={`inline-flex min-h-10 items-center justify-center rounded-lg px-3 py-1.5 text-xs font-semibold transition cursor-pointer ${
                    isActivePeriod
                      ? "bg-[#1E88E5] text-white shadow-2xs"
                      : "border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800"
                  }`}
                >
                  {p.label}
                </button>
              );
            })}
          </div>

          <DateRangeFilter
            startDate={initialData.activeStartDate ?? ""}
            endDate={initialData.activeEndDate ?? ""}
            hasActiveCustomRange={initialData.isCustomRange}
            onApply={handleDateRangeApply}
            onReset={handleDateRangeReset}
          />
        </div>
      </div>

      {feedback && (
        <div
          className={`rounded-xl border px-4 py-3 text-sm font-medium ${
            feedback.ok
              ? "border-emerald-200 bg-emerald-50 text-emerald-800 dark:border-emerald-800 dark:bg-emerald-950/50 dark:text-emerald-200"
              : "border-rose-200 bg-rose-50 text-rose-800 dark:border-rose-800 dark:bg-rose-950/50 dark:text-rose-200"
          }`}
        >
          {feedback.message}
        </div>
      )}

      {/* 4 Top KPI Cards */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 shadow-sm">
          <p className="text-xs font-semibold tracking-wider text-slate-500 dark:text-slate-400 uppercase">
            Total Pendapatan Bersih
          </p>
          <p className="mt-1.5 text-2xl font-bold text-slate-900 dark:text-slate-100">
            {formatRupiah(kpi.totalRevenue)}
          </p>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            POS {formatRupiah(kpi.posRevenue)}
            {kpi.otherIncome > 0
              ? ` + Non-POS ${formatRupiah(kpi.otherIncome)}`
              : ""}
          </p>
        </div>
        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 shadow-sm">
          <p className="text-xs font-semibold tracking-wider text-slate-500 dark:text-slate-400 uppercase">
            HPP (Bahan Baku / BOM)
          </p>
          <p className="mt-1.5 text-2xl font-bold text-amber-600 dark:text-amber-400">
            {formatRupiah(kpi.totalCogs)}
          </p>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            Rasio HPP:{" "}
            <span className="font-semibold text-slate-800 dark:text-slate-200">
              {kpi.cogsPercent}%
            </span>{" "}
            dari omset
          </p>
        </div>
        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 shadow-sm">
          <p className="text-xs font-semibold tracking-wider text-slate-500 dark:text-slate-400 uppercase">
            Laba Bersih (Net Profit)
          </p>
          <p
            className={`mt-1.5 text-2xl font-bold ${
              kpi.netProfit >= 0 ? "text-emerald-600 dark:text-emerald-400" : "text-rose-600 dark:text-rose-400"
            }`}
          >
            {formatRupiah(kpi.netProfit)}
          </p>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            Margin Bersih:{" "}
            <span className="font-semibold text-slate-800 dark:text-slate-200">
              {kpi.netMarginPercent}%
            </span>
          </p>
        </div>
        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 shadow-sm">
          <p className="text-xs font-semibold tracking-wider text-slate-500 dark:text-slate-400 uppercase">
            Nilai Stok & Hutang
          </p>
          <p className="mt-1.5 text-2xl font-bold text-slate-900 dark:text-slate-100">
            {formatRupiah(kpi.inventoryValue)}
          </p>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            Hutang Supplier:{" "}
            <span className="font-semibold text-rose-600 dark:text-rose-400">
              {formatRupiah(kpi.supplierPayable)}
            </span>
          </p>
        </div>
      </div>

      {/* Ringkasan Keuangan Simpel (Bahasa Pemilik Usaha — Sinkron dengan 5 Tab) */}
      <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 md:p-5 shadow-xs">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-sm sm:text-base font-bold text-slate-900 dark:text-slate-100">
              Ringkasan Keuangan Sederhana ({initialData.periodLabel})
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Ringkasan cepat arus uang masuk, modal bahan terpakai, biaya operasional, hingga untung bersih — otomatis tersinkron dengan POS, Pembukuan, &amp; Gudang.
            </p>
          </div>
          <span className="rounded-full bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200 dark:border-emerald-800 px-3 py-1 text-[11px] font-bold text-emerald-700 dark:text-emerald-300">
            Sinkron Real-Time
          </span>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs sm:text-sm">
            <thead>
              <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/70 text-[11px] font-bold uppercase text-slate-500 dark:text-slate-400">
                <th className="px-3 py-2">Pos Laporan</th>
                <th className="px-3 py-2">Keterangan Singkat</th>
                <th className="px-3 py-2 text-right">Nominal</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              <tr>
                <td className="px-3 py-2 font-bold text-slate-900 dark:text-slate-100">
                  1. Total Uang Masuk (Pendapatan)
                </td>
                <td className="px-3 py-2 text-slate-600 dark:text-slate-300">
                  Order POS ({formatRupiah(kpi.posRevenue)}) + Pendapatan Lain / Reservasi ({formatRupiah(kpi.otherIncome)})
                </td>
                <td className="px-3 py-2 text-right font-mono font-bold text-emerald-700 dark:text-emerald-400">
                  {formatRupiah(kpi.totalRevenue)}
                </td>
              </tr>
              <tr>
                <td className="px-3 py-2 font-bold text-slate-900 dark:text-slate-100">
                  2. Modal Bahan Terpakai (HPP)
                </td>
                <td className="px-3 py-2 text-slate-600 dark:text-slate-300">
                  Otomatis terpotong dari resep menu terjual ({kpi.cogsPercent}% dari pendapatan)
                </td>
                <td className="px-3 py-2 text-right font-mono font-semibold text-amber-700 dark:text-amber-400">
                  ({formatRupiah(incomeStatement.cogsAmount)})
                </td>
              </tr>
              <tr className="bg-slate-50/70 dark:bg-slate-800/40">
                <td className="px-3 py-2 font-bold text-slate-900 dark:text-slate-100">
                  3. Laba Kotor (Gross Profit)
                </td>
                <td className="px-3 py-2 text-slate-600 dark:text-slate-300">
                  Total Uang Masuk dikurangi Modal Bahan
                </td>
                <td className="px-3 py-2 text-right font-mono font-bold text-slate-900 dark:text-slate-100">
                  {formatRupiah(incomeStatement.grossProfit)}
                </td>
              </tr>
              <tr>
                <td className="px-3 py-2 font-bold text-slate-900 dark:text-slate-100">
                  4. Semua Pengeluaran Operasional
                </td>
                <td className="px-3 py-2 text-slate-600 dark:text-slate-300">
                  Gaji, sewa, listrik, pembukuan keluar, pemakaian gudang non-resep, waste &amp; selisih opname
                </td>
                <td className="px-3 py-2 text-right font-mono font-semibold text-rose-700 dark:text-rose-400">
                  ({formatRupiah(incomeStatement.totalOperatingExpenses)})
                </td>
              </tr>
              <tr className="bg-sky-50/70 dark:bg-sky-950/30">
                <td className="px-3 py-2.5 font-extrabold text-slate-900 dark:text-slate-100">
                  5. Untung / Rugi Bersih (Net Profit)
                </td>
                <td className="px-3 py-2.5 text-slate-600 dark:text-slate-300">
                  Laba bersih periode {initialData.periodLabel} (Margin {kpi.netMarginPercent}%)
                </td>
                <td
                  className={`px-3 py-2.5 text-right font-mono text-base font-extrabold ${
                    incomeStatement.netProfit >= 0
                      ? "text-emerald-700 dark:text-emerald-400"
                      : "text-rose-700 dark:text-rose-400"
                  }`}
                >
                  {formatRupiah(incomeStatement.netProfit)}
                </td>
              </tr>
              <tr>
                <td className="px-3 py-2 font-bold text-slate-900 dark:text-slate-100">
                  6. Posisi Kas/Bank &amp; Nilai Stok Gudang
                </td>
                <td className="px-3 py-2 text-slate-600 dark:text-slate-300">
                  Kas &amp; Bank {formatRupiah(balanceSheet.cashAndBank)} + Nilai Bahan Baku {formatRupiah(balanceSheet.inventoryValue)}
                  {balanceSheet.ownerCapital > 0
                    ? ` (Termasuk Modal ${formatRupiah(balanceSheet.ownerCapital)})`
                    : ""}
                </td>
                <td className="px-3 py-2 text-right font-mono font-bold text-slate-900 dark:text-slate-100">
                  {formatRupiah(balanceSheet.totalCurrentAssets)}
                </td>
              </tr>
            </tbody>
          </table>
        </div>
      </div>

      {/* Template Report Harian Email (Dimuat lazy on-demand saat Owner membuka preview) */}
      {showEmailTemplatePreview && loadedEmailPreview && (
        <DailyEmailReportTemplate
          preview={loadedEmailPreview}
          dateQueryBasePath={buildReportUrl({})}
          onDateChange={(nextDate) => loadEmailPreview(nextDate)}
          isUpdating={isLoadingPreview}
        />
      )}

      {/* Tabs Navigation */}
      <div className="flex border-b border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-2 pt-2 rounded-t-xl shadow-2xs overflow-x-auto">
        <button
          type="button"
          onClick={() => setActiveTab("aruskas")}
          className={`flex min-h-11 items-center gap-2 border-b-2 px-4 text-[13px] font-semibold whitespace-nowrap transition cursor-pointer ${
            activeTab === "aruskas"
              ? "border-[#1E88E5] text-[#1E88E5] dark:text-sky-400"
              : "border-transparent text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200"
          }`}
        >
          <Wallet className="h-4 w-4" />
          <span>Arus Kas (Cash Flow)</span>
        </button>
        <button
          type="button"
          onClick={() => setActiveTab("jurnal")}
          className={`flex min-h-11 items-center gap-2 border-b-2 px-4 text-[13px] font-semibold whitespace-nowrap transition cursor-pointer ${
            activeTab === "jurnal"
              ? "border-[#1E88E5] text-[#1E88E5] dark:text-sky-400"
              : "border-transparent text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200"
          }`}
        >
          <BookOpen className="h-4 w-4" />
          <span>Buku Kas &amp; Jurnal Umum</span>
          <span className="rounded-full bg-slate-100 dark:bg-slate-800 px-2 py-0.5 text-xs text-slate-600 dark:text-slate-300">
            {initialData.journals.length}
          </span>
        </button>
        <button
          type="button"
          onClick={() => setActiveTab("labarugi")}
          className={`flex min-h-11 items-center gap-2 border-b-2 px-4 text-[13px] font-semibold whitespace-nowrap transition cursor-pointer ${
            activeTab === "labarugi"
              ? "border-[#1E88E5] text-[#1E88E5] dark:text-sky-400"
              : "border-transparent text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200"
          }`}
        >
          <BarChart3 className="h-4 w-4" />
          <span>Laba Rugi</span>
        </button>
        <button
          type="button"
          onClick={() => setActiveTab("neraca")}
          className={`flex min-h-11 items-center gap-2 border-b-2 px-4 text-[13px] font-semibold whitespace-nowrap transition cursor-pointer ${
            activeTab === "neraca"
              ? "border-[#1E88E5] text-[#1E88E5] dark:text-sky-400"
              : "border-transparent text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200"
          }`}
        >
          <Scale className="h-4 w-4" />
          <span>Neraca</span>
        </button>
        <button
          type="button"
          onClick={() => setActiveTab("pajak")}
          className={`flex min-h-11 items-center gap-2 border-b-2 px-4 text-[13px] font-semibold whitespace-nowrap transition cursor-pointer ${
            activeTab === "pajak"
              ? "border-[#1E88E5] text-[#1E88E5] dark:text-sky-400"
              : "border-transparent text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200"
          }`}
        >
          <Receipt className="h-4 w-4" />
          <span>Rekap Pajak</span>
        </button>
      </div>

      {/* TAB CONTENT */}

      {/* 1. JURNAL UMUM */}
      {activeTab === "jurnal" && (
        <div className="space-y-4 rounded-b-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 shadow-sm">
          <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
            <div>
              <h3 className="text-base font-bold text-slate-900 dark:text-slate-100">
                Buku Jurnal Umum Transaksi
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Semua mutasi finansial tercatat otomatis dengan metode double-entry (Debit = Kredit).
              </p>
            </div>
            <div className="flex items-center gap-2">
              <label className="text-xs font-semibold text-slate-600 dark:text-slate-300">Filter Sumber:</label>
              <select
                value={journalFilter}
                onChange={(e) => setJournalFilter(e.target.value)}
                className="rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200"
              >
                <option value="all">Semua Transaksi</option>
                <option value="order_paid">Penjualan POS / QR</option>
                <option value="other_income">Pendapatan Lain / Reservasi</option>
                <option value="order_cogs">HPP Bahan Baku (BOM)</option>
                <option value="stock_in">Stok Masuk Gudang</option>
                <option value="stock_out">Stok Keluar Gudang (Non-Resep)</option>
                <option value="po_received">Penerimaan PO Supplier</option>
                <option value="po_paid">Pelunasan Hutang Supplier</option>
                <option value="waste">Beban Waste & Spoilage</option>
                <option value="opname">Penyesuaian Stock Opname</option>
                <option value="transfer">Mutasi Antar Lokasi</option>
                <option value="expense_salary">Gaji Karyawan</option>
                <option value="expense_rent">Sewa Tempat</option>
                <option value="expense_utility">Listrik & Air</option>
                <option value="expense_other">Beban Operasional Lainnya</option>
                <option value="owner_capital">Modal Pemilik</option>
              </select>
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/80 text-xs font-bold tracking-wider text-slate-500 dark:text-slate-400 uppercase">
                  <th className="px-3 py-3">No. Jurnal</th>
                  <th className="px-3 py-3">Tanggal</th>
                  <th className="px-3 py-3">Keterangan</th>
                  <th className="px-3 py-3">Akun Debit</th>
                  <th className="px-3 py-3">Akun Kredit</th>
                  <th className="px-3 py-3 text-right">Nominal</th>
                  <th className="px-3 py-3 text-center">Sumber</th>
                  <th className="px-3 py-3 text-right">Aksi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {filteredJournals.map((j) => {
                  const canEdit = isEditableManualJournal(j);
                  return (
                  <tr key={j.id} className="hover:bg-slate-50/80 dark:hover:bg-slate-800/60">
                    <td className="px-3 py-3 font-mono text-xs font-bold text-slate-900 dark:text-slate-100">
                      <div>{j.journal_no}</div>
                      {initialData.selectedOutletId === "ALL" && (
                        <div className="mt-0.5 font-sans text-[10px] font-semibold text-[#1E88E5] dark:text-sky-400">
                          {j.outlet_id
                            ? (outletNameMap.get(j.outlet_id) ?? "Outlet")
                            : "Gudang Umum (Pusat)"}
                        </div>
                      )}
                    </td>
                    <td className="px-3 py-3 text-xs text-slate-600 dark:text-slate-400">
                      {j.entry_date}
                    </td>
                    <td className="px-3 py-3 font-medium text-slate-800 dark:text-slate-200">
                      {j.description}
                      {j.reference_id && (
                        <span className="ml-1.5 rounded bg-slate-100 dark:bg-slate-800 px-1.5 py-0.5 font-mono text-2xs text-slate-600 dark:text-slate-300">
                          {j.reference_id}
                        </span>
                      )}
                    </td>
                    <td className="px-3 py-3 text-xs font-semibold text-emerald-700 dark:text-emerald-400">
                      {j.debit_account}
                    </td>
                    <td className="px-3 py-3 text-xs font-semibold text-blue-700 dark:text-blue-400">
                      {j.credit_account}
                    </td>
                    <td className="px-3 py-3 text-right font-mono font-bold text-slate-900 dark:text-slate-100">
                      {formatRupiah(j.amount)}
                    </td>
                    <td className="px-3 py-3 text-center">
                      <span className="inline-block rounded-md bg-slate-100 dark:bg-slate-800 px-2 py-0.5 text-2xs font-semibold text-slate-600 dark:text-slate-300">
                        {j.source_type}
                      </span>
                    </td>
                    <td className="px-3 py-3 text-right">
                      {canEdit ? (
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            disabled={isPending}
                            onClick={() => openEditManualModal(j)}
                            className="inline-flex items-center gap-1 rounded-md border border-slate-200 dark:border-slate-700 px-2 py-1 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                          >
                            <Edit3 className="h-3 w-3" />
                            Edit
                          </button>
                          {confirmDeleteId === j.id ? (
                            <>
                              <button
                                type="button"
                                disabled={isPending}
                                onClick={() => handleDeleteManualJournal(j.id)}
                                className="rounded-md bg-rose-600 px-2 py-1 text-xs font-semibold text-white hover:bg-rose-700 cursor-pointer"
                              >
                                Hapus
                              </button>
                              <button
                                type="button"
                                onClick={() => setConfirmDeleteId(null)}
                                className="rounded-md px-1.5 py-1 text-xs text-slate-500 cursor-pointer"
                              >
                                Batal
                              </button>
                            </>
                          ) : (
                            <button
                              type="button"
                              disabled={isPending}
                              onClick={() => setConfirmDeleteId(j.id)}
                              aria-label="Hapus jurnal"
                              className="rounded-md p-1.5 text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40 cursor-pointer"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          )}
                        </div>
                      ) : (
                        <span className="text-[11px] text-slate-400">Auto</span>
                      )}
                    </td>
                  </tr>
                );
                })}
              </tbody>
              <tfoot className="border-t-2 border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/80 font-extrabold text-slate-900 dark:text-slate-100">
                <tr>
                  <td colSpan={5} className="px-3 py-3 text-xs uppercase tracking-wider">
                    Grand Total ({journalDailySummary.grandTotalCount} entri jurnal)
                  </td>
                  <td className="px-3 py-3 text-right font-mono tabular-nums">
                    {formatRupiah(journalDailySummary.grandTotalAmount)}
                  </td>
                  <td colSpan={2} className="px-3 py-3" />
                </tr>
              </tfoot>
            </table>
          </div>

          <DailySubtotalCard
            title="Subtotal Jurnal Umum Per Hari & Grand Total"
            subtitle={`Periode ${initialData.periodLabel}`}
            columns={[
              { key: "count", label: "Entri", align: "right" },
              { key: "subtotal", label: "Sub Total Hari", align: "right" },
            ]}
            rows={journalDailySummary.days.map((d) => ({
              dateYmd: d.dateYmd,
              cells: {
                count: { text: `${d.count} jurnal`, tone: "muted" },
                subtotal: { text: formatRupiah(d.subtotalAmount), tone: "accent" },
              },
            }))}
            grandTotalLabel={`GRAND TOTAL (${journalDailySummary.days.length} HARI)`}
            grandTotalCells={{
              count: { text: `${journalDailySummary.grandTotalCount} jurnal`, tone: "muted" },
              subtotal: {
                text: formatRupiah(journalDailySummary.grandTotalAmount),
                tone: "positive",
              },
            }}
          />
        </div>
      )}

      {/* 2. LABA RUGI */}
      {activeTab === "labarugi" && (
        <div className="space-y-6 rounded-b-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 shadow-sm">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 dark:border-slate-800 pb-4">
            <div>
              <h3 className="text-lg font-bold text-slate-900 dark:text-slate-100">
                Laporan Laba Rugi (Income Statement)
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Cakupan: {initialData.scopeLabel} • Periode {initialData.periodLabel} • Metode Akrual Sesuai Standar Akuntansi Keuangan
              </p>
            </div>
            <span className="inline-flex items-center gap-1 rounded-full border border-sky-200 dark:border-sky-800 bg-sky-50 dark:bg-sky-950/60 px-3 py-1 text-xs font-semibold text-[#1E88E5] dark:text-sky-300">
              <Building2 className="h-3.5 w-3.5" />
              <span>{initialData.scopeLabel}</span>
            </span>
          </div>

          <div className="space-y-6">
            {/* Bagian Pendapatan */}
            <div>
              <h4 className="border-b border-slate-100 dark:border-slate-800 pb-2 text-xs font-bold tracking-wider text-slate-500 dark:text-slate-400 uppercase">
                1. Pendapatan Usaha (Revenue)
              </h4>
              <div className="mt-2 space-y-2 text-sm">
                <div className="flex justify-between py-1 text-slate-700 dark:text-slate-300">
                  <span>Penjualan Dine-in (Kasir Manual)</span>
                  <span className="font-mono">{formatRupiah(incomeStatement.dineInRevenue)}</span>
                </div>
                <div className="flex justify-between py-1 text-slate-700 dark:text-slate-300">
                  <span>Penjualan Takeaway / Bungkus</span>
                  <span className="font-mono">{formatRupiah(incomeStatement.takeawayRevenue)}</span>
                </div>
                <div className="flex justify-between py-1 text-slate-700 dark:text-slate-300">
                  <span>Penjualan QR Meja Mandiri (Customer)</span>
                  <span className="font-mono">{formatRupiah(incomeStatement.qrTableRevenue)}</span>
                </div>
                {incomeStatement.otherIncome > 0 && (
                  <div className="flex justify-between py-1 text-emerald-700 dark:text-emerald-400 font-medium">
                    <span>Pendapatan Lain-Lain / Reservasi / Event (Pembukuan Masuk)</span>
                    <span className="font-mono">{formatRupiah(incomeStatement.otherIncome)}</span>
                  </div>
                )}
                {incomeStatement.refundAmount > 0 && (
                  <div className="flex justify-between py-1 text-rose-600 dark:text-rose-400">
                    <span>Retur & Pembatalan Order (Refunds)</span>
                    <span className="font-mono">({formatRupiah(incomeStatement.refundAmount)})</span>
                  </div>
                )}
                <div className="flex justify-between border-t border-slate-200 dark:border-slate-800 pt-2 font-bold text-slate-900 dark:text-slate-100">
                  <span>Total Pendapatan Bersih</span>
                  <span className="font-mono text-base">{formatRupiah(incomeStatement.totalRevenue)}</span>
                </div>
              </div>
            </div>

            {/* Bagian HPP */}
            <div>
              <h4 className="border-b border-slate-100 dark:border-slate-800 pb-2 text-xs font-bold tracking-wider text-slate-500 dark:text-slate-400 uppercase">
                2. Beban Pokok Penjualan (HPP / COGS)
              </h4>
              <div className="mt-2 space-y-2 text-sm">
                <div className="flex justify-between py-1 text-slate-700 dark:text-slate-300">
                  <span>Beban Bahan Baku (Berdasarkan Resep & BOM Penjualan)</span>
                  <span className="font-mono">{formatRupiah(incomeStatement.cogsAmount)}</span>
                </div>
                <div className="flex justify-between border-t border-slate-200 dark:border-slate-800 pt-2 font-bold text-amber-700 dark:text-amber-400">
                  <span>Total HPP</span>
                  <span className="font-mono text-base">{formatRupiah(incomeStatement.cogsAmount)}</span>
                </div>
              </div>
            </div>

            {/* Laba Kotor */}
            <div className="flex justify-between rounded-xl bg-slate-50 dark:bg-slate-800/60 p-4 font-bold text-slate-900 dark:text-slate-100">
              <span className="text-base">LABA KOTOR (Gross Profit)</span>
              <span className="font-mono text-lg text-emerald-700 dark:text-emerald-400">
                {formatRupiah(incomeStatement.grossProfit)}
              </span>
            </div>

            {/* Beban Operasional */}
            <div>
              <h4 className="border-b border-slate-100 dark:border-slate-800 pb-2 text-xs font-bold tracking-wider text-slate-500 dark:text-slate-400 uppercase">
                3. Beban Operasional (Operating Expenses)
              </h4>
              <div className="mt-2 space-y-2 text-sm">
                <div className="flex justify-between py-1 text-slate-700 dark:text-slate-300">
                  <span>Beban Gaji Karyawan (Kasir, Dapur, Gudang, Pelayan)</span>
                  <span className="font-mono">{formatRupiah(incomeStatement.salaryExpense)}</span>
                </div>
                <div className="flex justify-between py-1 text-slate-700 dark:text-slate-300">
                  <span>Beban Sewa Tempat Outlet</span>
                  <span className="font-mono">{formatRupiah(incomeStatement.rentExpense)}</span>
                </div>
                <div className="flex justify-between py-1 text-slate-700 dark:text-slate-300">
                  <span>Beban Listrik, Air, & Gas</span>
                  <span className="font-mono">{formatRupiah(incomeStatement.utilityExpense)}</span>
                </div>
                <div className="flex justify-between py-1 text-slate-700 dark:text-slate-300">
                  <span>Beban Waste, Rusak & Spoilage Bahan Baku</span>
                  <span className="font-mono">{formatRupiah(incomeStatement.wasteExpense)}</span>
                </div>
                {incomeStatement.opnameExpense > 0 && (
                  <div className="flex justify-between py-1 text-slate-700 dark:text-slate-300">
                    <span>Beban Selisih Kurang Stock Opname</span>
                    <span className="font-mono">{formatRupiah(incomeStatement.opnameExpense)}</span>
                  </div>
                )}
                {incomeStatement.stockOutExpense > 0 && (
                  <div className="flex justify-between py-1 text-slate-700 dark:text-slate-300">
                    <span>Pemakaian Gudang Non-Resep (R&amp;D / Internal)</span>
                    <span className="font-mono">{formatRupiah(incomeStatement.stockOutExpense)}</span>
                  </div>
                )}
                {incomeStatement.otherExpense > 0 && (
                  <div className="flex justify-between py-1 text-slate-700 dark:text-slate-300">
                    <span>Beban Operasional Lainnya</span>
                    <span className="font-mono">{formatRupiah(incomeStatement.otherExpense)}</span>
                  </div>
                )}
                <div className="flex justify-between border-t border-slate-200 dark:border-slate-800 pt-2 font-bold text-rose-700 dark:text-rose-400">
                  <span>Total Beban Operasional</span>
                  <span className="font-mono text-base">{formatRupiah(incomeStatement.totalOperatingExpenses)}</span>
                </div>
              </div>
            </div>

            {/* Laba Bersih */}
            <div className="flex justify-between rounded-2xl bg-blue-50 dark:bg-blue-950/40 p-5 font-bold text-slate-900 dark:text-slate-100 border border-blue-200 dark:border-blue-800">
              <div>
                <span className="text-lg text-blue-900 dark:text-blue-200">LABA BERSIH (Net Profit)</span>
                <p className="text-xs text-blue-700 dark:text-blue-400 font-normal">Setelah HPP dan Seluruh Biaya Operasional</p>
              </div>
              <span className={`font-mono text-2xl ${incomeStatement.netProfit >= 0 ? "text-emerald-700 dark:text-emerald-400" : "text-rose-700 dark:text-rose-400"}`}>
                {formatRupiah(incomeStatement.netProfit)}
              </span>
            </div>

            <DailySubtotalCard
              title="Rekap Pendapatan & Beban Per Hari (Jurnal) + Grand Total"
              subtitle={`Periode ${initialData.periodLabel}`}
              columns={[
                { key: "rev", label: "Pendapatan (Jurnal)", align: "right" },
                { key: "exp", label: "Beban Operasional", align: "right" },
                { key: "net", label: "Selisih Harian", align: "right" },
              ]}
              rows={cashFlowDailyDates.map((ymd) => {
                const r = revenueByDate.get(ymd) ?? 0;
                const e = expenseByDate.get(ymd) ?? 0;
                const net = r - e;
                return {
                  dateYmd: ymd,
                  cells: {
                    rev: { text: formatRupiah(r), tone: "positive" },
                    exp: { text: formatRupiah(e), tone: e > 0 ? "negative" : "muted" },
                    net: { text: formatRupiah(net), tone: net >= 0 ? "accent" : "negative" },
                  },
                };
              })}
              grandTotalLabel={`GRAND TOTAL (${cashFlowDailyDates.length} HARI)`}
              grandTotalCells={{
                rev: { text: formatRupiah(revenueDailySummary.grandTotalAmount), tone: "positive" },
                exp: {
                  text: formatRupiah(expenseDailySummary.grandTotalAmount),
                  tone: expenseDailySummary.grandTotalAmount > 0 ? "negative" : "muted",
                },
                net: {
                  text: formatRupiah(
                    revenueDailySummary.grandTotalAmount - expenseDailySummary.grandTotalAmount
                  ),
                  tone: "accent",
                },
              }}
            />

            {/* 4. Evaluasi Toleransi Keuntungan / Kerugian Item Gudang */}
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-900/40 p-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h4 className="text-xs font-bold tracking-wider text-slate-700 dark:text-slate-200 uppercase">
                    4. Kontrol Toleransi Keuntungan / Kerugian Barang Gudang (%)
                  </h4>
                  <p className="text-[11px] text-slate-500">
                    Batas Aman Untung = Harga Beli/HPP × (1 + Toleransi% / 100). Harga jual di bawah batas aman ditandai RUGI.
                  </p>
                </div>
                <div className="flex flex-wrap gap-2 text-xs font-bold">
                  <span className="rounded-full bg-emerald-100 text-emerald-800 px-3 py-1">
                    {initialData.toleranceAnalysis.profitCount} Item Untung
                  </span>
                  <span className="rounded-full bg-rose-100 text-rose-700 px-3 py-1">
                    {initialData.toleranceAnalysis.lossCount} Item Rugi / Di Bawah Toleransi
                  </span>
                </div>
              </div>

              {initialData.toleranceAnalysis.rows.length === 0 ? (
                <div className="py-4 text-center text-xs text-slate-400">
                  Belum ada item dengan Harga Jual atau Toleransi (%) yang diatur di Gudang.
                </div>
              ) : (
                <>
                  <div className="overflow-x-auto rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
                    <table className="w-full border-collapse text-left text-xs">
                      <thead>
                        <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/70 text-[11px] font-bold text-slate-500">
                          <th className="px-3 py-2.5">Barang & Kategori</th>
                          <th className="px-3 py-2.5 text-right">Harga Beli / HPP</th>
                          <th className="px-3 py-2.5 text-right">Toleransi (%)</th>
                          <th className="px-3 py-2.5 text-right">Batas Aman Untung</th>
                          <th className="px-3 py-2.5 text-right">Harga Jual</th>
                          <th className="px-3 py-2.5 text-center">Status Margin</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                        {initialData.toleranceAnalysis.rows
                          .slice((tolPage - 1) * tolPageSize, tolPage * tolPageSize)
                          .map((row) => (
                            <tr key={row.id}>
                              <td className="px-3 py-2">
                                <div className="font-bold text-slate-900 dark:text-slate-100">
                                  {row.name}
                                </div>
                                <div className="text-[10px] text-slate-400">
                                  {row.category} ({row.unit})
                                </div>
                              </td>
                              <td className="px-3 py-2 text-right font-mono">
                                {formatRupiah(row.purchaseCost)}
                              </td>
                              <td className="px-3 py-2 text-right font-semibold">
                                {row.lossTolerancePercent}%
                              </td>
                              <td className="px-3 py-2 text-right font-mono font-bold text-sky-700 dark:text-sky-400">
                                {formatRupiah(row.minProfitThreshold)}
                              </td>
                              <td className="px-3 py-2 text-right font-mono font-bold">
                                {row.sellingPrice > 0
                                  ? formatRupiah(row.sellingPrice)
                                  : "-"}
                              </td>
                              <td className="px-3 py-2 text-center">
                                {row.status === "profit" ? (
                                  <span className="inline-block rounded-full bg-emerald-100 text-emerald-800 px-2.5 py-0.5 text-[10px] font-extrabold">
                                    UNTUNG (+{row.actualMarkupPercent}%)
                                  </span>
                                ) : row.status === "loss" ? (
                                  <span className="inline-block rounded-full bg-rose-100 text-rose-700 px-2.5 py-0.5 text-[10px] font-extrabold">
                                    RUGI ({row.actualMarkupPercent}%)
                                  </span>
                                ) : (
                                  <span className="inline-block rounded-full bg-slate-100 text-slate-500 px-2 py-0.5 text-[10px] font-semibold">
                                    Belum Atur Jual
                                  </span>
                                )}
                              </td>
                            </tr>
                          ))}
                      </tbody>
                    </table>
                  </div>
                  <TablePagination
                    totalItems={initialData.toleranceAnalysis.rows.length}
                    pageSize={tolPageSize}
                    onPageSizeChange={setTolPageSize}
                    currentPage={tolPage}
                    onPageChange={setTolPage}
                    itemLabel="item barang"
                  />
                </>
              )}
            </div>
          </div>
        </div>
      )}

      {/* 3. NERACA */}
      {activeTab === "neraca" && (
        <div className="space-y-6 rounded-b-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 shadow-sm">
          <div className="border-b border-slate-200 dark:border-slate-800 pb-4">
            <h3 className="text-lg font-bold text-slate-900 dark:text-slate-100">
              Neraca Keuangan (Balance Sheet)
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Per {initialData.periodLabel} • Aset = Liabilitas + Ekuitas (Keseimbangan Terverifikasi)
            </p>
          </div>

          <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
            {/* Sisi Kiri: Aset */}
            <div className="space-y-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-800/40 p-4">
              <h4 className="text-sm font-bold text-slate-900 dark:text-slate-100 uppercase tracking-wider border-b border-slate-200 dark:border-slate-800 pb-2">
                ASET (HARTA)
              </h4>

              <div className="space-y-2 text-sm">
                <p className="text-xs font-bold text-slate-500 dark:text-slate-400">Aset Lancar</p>
                <div className="flex justify-between py-1 text-slate-700 dark:text-slate-300">
                  <span>Kas & Rekening Bank</span>
                  <span className="font-mono">{formatRupiah(balanceSheet.cashAndBank)}</span>
                </div>
                <div className="flex justify-between py-1 text-slate-700 dark:text-slate-300">
                  <span>Persediaan Bahan Baku (Gudang/Dapur/Bar)</span>
                  <span className="font-mono">{formatRupiah(balanceSheet.inventoryValue)}</span>
                </div>
                <div className="flex justify-between border-t border-slate-200 dark:border-slate-700 pt-1 font-semibold text-slate-800 dark:text-slate-100">
                  <span>Total Aset Lancar</span>
                  <span className="font-mono">{formatRupiah(balanceSheet.totalCurrentAssets)}</span>
                </div>

                <p className="pt-3 text-xs font-bold text-slate-500 dark:text-slate-400">Aset Tetap (Peralatan & Inventaris)</p>
                <div className="flex justify-between py-1 text-slate-700 dark:text-slate-300">
                  <span>Peralatan Dapur & KDS</span>
                  <span className="font-mono">{formatRupiah(balanceSheet.kitchenEquipment)}</span>
                </div>
                <div className="flex justify-between py-1 text-slate-700 dark:text-slate-300">
                  <span>Meja, Kursi & Interior Restoran</span>
                  <span className="font-mono">{formatRupiah(balanceSheet.tablesAndChairs)}</span>
                </div>
                <div className="flex justify-between py-1 text-slate-500 dark:text-slate-400">
                  <span>Akumulasi Penyusutan Aset Tetap</span>
                  <span className="font-mono">({formatRupiah(balanceSheet.accumulatedDepreciation)})</span>
                </div>
                <div className="flex justify-between border-t border-slate-200 dark:border-slate-700 pt-1 font-semibold text-slate-800 dark:text-slate-100">
                  <span>Total Aset Tetap</span>
                  <span className="font-mono">{formatRupiah(balanceSheet.totalFixedAssets)}</span>
                </div>

                <div className="mt-4 flex justify-between rounded-xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 p-3 font-bold text-emerald-900 dark:text-emerald-200">
                  <span>TOTAL ASET</span>
                  <span className="font-mono text-base">{formatRupiah(balanceSheet.totalAssets)}</span>
                </div>
              </div>
            </div>

            {/* Sisi Kanan: Liabilitas & Ekuitas */}
            <div className="space-y-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-800/40 p-4">
              <h4 className="text-sm font-bold text-slate-900 dark:text-slate-100 uppercase tracking-wider border-b border-slate-200 dark:border-slate-800 pb-2">
                LIABILITAS & EKUITAS
              </h4>

              <div className="space-y-2 text-sm">
                <p className="text-xs font-bold text-slate-500 dark:text-slate-400">Liabilitas (Kewajiban)</p>
                <div className="flex justify-between py-1 text-slate-700 dark:text-slate-300">
                  <span>Hutang Usaha ke Supplier (PO Belum Lunas)</span>
                  <span className="font-mono">{formatRupiah(balanceSheet.supplierPayables)}</span>
                </div>
                <div className="flex justify-between py-1 text-slate-700 dark:text-slate-300">
                  <span>Hutang Pajak PPN / PB1 Restoran</span>
                  <span className="font-mono">{formatRupiah(balanceSheet.taxPayables)}</span>
                </div>
                <div className="flex justify-between border-t border-slate-200 dark:border-slate-700 pt-1 font-semibold text-slate-800 dark:text-slate-100">
                  <span>Total Liabilitas</span>
                  <span className="font-mono">{formatRupiah(balanceSheet.totalLiabilities)}</span>
                </div>

                <p className="pt-3 text-xs font-bold text-slate-500 dark:text-slate-400">Ekuitas (Modal Pemilik)</p>
                <div className="flex justify-between py-1 text-slate-700 dark:text-slate-300">
                  <span>Modal Disetor Pemilik</span>
                  <span className="font-mono">{formatRupiah(balanceSheet.ownerCapital)}</span>
                </div>
                <div className="flex justify-between py-1 text-slate-700 dark:text-slate-300">
                  <span>Laba Berjalan Periode Ini</span>
                  <span className="font-mono">{formatRupiah(balanceSheet.currentEarnings)}</span>
                </div>
                <div className="flex justify-between border-t border-slate-200 dark:border-slate-700 pt-1 font-semibold text-slate-800 dark:text-slate-100">
                  <span>Total Ekuitas</span>
                  <span className="font-mono">{formatRupiah(balanceSheet.totalEquity)}</span>
                </div>

                <div className="mt-4 flex justify-between rounded-xl bg-blue-50 dark:bg-blue-950/40 border border-blue-200 dark:border-blue-800 p-3 font-bold text-blue-900 dark:text-blue-200">
                  <span>TOTAL LIABILITAS & EKUITAS</span>
                  <span className="font-mono text-base">{formatRupiah(balanceSheet.totalLiabilitiesAndEquity)}</span>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* 4. ARUS KAS */}
      {activeTab === "aruskas" && (
        <div className="space-y-6 rounded-b-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 shadow-sm">
          <div className="border-b border-slate-200 dark:border-slate-800 pb-4">
            <h3 className="text-lg font-bold text-slate-900 dark:text-slate-100">
              Laporan Arus Kas (Cash Flow Statement)
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Metode Langsung • Aliran uang tunai dan transfer bank riil
            </p>
          </div>

          <div className="space-y-6 text-sm">
            <div>
              <h4 className="border-b border-slate-100 dark:border-slate-800 pb-2 text-xs font-bold tracking-wider text-slate-500 dark:text-slate-400 uppercase">
                1. Arus Kas dari Aktivitas Operasional
              </h4>
              <div className="mt-2 space-y-2">
                <div className="flex justify-between py-1 text-slate-700 dark:text-slate-300">
                  <span>Penerimaan Kas dari Penjualan POS (+)</span>
                  <span className="font-mono text-emerald-700 dark:text-emerald-400">{formatRupiah(cashFlow.cashFromCustomers)}</span>
                </div>
                {cashFlow.cashFromOtherIncome > 0 && (
                  <div className="flex justify-between py-1 text-slate-700 dark:text-slate-300">
                    <span>Penerimaan Pendapatan Lain / Reservasi (+)</span>
                    <span className="font-mono text-emerald-700 dark:text-emerald-400">{formatRupiah(cashFlow.cashFromOtherIncome)}</span>
                  </div>
                )}
                <div className="flex justify-between py-1 text-slate-700 dark:text-slate-300">
                  <span>Pembayaran Kas ke Supplier Bahan Baku (-)</span>
                  <span className="font-mono text-rose-700 dark:text-rose-400">({formatRupiah(cashFlow.cashToSuppliers)})</span>
                </div>
                <div className="flex justify-between py-1 text-slate-700 dark:text-slate-300">
                  <span>Pembayaran Gaji Karyawan (-)</span>
                  <span className="font-mono text-rose-700 dark:text-rose-400">({formatRupiah(cashFlow.cashForSalaries)})</span>
                </div>
                <div className="flex justify-between py-1 text-slate-700 dark:text-slate-300">
                  <span>Pembayaran Biaya Operasional Sewa, Listrik & Air (-)</span>
                  <span className="font-mono text-rose-700 dark:text-rose-400">({formatRupiah(cashFlow.cashForOperatingExpenses)})</span>
                </div>
                <div className="flex justify-between border-t border-slate-200 dark:border-slate-800 pt-2 font-bold text-slate-900 dark:text-slate-100">
                  <span>Arus Kas Bersih Operasional</span>
                  <span className="font-mono">{formatRupiah(cashFlow.netOperatingCashFlow)}</span>
                </div>
              </div>
            </div>

            <div>
              <h4 className="border-b border-slate-100 dark:border-slate-800 pb-2 text-xs font-bold tracking-wider text-slate-500 dark:text-slate-400 uppercase">
                2. Arus Kas dari Aktivitas Investasi
              </h4>
              <div className="mt-2 space-y-2">
                <div className="flex justify-between py-1 text-slate-700 dark:text-slate-300">
                  <span>Pembelian Peralatan Dapur & Perangkat Kasir (-)</span>
                  <span className="font-mono text-rose-700 dark:text-rose-400">({formatRupiah(cashFlow.equipmentPurchases)})</span>
                </div>
                <div className="flex justify-between border-t border-slate-200 dark:border-slate-800 pt-2 font-bold text-slate-900 dark:text-slate-100">
                  <span>Arus Kas Bersih Investasi</span>
                  <span className="font-mono">({formatRupiah(Math.abs(cashFlow.netInvestingCashFlow))})</span>
                </div>
              </div>
            </div>

            <div>
              <h4 className="border-b border-slate-100 dark:border-slate-800 pb-2 text-xs font-bold tracking-wider text-slate-500 dark:text-slate-400 uppercase">
                3. Arus Kas dari Aktivitas Pendanaan
              </h4>
              <div className="mt-2 space-y-2">
                <div className="flex justify-between py-1 text-slate-700 dark:text-slate-300">
                  <span>Setoran Modal Awal Pemilik Restoran (+)</span>
                  <span className="font-mono text-emerald-700 dark:text-emerald-400">{formatRupiah(cashFlow.ownerCapitalInflow)}</span>
                </div>
              </div>
            </div>

            <div className="flex justify-between rounded-xl bg-slate-900 dark:bg-slate-800 dark:border dark:border-slate-700 p-4 font-bold text-white">
              <span>KENAIKAN / SALDO AKHIR KAS & BANK</span>
              <span className="font-mono text-lg text-emerald-400">
                {formatRupiah(balanceSheet.cashAndBank)}
              </span>
            </div>

            <DailySubtotalCard
              title="Arus Kas Jurnal Per Hari & Grand Total"
              subtitle={`Periode ${initialData.periodLabel}`}
              columns={[
                { key: "inflow", label: "Kas Masuk", align: "right" },
                { key: "outflow", label: "Kas Keluar / Beban", align: "right" },
                { key: "net", label: "Selisih Hari", align: "right" },
              ]}
              rows={cashFlowDailyDates.map((ymd) => {
                const r = revenueByDate.get(ymd) ?? 0;
                const e = expenseByDate.get(ymd) ?? 0;
                const net = r - e;
                return {
                  dateYmd: ymd,
                  cells: {
                    inflow: { text: formatRupiah(r), tone: "positive" },
                    outflow: { text: formatRupiah(e), tone: e > 0 ? "negative" : "muted" },
                    net: { text: formatRupiah(net), tone: net >= 0 ? "accent" : "negative" },
                  },
                };
              })}
              grandTotalLabel={`GRAND TOTAL (${cashFlowDailyDates.length} HARI)`}
              grandTotalCells={{
                inflow: { text: formatRupiah(revenueDailySummary.grandTotalAmount), tone: "positive" },
                outflow: {
                  text: formatRupiah(expenseDailySummary.grandTotalAmount),
                  tone: expenseDailySummary.grandTotalAmount > 0 ? "negative" : "muted",
                },
                net: {
                  text: formatRupiah(
                    revenueDailySummary.grandTotalAmount - expenseDailySummary.grandTotalAmount
                  ),
                  tone: "accent",
                },
              }}
            />
          </div>
        </div>
      )}

      {/* 5. REKAP PAJAK */}
      {activeTab === "pajak" && (
        <div className="space-y-6 rounded-b-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 shadow-sm">
          <div className="border-b border-slate-200 dark:border-slate-800 pb-4">
            <h3 className="text-lg font-bold text-slate-900 dark:text-slate-100">
              Rekapitulasi Pajak Restoran & Usaha (Tax Summary)
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Perhitungan estimasi PPN / PB1 Restoran, PPh 21 Karyawan, dan PPh Final UMKM 0.5% (PP 55/2022)
            </p>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/60 p-4">
              <p className="text-xs font-semibold text-slate-500 dark:text-slate-400 uppercase">PPN / PB1 Terutang</p>
              <p className="mt-1 text-xl font-bold text-slate-900 dark:text-slate-100">{formatRupiah(taxSummary.ppnPayable)}</p>
              <p className="text-2xs text-slate-500 dark:text-slate-400">Keluaran: {formatRupiah(taxSummary.ppnOutput)} - Masukan: {formatRupiah(taxSummary.ppnInput)}</p>
            </div>
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/60 p-4">
              <p className="text-xs font-semibold text-slate-500 dark:text-slate-400 uppercase">PPh 21 Karyawan</p>
              <p className="mt-1 text-xl font-bold text-blue-700 dark:text-blue-400">{formatRupiah(taxSummary.pph21)}</p>
              <p className="text-2xs text-slate-500 dark:text-slate-400">Estimasi potongan PPh 21 atas beban gaji</p>
            </div>
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/60 p-4">
              <p className="text-xs font-semibold text-slate-500 dark:text-slate-400 uppercase">PPh Final UMKM (0.5%)</p>
              <p className="mt-1 text-xl font-bold text-emerald-700 dark:text-emerald-400">{formatRupiah(taxSummary.pphFinalUmkm)}</p>
              <p className="text-2xs text-slate-500 dark:text-slate-400">Skema PP 55/2022 atas peredaran bruto</p>
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/80 text-xs font-bold tracking-wider text-slate-500 dark:text-slate-400 uppercase">
                  <th className="px-3 py-3">Jenis Pajak</th>
                  <th className="px-3 py-3">Masa / Periode</th>
                  <th className="px-3 py-3 text-right">DPP (Dasar Pengenaan Pajak)</th>
                  <th className="px-3 py-3 text-center">Tarif</th>
                  <th className="px-3 py-3 text-right">Pajak Terutang</th>
                  <th className="px-3 py-3 text-center">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {taxSummary.rows.map((row, idx) => (
                  <tr key={idx} className="hover:bg-slate-50/80 dark:hover:bg-slate-800/60">
                    <td className="px-3 py-3 font-semibold text-slate-900 dark:text-slate-100">{row.taxType}</td>
                    <td className="px-3 py-3 text-xs text-slate-600 dark:text-slate-400">{row.period}</td>
                    <td className="px-3 py-3 text-right font-mono font-medium text-slate-800 dark:text-slate-200">
                      {formatRupiah(row.dppAmount)}
                    </td>
                    <td className="px-3 py-3 text-center font-mono text-xs font-bold text-blue-600 dark:text-blue-400">
                      {row.rateLabel}
                    </td>
                    <td className="px-3 py-3 text-right font-mono font-bold text-slate-900 dark:text-slate-100">
                      {formatRupiah(row.taxAmount)}
                    </td>
                    <td className="px-3 py-3 text-center">
                      <span className="rounded-full bg-emerald-100 dark:bg-emerald-950/60 px-2 py-0.5 text-xs font-bold text-emerald-800 dark:text-emerald-300">
                        {row.status}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
              <tfoot className="border-t-2 border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/80 font-extrabold text-slate-900 dark:text-slate-100">
                <tr>
                  <td colSpan={4} className="px-3 py-3 text-xs uppercase tracking-wider">
                    Grand Total Estimasi Pajak ({initialData.periodLabel})
                  </td>
                  <td className="px-3 py-3 text-right font-mono tabular-nums">
                    {formatRupiah(
                      taxSummary.ppnPayable + taxSummary.pph21 + taxSummary.pphFinalUmkm
                    )}
                  </td>
                  <td className="px-3 py-3" />
                </tr>
              </tfoot>
            </table>
          </div>

          <DailySubtotalCard
            title="Omzet Harian Penjualan & Pajak UMKM (0.5%) + Grand Total"
            subtitle={`Periode ${initialData.periodLabel}`}
            columns={[
              { key: "omzet", label: "Omzet Harian (DPP)", align: "right" },
              { key: "pph", label: "Est. PPh 0.5%", align: "right" },
            ]}
            rows={revenueDailySummary.days.map((d) => ({
              dateYmd: d.dateYmd,
              cells: {
                omzet: { text: formatRupiah(d.subtotalAmount), tone: "default" },
                pph: {
                  text: formatRupiah(Math.round(d.subtotalAmount * 0.005)),
                  tone: "accent",
                },
              },
            }))}
            grandTotalLabel={`GRAND TOTAL (${revenueDailySummary.days.length} HARI)`}
            grandTotalCells={{
              omzet: { text: formatRupiah(revenueDailySummary.grandTotalAmount), tone: "default" },
              pph: {
                text: formatRupiah(
                  Math.round(revenueDailySummary.grandTotalAmount * 0.005)
                ),
                tone: "positive",
              },
            }}
          />
        </div>
      )}

      {/* MODAL CATAT / EDIT UANG MASUK, UANG KELUAR, & MODAL PEMILIK */}
      {showManualModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 dark:bg-slate-950/75 p-4">
          <div className="w-full max-w-lg rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-6 shadow-xl">
            <div className="flex items-center justify-between border-b border-slate-100 dark:border-slate-800 pb-3">
              <h3 className="text-[16px] font-bold text-slate-900 dark:text-slate-100">
                {editingJournalId
                  ? "Edit Catatan Pembukuan"
                  : "Catat Pembukuan (Uang Masuk / Keluar)"}
              </h3>
              <button
                type="button"
                onClick={() => {
                  setShowManualModal(false);
                  setEditingJournalId(null);
                }}
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 hover:text-slate-600 dark:hover:text-slate-200"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <form onSubmit={handleCreateManualJournal} className="mt-4 space-y-4">
              {!editingJournalId && initialData.outlets.length > 0 && (
                <div>
                  <label className="mb-1 block text-xs font-bold text-slate-700 dark:text-slate-300">
                    Outlet Tujuan
                  </label>
                  <select
                    value={manualOutletId}
                    onChange={(e) => setManualOutletId(e.target.value)}
                    className="w-full h-11 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 text-sm text-slate-900 dark:text-slate-100"
                  >
                    {initialData.outlets.map((o) => (
                      <option key={o.id} value={o.id}>
                        {o.name}
                      </option>
                    ))}
                  </select>
                </div>
              )}

              <div>
                <label className="mb-1.5 block text-xs font-bold text-slate-700 dark:text-slate-300">
                  Jenis Transaksi
                </label>
                <div className="grid grid-cols-3 gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setDirection("income");
                      setCategoryLabel(BOOKKEEPING_INCOME_CATEGORIES[0]);
                    }}
                    className={`min-h-10 rounded-xl border px-2 text-xs font-bold cursor-pointer ${
                      direction === "income"
                        ? "border-emerald-600 bg-emerald-600 text-white"
                        : "border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-300"
                    }`}
                  >
                    Uang Masuk
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setDirection("expense");
                      setCategoryLabel(BOOKKEEPING_DEFAULT_EXPENSE_CATEGORIES[4]);
                    }}
                    className={`min-h-10 rounded-xl border px-2 text-xs font-bold cursor-pointer ${
                      direction === "expense"
                        ? "border-rose-600 bg-rose-600 text-white"
                        : "border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-300"
                    }`}
                  >
                    Uang Keluar
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setDirection("capital");
                      setCategoryLabel(BOOKKEEPING_CAPITAL_CATEGORIES[0]);
                    }}
                    className={`min-h-10 rounded-xl border px-2 text-xs font-bold cursor-pointer ${
                      direction === "capital"
                        ? "border-sky-700 bg-sky-700 text-white"
                        : "border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-300"
                    }`}
                  >
                    Modal Pemilik
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-xs font-bold text-slate-700 dark:text-slate-300">
                    Tanggal (WIB)
                  </label>
                  <input
                    type="date"
                    required
                    value={entryDate}
                    onChange={(e) => setEntryDate(e.target.value)}
                    className="w-full h-11 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 text-sm text-slate-900 dark:text-slate-100"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-bold text-slate-700 dark:text-slate-300">
                    Metode Kas / Bank
                  </label>
                  <select
                    value={method}
                    onChange={(e) => setMethod(e.target.value as BookkeepingMethod)}
                    className="w-full h-11 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 text-sm text-slate-900 dark:text-slate-100"
                  >
                    <option value="transfer">Transfer Bank / QRIS</option>
                    <option value="cash">Kas Tunai</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="mb-1 block text-xs font-bold text-slate-700 dark:text-slate-300">
                  Kategori Transaksi
                </label>
                <select
                  value={categoryLabel}
                  onChange={(e) => setCategoryLabel(e.target.value)}
                  className="w-full h-11 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 text-sm text-slate-900 dark:text-slate-100"
                >
                  {(direction === "income"
                    ? BOOKKEEPING_INCOME_CATEGORIES
                    : direction === "capital"
                      ? BOOKKEEPING_CAPITAL_CATEGORIES
                      : BOOKKEEPING_DEFAULT_EXPENSE_CATEGORIES
                  ).map((cat) => (
                    <option key={cat} value={cat}>
                      {cat}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="mb-1 block text-xs font-bold text-slate-700 dark:text-slate-300">
                  Keterangan / Memo Transaksi
                </label>
                <input
                  type="text"
                  required
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder={
                    direction === "income"
                      ? "Contoh: Reservasi Wedding a.n Budi / DP Event"
                      : "Contoh: Pembayaran tagihan listrik PLN / Belanja bahan"
                  }
                  className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2.5 text-sm text-slate-900 dark:text-slate-100"
                />
              </div>

              <div>
                <label className="mb-1 block text-xs font-bold text-slate-700 dark:text-slate-300">
                  Nominal (Rupiah)
                </label>
                <input
                  type="number"
                  min="1"
                  required
                  value={amount}
                  onChange={(e) => setAmount(e.target.value)}
                  placeholder="Contoh: 1500000"
                  className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2.5 text-sm text-slate-900 dark:text-slate-100"
                />
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => {
                    setShowManualModal(false);
                    setEditingJournalId(null);
                  }}
                  className="rounded-xl border border-slate-300 dark:border-slate-700 px-4 py-2 text-sm font-semibold text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={isPending}
                  className="rounded-xl bg-blue-600 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-700 disabled:opacity-50"
                >
                  {isPending
                    ? "Menyimpan..."
                    : editingJournalId
                      ? "Simpan Perubahan"
                      : "Simpan Pembukuan"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
