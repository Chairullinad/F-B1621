"use client";

import * as React from "react";
import Link from "next/link";
import {
  AlertTriangle,
  FilePlus2,
  Search,
  SlidersHorizontal,
  Store,
} from "lucide-react";
import { TablePagination } from "@/components/shared/table-pagination";
import { Input } from "@/components/ui/input";
import { evaluateMaxMinStockStatus, formatStockQty } from "@/lib/central-warehouse";
import { formatRupiah } from "@/lib/money";
import type { CentralCatalogData } from "@/server/central-warehouse";
import { CentralSchemaAlert } from "./central-schema-alert";

export function CentralRestokAlertManager({
  initialData,
}: {
  initialData: CentralCatalogData;
}) {
  const [search, setSearch] = React.useState("");
  const [categoryFilter, setCategoryFilter] = React.useState("all");
  const [outletFilter, setOutletFilter] = React.useState("all");
  const [stockFilter, setStockFilter] = React.useState<
    "low" | "all" | "healthy" | "overstock"
  >("low");
  const [pageSize, setPageSize] = React.useState<number>(5);
  const [currentPage, setCurrentPage] = React.useState<number>(1);

  const outletByCentralId = React.useMemo(() => {
    const map = new Map<string, { outlet_id: string; outlet_name: string }>();
    for (const m of initialData.mappings) {
      if (!map.has(m.central_ingredient_id)) {
        map.set(m.central_ingredient_id, {
          outlet_id: m.outlet_id,
          outlet_name: m.outlet_name,
        });
      }
    }
    return map;
  }, [initialData.mappings]);

  const countsByStatus = React.useMemo(() => {
    let low = 0;
    let healthy = 0;
    let overstock = 0;
    for (const item of initialData.ingredients) {
      const status = evaluateMaxMinStockStatus({
        currentStock: item.current_stock,
        minStock: item.min_stock,
        maxStock: Number(item.max_stock ?? 0),
      });
      if (status === "low") low += 1;
      else if (status === "overstock") overstock += 1;
      else healthy += 1;
    }
    return { low, healthy, overstock, all: initialData.ingredients.length };
  }, [initialData.ingredients]);

  const filteredItems = React.useMemo(() => {
    const q = search.trim().toLowerCase();
    return initialData.ingredients.filter((item) => {
      const status = evaluateMaxMinStockStatus({
        currentStock: item.current_stock,
        minStock: item.min_stock,
        maxStock: Number(item.max_stock ?? 0),
      });
      if (stockFilter !== "all" && status !== stockFilter) return false;
      if (categoryFilter !== "all" && item.category_id !== categoryFilter) {
        return false;
      }
      const mapped = outletByCentralId.get(item.id);
      if (outletFilter === "unmapped" && mapped) return false;
      if (
        outletFilter !== "all" &&
        outletFilter !== "unmapped" &&
        mapped?.outlet_id !== outletFilter
      ) {
        return false;
      }
      if (!q) return true;
      return (
        item.name.toLowerCase().includes(q) ||
        (item.sku ?? "").toLowerCase().includes(q) ||
        item.category.toLowerCase().includes(q)
      );
    });
  }, [
    initialData.ingredients,
    stockFilter,
    categoryFilter,
    outletFilter,
    outletByCentralId,
    search,
  ]);

  const paginatedItems = filteredItems.slice(
    (currentPage - 1) * pageSize,
    currentPage * pageSize
  );

  React.useEffect(() => {
    setCurrentPage(1);
  }, [search, categoryFilter, outletFilter, stockFilter]);

  if (!initialData.schemaReady) {
    return <CentralSchemaAlert message={initialData.schemaMessage} />;
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h1 className="text-xl sm:text-2xl font-extrabold text-slate-900 dark:text-slate-100 flex items-center gap-2">
            <AlertTriangle className="h-6 w-6 text-rose-600" />
            Restok Alert Gudang Umum
          </h1>
          <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400">
            Pantau data barang Gudang Umum terhadap batas minimal stok untuk menentukan pembelian restok (PO).
          </p>
        </div>

        <div className="flex flex-wrap gap-2">
          <Link
            href="/dashboard/gudang-umum/min-stok"
            className="inline-flex min-h-[44px] items-center gap-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3.5 text-sm font-bold text-slate-700 dark:text-slate-200 hover:bg-slate-50"
          >
            <SlidersHorizontal className="h-4 w-4 text-sky-600" />
            Atur Master Minimal Stok
          </Link>
          <Link
            href="/dashboard/gudang-umum/po"
            className="inline-flex min-h-[44px] items-center gap-2 rounded-lg bg-[#0284C7] hover:bg-[#0369a1] px-4 text-sm font-bold text-white"
          >
            <FilePlus2 className="h-4 w-4" />
            Buat PO Pembelian
          </Link>
        </div>
      </div>

      {/* Ringkasan Kondisi Stok */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        <div className="rounded-2xl border border-rose-200 dark:border-rose-900/60 bg-rose-50/70 dark:bg-rose-950/30 p-4">
          <div className="text-xs font-semibold text-rose-700 dark:text-rose-300">
            Perlu Restok (≤ Min.)
          </div>
          <div className="mt-1 text-2xl font-extrabold text-rose-700 dark:text-rose-400">
            {countsByStatus.low}
          </div>
        </div>
        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
          <div className="text-xs font-semibold text-slate-500">Stok Aman</div>
          <div className="mt-1 text-2xl font-extrabold text-emerald-700 dark:text-emerald-400">
            {countsByStatus.healthy}
          </div>
        </div>
        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
          <div className="text-xs font-semibold text-slate-500">Overstock (&gt; Max.)</div>
          <div className="mt-1 text-2xl font-extrabold text-amber-600 dark:text-amber-400">
            {countsByStatus.overstock}
          </div>
        </div>
        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
          <div className="text-xs font-semibold text-slate-500">Total Barang Pusat</div>
          <div className="mt-1 text-2xl font-extrabold text-slate-900 dark:text-slate-100">
            {countsByStatus.all}
          </div>
        </div>
      </div>

      <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 shadow-xs space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="inline-flex flex-wrap rounded-xl bg-slate-100 dark:bg-slate-800 p-1 gap-1">
            {(
              [
                { key: "low", label: `Perlu Restok (${countsByStatus.low})` },
                { key: "all", label: `Semua (${countsByStatus.all})` },
                { key: "healthy", label: `Aman (${countsByStatus.healthy})` },
                { key: "overstock", label: `Overstock (${countsByStatus.overstock})` },
              ] as const
            ).map((opt) => (
              <button
                key={opt.key}
                type="button"
                onClick={() => setStockFilter(opt.key)}
                className={`min-h-[38px] px-3 rounded-lg text-xs font-bold transition ${
                  stockFilter === opt.key
                    ? "bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs"
                    : "text-slate-500 hover:text-slate-800"
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>

          <div className="flex flex-wrap gap-2 w-full lg:w-auto">
            <div className="relative flex-1 sm:w-56">
              <Search className="h-4 w-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <Input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Cari barang / SKU..."
                className="pl-9 min-h-[42px] text-sm"
              />
            </div>
            <select
              value={categoryFilter}
              onChange={(e) => setCategoryFilter(e.target.value)}
              className="min-h-[42px] rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 text-xs font-semibold"
            >
              <option value="all">Semua Kategori</option>
              {initialData.categories.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
            <select
              value={outletFilter}
              onChange={(e) => setOutletFilter(e.target.value)}
              className="min-h-[42px] rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 text-xs font-semibold"
            >
              <option value="all">Semua Outlet</option>
              <option value="unmapped">Belum Dipetakan</option>
              {initialData.outlets.map((o) => (
                <option key={o.id} value={o.id}>
                  Outlet: {o.name}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-left text-xs sm:text-sm">
            <thead>
              <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/70 text-xs font-bold text-slate-500">
                <th className="px-3 py-3">Barang &amp; Kategori</th>
                <th className="px-3 py-3">Outlet (1:1)</th>
                <th className="px-3 py-3 text-right">Stok Pusat</th>
                <th className="px-3 py-3 text-right">Min. Stok</th>
                <th className="px-3 py-3 text-right">Saran Beli</th>
                <th className="px-3 py-3 text-right">HPP Modal</th>
                <th className="px-3 py-3">Status Stok</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {paginatedItems.length === 0 ? (
                <tr>
                  <td colSpan={7} className="py-10 text-center text-slate-400">
                    Tidak ada barang Gudang Umum pada kondisi stok ini.
                  </td>
                </tr>
              ) : (
                paginatedItems.map((item) => {
                  const mapped = outletByCentralId.get(item.id);
                  const maxStock = Number(item.max_stock ?? 0);
                  const status = evaluateMaxMinStockStatus({
                    currentStock: item.current_stock,
                    minStock: item.min_stock,
                    maxStock,
                  });
                  const targetRef =
                    maxStock > item.min_stock ? maxStock : item.min_stock;
                  const suggestedOrder =
                    status === "low"
                      ? Math.max(0, Number((targetRef - item.current_stock).toFixed(3)))
                      : 0;
                  return (
                    <tr
                      key={item.id}
                      className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40"
                    >
                      <td className="px-3 py-3">
                        <div className="font-bold text-slate-900 dark:text-slate-100">
                          {item.name}
                        </div>
                        <div className="text-[11px] text-slate-400">
                          {item.category}
                          {item.sku ? ` • SKU: ${item.sku}` : ""}
                        </div>
                      </td>
                      <td className="px-3 py-3 text-xs">
                        {mapped ? (
                          <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 dark:bg-emerald-950/40 px-2.5 py-0.5 font-semibold text-emerald-700 dark:text-emerald-300">
                            <Store className="h-3 w-3" />
                            {mapped.outlet_name}
                          </span>
                        ) : (
                          <span className="text-slate-400 italic">
                            Belum dipetakan
                          </span>
                        )}
                      </td>
                      <td
                        className={`px-3 py-3 text-right font-extrabold tabular-nums ${
                          status === "low"
                            ? "text-rose-600"
                            : status === "overstock"
                              ? "text-amber-600"
                              : "text-slate-900 dark:text-slate-100"
                        }`}
                      >
                        {formatStockQty(item.current_stock)} {item.unit}
                      </td>
                      <td className="px-3 py-3 text-right text-slate-500 tabular-nums">
                        {formatStockQty(item.min_stock)} {item.unit}
                      </td>
                      <td className="px-3 py-3 text-right font-bold text-[#0284C7] tabular-nums">
                        {suggestedOrder > 0
                          ? `+${formatStockQty(suggestedOrder)} ${item.unit}`
                          : "-"}
                      </td>
                      <td className="px-3 py-3 text-right font-semibold tabular-nums">
                        {formatRupiah(item.unit_cost)}
                      </td>
                      <td className="px-3 py-3">
                        <span
                          className={`inline-block rounded-full px-2.5 py-0.5 text-[11px] font-bold ${
                            status === "low"
                              ? "bg-rose-100 text-rose-700"
                              : status === "overstock"
                                ? "bg-amber-100 text-amber-800"
                                : "bg-emerald-100 text-emerald-700"
                          }`}
                        >
                          {status === "low"
                            ? "Perlu Restok"
                            : status === "overstock"
                              ? "Overstock"
                              : "Aman"}
                        </span>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>

        <TablePagination
          totalItems={filteredItems.length}
          pageSize={pageSize}
          onPageSizeChange={setPageSize}
          currentPage={currentPage}
          onPageChange={setCurrentPage}
          itemLabel="barang restok alert"
        />
      </div>
    </div>
  );
}
