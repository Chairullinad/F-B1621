"use client";

import * as React from "react";
import { Bluetooth, Download, Printer, Search, Smartphone } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  printEscPosOverBluetooth,
  triggerRawBtPrint,
} from "@/lib/bluetooth-printer";
import {
  buildMenuSalesReportEscPosBytes,
  type ReceiptPaperSize,
} from "@/lib/escpos";
import { formatRupiah } from "@/lib/money";
import {
  summarizeMenuSalesByWibDay,
  type DailyMenuSalesSummary,
  type MenuSalesDailyOrderInput,
} from "@/lib/report-daily";
import {
  UNCATEGORIZED_MENU_LABEL,
  matchesMenuSalesFilter,
  type MenuSalesBreakdownSummary,
} from "@/lib/transactions";
import { DailySubtotalCard } from "./daily-subtotal-card";

function formatNumberId(amount: number): string {
  return Math.round(amount).toLocaleString("id-ID");
}

function escapeCsvCell(value: unknown): string {
  if (value === null || value === undefined) return '""';
  const raw = String(value);
  return `"${raw.replace(/"/g, '""')}"`;
}

export function MenuSalesReportCard({
  outletName,
  periodLabel,
  summary,
  dailySummary,
  dailyOrders,
  categoryOptions,
  paperSize = "58mm",
}: {
  outletName: string;
  periodLabel: string;
  summary: MenuSalesBreakdownSummary;
  dailySummary?: DailyMenuSalesSummary;
  dailyOrders?: ReadonlyArray<MenuSalesDailyOrderInput>;
  categoryOptions?: ReadonlyArray<string>;
  paperSize?: ReceiptPaperSize;
}) {
  const [searchQuery, setSearchQuery] = React.useState("");
  const [selectedCategory, setSelectedCategory] = React.useState<string>("all");
  const [sortBy, setSortBy] = React.useState<"amount" | "qty" | "name">("amount");
  const [isPrintingBt, setIsPrintingBt] = React.useState(false);

  const { orderedCategories, categoryItemCounts } = React.useMemo(() => {
    const counts = new Map<string, number>();
    for (const item of summary.items) {
      const cat = item.categoryName?.trim() || UNCATEGORIZED_MENU_LABEL;
      counts.set(cat, (counts.get(cat) ?? 0) + 1);
    }

    const ordered: string[] = [];
    const seen = new Set<string>();
    const preferred = categoryOptions ?? summary.categories ?? [];
    for (const cat of preferred) {
      const clean = cat.trim();
      if (!clean || seen.has(clean)) continue;
      if (clean === UNCATEGORIZED_MENU_LABEL && (counts.get(clean) ?? 0) === 0) {
        continue;
      }
      seen.add(clean);
      ordered.push(clean);
    }

    const extras: string[] = [];
    for (const cat of counts.keys()) {
      if (!seen.has(cat)) {
        seen.add(cat);
        extras.push(cat);
      }
    }
    extras.sort((a, b) => {
      if (a === UNCATEGORIZED_MENU_LABEL) return 1;
      if (b === UNCATEGORIZED_MENU_LABEL) return -1;
      return a.localeCompare(b, "id");
    });

    return {
      orderedCategories: [...ordered, ...extras],
      categoryItemCounts: counts,
    };
  }, [categoryOptions, summary.categories, summary.items]);

  const activeCategory =
    selectedCategory === "all" || orderedCategories.includes(selectedCategory)
      ? selectedCategory
      : "all";

  const hasActiveFilter =
    activeCategory !== "all" || searchQuery.trim().length > 0;

  const displayedItems = React.useMemo(() => {
    const filtered = summary.items.filter((i) =>
      matchesMenuSalesFilter(i, {
        categoryName: activeCategory,
        searchQuery,
      })
    );

    return filtered.sort((a, b) => {
      if (sortBy === "qty") {
        return b.totalQty !== a.totalQty
          ? b.totalQty - a.totalQty
          : b.totalBillAmount - a.totalBillAmount;
      }
      if (sortBy === "name") {
        return a.productName.localeCompare(b.productName, "id");
      }
      return b.totalBillAmount !== a.totalBillAmount
        ? b.totalBillAmount - a.totalBillAmount
        : b.totalQty - a.totalQty;
    });
  }, [summary.items, activeCategory, searchQuery, sortBy]);

  const displayedTotals = React.useMemo(() => {
    if (!hasActiveFilter) {
      return {
        totalQty: summary.totalQty,
        totalPayment: summary.totalPayment,
      };
    }
    let totalQty = 0;
    let totalPayment = 0;
    for (const item of displayedItems) {
      totalQty += item.totalQty;
      totalPayment += item.totalBillAmount;
    }
    return { totalQty, totalPayment };
  }, [hasActiveFilter, displayedItems, summary.totalQty, summary.totalPayment]);

  const activeDailySummary = React.useMemo(() => {
    if (!hasActiveFilter) {
      return dailySummary;
    }
    if (!dailyOrders) {
      return undefined;
    }
    return summarizeMenuSalesByWibDay(dailyOrders, "desc", {
      categoryName: activeCategory,
      searchQuery,
    });
  }, [hasActiveFilter, dailySummary, dailyOrders, activeCategory, searchQuery]);

  const effectivePeriodLabel =
    activeCategory !== "all"
      ? `${periodLabel} • Kategori: ${activeCategory}`
      : periodLabel;

  function handleExportCsv() {
    const headers = [
      "Nama Menu",
      "Kategori",
      "Harga Rata-rata (Dari Total Bill)",
      "Qty Terjual",
      "Total Penjualan (Dari Total Bill)",
    ];
    const rows = displayedItems.map((it) => [
      it.productName,
      it.categoryName ?? UNCATEGORIZED_MENU_LABEL,
      it.avgUnitPrice,
      it.totalQty,
      it.totalBillAmount,
    ]);
    rows.push([
      activeCategory !== "all"
        ? `TOTAL KATEGORI (${activeCategory.toUpperCase()})`
        : hasActiveFilter
          ? "TOTAL MENU TERFILTER"
          : "TOTAL PEMBAYARAN",
      "",
      "",
      displayedTotals.totalQty,
      displayedTotals.totalPayment,
    ]);

    const csvContent =
      "\uFEFF" +
      [headers, ...rows]
        .map((cols) => cols.map(escapeCsvCell).join(","))
        .join("\r\n");
    const blob = new Blob([csvContent], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `penjualan-berdasarkan-menu-${effectivePeriodLabel.toLowerCase().replace(/[^a-z0-9]+/g, "-")}.csv`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
  }

  async function handlePrintBluetooth() {
    if (displayedItems.length === 0) {
      toast.error("Belum ada data penjualan menu yang sesuai filter untuk dicetak.");
      return;
    }
    setIsPrintingBt(true);
    try {
      const payload = buildMenuSalesReportEscPosBytes({
        paperSize,
        outletName,
        periodLabel: effectivePeriodLabel,
        items: displayedItems,
        totalQty: displayedTotals.totalQty,
        totalPayment: displayedTotals.totalPayment,
        paidBillsCount: summary.paidBillsCount,
      });
      const res = await printEscPosOverBluetooth(payload);
      toast.success(
        `Laporan Penjualan Menu dikirim ke printer Bluetooth (${res.deviceName}).`
      );
    } catch (err) {
      toast.error(
        err instanceof Error
          ? err.message
          : "Gagal mencetak laporan menu via Bluetooth."
      );
    } finally {
      setIsPrintingBt(false);
    }
  }

  function handlePrintRawBt() {
    if (displayedItems.length === 0) {
      toast.error("Belum ada data penjualan menu yang sesuai filter untuk dicetak.");
      return;
    }
    const payload = buildMenuSalesReportEscPosBytes({
      paperSize,
      outletName,
      periodLabel: effectivePeriodLabel,
      items: displayedItems,
      totalQty: displayedTotals.totalQty,
      totalPayment: displayedTotals.totalPayment,
      paidBillsCount: summary.paidBillsCount,
    });
    triggerRawBtPrint(payload);
    toast.success("Laporan Penjualan Menu dikirim ke RawBT Android.");
  }

  return (
    <div className="overflow-hidden rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-sm">
      {/* Header Laporan Nyaman untuk Kasir / Tablet */}
      <div className="flex flex-col gap-3 border-b border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/40 p-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="text-base sm:text-lg font-extrabold text-slate-900 dark:text-slate-100">
            Penjualan Berdasarkan Menu
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            {outletName} • {effectivePeriodLabel} • Kalkulasi proporsional dari{" "}
            <strong>Total Bill</strong> ({summary.paidBillsCount} bill lunas)
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-1.5 print:hidden">
          <Button
            type="button"
            size="sm"
            variant="outline"
            onClick={handleExportCsv}
            className="min-h-10 text-xs"
          >
            <Download className="mr-1.5 h-3.5 w-3.5" />
            CSV
          </Button>
          <Button
            type="button"
            size="sm"
            variant="outline"
            disabled={isPrintingBt}
            onClick={() => void handlePrintBluetooth()}
            className="min-h-10 text-xs"
          >
            <Bluetooth className="mr-1.5 h-3.5 w-3.5 text-[#1E88E5]" />
            {isPrintingBt ? "Mencetak..." : "Cetak BT"}
          </Button>
          <Button
            type="button"
            size="sm"
            variant="outline"
            onClick={handlePrintRawBt}
            className="min-h-10 text-xs"
          >
            <Smartphone className="mr-1.5 h-3.5 w-3.5" />
            RawBT
          </Button>
          <Button
            type="button"
            size="sm"
            onClick={() => window.print()}
            className="min-h-10 bg-[#1E88E5] text-white hover:bg-[#1976D2] text-xs font-bold"
          >
            <Printer className="mr-1.5 h-3.5 w-3.5" />
            Cetak
          </Button>
        </div>
      </div>

      {/* Bar Filter Pencarian, Urutan, & Kategori Menu */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 dark:border-slate-800 px-4 py-3 print:hidden">
        <div className="relative min-w-[200px] flex-1">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <Input
            type="search"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Cari nama menu..."
            className="min-h-10 pl-9 text-sm"
          />
        </div>
        <div className="flex flex-wrap items-center gap-1.5">
          {(
            [
              { key: "amount", label: "Total Rp" },
              { key: "qty", label: "Terlaris (Qty)" },
              { key: "name", label: "Nama A-Z" },
            ] as const
          ).map((opt) => (
            <Button
              key={opt.key}
              type="button"
              size="sm"
              variant={sortBy === opt.key ? "default" : "outline"}
              onClick={() => setSortBy(opt.key)}
              className="min-h-10 text-xs"
            >
              {opt.label}
            </Button>
          ))}

          <select
            aria-label="Filter Kategori Menu"
            value={activeCategory}
            onChange={(e) => setSelectedCategory(e.target.value)}
            className="h-10 min-h-10 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 text-xs font-semibold text-slate-800 dark:text-slate-100 shadow-2xs focus:border-[#1E88E5] focus:outline-none cursor-pointer"
          >
            <option value="all">
              Semua Kategori ({summary.items.length})
            </option>
            {orderedCategories.map((catName) => (
              <option key={catName} value={catName}>
                {catName} ({categoryItemCounts.get(catName) ?? 0})
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* Tabel Daftar Penjualan Per Menu (Gaya bersih & mudah dibaca di tablet kecil) */}
      {displayedItems.length === 0 ? (
        <div className="py-12 text-center text-sm text-slate-500 dark:text-slate-400">
          {activeCategory !== "all"
            ? `Belum ada penjualan menu lunas pada kategori "${activeCategory}".`
            : "Belum ada penjualan menu lunas pada periode yang dipilih."}
        </div>
      ) : (
        <div className="divide-y divide-slate-100 dark:divide-slate-800">
          <div className="grid grid-cols-12 gap-2 bg-slate-50 dark:bg-slate-800/70 px-4 py-2 text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
            <div className="col-span-5 sm:col-span-6">Menu</div>
            <div className="col-span-3 sm:col-span-2 text-right">Harga</div>
            <div className="col-span-1 text-right">Qty</div>
            <div className="col-span-3 text-right">Total</div>
          </div>

          {displayedItems.map((item) => (
            <div
              key={item.productName}
              className="grid grid-cols-12 items-center gap-2 px-4 py-2.5 text-xs sm:text-sm hover:bg-slate-50/80 dark:hover:bg-slate-800/50"
            >
              <div className="col-span-5 sm:col-span-6 flex items-center gap-2 min-w-0">
                <span className="h-2 w-2 shrink-0 rounded-full bg-[#1E88E5]" />
                <div className="min-w-0">
                  <div className="font-semibold text-slate-900 dark:text-slate-100 leading-snug break-words">
                    {item.productName}
                  </div>
                  {item.categoryName && (
                    <div className="text-[11px] text-slate-400 dark:text-slate-500 leading-tight">
                      {item.categoryName}
                    </div>
                  )}
                </div>
              </div>
              <div className="col-span-3 sm:col-span-2 text-right font-medium text-slate-600 dark:text-slate-300 tabular-nums">
                {formatNumberId(item.avgUnitPrice)}
              </div>
              <div className="col-span-1 text-right font-bold text-slate-800 dark:text-slate-200 tabular-nums">
                {item.totalQty}
              </div>
              <div className="col-span-3 text-right font-extrabold text-slate-900 dark:text-slate-100 tabular-nums">
                {formatNumberId(item.totalBillAmount)}
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Footer Bar Biru Total Pembayaran (mengikuti filter kategori aktif bila dipilih) */}
      <div className="bg-[#1E88E5] dark:bg-[#1B5E86] px-4 py-3.5 text-white">
        <div className="flex items-center justify-between gap-2">
          <div>
            <p className="text-sm sm:text-base font-extrabold">
              {activeCategory !== "all"
                ? `Total Kategori: ${activeCategory}`
                : hasActiveFilter
                  ? "Total Menu Terfilter"
                  : "Total Pembayaran"}
            </p>
            <p className="text-[11px] text-sky-100">
              {hasActiveFilter ? (
                <>
                  {displayedTotals.totalQty} porsi terjual ({displayedItems.length}{" "}
                  menu) • Dari total keseluruhan periode:{" "}
                  <strong className="font-bold text-white">
                    {formatRupiah(summary.totalPayment)}
                  </strong>{" "}
                  ({summary.totalQty} porsi)
                </>
              ) : (
                <>
                  {summary.totalQty} porsi terjual dari {summary.paidBillsCount}{" "}
                  bill lunas
                  {summary.entertainQty > 0
                    ? ` (+ ${summary.entertainQty} porsi Entertain Non-Kas)`
                    : ""}
                </>
              )}
            </p>
          </div>
          <div className="text-lg sm:text-2xl font-black tabular-nums">
            {formatRupiah(displayedTotals.totalPayment)}
          </div>
        </div>
      </div>

      {activeDailySummary && activeDailySummary.days.length > 0 && (
        <div className="border-t border-slate-200 dark:border-slate-800 p-4 bg-slate-50/50 dark:bg-slate-950/30">
          <DailySubtotalCard
            title="Subtotal Penjualan Menu Per Hari & Grand Total"
            subtitle={`Akumulasi harian dari Total Bill periode ${effectivePeriodLabel}`}
            columns={[
              { key: "bills", label: "Bill Lunas", align: "right" },
              { key: "qty", label: "Porsi", align: "right" },
              { key: "subtotal", label: "Sub Total Hari", align: "right" },
            ]}
            rows={activeDailySummary.days.map((day) => ({
              dateYmd: day.dateYmd,
              cells: {
                bills: { text: `${day.paidBillsCount} bill`, tone: "muted" },
                qty: { text: `${day.totalQty} porsi`, tone: "default" },
                subtotal: {
                  text: formatRupiah(day.totalPayment),
                  tone: "accent",
                },
              },
            }))}
            grandTotalLabel={`GRAND TOTAL (${activeDailySummary.days.length} HARI)`}
            grandTotalCells={{
              bills: {
                text: `${activeDailySummary.grandTotalBillsCount} bill`,
                tone: "muted",
              },
              qty: {
                text: `${activeDailySummary.grandTotalQty} porsi`,
                tone: "default",
              },
              subtotal: {
                text: formatRupiah(activeDailySummary.grandTotalPayment),
                tone: "positive",
              },
            }}
          />
        </div>
      )}
    </div>
  );
}
