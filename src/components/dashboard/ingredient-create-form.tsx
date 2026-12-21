"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowLeft, Boxes, Plus, Search } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { formatRupiah } from "@/lib/money";
import {
  createIngredientAction,
  type AddIngredientPageData,
} from "@/server/inventory";

type IngredientUnit = "kg" | "gram" | "liter" | "ml" | "pcs" | "porsi";

const INGREDIENT_UNITS: ReadonlyArray<IngredientUnit> = [
  "kg",
  "gram",
  "liter",
  "ml",
  "pcs",
  "porsi",
];

/**
 * Halaman mandiri untuk menambah master bahan baku baru di bawah sub-menu Inventori & Gudang.
 */
export function IngredientCreateForm({
  initialData,
}: {
  initialData: AddIngredientPageData;
}) {
  const router = useRouter();
  const [isPending, startTransition] = React.useTransition();

  const [name, setName] = React.useState("");
  const [category, setCategory] = React.useState("Sayur & Bumbu");
  const [unit, setUnit] = React.useState<IngredientUnit>("kg");
  const [currentStock, setCurrentStock] = React.useState("10");
  const [minStock, setMinStock] = React.useState("5");
  const [unitCost, setUnitCost] = React.useState("25000");
  const [searchExisting, setSearchExisting] = React.useState("");

  const filteredIngredients = React.useMemo(() => {
    const q = searchExisting.trim().toLowerCase();
    if (!q) return initialData.ingredients;
    return initialData.ingredients.filter(
      (item) =>
        item.name.toLowerCase().includes(q) ||
        item.category.toLowerCase().includes(q)
    );
  }, [initialData.ingredients, searchExisting]);

  const trimmedName = name.trim().toLowerCase();
  const duplicateIngredient = React.useMemo(() => {
    if (trimmedName.length < 2) return null;
    return (
      initialData.ingredients.find(
        (item) => item.name.trim().toLowerCase() === trimmedName
      ) ?? null
    );
  }, [initialData.ingredients, trimmedName]);

  function handleCreateIngredient(e: React.FormEvent) {
    e.preventDefault();
    startTransition(async () => {
      const res = await createIngredientAction({
        name,
        category,
        unit,
        currentStock: Number(currentStock) || 0,
        minStock: Number(minStock) || 0,
        unitCost: parseInt(unitCost, 10) || 0,
      });
      if (!res.ok) {
        toast.error(res.message);
        return;
      }
      toast.success(res.message);
      setName("");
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
            <Link
              href="/dashboard/inventory"
              className="hover:text-[#1E88E5]"
            >
              Bahan Baku &amp; Resep (BOM)
            </Link>{" "}
            &gt;{" "}
            <span className="text-slate-600 dark:text-slate-300">
              Tambah Bahan Baku
            </span>
          </div>
          <h1 className="text-[20px] font-bold text-slate-800 dark:text-slate-100 mt-1">
            Tambah Bahan Baku Baru
          </h1>
          <p className="text-[13px] text-slate-500 dark:text-slate-400 mt-0.5">
            Tambahkan item master bahan baku beserta stok awal gudang, batas
            minimum restock, dan harga beli satuannya.
          </p>
        </div>

        <Link href="/dashboard/inventory">
          <Button
            type="button"
            variant="outline"
            className="min-h-11 gap-1.5 text-xs font-semibold"
          >
            <ArrowLeft className="h-4 w-4" />
            Lihat Daftar Stok &amp; BOM
          </Button>
        </Link>
      </div>

      {/* Form Tambah Bahan Baku Baru */}
      <form
        onSubmit={handleCreateIngredient}
        className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 shadow-2xs space-y-4"
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="flex items-center gap-2 text-base font-bold text-slate-900 dark:text-slate-100">
            <Plus className="h-4 w-4 text-[#1E88E5]" />
            <span>Formulir Master Bahan Baku</span>
          </h2>
          <span className="rounded-full bg-slate-100 dark:bg-slate-800 px-3 py-1 text-xs font-semibold text-slate-600 dark:text-slate-300">
            Total Terdaftar: {initialData.ingredients.length} item
          </span>
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
          <div>
            <label
              htmlFor="ingredient-name"
              className="mb-1.5 block text-xs font-semibold text-slate-600 dark:text-slate-300"
            >
              Nama Bahan
            </label>
            <Input
              id="ingredient-name"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Contoh: Susu UHT Full Cream"
              className="min-h-11"
              required
            />
            {duplicateIngredient && (
              <p className="mt-1 text-[11px] font-medium text-amber-600 dark:text-amber-400">
                Perhatian: Bahan &ldquo;{duplicateIngredient.name}&rdquo; sudah
                terdaftar ({duplicateIngredient.current_stock}{" "}
                {duplicateIngredient.unit}).
              </p>
            )}
          </div>

          <div>
            <label
              htmlFor="ingredient-category"
              className="mb-1.5 block text-xs font-semibold text-slate-600 dark:text-slate-300"
            >
              Kategori
            </label>
            <Input
              id="ingredient-category"
              list="ingredient-category-options"
              value={category}
              onChange={(e) => setCategory(e.target.value)}
              placeholder="Bahan Bar & Minuman"
              className="min-h-11"
              required
            />
            <datalist id="ingredient-category-options">
              {initialData.categories.map((cat) => (
                <option key={cat} value={cat} />
              ))}
            </datalist>
          </div>

          <div>
            <label
              htmlFor="ingredient-unit"
              className="mb-1.5 block text-xs font-semibold text-slate-600 dark:text-slate-300"
            >
              Satuan
            </label>
            <select
              id="ingredient-unit"
              value={unit}
              onChange={(e) => setUnit(e.target.value as IngredientUnit)}
              className="min-h-11 w-full rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 text-sm text-slate-900 dark:text-slate-100"
            >
              {INGREDIENT_UNITS.map((unitOption) => (
                <option key={unitOption} value={unitOption}>
                  {unitOption}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label
              htmlFor="ingredient-current-stock"
              className="mb-1.5 block text-xs font-semibold text-slate-600 dark:text-slate-300"
            >
              Stok Awal
            </label>
            <Input
              id="ingredient-current-stock"
              type="number"
              step="0.1"
              min="0"
              value={currentStock}
              onChange={(e) => setCurrentStock(e.target.value)}
              className="min-h-11"
              required
            />
          </div>

          <div>
            <label
              htmlFor="ingredient-min-stock"
              className="mb-1.5 block text-xs font-semibold text-slate-600 dark:text-slate-300"
            >
              Batas Minimum
            </label>
            <Input
              id="ingredient-min-stock"
              type="number"
              step="0.1"
              min="0"
              value={minStock}
              onChange={(e) => setMinStock(e.target.value)}
              className="min-h-11"
              required
            />
          </div>

          <div>
            <label
              htmlFor="ingredient-unit-cost"
              className="mb-1.5 block text-xs font-semibold text-slate-600 dark:text-slate-300"
            >
              Harga Beli / Satuan (Rp)
            </label>
            <Input
              id="ingredient-unit-cost"
              type="number"
              min="0"
              value={unitCost}
              onChange={(e) => setUnitCost(e.target.value)}
              className="min-h-11"
              required
            />
          </div>
        </div>

        {/* Pilihan cepat kategori yang sudah ada */}
        {initialData.categories.length > 0 && (
          <div className="flex flex-wrap items-center gap-1.5 pt-1">
            <span className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
              Pilih cepat kategori:
            </span>
            {initialData.categories.slice(0, 10).map((cat) => (
              <button
                key={cat}
                type="button"
                onClick={() => setCategory(cat)}
                className={`min-h-9 rounded-full border px-3 py-1 text-xs font-medium transition cursor-pointer ${
                  category === cat
                    ? "border-[#1E88E5] bg-[#EBF5FF] text-[#1E88E5] dark:bg-sky-950/60 dark:text-sky-300"
                    : "border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-700"
                }`}
              >
                {cat}
              </button>
            ))}
          </div>
        )}

        <div className="flex flex-wrap items-center gap-3 pt-2">
          <Button
            type="submit"
            disabled={isPending}
            className="min-h-11 bg-blue-600 px-5 text-white hover:bg-blue-700"
          >
            {isPending ? "Menyimpan..." : "+ Simpan Bahan Baku"}
          </Button>
        </div>
      </form>

      {/* Daftar Ringkas Bahan Terdaftar untuk Cek Cepat */}
      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 shadow-2xs space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h3 className="flex items-center gap-2 text-sm sm:text-base font-bold text-slate-900 dark:text-slate-100">
            <Boxes className="h-4 w-4 text-[#1E88E5]" />
            <span>
              Daftar Bahan Baku Terdaftar ({filteredIngredients.length})
            </span>
          </h3>
          <div className="relative w-full sm:w-72">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <Input
              value={searchExisting}
              onChange={(e) => setSearchExisting(e.target.value)}
              placeholder="Cari nama atau kategori..."
              className="min-h-11 pl-9"
            />
          </div>
        </div>

        <div className="max-h-96 overflow-auto rounded-lg border border-slate-200 dark:border-slate-800">
          <table className="w-full border-collapse text-left text-xs sm:text-sm">
            <thead className="sticky top-0 z-10 border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/95 text-xs font-bold text-slate-500 dark:text-slate-300">
              <tr>
                <th className="px-4 py-2.5">Nama Bahan</th>
                <th className="px-4 py-2.5">Kategori</th>
                <th className="px-4 py-2.5">Satuan</th>
                <th className="px-4 py-2.5 text-right">Stok Saat Ini</th>
                <th className="px-4 py-2.5 text-right">Batas Min</th>
                <th className="px-4 py-2.5 text-right">Harga Beli</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {filteredIngredients.length === 0 ? (
                <tr>
                  <td
                    colSpan={6}
                    className="px-4 py-8 text-center text-xs text-slate-500 dark:text-slate-400"
                  >
                    {searchExisting.trim()
                      ? `Tidak ada bahan baku yang cocok dengan "${searchExisting.trim()}".`
                      : "Belum ada bahan baku terdaftar pada outlet ini."}
                  </td>
                </tr>
              ) : (
                filteredIngredients.map((ing) => (
                  <tr
                    key={ing.id}
                    className="hover:bg-slate-50 dark:hover:bg-slate-800/60"
                  >
                    <td className="px-4 py-2.5 font-semibold text-slate-900 dark:text-slate-100">
                      {ing.name}
                    </td>
                    <td className="px-4 py-2.5 text-slate-600 dark:text-slate-300">
                      {ing.category}
                    </td>
                    <td className="px-4 py-2.5 text-slate-500 dark:text-slate-400">
                      {ing.unit}
                    </td>
                    <td className="px-4 py-2.5 text-right font-bold tabular-nums">
                      {ing.current_stock}
                    </td>
                    <td className="px-4 py-2.5 text-right tabular-nums text-slate-500 dark:text-slate-400">
                      {ing.min_stock}
                    </td>
                    <td className="px-4 py-2.5 text-right tabular-nums">
                      {formatRupiah(ing.unit_cost)}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
