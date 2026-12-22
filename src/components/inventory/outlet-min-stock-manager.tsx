"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowRight, Check, Save, Search, SlidersHorizontal } from "lucide-react";
import { toast } from "sonner";
import { TablePagination } from "@/components/shared/table-pagination";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { formatStockQty } from "@/lib/central-warehouse";
import {
  saveOutletMinStocksAction,
  type OutletMinStockPageData,
} from "@/server/inventory";

export function OutletMinStockManager({
  initialData,
}: {
  initialData: OutletMinStockPageData;
}) {
  const router = useRouter();
  const [isPending, startTransition] = React.useTransition();
  const [searchQuery, setSearchQuery] = React.useState("");
  const [statusFilter, setStatusFilter] = React.useState<"all" | "low">("all");
  const [pageSize, setPageSize] = React.useState<number>(5);
  const [currentPage, setCurrentPage] = React.useState<number>(1);
  const [drafts, setDrafts] = React.useState<Record<string, string>>(() => {
    const map: Record<string, string> = {};
    for (const item of initialData.items) {
      map[item.id] = String(item.min_stock);
    }
    return map;
  });

  React.useEffect(() => {
    const next: Record<string, string> = {};
    for (const item of initialData.items) {
      next[item.id] = String(item.min_stock);
    }
    setDrafts(next);
  }, [initialData.items]);

  const dirtyUpdates = React.useMemo(() => {
    const changes: Array<{ ingredientId: string; minStock: number }> = [];
    for (const item of initialData.items) {
      const raw = drafts[item.id];
      if (raw === undefined) continue;
      const num = Number(raw);
      if (Number.isNaN(num) || num < 0) continue;
      if (Math.abs(num - Number(item.min_stock)) > 0.0005) {
        changes.push({ ingredientId: item.id, minStock: num });
      }
    }
    return changes;
  }, [initialData.items, drafts]);

  const filteredItems = React.useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return initialData.items
      .filter((item) => {
        if (statusFilter === "low") {
          return item.current_stock <= item.min_stock;
        }
        return true;
      })
      .filter((item) =>
        !q
          ? true
          : item.name.toLowerCase().includes(q) ||
            item.category.toLowerCase().includes(q)
      );
  }, [initialData.items, searchQuery, statusFilter]);

  const paginatedItems = filteredItems.slice(
    (currentPage - 1) * pageSize,
    currentPage * pageSize
  );

  const lowCount = initialData.items.filter(
    (item) => item.current_stock <= item.min_stock
  ).length;

  function handleSaveSingle(ingredientId: string) {
    const val = Number(drafts[ingredientId] ?? 0);
    if (Number.isNaN(val) || val < 0) {
      toast.error("Minimal stok tidak boleh negatif.");
      return;
    }
    startTransition(async () => {
      const res = await saveOutletMinStocksAction({
        updates: [{ ingredientId, minStock: val }],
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
      const res = await saveOutletMinStocksAction({ updates: dirtyUpdates });
      if (!res.ok) {
        toast.error(res.message);
        return;
      }
      toast.success(res.message);
      router.refresh();
    });
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h1 className="text-xl sm:text-2xl font-extrabold text-slate-900 dark:text-slate-100 flex items-center gap-2">
            <SlidersHorizontal className="h-6 w-6 text-[#0284C7]" />
            Master Minimal Stok ({initialData.outletName})
          </h1>
          <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400">
            Atur batas minimal stok per barang sebagai acuan daftar stok menipis pada menu Request Barang ke Gudang Umum.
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
            href="/dashboard/request-barang"
            className="inline-flex min-h-[44px] items-center gap-1.5 rounded-lg border border-sky-300 bg-sky-50 px-3.5 text-sm font-bold text-sky-800 hover:bg-sky-100"
          >
            <span>Lihat Request Barang ({lowCount} di bawah min.)</span>
            <ArrowRight className="h-4 w-4" />
          </Link>
        </div>
      </div>

      <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 shadow-xs space-y-3">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
          <div className="relative sm:w-80">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <Input
              value={searchQuery}
              onChange={(e) => {
                setSearchQuery(e.target.value);
                setCurrentPage(1);
              }}
              placeholder="Cari nama barang atau kategori..."
              className="min-h-[42px] pl-9 text-sm"
            />
          </div>
          <div className="inline-flex rounded-lg bg-slate-100 dark:bg-slate-800 p-1 gap-1">
            <button
              type="button"
              onClick={() => {
                setStatusFilter("all");
                setCurrentPage(1);
              }}
              className={`min-h-[36px] px-3 rounded-md text-xs font-bold transition ${
                statusFilter === "all"
                  ? "bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs"
                  : "text-slate-500"
              }`}
            >
              Semua Barang ({initialData.items.length})
            </button>
            <button
              type="button"
              onClick={() => {
                setStatusFilter("low");
                setCurrentPage(1);
              }}
              className={`min-h-[36px] px-3 rounded-md text-xs font-bold transition ${
                statusFilter === "low"
                  ? "bg-white dark:bg-slate-900 text-rose-600 shadow-xs"
                  : "text-slate-500"
              }`}
            >
              Di Bawah Min. Stok ({lowCount})
            </button>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-left text-xs sm:text-sm">
            <thead>
              <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/70 text-xs font-bold text-slate-500">
                <th className="px-3 py-3">Barang & Kategori</th>
                <th className="px-3 py-3 text-right">Stok Saat Ini</th>
                <th className="px-3 py-3">Status</th>
                <th className="px-3 py-3 text-right">Minimal Stok Acuan</th>
                <th className="px-3 py-3 text-right">Aksi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {paginatedItems.length === 0 ? (
                <tr>
                  <td colSpan={5} className="py-10 text-center text-slate-400">
                    Tidak ada barang yang cocok dengan filter ini.
                  </td>
                </tr>
              ) : (
                paginatedItems.map((item) => {
                  const isLow = item.current_stock <= item.min_stock;
                  const draftVal = drafts[item.id] ?? String(item.min_stock);
                  const isDirty =
                    Math.abs((Number(draftVal) || 0) - Number(item.min_stock)) >
                    0.0005;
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
                        </div>
                      </td>
                      <td
                        className={`px-3 py-3 text-right font-extrabold tabular-nums ${
                          isLow
                            ? "text-rose-600"
                            : "text-slate-900 dark:text-slate-100"
                        }`}
                      >
                        {formatStockQty(item.current_stock)} {item.unit}
                      </td>
                      <td className="px-3 py-3">
                        {isLow ? (
                          <span className="inline-block rounded-full bg-rose-100 dark:bg-rose-950/60 px-2.5 py-0.5 text-[11px] font-bold text-rose-700 dark:text-rose-300">
                            Perlu Request
                          </span>
                        ) : (
                          <span className="inline-block rounded-full bg-emerald-100 dark:bg-emerald-950/60 px-2.5 py-0.5 text-[11px] font-bold text-emerald-700 dark:text-emerald-300">
                            Aman
                          </span>
                        )}
                      </td>
                      <td className="px-3 py-3 text-right">
                        <div className="inline-flex items-center justify-end gap-1.5">
                          <Input
                            type="number"
                            step="0.001"
                            min="0"
                            value={draftVal}
                            onChange={(e) =>
                              setDrafts((prev) => ({
                                ...prev,
                                [item.id]: e.target.value,
                              }))
                            }
                            className="w-28 min-h-[42px] text-right font-bold"
                          />
                          <span className="text-xs font-semibold text-slate-500 min-w-[36px] text-left">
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
          itemLabel="barang outlet"
        />
      </div>
    </div>
  );
}

