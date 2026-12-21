"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  AlertTriangle,
  Boxes,
  Calculator,
  Edit3,
  FileSpreadsheet,
  Plus,
  RefreshCw,
  SlidersHorizontal,
  Trash2,
  X,
} from "lucide-react";
import { toast } from "sonner";
import { HppMarginCalculatorModal } from "@/components/inventory/hpp-margin-calculator-modal";
import { InventoryCategoryModal } from "@/components/shared/inventory-category-modal";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  calculateItemMargin,
  WAREHOUSE_UNITS,
} from "@/lib/central-warehouse";
import { computeStorageStockDiscrepancy } from "@/lib/inventory-sync";
import { formatRupiah, roundRupiah } from "@/lib/money";
import type { IngredientUnit } from "@/lib/types/database";
import {
  deleteIngredientAction,
  syncIngredientStorageStockAction,
  updateIngredientAction,
  type InventoryPageData,
} from "@/server/inventory";

export function InventoryManager({
  initialData,
}: {
  initialData: InventoryPageData;
}) {
  const router = useRouter();
  const [isPending, startTransition] = React.useTransition();
  const [showCategoryModal, setShowCategoryModal] = React.useState(false);
  const [calcModalOpen, setCalcModalOpen] = React.useState(false);

  // Edit & Hapus Bahan Baku
  const [editingIngId, setEditingIngId] = React.useState<string | null>(null);
  const [editIngName, setEditIngName] = React.useState("");
  const [editIngCategory, setEditIngCategory] = React.useState("");
  const [editIngUnit, setEditIngUnit] = React.useState<IngredientUnit>("kg");
  const [editIngMinStock, setEditIngMinStock] = React.useState("0");
  const [editIngUnitCost, setEditIngUnitCost] = React.useState("0");
  const [editIngSellingPrice, setEditIngSellingPrice] = React.useState("0");
  const [confirmDeleteIngId, setConfirmDeleteIngId] = React.useState<
    string | null
  >(null);

  const lowStockItems = initialData.ingredients.filter(
    (i) => i.current_stock <= i.min_stock
  );
  const unsyncedLocationItems = initialData.ingredients.filter(
    (i) => !computeStorageStockDiscrepancy(i.current_stock, i.storage_stock).isSynced
  );
  const totalInventoryValue = initialData.ingredients.reduce(
    (sum, i) => sum + roundRupiah(i.current_stock * i.unit_cost),
    0
  );

  function handleSyncInventoryLocations() {
    startTransition(async () => {
      const res = await syncIngredientStorageStockAction({
        mode: "total_to_location",
      });
      if (!res.ok) {
        toast.error(res.message);
        return;
      }
      toast.success(res.message);
      router.refresh();
    });
  }

  function handleStartEditIngredient(
    item: InventoryPageData["ingredients"][number]
  ) {
    setEditingIngId(item.id);
    setEditIngName(item.name);
    setEditIngCategory(item.category);
    setEditIngUnit(item.unit);
    setEditIngMinStock(String(item.min_stock));
    setEditIngUnitCost(String(item.unit_cost));
    setEditIngSellingPrice(String(item.selling_price ?? 0));
    setConfirmDeleteIngId(null);
  }

  function handleSaveEditIngredient(id: string) {
    startTransition(async () => {
      const res = await updateIngredientAction({
        id,
        name: editIngName,
        category: editIngCategory,
        unit: editIngUnit,
        minStock: Number(editIngMinStock) || 0,
        unitCost: parseInt(editIngUnitCost, 10) || 0,
        sellingPrice: parseInt(editIngSellingPrice, 10) || 0,
      });
      if (!res.ok) {
        toast.error(res.message);
        return;
      }
      toast.success(res.message);
      setEditingIngId(null);
      router.refresh();
    });
  }

  function handleDeleteIngredient(id: string) {
    startTransition(async () => {
      const res = await deleteIngredientAction({ id });
      if (!res.ok) {
        toast.error(res.message);
        return;
      }
      toast.success(res.message);
      setConfirmDeleteIngId(null);
      router.refresh();
    });
  }

  return (
    <div className="space-y-5 bg-[#F4F7FA] dark:bg-slate-950 -m-4 md:-m-6 p-4 md:p-6 min-h-screen font-sans text-slate-800 dark:text-slate-100">
      {/* Breadcrumb & Header */}
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <div className="text-[12px] text-slate-400 font-medium">
            <Link href="/dashboard" className="hover:text-[#1E88E5]">
              Beranda
            </Link>{" "}
            &gt;{" "}
            <span className="text-slate-600 dark:text-slate-300">
              Daftar Bahan Baku &amp; Stok
            </span>
          </div>
          <h1 className="text-[20px] font-bold text-slate-800 dark:text-slate-100 mt-1">
            Daftar Bahan Baku &amp; Stok
          </h1>
          <p className="text-[13px] text-slate-500 dark:text-slate-400 mt-0.5">
            Kelola stok bahan baku, rincian Gudang/Dapur/Bar, HPP modal, harga jual, dan margin penjualan.
          </p>
        </div>

        <Link href="/dashboard/inventory/tambah">
          <Button
            type="button"
            className="min-h-11 gap-1.5 bg-blue-600 text-xs font-semibold text-white hover:bg-blue-700"
          >
            <Plus className="h-4 w-4" />
            Input Bahan Baku
          </Button>
        </Link>
      </div>

      {/* Alert Banner Bahan di Bawah Minimum */}
      {!initialData.pricingSchemaReady ? (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border-l-4 border-amber-600 bg-amber-50 dark:bg-amber-950/40 px-4 py-3 text-sm text-amber-950 dark:text-amber-200 shadow-2xs">
          <div className="flex items-center gap-2">
            <AlertTriangle className="h-4 w-4 text-amber-600 shrink-0" />
            <span>
              <strong>Kolom Harga Jual, Diskon, Ongkir &amp; PPN belum aktif di database.</strong>{" "}
              Jalankan migrasi{" "}
              <code className="rounded bg-amber-100 dark:bg-amber-900/60 px-1.5 py-0.5 text-xs font-bold">
                supabase/migrations/20261219000027_inventory_pricing_and_margin_columns.sql
              </code>{" "}
              di Supabase SQL Editor agar nominal Harga Jual tersimpan dan tampil.
            </span>
          </div>
        </div>
      ) : null}

      {lowStockItems.length > 0 ? (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border-l-4 border-red-600 bg-red-50 dark:bg-red-950/40 px-4 py-3 text-sm text-red-950 dark:text-red-200 shadow-2xs">
          <div className="flex items-center gap-2">
            <AlertTriangle className="h-4 w-4 text-red-600 shrink-0" />
            <span>
              <strong>
                {lowStockItems.length} bahan di bawah stok minimum:
              </strong>{" "}
              {lowStockItems
                .map((l) => `${l.name} (${l.current_stock} ${l.unit})`)
                .join(", ")}
            </span>
          </div>
          <span className="rounded-full bg-red-600 px-2.5 py-0.5 text-xs font-bold text-white">
            Segera Buat PO / Restock
          </span>
        </div>
      ) : null}

      {unsyncedLocationItems.length > 0 ? (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border-l-4 border-amber-500 bg-amber-50 dark:bg-amber-950/40 px-4 py-3 text-sm text-amber-950 dark:text-amber-200 shadow-2xs">
          <span>
            <strong>{unsyncedLocationItems.length} bahan</strong> memiliki
            rincian Gudang/Dapur/Bar belum sama dengan Stok Total (Opname).
          </span>
          <div className="flex items-center gap-2">
            <Button
              type="button"
              size="sm"
              disabled={isPending}
              onClick={handleSyncInventoryLocations}
              className="min-h-9 bg-amber-600 text-white hover:bg-amber-700 text-xs font-semibold"
            >
              <RefreshCw className="mr-1.5 h-3.5 w-3.5" />
              Sinkronkan Stok (G+D+B)
            </Button>
            <Link href="/dashboard/opname">
              <Button type="button" size="sm" variant="outline" className="min-h-9 text-xs">
                Buka Stock Opname
              </Button>
            </Link>
          </div>
        </div>
      ) : null}

      {/* 3 KPI Stat Cards */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 shadow-xs">
          <div className="text-xs font-semibold text-slate-500 dark:text-slate-400">
            Total Item Bahan Baku
          </div>
          <div className="mt-1 text-3xl font-extrabold text-slate-900 dark:text-slate-100">
            {initialData.ingredients.length}
          </div>
          <div className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            Aktif terhubung ke resep &amp; gudang
          </div>
        </div>

        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 shadow-xs">
          <div className="text-xs font-semibold text-slate-500 dark:text-slate-400">
            Item di Bawah Minimum
          </div>
          <div className="mt-1 text-3xl font-extrabold text-red-600 dark:text-red-400">
            {lowStockItems.length}
          </div>
          <div className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            Membutuhkan restock segera
          </div>
        </div>

        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 shadow-xs">
          <div className="text-xs font-semibold text-slate-500 dark:text-slate-400">
            Total Nilai Persediaan
          </div>
          <div className="mt-1 text-2xl font-extrabold text-blue-700 dark:text-blue-400">
            {formatRupiah(totalInventoryValue)}
          </div>
          <div className="mt-1 text-xs text-emerald-700 dark:text-emerald-400">
            Otomatis sinkron ke Neraca (Aset Lancar)
          </div>
        </div>
      </div>

      {/* Toolbar Hitung Manual HPP/Margin & Export Excel */}
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-4 py-3 shadow-2xs">
        <div className="flex items-center gap-2 text-sm font-bold text-slate-800 dark:text-slate-100">
          <Boxes className="h-4 w-4 text-[#1E88E5]" />
          <span>Daftar Bahan Baku &amp; Stok</span>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setCalcModalOpen(true)}
            className="inline-flex min-h-[44px] items-center gap-1.5 rounded-lg border border-sky-300 bg-sky-50 px-3 text-xs font-bold text-sky-700 hover:bg-sky-100 cursor-pointer"
          >
            <Calculator className="h-3.5 w-3.5" />
            Hitung Manual HPP/Margin
          </button>
          <a
            href="/api/export/inventory?scope=outlet&dataset=master"
            className="inline-flex min-h-[44px] items-center gap-1.5 rounded-lg border border-emerald-300 bg-emerald-50 px-3 text-xs font-bold text-emerald-800 hover:bg-emerald-100"
          >
            <FileSpreadsheet className="h-3.5 w-3.5" />
            Export Excel (.xlsx)
          </a>
        </div>
      </div>

      {/* Tabel Bahan Baku */}
      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 shadow-xs">
            <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-base font-bold text-slate-900 dark:text-slate-100">
                Daftar Bahan Baku — f&amp;b1621
              </h3>
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={() => setShowCategoryModal(true)}
                className="min-h-[44px] text-xs font-semibold"
              >
                <SlidersHorizontal className="mr-1.5 h-3.5 w-3.5 text-[#1E88E5]" />
                Master Kategori ({initialData.categories.length})
              </Button>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full border-collapse text-left text-xs sm:text-sm">
                <thead>
                  <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/80 text-xs font-bold text-slate-500 dark:text-slate-400">
                    <th className="px-3 py-2.5">Bahan Baku</th>
                    <th className="px-3 py-2.5">Kategori</th>
                    <th className="px-3 py-2.5">Satuan</th>
                    <th className="px-3 py-2.5 text-right">Stok Total</th>
                    <th className="px-3 py-2.5 text-right">Min.</th>
                    <th className="px-3 py-2.5 text-center">
                      Gudang / Dapur / Bar
                    </th>
                    <th className="px-3 py-2.5 text-right">Beli / HPP Modal</th>
                    <th className="px-3 py-2.5 text-right">Harga Jual &amp; Margin</th>
                    <th className="px-3 py-2.5 text-right">Nilai Stok</th>
                    <th className="px-3 py-2.5">Status</th>
                    <th className="px-3 py-2.5 text-right">Aksi</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {initialData.ingredients.map((item) => {
                    const isLow = item.current_stock <= item.min_stock;
                    const isWarn =
                      !isLow && item.current_stock <= item.min_stock * 1.5;
                    const totalVal = roundRupiah(
                      item.current_stock * item.unit_cost
                    );

                    if (editingIngId === item.id) {
                      return (
                        <tr
                          key={item.id}
                          className="bg-sky-50/50 dark:bg-sky-950/20"
                        >
                          <td className="px-2 py-2">
                            <Input
                              value={editIngName}
                              onChange={(e) => setEditIngName(e.target.value)}
                              className="h-8 text-xs"
                            />
                          </td>
                          <td className="px-2 py-2">
                            <select
                              value={editIngCategory}
                              onChange={(e) =>
                                setEditIngCategory(e.target.value)
                              }
                              className="h-8 w-full rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-1.5 text-xs text-slate-900 dark:text-slate-100"
                            >
                              {Array.from(
                                new Set([
                                  ...initialData.categories.map((c) => c.name),
                                  ...(editIngCategory ? [editIngCategory] : []),
                                ])
                              ).map((catName) => (
                                <option key={catName} value={catName}>
                                  {catName}
                                </option>
                              ))}
                            </select>
                          </td>
                          <td className="px-2 py-2">
                            <select
                              value={editIngUnit}
                              onChange={(e) =>
                                setEditIngUnit(e.target.value as IngredientUnit)
                              }
                              className="h-8 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-1.5 text-xs"
                            >
                              {WAREHOUSE_UNITS.map((u) => (
                                <option key={u} value={u}>
                                  {u}
                                </option>
                              ))}
                            </select>
                          </td>
                          <td className="px-3 py-2 text-right font-bold">
                            {item.current_stock}
                          </td>
                          <td className="px-2 py-2">
                            <Input
                              type="number"
                              step="0.1"
                              value={editIngMinStock}
                              onChange={(e) =>
                                setEditIngMinStock(e.target.value)
                              }
                              className="h-8 w-20 text-right text-xs ml-auto"
                            />
                          </td>
                          <td className="px-3 py-2 text-center font-mono text-xs text-slate-500">
                            G:{item.storage_stock?.gudang ?? 0} | D:
                            {item.storage_stock?.dapur ?? 0} | B:
                            {item.storage_stock?.bar ?? 0}
                          </td>
                          <td className="px-2 py-2">
                            <Input
                              type="number"
                              value={editIngUnitCost}
                              onChange={(e) =>
                                setEditIngUnitCost(e.target.value)
                              }
                              className="h-8 w-24 text-right text-xs ml-auto"
                            />
                          </td>
                          <td className="px-2 py-2">
                            <Input
                              type="number"
                              min="0"
                              value={editIngSellingPrice}
                              onChange={(e) =>
                                setEditIngSellingPrice(e.target.value)
                              }
                              className="h-8 w-24 text-right text-xs ml-auto"
                            />
                          </td>
                          <td className="px-3 py-2 text-right font-bold">
                            {formatRupiah(
                              roundRupiah(
                                item.current_stock *
                                  (parseInt(editIngUnitCost, 10) || 0)
                              )
                            )}
                          </td>
                          <td colSpan={2} className="px-2 py-2 text-right">
                            <div className="inline-flex gap-1">
                              <Button
                                type="button"
                                size="sm"
                                disabled={isPending}
                                onClick={() => handleSaveEditIngredient(item.id)}
                                className="h-8 bg-emerald-600 px-2.5 text-xs text-white hover:bg-emerald-700"
                              >
                                Simpan
                              </Button>
                              <Button
                                type="button"
                                size="sm"
                                variant="ghost"
                                onClick={() => setEditingIngId(null)}
                                className="h-8 px-2 text-xs"
                              >
                                <X className="h-3.5 w-3.5" />
                              </Button>
                            </div>
                          </td>
                        </tr>
                      );
                    }

                    return (
                      <tr key={item.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/60">
                        <td className="px-3 py-2.5 font-bold text-slate-900 dark:text-slate-100">
                          {item.name}
                        </td>
                        <td className="px-3 py-2.5 text-slate-600 dark:text-slate-400">
                          {item.category}
                        </td>
                        <td className="px-3 py-2.5 font-mono text-xs text-slate-600 dark:text-slate-400">
                          {item.unit}
                        </td>
                        <td
                          className={`px-3 py-2.5 text-right font-extrabold ${
                            isLow ? "text-red-600 dark:text-red-400" : "text-slate-900 dark:text-slate-100"
                          }`}
                        >
                          {item.current_stock}
                        </td>
                        <td className="px-3 py-2.5 text-right text-slate-500 dark:text-slate-400">
                          {item.min_stock}
                        </td>
                        <td className="px-3 py-2.5 text-center font-mono text-xs text-slate-600 dark:text-slate-400">
                          G:{item.storage_stock?.gudang ?? 0} | D:
                          {item.storage_stock?.dapur ?? 0} | B:
                          {item.storage_stock?.bar ?? 0}
                        </td>
                        <td className="px-3 py-2.5 text-right text-slate-700 dark:text-slate-300">
                          <div className="font-bold">
                            HPP: {formatRupiah(item.unit_cost)}
                          </div>
                          {(Number(item.purchase_discount ?? 0) > 0 ||
                            Number(item.shipping_cost ?? 0) > 0 ||
                            Number(item.ppn_amount ?? 0) > 0) && (
                            <div className="text-[10px] text-slate-400">
                              Beli {formatRupiah(Number(item.purchase_price ?? item.unit_cost))}
                              {Number(item.purchase_discount ?? 0) > 0
                                ? ` - Disc ${formatRupiah(Number(item.purchase_discount))}`
                                : ""}
                              {Number(item.shipping_cost ?? 0) > 0
                                ? ` + Ongkir ${formatRupiah(Number(item.shipping_cost))}`
                                : ""}
                              {Number(item.ppn_amount ?? 0) > 0
                                ? ` + PPN ${formatRupiah(Number(item.ppn_amount))}`
                                : ""}
                            </div>
                          )}
                        </td>
                        <td className="px-3 py-2.5 text-right">
                          {Number(item.selling_price ?? 0) > 0 ? (
                            (() => {
                              const m = calculateItemMargin({
                                hppUnitCost: item.unit_cost,
                                sellingPrice: Number(item.selling_price ?? 0),
                              });
                              return (
                                <>
                                  <div className="font-bold text-slate-800 dark:text-slate-100">
                                    {formatRupiah(m.sellingPrice)}
                                  </div>
                                  <div
                                    className={`text-[11px] font-bold ${
                                      m.marginAmount >= 0
                                        ? "text-emerald-600"
                                        : "text-rose-600"
                                    }`}
                                  >
                                    {formatRupiah(m.marginAmount)} ({m.marginPercent}%)
                                  </div>
                                </>
                              );
                            })()
                          ) : (
                            <span className="text-xs text-slate-400">-</span>
                          )}
                        </td>
                        <td className="px-3 py-2.5 text-right font-bold text-slate-900 dark:text-slate-100">
                          {formatRupiah(totalVal)}
                        </td>
                        <td className="px-3 py-2.5">
                          {isLow ? (
                            <span className="inline-block rounded-full bg-red-100 dark:bg-red-950/60 px-2.5 py-0.5 text-[11px] font-bold text-red-800 dark:text-red-300">
                              Restock
                            </span>
                          ) : isWarn ? (
                            <span className="inline-block rounded-full bg-amber-100 dark:bg-amber-950/60 px-2.5 py-0.5 text-[11px] font-bold text-amber-800 dark:text-amber-300">
                              Menipis
                            </span>
                          ) : (
                            <span className="inline-block rounded-full bg-emerald-100 dark:bg-emerald-950/60 px-2.5 py-0.5 text-[11px] font-bold text-emerald-800 dark:text-emerald-300">
                              Aman
                            </span>
                          )}
                        </td>
                        <td className="px-3 py-2.5 text-right">
                          <div className="inline-flex items-center gap-1">
                            <button
                              type="button"
                              disabled={isPending}
                              onClick={() => handleStartEditIngredient(item)}
                              className="inline-flex items-center gap-1 rounded-md border border-slate-200 dark:border-slate-700 px-2 py-1 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                            >
                              <Edit3 className="h-3 w-3" />
                              Edit
                            </button>
                            {confirmDeleteIngId === item.id ? (
                              <>
                                <button
                                  type="button"
                                  disabled={isPending}
                                  onClick={() => handleDeleteIngredient(item.id)}
                                  className="rounded-md bg-rose-600 px-2 py-1 text-xs font-semibold text-white hover:bg-rose-700 cursor-pointer"
                                >
                                  Hapus
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setConfirmDeleteIngId(null)}
                                  className="px-1 text-xs text-slate-500 cursor-pointer"
                                >
                                  Batal
                                </button>
                              </>
                            ) : (
                              <button
                                type="button"
                                disabled={isPending}
                                onClick={() => setConfirmDeleteIngId(item.id)}
                                aria-label="Hapus bahan baku"
                                className="rounded-md p-1 text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40 cursor-pointer"
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>

      <InventoryCategoryModal
        open={showCategoryModal}
        onClose={() => setShowCategoryModal(false)}
        scope="ingredient"
        title="Master Kategori Bahan Baku"
        subtitle="Tambah, edit, atau hapus kategori bahan baku untuk cabang ini."
        categories={initialData.categories}
      />

      <HppMarginCalculatorModal
        open={calcModalOpen}
        onClose={() => setCalcModalOpen(false)}
      />
    </div>
  );
}

