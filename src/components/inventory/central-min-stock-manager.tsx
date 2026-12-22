"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { AlertTriangle, Check, Save, Search, SlidersHorizontal } from "lucide-react";
import { toast } from "sonner";
import { TablePagination } from "@/components/shared/table-pagination";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { evaluateMaxMinStockStatus, formatStockQty } from "@/lib/central-warehouse";
import {
  saveCentralMinStocksAction,
  type CentralCatalogData,
} from "@/server/central-warehouse";
import { CentralSchemaAlert } from "./central-schema-alert";

export function CentralMinStockManager({
  initialData,
}: {
  initialData: CentralCatalogData;
}) {
  const router = useRouter();
  const [isPending, startTransition] = React.useTransition();
  const [searchQuery, setSearchQuery] = React.useState("");
  const [categoryFilter, setCategoryFilter] = React.useState("all");
  const [outletFilter, setOutletFilter] = React.useState("all");
  const [statusFilter, setStatusFilter] = React.useState<"all" | "low">("all");
  const [pageSize, setPageSize] = React.useState<number>(5);
  const [currentPage, setCurrentPage] = React.useState<number>(1);
  const [drafts, setDrafts] = React.useState<
    Record<string, { min: string; max: string }>
  >(() => {
    const map: Record<string, { min: string; max: string }> = {};
    for (const item of initialData.ingredients) {
      map[item.id] = {
        min: String(item.min_stock ?? 0),
        max: String(item.max_stock ?? 0),
      };
    }
    return map;
  });

  React.useEffect(() => {
    const map: Record<string, { min: string; max: string }> = {};
    for (const item of initialData.ingredients) {
      map[item.id] = {
        min: String(item.min_stock ?? 0),
        max: String(item.max_stock ?? 0),
      };
    }
    setDrafts(map);
  }, [initialData.ingredients]);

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

  const dirtyUpdates = React.useMemo(() => {
    const changes: Array<{
      centralIngredientId: string;
      minStock: number;
      maxStock: number;
    }> = [];
    for (const item of initialData.ingredients) {
      const d = drafts[item.id];
      if (!d) continue;
      const nextMin = Number(d.min);
      const nextMax = Number(d.max);
      if (
        Number.isNaN(nextMin) ||
        nextMin < 0 ||
        Number.isNaN(nextMax) ||
        nextMax < 0
      ) {
        continue;
      }
      if (
        Math.abs(nextMin - Number(item.min_stock ?? 0)) > 0.0005 ||
        Math.abs(nextMax - Number(item.max_stock ?? 0)) > 0.0005
      ) {
        changes.push({
          centralIngredientId: item.id,
          minStock: nextMin,
          maxStock: nextMax,
        });
      }
    }
    return changes;
  }, [initialData.ingredients, drafts]);

  const filteredItems = React.useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return initialData.ingredients
      .filter((item) => {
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
        if (statusFilter === "low") {
          return (
            evaluateMaxMinStockStatus({
              currentStock: item.current_stock,
              minStock: item.min_stock,
              maxStock: Number(item.max_stock ?? 0),
            }) === "low"
          );
        }
        return true;
      })
      .filter((item) =>
        !q
          ? true
          : item.name.toLowerCase().includes(q) ||
            (item.sku ?? "").toLowerCase().includes(q) ||
            item.category.toLowerCase().includes(q)
      );
  }, [
    initialData.ingredients,
    categoryFilter,
    outletFilter,
    outletByCentralId,
    statusFilter,
    searchQuery,
  ]);

  const paginatedItems = filteredItems.slice(
    (currentPage - 1) * pageSize,
    currentPage * pageSize
  );

  const lowCount = initialData.ingredients.filter(
    (item) =>
      evaluateMaxMinStockStatus({
        currentStock: item.current_stock,
        minStock: item.min_stock,
        maxStock: Number(item.max_stock ?? 0),
      }) === "low"
  ).length;

  function handleSaveSingle(centralIngredientId: string) {
    const d = drafts[centralIngredientId];
    const minStock = Number(d?.min ?? 0);
    const maxStock = Number(d?.max ?? 0);
    if (
      Number.isNaN(minStock) ||
      minStock < 0 ||
      Number.isNaN(maxStock) ||
      maxStock < 0
    ) {
      toast.error("Minimal & maksimal stok tidak boleh negatif.");
      return;
    }
    startTransition(async () => {
      const res = await saveCentralMinStocksAction({
        updates: [{ centralIngredientId, minStock, maxStock }],
      });
      if (!res.ok) {
        toast.error(res.message);
        return;
      }
      toast.success(res.message);
      router.refresh();
    });
  }

  function handleSaveAll() {
    if (dirtyUpdates.length === 0) return;
    startTransition(async () => {
      const res = await saveCentralMinStocksAction({ updates: dirtyUpdates });
      if (!res.ok) {
        toast.error(res.message);
        return;
      }
      toast.success(res.message);
      router.refresh();
    });
  }

  if (!initialData.schemaReady) {
    return <CentralSchemaAlert message={initialData.schemaMessage} />;
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h1 className="text-xl sm:text-2xl font-extrabold text-slate-900 dark:text-slate-100 flex items-center gap-2">
            <SlidersHorizontal className="h-6 w-6 text-[#0284C7]" />
            Master Minimal Stok Gudang Umum
          </h1>
          <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400">
            Atur batas minimum dan maksimum stok tiap barang Gudang Umum sebagai acuan Restok Alert.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {dirtyUpdates.length > 0 && (
            <Button
              type="button"
              disabled={isPending}
              onClick={handleSaveAll}
              className="min-h-[44px] gap-1.5 bg-[#0284C7] hover:bg-[#0369a1] text-white font-bold px-4"
            >
              <Save className="h-4 w-4" />
              Simpan Perubahan ({dirtyUpdates.length})
            </Button>
          )}
          <Link
            href="/dashboard/gudang-umum/restok-alert"
            className="inline-flex min-h-[44px] items-center gap-1.5 rounded-lg border border-rose-300 bg-rose-50 px-3.5 text-sm font-bold text-rose-700 hover:bg-rose-100"
          >
            <AlertTriangle className="h-4 w-4" />
            Restok Alert ({lowCount})
          </Link>
        </div>
      </div>

      <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 shadow-xs space-y-3">
        <div className="grid grid-cols-1 md:grid-cols-4 gap-2.5">
          <div className="relative">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <Input
              value={searchQuery}
              onChange={(e) => {
                setSearchQuery(e.target.value);
                setCurrentPage(1);
              }}
              placeholder="Cari nama barang atau SKU..."
              className="min-h-[42px] pl-9 text-sm"
            />
          </div>
          <select
            value={categoryFilter}
            onChange={(e) => {
              setCategoryFilter(e.target.value);
              setCurrentPage(1);
            }}
            className="min-h-[42px] rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 text-sm"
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
            onChange={(e) => {
              setOutletFilter(e.target.value);
              setCurrentPage(1);
            }}
            className="min-h-[42px] rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 text-sm"
          >
            <option value="all">Semua Outlet</option>
            <option value="unmapped">Belum Dipetakan</option>
            {initialData.outlets.map((o) => (
              <option key={o.id} value={o.id}>
                Outlet: {o.name}
              </option>
            ))}
          </select>
          <div className="inline-flex rounded-lg bg-slate-100 dark:bg-slate-800 p-1 gap-1">
            <button
              type="button"
              onClick={() => {
                setStatusFilter("all");
                setCurrentPage(1);
              }}
              className={`flex-1 min-h-[34px] px-2 rounded-md text-xs font-bold transition ${
                statusFilter === "all"
                  ? "bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs"
                  : "text-slate-500"
              }`}
            >
              Semua ({initialData.ingredients.length})
            </button>
            <button
              type="button"
              onClick={() => {
                setStatusFilter("low");
                setCurrentPage(1);
              }}
              className={`flex-1 min-h-[34px] px-2 rounded-md text-xs font-bold transition ${
                statusFilter === "low"
                  ? "bg-white dark:bg-slate-900 text-rose-600 shadow-xs"
                  : "text-slate-500"
              }`}
            >
              Kurang ({lowCount})
            </button>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-left text-xs sm:text-sm">
            <thead>
              <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/70 text-xs font-bold text-slate-500">
                <th className="px-3 py-3">Barang &amp; Kategori</th>
                <th className="px-3 py-3">Outlet (1:1)</th>
                <th className="px-3 py-3 text-right">Stok Pusat Saat Ini</th>
                <th className="px-3 py-3 text-right">Min. Stok</th>
                <th className="px-3 py-3 text-right">Max. Stok</th>
                <th className="px-3 py-3 text-right">Aksi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {paginatedItems.length === 0 ? (
                <tr>
                  <td colSpan={6} className="py-10 text-center text-slate-400">
                    Tidak ada barang yang cocok dengan filter ini.
                  </td>
                </tr>
              ) : (
                paginatedItems.map((item) => {
                  const mapped = outletByCentralId.get(item.id);
                  const d = drafts[item.id] ?? {
                    min: String(item.min_stock ?? 0),
                    max: String(item.max_stock ?? 0),
                  };
                  const isDirty =
                    Math.abs((Number(d.min) || 0) - Number(item.min_stock ?? 0)) >
                      0.0005 ||
                    Math.abs((Number(d.max) || 0) - Number(item.max_stock ?? 0)) >
                      0.0005;
                  const status = evaluateMaxMinStockStatus({
                    currentStock: item.current_stock,
                    minStock: item.min_stock,
                    maxStock: Number(item.max_stock ?? 0),
                  });

                  return (
                    <tr
                      key={item.id}
                      className="hover:bg-slate-50 dark:hover:bg-slate-800/50"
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
                          <span className="inline-block rounded-full bg-emerald-50 dark:bg-emerald-950/40 px-2.5 py-0.5 font-semibold text-emerald-700 dark:text-emerald-300">
                            {mapped.outlet_name}
                          </span>
                        ) : (
                          <span className="text-slate-400 italic">
                            Belum Dipetakan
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
                      <td className="px-3 py-3 text-right">
                        <div className="inline-flex items-center justify-end gap-1">
                          <Input
                            type="number"
                            step="0.001"
                            min="0"
                            value={d.min}
                            onChange={(e) =>
                              setDrafts((prev) => ({
                                ...prev,
                                [item.id]: {
                                  min: e.target.value,
                                  max: prev[item.id]?.max ?? String(item.max_stock ?? 0),
                                },
                              }))
                            }
                            className="w-24 min-h-[40px] text-right font-bold"
                          />
                          <span className="text-xs text-slate-400">
                            {item.unit}
                          </span>
                        </div>
                      </td>
                      <td className="px-3 py-3 text-right">
                        <div className="inline-flex items-center justify-end gap-1">
                          <Input
                            type="number"
                            step="0.001"
                            min="0"
                            value={d.max}
                            onChange={(e) =>
                              setDrafts((prev) => ({
                                ...prev,
                                [item.id]: {
                                  min: prev[item.id]?.min ?? String(item.min_stock ?? 0),
                                  max: e.target.value,
                                },
                              }))
                            }
                            className="w-24 min-h-[40px] text-right font-bold"
                          />
                          <span className="text-xs text-slate-400">
                            {item.unit}
                          </span>
                        </div>
                      </td>
                      <td className="px-3 py-3 text-right">
                        <Button
                          type="button"
                          size="sm"
                          disabled={isPending || !isDirty}
                          onClick={() => handleSaveSingle(item.id)}
                          className={`min-h-[40px] gap-1 font-bold ${
                            isDirty
                              ? "bg-[#0284C7] hover:bg-[#0369a1] text-white"
                              : "bg-slate-100 text-slate-400"
                          }`}
                        >
                          <Check className="h-3.5 w-3.5" />
                          Simpan
                        </Button>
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
          itemLabel="barang gudang umum"
        />
      </div>
    </div>
  );
}
