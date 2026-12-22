"use client";

import * as React from "react";
import { usePathname, useRouter } from "next/navigation";
import { Download, FileSpreadsheet, History, Search, User } from "lucide-react";
import { TablePagination } from "@/components/shared/table-pagination";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  CENTRAL_MOVEMENT_LABELS,
  formatStockQty,
  OUTLET_MOVEMENT_LABELS,
} from "@/lib/central-warehouse";
import { formatDateTimeWIB, toWibDateString } from "@/lib/datetime";
import { formatRupiah } from "@/lib/money";

export interface StockCardRowItem {
  id: string;
  ingredient_name: string;
  sku?: string | null;
  unit: string;
  category: string;
  movement_type: string;
  qty_delta: number;
  stock_before: number;
  stock_after: number;
  total_cost: number;
  reference_no?: string | null;
  reference_id?: string | null;
  notes?: string | null;
  created_by_name?: string | null;
  created_at: string;
}

export function StockCardViewer({
  title,
  subtitle,
  scope,
  ingredients,
  movements,
  initialStartDate = "",
  initialEndDate = "",
}: {
  title: string;
  subtitle: string;
  scope: "central" | "outlet";
  ingredients: Array<{
    id: string;
    name: string;
    unit: string;
    current_stock: number;
  }>;
  movements: StockCardRowItem[];
  initialStartDate?: string;
  initialEndDate?: string;
}) {
  const router = useRouter();
  const pathname = usePathname();
  const todayWib = React.useMemo(() => toWibDateString(), []);
  const [search, setSearch] = React.useState("");
  const [selectedIng, setSelectedIng] = React.useState("all");
  const [selectedType, setSelectedType] = React.useState("all");
  const [startDate, setStartDate] = React.useState(initialStartDate);
  const [endDate, setEndDate] = React.useState(initialEndDate);
  const [pageSize, setPageSize] = React.useState<number>(5);
  const [currentPage, setCurrentPage] = React.useState<number>(1);

  React.useEffect(() => {
    setStartDate(initialStartDate);
    setEndDate(initialEndDate);
  }, [initialStartDate, initialEndDate]);

  React.useEffect(() => {
    setCurrentPage(1);
  }, [search, selectedIng, selectedType, startDate, endDate]);

  function applyServerDateFilter(start: string, end: string, showAll = false) {
    setCurrentPage(1);
    const params = new URLSearchParams();
    if (showAll) {
      params.set("all", "1");
    } else {
      if (start) params.set("startDate", start);
      if (end) params.set("endDate", end);
    }
    router.push(`${pathname}?${params.toString()}`);
  }

  const labelMap: Record<string, string> =
    scope === "central" ? CENTRAL_MOVEMENT_LABELS : OUTLET_MOVEMENT_LABELS;

  const filtered = React.useMemo(() => {
    const q = search.trim().toLowerCase();
    return movements.filter((m) => {
      if (selectedIng !== "all" && m.ingredient_name !== selectedIng) {
        return false;
      }
      if (selectedType !== "all" && m.movement_type !== selectedType) {
        return false;
      }
      if (startDate || endDate) {
        const wibDate = new Intl.DateTimeFormat("en-CA", {
          timeZone: "Asia/Jakarta",
          year: "numeric",
          month: "2-digit",
          day: "2-digit",
        }).format(new Date(m.created_at));
        if (startDate && wibDate < startDate) return false;
        if (endDate && wibDate > endDate) return false;
      }
      if (!q) return true;
      return (
        m.ingredient_name.toLowerCase().includes(q) ||
        (m.created_by_name ?? "").toLowerCase().includes(q) ||
        (m.reference_no ?? "").toLowerCase().includes(q) ||
        (m.notes ?? "").toLowerCase().includes(q)
      );
    });
  }, [movements, search, selectedIng, selectedType, startDate, endDate]);

  const paginated = React.useMemo(() => {
    const start = (Math.max(1, currentPage) - 1) * pageSize;
    return filtered.slice(start, start + pageSize);
  }, [filtered, currentPage, pageSize]);

  function exportCsv() {
    const header = [
      "Waktu WIB",
      "Barang",
      "Jenis Transaksi",
      "Referensi",
      "Stok Awal",
      "Perubahan",
      "Stok Akhir",
      "Satuan",
      "Nilai (Rp)",
      "User",
      "Catatan",
    ];
    const rows = filtered.map((m) => [
      formatDateTimeWIB(m.created_at),
      m.ingredient_name,
      labelMap[m.movement_type] ?? m.movement_type,
      m.reference_no ?? m.reference_id ?? "-",
      m.stock_before,
      m.qty_delta,
      m.stock_after,
      m.unit,
      m.total_cost,
      m.created_by_name ?? "Sistem",
      (m.notes ?? "").replace(/"/g, '""'),
    ]);
    const csv = [header, ...rows]
      .map((r) => r.map((c) => `"${String(c)}"`).join(","))
      .join("\n");
    const blob = new Blob([`\uFEFF${csv}`], {
      type: "text/csv;charset=utf-8;",
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `kartu-stok-${scope}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h1 className="text-xl sm:text-2xl font-extrabold text-slate-900 dark:text-slate-100 flex items-center gap-2">
            <History className="h-6 w-6 text-[#0284C7]" />
            {title}
          </h1>
          <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400">
            {subtitle}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <a
            href={`/api/export/inventory?scope=${scope}&dataset=kartu_stok${
              selectedType !== "all" ? `&movementType=${encodeURIComponent(selectedType)}` : ""
            }${startDate ? `&startDate=${encodeURIComponent(startDate)}` : ""}${
              endDate ? `&endDate=${encodeURIComponent(endDate)}` : ""
            }`}
            className="inline-flex min-h-[44px] items-center gap-2 rounded-lg border border-emerald-300 bg-emerald-50 px-3.5 text-sm font-bold text-emerald-800 hover:bg-emerald-100"
          >
            <FileSpreadsheet className="h-4 w-4" />
            Export Excel (.xlsx)
          </a>
          <Button
            type="button"
            variant="outline"
            onClick={exportCsv}
            className="min-h-[44px] gap-2 font-bold"
          >
            <Download className="h-4 w-4" />
            Export CSV
          </Button>
        </div>
      </div>

      {/* Filter */}
      <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 shadow-xs space-y-3">
        <div className="grid grid-cols-1 md:grid-cols-3 gap-2.5">
          <div className="relative">
            <Search className="h-4 w-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <Input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Cari barang, user, no. dokumen..."
              className="pl-9 min-h-[44px] w-full"
            />
          </div>
          <select
            value={selectedIng}
            onChange={(e) => setSelectedIng(e.target.value)}
            className="min-h-[44px] w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 text-sm"
          >
            <option value="all">Semua Barang</option>
            {ingredients.map((i) => (
              <option key={i.id} value={i.name}>
                {i.name} ({formatStockQty(i.current_stock)} {i.unit})
              </option>
            ))}
          </select>
          <select
            value={selectedType}
            onChange={(e) => setSelectedType(e.target.value)}
            className="min-h-[44px] w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 text-sm"
          >
            <option value="all">Semua Jenis Transaksi</option>
            {Object.entries(labelMap).map(([key, label]) => (
              <option key={key} value={key}>
                {label}
              </option>
            ))}
          </select>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="flex flex-wrap items-center gap-2 flex-1 min-w-[240px]">
            <Input
              type="date"
              value={startDate}
              onChange={(e) => setStartDate(e.target.value)}
              className="min-h-[44px] w-full sm:w-40 text-xs"
            />
            <span className="hidden sm:inline text-xs text-slate-400">s/d</span>
            <Input
              type="date"
              value={endDate}
              onChange={(e) => setEndDate(e.target.value)}
              className="min-h-[44px] w-full sm:w-40 text-xs"
            />
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Button
              type="button"
              variant="outline"
              onClick={() => applyServerDateFilter(startDate, endDate)}
              className="min-h-[44px] text-xs font-bold"
            >
              Filter
            </Button>
            <Button
              type="button"
              variant="outline"
              onClick={() => applyServerDateFilter(todayWib, todayWib)}
              className="min-h-[44px] text-xs font-bold"
            >
              Hari Ini
            </Button>
            <Button
              type="button"
              variant="ghost"
              onClick={() => applyServerDateFilter("", "", true)}
              className="min-h-[44px] text-xs font-bold text-slate-600"
            >
              Semua
            </Button>
          </div>
        </div>

        {/* Tampilan Kartu Mobile / Tablet Kecil */}
        <div className="space-y-2.5 md:hidden">
          {paginated.length === 0 ? (
            <div className="py-8 text-center text-xs text-slate-400">
              Belum ada riwayat Kartu Stok untuk filter ini.
            </div>
          ) : (
            paginated.map((m) => {
              const isIn = m.qty_delta > 0;
              return (
                <div
                  key={m.id}
                  className="rounded-xl border border-slate-200 dark:border-slate-800 p-3.5 space-y-2 bg-slate-50/40 dark:bg-slate-800/30"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <div className="font-bold text-sm text-slate-900 dark:text-slate-100">
                        {m.ingredient_name}
                      </div>
                      <div className="text-[11px] text-slate-500">
                        {formatDateTimeWIB(m.created_at)} • {m.category}
                      </div>
                    </div>
                    <span
                      className={`text-sm font-extrabold tabular-nums ${
                        isIn
                          ? "text-emerald-600 dark:text-emerald-400"
                          : "text-rose-600 dark:text-rose-400"
                      }`}
                    >
                      {isIn ? "+" : ""}
                      {formatStockQty(m.qty_delta)} {m.unit}
                    </span>
                  </div>
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                    <span className="inline-block rounded-full bg-slate-100 dark:bg-slate-800 px-2.5 py-0.5 text-[11px] font-bold">
                      {labelMap[m.movement_type] ?? m.movement_type}
                    </span>
                    <span className="text-slate-600 dark:text-slate-300 font-semibold">
                      Awal {formatStockQty(m.stock_before)} → Akhir{" "}
                      <strong>{formatStockQty(m.stock_after)}</strong> {m.unit}
                    </span>
                  </div>
                  <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-500 pt-1 border-t border-slate-100 dark:border-slate-800">
                    <span>
                      Pelaku: <strong>{m.created_by_name ?? "Sistem"}</strong>
                    </span>
                    <span className="font-bold text-slate-700 dark:text-slate-200">
                      {formatRupiah(m.total_cost)}
                    </span>
                  </div>
                  {m.notes && (
                    <div className="text-[11px] text-slate-500">{m.notes}</div>
                  )}
                </div>
              );
            })
          )}
        </div>

        {/* Tabel Kartu Stok (Tablet Lebar & Desktop) */}
        <div className="hidden md:block overflow-x-auto">
          <table className="w-full border-collapse text-left text-xs sm:text-sm">
            <thead>
              <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/70 text-xs font-bold text-slate-500">
                <th className="px-3 py-3">Datetime (WIB)</th>
                <th className="px-3 py-3">Barang</th>
                <th className="px-3 py-3">Jenis & Referensi</th>
                <th className="px-3 py-3 text-right">Stok Awal</th>
                <th className="px-3 py-3 text-right">Masuk / Keluar</th>
                <th className="px-3 py-3 text-right">Stok Akhir</th>
                <th className="px-3 py-3 text-right">Nilai</th>
                <th className="px-3 py-3">User Pelaku</th>
                <th className="px-3 py-3">Catatan</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {paginated.length === 0 ? (
                <tr>
                  <td colSpan={9} className="py-10 text-center text-slate-400">
                    Belum ada riwayat Kartu Stok untuk filter ini.
                  </td>
                </tr>
              ) : (
                paginated.map((m) => {
                  const isIn = m.qty_delta > 0;
                  return (
                    <tr
                      key={m.id}
                      className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40"
                    >
                      <td className="px-3 py-2.5 whitespace-nowrap text-xs font-medium text-slate-600 dark:text-slate-300">
                        {formatDateTimeWIB(m.created_at)}
                      </td>
                      <td className="px-3 py-2.5">
                        <div className="font-bold text-slate-900 dark:text-slate-100">
                          {m.ingredient_name}
                        </div>
                        <div className="text-[11px] text-slate-400">
                          {m.category}
                        </div>
                      </td>
                      <td className="px-3 py-2.5">
                        <span className="inline-block rounded-full bg-slate-100 dark:bg-slate-800 px-2.5 py-0.5 text-[11px] font-bold text-slate-700 dark:text-slate-200">
                          {labelMap[m.movement_type] ?? m.movement_type}
                        </span>
                        {(m.reference_no || m.reference_id) && (
                          <div className="mt-0.5 font-mono text-[11px] text-slate-400">
                            {m.reference_no ?? m.reference_id}
                          </div>
                        )}
                      </td>
                      <td className="px-3 py-2.5 text-right text-slate-500">
                        {formatStockQty(m.stock_before)} {m.unit}
                      </td>
                      <td
                        className={`px-3 py-2.5 text-right font-extrabold ${
                          isIn
                            ? "text-emerald-600 dark:text-emerald-400"
                            : "text-rose-600 dark:text-rose-400"
                        }`}
                      >
                        {isIn ? "+" : ""}
                        {formatStockQty(m.qty_delta)} {m.unit}
                      </td>
                      <td className="px-3 py-2.5 text-right font-extrabold text-slate-900 dark:text-slate-100">
                        {formatStockQty(m.stock_after)} {m.unit}
                      </td>
                      <td className="px-3 py-2.5 text-right text-xs font-semibold">
                        {formatRupiah(m.total_cost)}
                      </td>
                      <td className="px-3 py-2.5">
                        <span className="inline-flex items-center gap-1 text-xs font-semibold text-slate-700 dark:text-slate-300">
                          <User className="h-3.5 w-3.5 text-slate-400" />
                          {m.created_by_name ?? "Sistem"}
                        </span>
                      </td>
                      <td className="px-3 py-2.5 text-xs text-slate-500 max-w-[240px]">
                        {m.notes ?? "-"}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
        <TablePagination
          totalItems={filtered.length}
          pageSize={pageSize}
          onPageSizeChange={setPageSize}
          currentPage={currentPage}
          onPageChange={setCurrentPage}
          itemLabel="riwayat kartu stok"
        />
      </div>
    </div>
  );
}
