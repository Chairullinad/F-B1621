"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  AlertTriangle,
  ArrowLeft,
  Boxes,
  Calculator,
  Database,
  Plus,
  Search,
  SlidersHorizontal,
} from "lucide-react";
import { toast } from "sonner";
import { HppMarginCalculatorModal } from "@/components/inventory/hpp-margin-calculator-modal";
import { InventoryCategoryModal } from "@/components/shared/inventory-category-modal";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  calculateEffectiveUnitHpp,
  calculateItemMargin,
  formatStockQty,
  WAREHOUSE_UNITS,
} from "@/lib/central-warehouse";
import { WAREHOUSE_LOCATIONS } from "@/lib/inventory-sync";
import { formatRupiah } from "@/lib/money";
import type { IngredientUnit, WarehouseLocation } from "@/lib/types/database";
import {
  submitUnifiedIngredientInputAction,
  type AddIngredientPageData,
} from "@/server/inventory";

interface ExistingOptionItem {
  key: string;
  sourceType: "central" | "outlet";
  itemId: string;
  outletId: string | null;
  locationLabel: string;
  name: string;
  category: string;
  unit: IngredientUnit;
  currentStock: number;
  minStock: number;
  purchasePrice: number;
  purchaseDiscount: number;
  shippingCost: number;
  ppnAmount: number;
  sellingPrice: number;
  unitCost: number;
}

/**
 * Halaman terpadu Input Bahan Baku:
 * - Mendukung mode Input Bahan Baru (Manual) atau Ambil Bahan yang Sudah Ada (Get Data + Restock/Update Harga).
 * - Mendukung Lokasi Tujuan dari Master Lokasi: Gudang Umum (Pusat) & seluruh Outlet.
 */
export function IngredientCreateForm({
  initialData,
  initialTarget,
}: {
  initialData: AddIngredientPageData;
  initialTarget?: string;
}) {
  const router = useRouter();
  const [isPending, startTransition] = React.useTransition();

  const canManageCentral = initialData.canManageCentral;

  const [inputMode, setInputMode] = React.useState<"manual" | "existing">(
    "manual"
  );
  const [targetType, setTargetType] = React.useState<"central" | "outlet">(
    () => {
      if (
        canManageCentral &&
        (initialTarget === "central" || !initialData.activeOutletId)
      ) {
        return "central";
      }
      return "outlet";
    }
  );
  const [targetOutletId, setTargetOutletId] = React.useState<string>(
    initialData.activeOutletId ?? initialData.outlets[0]?.id ?? ""
  );
  const [outletLocation, setOutletLocation] =
    React.useState<WarehouseLocation>("Gudang Utama");

  // Pemilihan bahan lama saat mode "existing"
  const [existingSearch, setExistingSearch] = React.useState("");
  const [selectedExistingKey, setSelectedExistingKey] = React.useState("");

  // Field input bahan & harga
  const [name, setName] = React.useState("");
  const [category, setCategory] = React.useState("Sayur & Bumbu");
  const [unit, setUnit] = React.useState<IngredientUnit>("kg");
  const [qty, setQty] = React.useState("10");
  const [minStock, setMinStock] = React.useState("5");
  const [purchasePrice, setPurchasePrice] = React.useState("25000");
  const [purchaseDiscount, setPurchaseDiscount] = React.useState("0");
  const [shippingCost, setShippingCost] = React.useState("0");
  const [ppnAmount, setPpnAmount] = React.useState("0");
  const [sellingPrice, setSellingPrice] = React.useState("0");
  const [fundingSource, setFundingSource] = React.useState<
    "penyesuaian" | "belanja_tunai" | "belanja_transfer"
  >("penyesuaian");
  const [notes, setNotes] = React.useState("");

  const [searchTable, setSearchTable] = React.useState("");
  const [showCategoryModal, setShowCategoryModal] = React.useState(false);
  const [calcModalOpen, setCalcModalOpen] = React.useState(false);

  const outletNameById = React.useMemo(
    () => new Map(initialData.outlets.map((o) => [o.id, o.name])),
    [initialData.outlets]
  );

  // Daftar semua item tersedia untuk "Ambil Bahan yang Sudah Ada"
  const allExistingOptions = React.useMemo<ExistingOptionItem[]>(() => {
    const centralOpts: ExistingOptionItem[] = initialData.centralIngredients.map(
      (c) => ({
        key: `central:${c.id}`,
        sourceType: "central",
        itemId: c.id,
        outletId: null,
        locationLabel: "Gudang Umum (Pusat)",
        name: c.name,
        category: c.category,
        unit: c.unit,
        currentStock: Number(c.current_stock ?? 0),
        minStock: Number(c.min_stock ?? 0),
        purchasePrice: Number(c.purchase_price ?? c.unit_cost ?? 0),
        purchaseDiscount: Number(c.purchase_discount ?? 0),
        shippingCost: Number(c.shipping_cost ?? 0),
        ppnAmount: Number(c.ppn_amount ?? 0),
        sellingPrice: Number(c.selling_price ?? 0),
        unitCost: Number(c.unit_cost ?? 0),
      })
    );

    const outletOpts: ExistingOptionItem[] = initialData.outletIngredients.map(
      (i) => ({
        key: `outlet:${i.id}`,
        sourceType: "outlet",
        itemId: i.id,
        outletId: i.outlet_id,
        locationLabel: `Outlet: ${outletNameById.get(i.outlet_id) ?? "Outlet"}`,
        name: i.name,
        category: i.category,
        unit: i.unit,
        currentStock: Number(i.current_stock ?? 0),
        minStock: Number(i.min_stock ?? 0),
        purchasePrice: Number(i.purchase_price ?? i.unit_cost ?? 0),
        purchaseDiscount: Number(i.purchase_discount ?? 0),
        shippingCost: Number(i.shipping_cost ?? 0),
        ppnAmount: Number(i.ppn_amount ?? 0),
        sellingPrice: Number(i.selling_price ?? 0),
        unitCost: Number(i.unit_cost ?? 0),
      })
    );

    return [...centralOpts, ...outletOpts];
  }, [
    initialData.centralIngredients,
    initialData.outletIngredients,
    outletNameById,
  ]);

  const filteredExistingOptions = React.useMemo(() => {
    const q = existingSearch.trim().toLowerCase();
    const list = !q
      ? allExistingOptions
      : allExistingOptions.filter(
          (item) =>
            item.name.toLowerCase().includes(q) ||
            item.category.toLowerCase().includes(q) ||
            item.locationLabel.toLowerCase().includes(q)
        );
    return list;
  }, [allExistingOptions, existingSearch]);

  const selectedExistingItem = React.useMemo(
    () =>
      allExistingOptions.find((o) => o.key === selectedExistingKey) ?? null,
    [allExistingOptions, selectedExistingKey]
  );

  // Daftar kategori aktif sesuai Lokasi Tujuan yang dipilih
  const activeCategoryModalItems = React.useMemo(() => {
    if (targetType === "central") {
      return initialData.centralCategories.map((c) => ({
        id: c.id,
        name: c.name,
      }));
    }
    const targetCats = initialData.outletCategories.filter(
      (c) => c.outlet_id === targetOutletId
    );
    return targetCats.map((c) => ({ id: c.id, name: c.name }));
  }, [
    targetType,
    targetOutletId,
    initialData.centralCategories,
    initialData.outletCategories,
  ]);

  const categorySelectOptions = React.useMemo(() => {
    const names = [
      ...activeCategoryModalItems.map((c) => c.name),
      ...initialData.categories,
    ];
    if (category.trim()) {
      names.unshift(category.trim());
    }
    return Array.from(new Set(names.filter((n) => n.length > 0))).sort((a, b) =>
      a.localeCompare(b, "id")
    );
  }, [activeCategoryModalItems, initialData.categories, category]);

  React.useEffect(() => {
    if (
      inputMode === "manual" &&
      activeCategoryModalItems.length > 0 &&
      !categorySelectOptions.includes(category)
    ) {
      setCategory(activeCategoryModalItems[0]!.name);
    }
  }, [inputMode, activeCategoryModalItems, categorySelectOptions, category]);

  // Helper Get Data saat memilih bahan lama
  function applyExistingItemData(item: ExistingOptionItem) {
    setSelectedExistingKey(item.key);
    setName(item.name);
    setCategory(item.category);
    setUnit(item.unit);
    setMinStock(String(item.minStock));
    setPurchasePrice(String(item.purchasePrice || item.unitCost));
    setPurchaseDiscount(String(item.purchaseDiscount));
    setShippingCost(String(item.shippingCost));
    setPpnAmount(String(item.ppnAmount));
    setSellingPrice(String(item.sellingPrice));
    setQty("0");
  }

  function handleSwitchMode(nextMode: "manual" | "existing") {
    setInputMode(nextMode);
    if (nextMode === "existing") {
      const preferred =
        filteredExistingOptions.find((o) =>
          targetType === "central"
            ? o.sourceType === "central"
            : o.sourceType === "outlet" && o.outletId === targetOutletId
        ) ?? filteredExistingOptions[0];
      if (preferred) {
        applyExistingItemData(preferred);
      }
    } else {
      setSelectedExistingKey("");
      setName("");
      setQty("10");
      setMinStock("5");
      setPurchasePrice("25000");
      setPurchaseDiscount("0");
      setShippingCost("0");
      setPpnAmount("0");
      setSellingPrice("0");
    }
  }

  const buyVal = parseInt(purchasePrice, 10) || 0;
  const discVal = parseInt(purchaseDiscount, 10) || 0;
  const shipVal = parseInt(shippingCost, 10) || 0;
  const ppnVal = parseInt(ppnAmount, 10) || 0;
  const sellVal = parseInt(sellingPrice, 10) || 0;

  const computedHpp = React.useMemo(
    () =>
      calculateEffectiveUnitHpp({
        purchasePrice: buyVal,
        purchaseDiscount: discVal,
        shippingCost: shipVal,
        ppnAmount: ppnVal,
      }),
    [buyVal, discVal, shipVal, ppnVal]
  );

  const computedMargin = React.useMemo(
    () =>
      calculateItemMargin({
        hppUnitCost: computedHpp,
        sellingPrice: sellVal,
      }),
    [computedHpp, sellVal]
  );

  // Item terdaftar di lokasi tujuan saat ini
  const targetRegisteredItems = React.useMemo(() => {
    const q = searchTable.trim().toLowerCase();
    const base =
      targetType === "central"
        ? initialData.centralIngredients.map((c) => ({
            id: c.id,
            name: c.name,
            category: c.category,
            unit: c.unit,
            currentStock: Number(c.current_stock ?? 0),
            minStock: Number(c.min_stock ?? 0),
            unitCost: Number(c.unit_cost ?? 0),
            sellingPrice: Number(c.selling_price ?? 0),
          }))
        : initialData.outletIngredients
            .filter((i) => i.outlet_id === targetOutletId)
            .map((i) => ({
              id: i.id,
              name: i.name,
              category: i.category,
              unit: i.unit,
              currentStock: Number(i.current_stock ?? 0),
              minStock: Number(i.min_stock ?? 0),
              unitCost: Number(i.unit_cost ?? 0),
              sellingPrice: Number(i.selling_price ?? 0),
            }));

    if (!q) return base;
    return base.filter(
      (i) =>
        i.name.toLowerCase().includes(q) ||
        i.category.toLowerCase().includes(q)
    );
  }, [
    targetType,
    targetOutletId,
    searchTable,
    initialData.centralIngredients,
    initialData.outletIngredients,
  ]);

  const targetLocationDisplayName =
    targetType === "central"
      ? "Gudang Umum (Pusat)"
      : outletNameById.get(targetOutletId) ?? initialData.activeOutletName;

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (inputMode === "existing" && !selectedExistingItem) {
      toast.error("Pilih bahan yang sudah ada terlebih dahulu.");
      return;
    }

    startTransition(async () => {
      const res = await submitUnifiedIngredientInputAction({
        mode: inputMode,
        targetType,
        targetOutletId: targetType === "outlet" ? targetOutletId : null,
        outletLocation,
        existingSourceType: selectedExistingItem?.sourceType ?? null,
        existingItemId: selectedExistingItem?.itemId ?? null,
        name,
        category,
        unit,
        qty: Number(qty) || 0,
        minStock: Number(minStock) || 0,
        purchasePrice: buyVal,
        purchaseDiscount: discVal,
        shippingCost: shipVal,
        ppnAmount: ppnVal,
        sellingPrice: sellVal,
        fundingSource,
        notes: notes.trim() || undefined,
      });

      if (!res.ok) {
        toast.error(res.message);
        return;
      }
      toast.success(res.message);
      if (inputMode === "manual") {
        setName("");
        setPurchaseDiscount("0");
        setShippingCost("0");
        setPpnAmount("0");
        setSellingPrice("0");
      } else {
        setQty("0");
      }
      setNotes("");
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
            <Link href="/dashboard/inventory" className="hover:text-[#1E88E5]">
              Daftar Bahan Baku
            </Link>{" "}
            &gt;{" "}
            <span className="text-slate-600 dark:text-slate-300">
              Input Bahan Baku
            </span>
          </div>
          <h1 className="text-[20px] font-bold text-slate-800 dark:text-slate-100 mt-1">
            Input Bahan Baku
          </h1>
          <p className="text-[13px] text-slate-500 dark:text-slate-400 mt-0.5">
            Input bahan baru secara manual atau ambil data bahan yang sudah ada untuk tambah stok &amp; atur harga jual.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button
            type="button"
            variant="outline"
            onClick={() => setShowCategoryModal(true)}
            className="min-h-11 gap-1.5 text-xs font-bold"
          >
            <SlidersHorizontal className="h-4 w-4 text-[#1E88E5]" />
            Master Kategori ({activeCategoryModalItems.length})
          </Button>
          <Button
            type="button"
            variant="outline"
            onClick={() => setCalcModalOpen(true)}
            className="min-h-11 gap-1.5 border-sky-300 bg-sky-50 text-xs font-bold text-sky-700 hover:bg-sky-100"
          >
            <Calculator className="h-4 w-4" />
            Hitung Manual HPP/Margin
          </Button>
          <Link href="/dashboard/inventory">
            <Button
              type="button"
              variant="outline"
              className="min-h-11 gap-1.5 text-xs font-semibold"
            >
              <ArrowLeft className="h-4 w-4" />
              Daftar Bahan Baku
            </Button>
          </Link>
        </div>
      </div>

      {!initialData.pricingSchemaReady ? (
        <div className="flex items-start gap-2 rounded-xl border-l-4 border-amber-600 bg-amber-50 dark:bg-amber-950/40 px-4 py-3 text-xs sm:text-sm text-amber-950 dark:text-amber-200">
          <AlertTriangle className="h-4 w-4 text-amber-600 shrink-0 mt-0.5" />
          <span>
            <strong>Kolom Harga Jual, Diskon, Ongkir &amp; PPN belum aktif di database.</strong>{" "}
            Jalankan migrasi{" "}
            <code className="rounded bg-amber-100 dark:bg-amber-900/60 px-1.5 py-0.5 text-xs font-bold">
              supabase/migrations/20261219000027_inventory_pricing_and_margin_columns.sql
            </code>{" "}
            di Supabase SQL Editor agar nominal Harga Jual langsung tersimpan.
          </span>
        </div>
      ) : null}

      {/* Form Terpadu Input Bahan Baku */}
      <form
        onSubmit={handleSubmit}
        className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 shadow-2xs space-y-5"
      >
        {/* Mode Switcher & Master Lokasi Tujuan */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 dark:border-slate-800 pb-4">
          <div className="inline-flex flex-wrap rounded-xl bg-slate-100 dark:bg-slate-800 p-1 gap-1">
            <button
              type="button"
              onClick={() => handleSwitchMode("manual")}
              className={`inline-flex min-h-[44px] items-center gap-1.5 rounded-lg px-4 text-xs sm:text-sm font-bold transition cursor-pointer ${
                inputMode === "manual"
                  ? "bg-white dark:bg-slate-900 text-[#1E88E5] shadow-xs"
                  : "text-slate-600 dark:text-slate-300"
              }`}
            >
              <Plus className="h-4 w-4" />
              Input Bahan Baru (Manual)
            </button>
            <button
              type="button"
              onClick={() => handleSwitchMode("existing")}
              className={`inline-flex min-h-[44px] items-center gap-1.5 rounded-lg px-4 text-xs sm:text-sm font-bold transition cursor-pointer ${
                inputMode === "existing"
                  ? "bg-white dark:bg-slate-900 text-[#1E88E5] shadow-xs"
                  : "text-slate-600 dark:text-slate-300"
              }`}
            >
              <Database className="h-4 w-4" />
              Ambil Bahan yang Sudah Ada ({allExistingOptions.length})
            </button>
          </div>

          <span className="rounded-full bg-slate-100 dark:bg-slate-800 px-3 py-1 text-xs font-semibold text-slate-600 dark:text-slate-300">
            Lokasi Tujuan: <strong>{targetLocationDisplayName}</strong> ({targetRegisteredItems.length} item)
          </span>
        </div>

        {/* Pilihan Master Lokasi Tujuan */}
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3 rounded-xl bg-slate-50 dark:bg-slate-800/50 p-3.5 border border-slate-200/80 dark:border-slate-700/60">
          <div>
            <label className="mb-1 block text-xs font-bold text-slate-700 dark:text-slate-200">
              Lokasi Tujuan (Master Lokasi) *
            </label>
            <select
              value={
                targetType === "central" ? "CENTRAL" : `OUTLET:${targetOutletId}`
              }
              disabled={!canManageCentral && initialData.outlets.length <= 1}
              onChange={(e) => {
                const val = e.target.value;
                if (val === "CENTRAL") {
                  setTargetType("central");
                } else {
                  setTargetType("outlet");
                  setTargetOutletId(val.replace("OUTLET:", ""));
                }
              }}
              className="min-h-11 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 text-sm font-semibold text-slate-900 dark:text-slate-100"
            >
              {canManageCentral && (
                <option value="CENTRAL">Gudang Umum (Pusat)</option>
              )}
              {(canManageCentral
                ? initialData.outlets
                : initialData.outlets.filter(
                    (o) => o.id === initialData.activeOutletId
                  )
              ).map((o) => (
                <option key={o.id} value={`OUTLET:${o.id}`}>
                  Outlet: {o.name}
                </option>
              ))}
            </select>
          </div>

          {targetType === "outlet" ? (
            <>
              <div>
                <label className="mb-1 block text-xs font-bold text-slate-700 dark:text-slate-200">
                  Sub-Lokasi Penyimpanan Outlet
                </label>
                <select
                  value={outletLocation}
                  onChange={(e) =>
                    setOutletLocation(e.target.value as WarehouseLocation)
                  }
                  className="min-h-11 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 text-sm font-semibold text-slate-900 dark:text-slate-100"
                >
                  {WAREHOUSE_LOCATIONS.map((loc) => (
                    <option key={loc} value={loc}>
                      {loc}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="mb-1 block text-xs font-bold text-slate-700 dark:text-slate-200">
                  Sumber Pencatatan Stok Masuk
                </label>
                <select
                  value={fundingSource}
                  onChange={(e) =>
                    setFundingSource(
                      e.target.value as
                        | "penyesuaian"
                        | "belanja_tunai"
                        | "belanja_transfer"
                    )
                  }
                  className="min-h-11 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 text-sm text-slate-900 dark:text-slate-100"
                >
                  <option value="penyesuaian">Stok Awal / Penyesuaian (Non-Kas)</option>
                  <option value="belanja_tunai">Belanja Tunai (Catat Kas)</option>
                  <option value="belanja_transfer">Belanja Transfer (Catat Bank)</option>
                </select>
              </div>
            </>
          ) : (
            <div className="sm:col-span-1 lg:col-span-2 flex items-center text-xs text-slate-600 dark:text-slate-300">
              Barang akan disimpan ke master <strong>Gudang Umum (Pusat)</strong> sehingga otomatis tersedia untuk pemetaan outlet dan menu <strong>Mutasi / Transfer Stok</strong>.
            </div>
          )}
        </div>

        {/* Selector Bahan Lama saat mode "existing" */}
        {inputMode === "existing" && (
          <div className="rounded-xl border border-sky-200 dark:border-sky-800 bg-sky-50/70 dark:bg-sky-950/30 p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="text-xs font-bold text-sky-900 dark:text-sky-200">
                Pilih Bahan Lama (Data lama otomatis terisi ke form di bawah)
              </div>
              <div className="relative w-full sm:w-64">
                <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
                <Input
                  value={existingSearch}
                  onChange={(e) => setExistingSearch(e.target.value)}
                  placeholder="Cari bahan atau outlet..."
                  className="min-h-10 bg-white dark:bg-slate-900 pl-8 text-xs"
                />
              </div>
            </div>

            <select
              value={selectedExistingKey}
              onChange={(e) => {
                const picked = allExistingOptions.find(
                  (o) => o.key === e.target.value
                );
                if (picked) applyExistingItemData(picked);
              }}
              className="min-h-11 w-full rounded-lg border border-sky-300 dark:border-sky-700 bg-white dark:bg-slate-900 px-3 text-sm font-semibold text-slate-900 dark:text-slate-100"
              required
            >
              <option value="">-- Pilih Bahan yang Sudah Ada --</option>
              {canManageCentral &&
                filteredExistingOptions.some((o) => o.sourceType === "central") && (
                  <optgroup label="Gudang Umum (Pusat)">
                    {filteredExistingOptions
                      .filter((o) => o.sourceType === "central")
                      .map((o) => (
                        <option key={o.key} value={o.key}>
                          {o.name} [{o.category}] — Stok: {formatStockQty(o.currentStock)}{" "}
                          {o.unit} | HPP: {formatRupiah(o.unitCost)}
                        </option>
                      ))}
                  </optgroup>
                )}
              {(canManageCentral
                ? initialData.outlets
                : initialData.outlets.filter(
                    (o) => o.id === initialData.activeOutletId
                  )
              ).map((out) => {
                const items = filteredExistingOptions.filter(
                  (o) => o.sourceType === "outlet" && o.outletId === out.id
                );
                if (items.length === 0) return null;
                return (
                  <optgroup key={out.id} label={`Outlet: ${out.name}`}>
                    {items.map((o) => (
                      <option key={o.key} value={o.key}>
                        {o.name} [{o.category}] — Stok: {formatStockQty(o.currentStock)}{" "}
                        {o.unit} | HPP: {formatRupiah(o.unitCost)}
                      </option>
                    ))}
                  </optgroup>
                );
              })}
            </select>

            {selectedExistingItem && (
              <div className="flex flex-wrap items-center gap-3 text-xs text-slate-700 dark:text-slate-300">
                <span>
                  Sumber data: <strong>{selectedExistingItem.locationLabel}</strong>
                </span>
                <span>
                  Stok tercatat:{" "}
                  <strong>
                    {formatStockQty(selectedExistingItem.currentStock)}{" "}
                    {selectedExistingItem.unit}
                  </strong>
                </span>
                {((targetType === "central" &&
                  selectedExistingItem.sourceType !== "central") ||
                  (targetType === "outlet" &&
                    selectedExistingItem.outletId !== targetOutletId)) && (
                  <span className="rounded bg-amber-100 dark:bg-amber-900/50 px-2 py-0.5 font-semibold text-amber-900 dark:text-amber-200">
                    Data disalin ke {targetLocationDisplayName} sebagai bahan lokasi tujuan
                  </span>
                )}
              </div>
            )}
          </div>
        )}

        {/* Grid Input Lengkap (sesuai struktur HPP, Diskon, Ongkir, PPN, Harga Jual, Margin) */}
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-6">
          <div className="lg:col-span-2">
            <label
              htmlFor="ingredient-name"
              className="mb-1 block text-xs font-semibold text-slate-600 dark:text-slate-300"
            >
              Nama Bahan *
            </label>
            <Input
              id="ingredient-name"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Contoh: Susu UHT Full Cream"
              className="min-h-11"
              required
            />
          </div>

          <div>
            <label
              htmlFor="ingredient-category"
              className="mb-1 block text-xs font-semibold text-slate-600 dark:text-slate-300"
            >
              Kategori *
            </label>
            <select
              id="ingredient-category"
              value={category}
              onChange={(e) => setCategory(e.target.value)}
              className="min-h-11 w-full rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 text-sm text-slate-900 dark:text-slate-100"
            >
              {categorySelectOptions.map((catName) => (
                <option key={catName} value={catName}>
                  {catName}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label
              htmlFor="ingredient-unit"
              className="mb-1 block text-xs font-semibold text-slate-600 dark:text-slate-300"
            >
              Satuan *
            </label>
            <select
              id="ingredient-unit"
              value={unit}
              onChange={(e) => setUnit(e.target.value as IngredientUnit)}
              className="min-h-11 w-full rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 text-sm text-slate-900 dark:text-slate-100"
            >
              {WAREHOUSE_UNITS.map((unitOption) => (
                <option key={unitOption} value={unitOption}>
                  {unitOption}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label
              htmlFor="ingredient-qty"
              className="mb-1 block text-xs font-semibold text-slate-600 dark:text-slate-300"
            >
              {inputMode === "existing" ? "Jumlah Tambah Stok" : "Stok Awal"}
            </label>
            <Input
              id="ingredient-qty"
              type="number"
              step="0.001"
              min="0"
              value={qty}
              onChange={(e) => setQty(e.target.value)}
              className="min-h-11"
              required
            />
          </div>

          <div>
            <label
              htmlFor="ingredient-min-stock"
              className="mb-1 block text-xs font-semibold text-slate-600 dark:text-slate-300"
            >
              Batas Minimum
            </label>
            <Input
              id="ingredient-min-stock"
              type="number"
              step="0.001"
              min="0"
              value={minStock}
              onChange={(e) => setMinStock(e.target.value)}
              className="min-h-11"
              required
            />
          </div>

          <div>
            <label
              htmlFor="ingredient-purchase-price"
              className="mb-1 block text-xs font-semibold text-slate-600 dark:text-slate-300"
            >
              Harga Beli / Satuan (Rp)
            </label>
            <Input
              id="ingredient-purchase-price"
              type="number"
              min="0"
              value={purchasePrice}
              onChange={(e) => setPurchasePrice(e.target.value)}
              className="min-h-11"
              required
            />
          </div>

          <div>
            <label
              htmlFor="ingredient-discount"
              className="mb-1 block text-xs font-semibold text-slate-600 dark:text-slate-300"
            >
              Diskon Pembelian (Rp)
            </label>
            <Input
              id="ingredient-discount"
              type="number"
              min="0"
              value={purchaseDiscount}
              onChange={(e) => setPurchaseDiscount(e.target.value)}
              className="min-h-11"
            />
          </div>

          <div>
            <label
              htmlFor="ingredient-shipping"
              className="mb-1 block text-xs font-semibold text-slate-600 dark:text-slate-300"
            >
              Ongkir / Satuan (Rp)
            </label>
            <Input
              id="ingredient-shipping"
              type="number"
              min="0"
              value={shippingCost}
              onChange={(e) => setShippingCost(e.target.value)}
              className="min-h-11"
            />
          </div>

          <div>
            <div className="mb-1 flex items-center justify-between gap-1">
              <label
                htmlFor="ingredient-ppn"
                className="block text-xs font-semibold text-slate-600 dark:text-slate-300"
              >
                PPN / Satuan (Rp)
              </label>
              <button
                type="button"
                onClick={() =>
                  setPpnAmount(
                    String(Math.round(Math.max(0, buyVal - discVal) * 0.11))
                  )
                }
                className="text-[11px] font-bold text-[#0284C7] hover:underline cursor-pointer"
              >
                +11%
              </button>
            </div>
            <Input
              id="ingredient-ppn"
              type="number"
              min="0"
              value={ppnAmount}
              onChange={(e) => setPpnAmount(e.target.value)}
              className="min-h-11"
            />
          </div>

          <div>
            <label
              htmlFor="ingredient-selling-price"
              className="mb-1 block text-xs font-semibold text-slate-600 dark:text-slate-300"
            >
              Harga Jual (Rp)
            </label>
            <Input
              id="ingredient-selling-price"
              type="number"
              min="0"
              value={sellingPrice}
              onChange={(e) => setSellingPrice(e.target.value)}
              className="min-h-11"
            />
          </div>

          <div className="rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/50 px-3 py-2 flex flex-col justify-center">
            <span className="text-xs font-bold text-sky-700 dark:text-sky-400">
              HPP: {formatRupiah(computedHpp)}
            </span>
            <span
              className={`text-[11px] font-bold ${
                computedMargin.marginAmount >= 0
                  ? "text-emerald-600"
                  : "text-rose-600"
              }`}
            >
              Margin: {formatRupiah(computedMargin.marginAmount)} (
              {computedMargin.marginPercent}%)
            </span>
          </div>
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-12 items-end">
          <div className="sm:col-span-8">
            <label
              htmlFor="ingredient-notes"
              className="mb-1 block text-xs font-semibold text-slate-600 dark:text-slate-300"
            >
              Catatan Input (Opsional)
            </label>
            <Input
              id="ingredient-notes"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Contoh: Restock mingguan / update harga supplier terbaru"
              className="min-h-11"
            />
          </div>
          <div className="sm:col-span-4 flex justify-end">
            <Button
              type="submit"
              disabled={isPending}
              className="min-h-11 w-full bg-blue-600 px-5 font-bold text-white hover:bg-blue-700"
            >
              {isPending
                ? "Menyimpan..."
                : inputMode === "existing"
                  ? "Simpan Tambah Stok & Harga"
                  : "+ Simpan Bahan Baku"}
            </Button>
          </div>
        </div>
      </form>

      {/* Daftar Ringkas Bahan di Lokasi Tujuan */}
      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 shadow-2xs space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h3 className="flex items-center gap-2 text-sm sm:text-base font-bold text-slate-900 dark:text-slate-100">
            <Boxes className="h-4 w-4 text-[#1E88E5]" />
            <span>
              Daftar Bahan di {targetLocationDisplayName} ({targetRegisteredItems.length})
            </span>
          </h3>
          <div className="relative w-full sm:w-72">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <Input
              value={searchTable}
              onChange={(e) => setSearchTable(e.target.value)}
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
                <th className="px-4 py-2.5 text-right">HPP Modal</th>
                <th className="px-4 py-2.5 text-right">Harga Jual</th>
                <th className="px-4 py-2.5 text-right">Aksi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {targetRegisteredItems.length === 0 ? (
                <tr>
                  <td
                    colSpan={8}
                    className="px-4 py-8 text-center text-xs text-slate-500 dark:text-slate-400"
                  >
                    {searchTable.trim()
                      ? `Tidak ada bahan yang cocok dengan "${searchTable.trim()}".`
                      : `Belum ada bahan terdaftar di ${targetLocationDisplayName}.`}
                  </td>
                </tr>
              ) : (
                targetRegisteredItems.map((ing) => (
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
                      {formatStockQty(ing.currentStock)}
                    </td>
                    <td className="px-4 py-2.5 text-right tabular-nums text-slate-500 dark:text-slate-400">
                      {formatStockQty(ing.minStock)}
                    </td>
                    <td className="px-4 py-2.5 text-right tabular-nums">
                      {formatRupiah(ing.unitCost)}
                    </td>
                    <td className="px-4 py-2.5 text-right tabular-nums font-semibold">
                      {ing.sellingPrice > 0
                        ? formatRupiah(ing.sellingPrice)
                        : "-"}
                    </td>
                    <td className="px-4 py-2.5 text-right">
                      <button
                        type="button"
                        onClick={() => {
                          const key =
                            targetType === "central"
                              ? `central:${ing.id}`
                              : `outlet:${ing.id}`;
                          const match = allExistingOptions.find(
                            (o) => o.key === key
                          );
                          if (match) {
                            setInputMode("existing");
                            applyExistingItemData(match);
                            window.scrollTo({ top: 0, behavior: "smooth" });
                          }
                        }}
                        className="rounded-lg border border-sky-200 bg-sky-50 px-2.5 py-1 text-xs font-bold text-sky-700 hover:bg-sky-100 cursor-pointer"
                      >
                        Ambil Data
                      </button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      <InventoryCategoryModal
        open={showCategoryModal}
        onClose={() => setShowCategoryModal(false)}
        scope="ingredient"
        centralMode={targetType === "central"}
        outletId={targetType === "outlet" ? targetOutletId : null}
        title={
          targetType === "central"
            ? "Master Kategori — Gudang Umum (Pusat)"
            : `Master Kategori — ${targetLocationDisplayName}`
        }
        subtitle="Tambah, edit, atau hapus kategori bahan baku sesuai lokasi tujuan."
        categories={activeCategoryModalItems}
        onCreated={(createdName) => setCategory(createdName)}
      />

      <HppMarginCalculatorModal
        open={calcModalOpen}
        onClose={() => setCalcModalOpen(false)}
      />
    </div>
  );
}
