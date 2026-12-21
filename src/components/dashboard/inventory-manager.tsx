"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  AlertTriangle,
  ArrowDownCircle,
  ArrowUpCircle,
  Boxes,
  Calculator,
  Check,
  Edit3,
  FileSpreadsheet,
  History,
  Plus,
  RefreshCw,
  SlidersHorizontal,
  Trash2,
  UtensilsCrossed,
  X,
} from "lucide-react";
import { toast } from "sonner";
import { HppMarginCalculatorModal } from "@/components/inventory/hpp-margin-calculator-modal";
import { InventoryCategoryModal } from "@/components/shared/inventory-category-modal";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  calculateEffectiveUnitHpp,
  calculateItemMargin,
  OUTLET_MOVEMENT_LABELS,
  WAREHOUSE_UNITS,
} from "@/lib/central-warehouse";
import { formatDateTimeWIB, toWibDateString } from "@/lib/datetime";
import {
  WAREHOUSE_LOCATIONS,
  computeStorageStockDiscrepancy,
} from "@/lib/inventory-sync";
import { formatRupiah, roundRupiah } from "@/lib/money";
import type { IngredientUnit, WarehouseLocation } from "@/lib/types/database";
import {
  createIngredientAction,
  deleteIngredientAction,
  deleteManualStockMovementAction,
  recordManualStockInAction,
  recordManualStockOutAction,
  saveProductRecipeAction,
  syncIngredientStorageStockAction,
  updateIngredientAction,
  updateManualStockMovementAction,
  type InventoryPageData,
} from "@/server/inventory";

export function InventoryManager({
  initialData,
  initialAction,
}: {
  initialData: InventoryPageData;
  initialAction?: string;
}) {
  const router = useRouter();
  const addIngredientFormRef = React.useRef<HTMLFormElement | null>(null);
  const addIngredientNameInputRef = React.useRef<HTMLInputElement | null>(null);
  const [activeTab, setActiveTab] = React.useState<
    "stock" | "recipes" | "movements"
  >("stock");
  const [isPending, startTransition] = React.useTransition();

  // Form tambah bahan baku
  const [name, setName] = React.useState("");
  const [category, setCategory] = React.useState(
    initialData.categories[0]?.name ?? "Sayur & Bumbu"
  );
  const [showCategoryModal, setShowCategoryModal] = React.useState(false);
  const [unit, setUnit] = React.useState<IngredientUnit>("kg");
  const [currentStock, setCurrentStock] = React.useState("10");
  const [minStock, setMinStock] = React.useState("5");
  const [unitCost, setUnitCost] = React.useState("25000");
  const [purchaseDiscount, setPurchaseDiscount] = React.useState("0");
  const [shippingCost, setShippingCost] = React.useState("0");
  const [ppnAmount, setPpnAmount] = React.useState("0");
  const [sellingPrice, setSellingPrice] = React.useState("0");
  const [calcModalOpen, setCalcModalOpen] = React.useState(false);

  React.useEffect(() => {
    if (initialAction === "input") {
      setActiveTab("stock");
      const timer = setTimeout(() => {
        addIngredientFormRef.current?.scrollIntoView({
          behavior: "smooth",
          block: "center",
        });
        addIngredientNameInputRef.current?.focus();
      }, 120);
      router.replace("/dashboard/inventory", { scroll: false });
      return () => clearTimeout(timer);
    }
  }, [initialAction, router]);

  // Input cepat Stok Masuk / Keluar Gudang
  const [stockIoMode, setStockIoMode] = React.useState<"in" | "out">("in");
  const [stockIoIngredientId, setStockIoIngredientId] = React.useState<string>(
    initialData.ingredients[0]?.id ?? ""
  );
  const [stockIoLocation, setStockIoLocation] =
    React.useState<WarehouseLocation>("Gudang Utama");
  const [stockIoQty, setStockIoQty] = React.useState("1");
  const [stockIoUnitCost, setStockIoUnitCost] = React.useState<string>(() =>
    String(initialData.ingredients[0]?.unit_cost ?? 0)
  );
  const [stockIoFunding, setStockIoFunding] = React.useState<
    "belanja_tunai" | "belanja_transfer" | "penyesuaian"
  >("belanja_tunai");
  const [stockIoOutReason, setStockIoOutReason] = React.useState<
    | "Pemakaian Dapur / Bar"
    | "R&D / Tester"
    | "Konsumsi Internal"
    | "Penyesuaian Keluar"
  >("Pemakaian Dapur / Bar");
  const [stockIoDate, setStockIoDate] = React.useState<string>(() =>
    toWibDateString()
  );
  const [stockIoNotes, setStockIoNotes] = React.useState("");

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

  // Edit & Hapus Mutasi Stok Manual
  const [editingMovId, setEditingMovId] = React.useState<string | null>(null);
  const [editMovLocation, setEditMovLocation] =
    React.useState<WarehouseLocation>("Gudang Utama");
  const [editMovQty, setEditMovQty] = React.useState("1");
  const [editMovUnitCost, setEditMovUnitCost] = React.useState("0");
  const [editMovNotes, setEditMovNotes] = React.useState("");
  const [confirmDeleteMovId, setConfirmDeleteMovId] = React.useState<
    string | null
  >(null);

  React.useEffect(() => {
    if (
      initialData.ingredients.length > 0 &&
      !initialData.ingredients.some((i) => i.id === stockIoIngredientId)
    ) {
      const first = initialData.ingredients[0]!;
      setStockIoIngredientId(first.id);
      setStockIoUnitCost(String(first.unit_cost));
    }
  }, [initialData.ingredients, stockIoIngredientId]);

  // Editor Resep (BOM)
  const [selectedProductId, setSelectedProductId] = React.useState<string>(
    initialData.products[0]?.id ?? ""
  );
  const [recipeDraft, setRecipeDraft] = React.useState<
    Array<{ ingredientId: string; qtyPerPortion: string }>
  >([]);

  React.useEffect(() => {
    if (!selectedProductId) return;
    const existing = initialData.recipes
      .filter((r) => r.product_id === selectedProductId)
      .map((r) => ({
        ingredientId: r.ingredient_id,
        qtyPerPortion: String(r.qty_per_portion),
      }));
    setRecipeDraft(existing);
  }, [selectedProductId, initialData.recipes]);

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

  function handleCreateIngredient(e: React.FormEvent) {
    e.preventDefault();
    const buyVal = parseInt(unitCost, 10) || 0;
    const discVal = parseInt(purchaseDiscount, 10) || 0;
    const shipVal = parseInt(shippingCost, 10) || 0;
    const ppnVal = parseInt(ppnAmount, 10) || 0;
    const sellVal = parseInt(sellingPrice, 10) || 0;
    const computedHpp = calculateEffectiveUnitHpp({
      purchasePrice: buyVal,
      purchaseDiscount: discVal,
      shippingCost: shipVal,
      ppnAmount: ppnVal,
    });
    startTransition(async () => {
      const res = await createIngredientAction({
        name,
        category,
        unit,
        currentStock: Number(currentStock) || 0,
        minStock: Number(minStock) || 0,
        unitCost: computedHpp,
        purchasePrice: buyVal,
        purchaseDiscount: discVal,
        shippingCost: shipVal,
        ppnAmount: ppnVal,
        sellingPrice: sellVal,
      });
      if (!res.ok) {
        toast.error(res.message);
        return;
      }
      toast.success(res.message);
      setName("");
      setPurchaseDiscount("0");
      setShippingCost("0");
      setPpnAmount("0");
      setSellingPrice("0");
      router.refresh();
    });
  }

  function handleSubmitStockIo(e: React.FormEvent) {
    e.preventDefault();
    const qtyVal = Number(stockIoQty) || 0;
    if (!stockIoIngredientId || qtyVal <= 0) {
      toast.error("Pilih bahan baku & isi jumlah stok (> 0).");
      return;
    }
    startTransition(async () => {
      const res =
        stockIoMode === "in"
          ? await recordManualStockInAction({
              ingredientId: stockIoIngredientId,
              location: stockIoLocation,
              qty: qtyVal,
              unitCost:
                stockIoUnitCost.trim() !== ""
                  ? parseInt(stockIoUnitCost, 10) || 0
                  : undefined,
              fundingSource: stockIoFunding,
              entryDate: stockIoDate,
              notes: stockIoNotes.trim() || "Restock masuk gudang",
            })
          : await recordManualStockOutAction({
              ingredientId: stockIoIngredientId,
              location: stockIoLocation,
              qty: qtyVal,
              reasonCategory: stockIoOutReason,
              entryDate: stockIoDate,
              notes: stockIoNotes.trim() || stockIoOutReason,
            });
      if (!res.ok) {
        toast.error(res.message);
        return;
      }
      toast.success(res.message);
      setStockIoNotes("");
      setStockIoQty("1");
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

  function handleStartEditMovement(m: InventoryPageData["movements"][number]) {
    setEditingMovId(m.id);
    setEditMovLocation(
      (m.location as WarehouseLocation | null | undefined) ?? "Gudang Utama"
    );
    setEditMovQty(String(Math.abs(m.qty_delta)));
    setEditMovUnitCost(String(m.unit_cost ?? 0));
    setEditMovNotes((m.notes ?? "").replace(/^\[[^\]]+\]\s*/, ""));
    setConfirmDeleteMovId(null);
  }

  function handleSaveEditMovement(id: string) {
    startTransition(async () => {
      const res = await updateManualStockMovementAction({
        id,
        location: editMovLocation,
        qty: Number(editMovQty) || 0,
        unitCost: parseInt(editMovUnitCost, 10) || 0,
        notes: editMovNotes.trim() || "Koreksi mutasi manual",
      });
      if (!res.ok) {
        toast.error(res.message);
        return;
      }
      toast.success(res.message);
      setEditingMovId(null);
      router.refresh();
    });
  }

  function handleDeleteMovement(id: string) {
    startTransition(async () => {
      const res = await deleteManualStockMovementAction({ id });
      if (!res.ok) {
        toast.error(res.message);
        return;
      }
      toast.success(res.message);
      setConfirmDeleteMovId(null);
      router.refresh();
    });
  }

  function handleAddRecipeRow() {
    const firstIng = initialData.ingredients[0];
    if (!firstIng) return;
    setRecipeDraft((prev) => [
      ...prev,
      { ingredientId: firstIng.id, qtyPerPortion: "0.1" },
    ]);
  }

  function handleSaveRecipe() {
    if (!selectedProductId) return;
    startTransition(async () => {
      const validItems = recipeDraft
        .map((r) => ({
          ingredientId: r.ingredientId,
          qtyPerPortion: Number(r.qtyPerPortion),
        }))
        .filter((r) => r.ingredientId && r.qtyPerPortion > 0);

      const res = await saveProductRecipeAction({
        productId: selectedProductId,
        items: validItems,
      });
      if (!res.ok) {
        toast.error(res.message);
        return;
      }
      toast.success(res.message);
      router.refresh();
    });
  }

  const selectedProduct = initialData.products.find(
    (p) => p.id === selectedProductId
  );
  const draftCogs = roundRupiah(
    recipeDraft.reduce((sum, row) => {
      const ing = initialData.ingredients.find(
        (i) => i.id === row.ingredientId
      );
      return sum + (Number(row.qtyPerPortion) || 0) * (ing?.unit_cost ?? 0);
    }, 0)
  );

  const categoryOptions = React.useMemo(() => {
    const names = initialData.categories.map((c) => c.name);
    if (category && !names.includes(category)) {
      names.unshift(category);
    }
    return names;
  }, [initialData.categories, category]);

  React.useEffect(() => {
    if (
      initialData.categories.length > 0 &&
      !initialData.categories.some((c) => c.name === category)
    ) {
      setCategory(initialData.categories[0]!.name);
    }
  }, [initialData.categories, category]);

  return (
    <div className="space-y-5 bg-[#F4F7FA] dark:bg-slate-950 -m-4 md:-m-6 p-4 md:p-6 min-h-screen font-sans text-slate-800 dark:text-slate-100">
      {/* Breadcrumb & Header ala ESB POSLite */}
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <div className="text-[12px] text-slate-400 font-medium">
            <Link href="/dashboard" className="hover:text-[#1E88E5]">
              Beranda
            </Link>{" "}
            &gt;{" "}
            <span className="text-slate-600 dark:text-slate-300">
              Bahan Baku &amp; Resep (BOM)
            </span>
          </div>
          <h1 className="text-[20px] font-bold text-slate-800 dark:text-slate-100 mt-1">
            Bahan Baku Gudang &amp; Resep Menu (BOM)
          </h1>
          <p className="text-[13px] text-slate-500 dark:text-slate-400 mt-0.5">
            Kelola stok bahan baku, komposisi resep per porsi (auto-deduct saat pesanan dibayar), dan kartu mutasi stok.
          </p>
        </div>

        <Link href="/dashboard/inventory/tambah">
          <Button
            type="button"
            className="min-h-11 gap-1.5 bg-blue-600 text-xs font-semibold text-white hover:bg-blue-700"
          >
            <Plus className="h-4 w-4" />
            Tambah Bahan Baku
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

      {/* Tabs + Aksi Cepat Export & Kalkulator HPP */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-3 pt-2 rounded-t-xl shadow-2xs">
        <div className="flex flex-wrap gap-2">
          {[
            {
              id: "stock",
              label: "Daftar Bahan Baku & Stok",
              icon: <Boxes className="h-4 w-4" />,
            },
            {
              id: "recipes",
              label: "Resep Menu (BOM) & HPP Auto-Deduct",
              icon: <UtensilsCrossed className="h-4 w-4" />,
            },
            {
              id: "movements",
              label: "Kartu Stok (Riwayat Mutasi)",
              icon: <History className="h-4 w-4" />,
            },
          ].map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() =>
                setActiveTab(t.id as "stock" | "recipes" | "movements")
              }
              className={`flex items-center gap-2 border-b-2 px-4 py-2.5 text-[13px] font-semibold transition-colors cursor-pointer ${
                activeTab === t.id
                  ? "border-[#1E88E5] text-[#1E88E5] dark:text-sky-400"
                  : "border-transparent text-slate-500 hover:text-[#1E88E5] dark:text-slate-400 dark:hover:text-sky-400"
              }`}
            >
              {t.icon}
              <span>{t.label}</span>
            </button>
          ))}
        </div>
        <div className="flex flex-wrap items-center gap-2 pb-2">
          <button
            type="button"
            onClick={() => setCalcModalOpen(true)}
            className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border border-sky-300 bg-sky-50 px-3 text-xs font-bold text-sky-700 hover:bg-sky-100 cursor-pointer"
          >
            <Calculator className="h-3.5 w-3.5" />
            Hitung Manual HPP/Margin
          </button>
          <a
            href="/api/export/inventory?scope=outlet&dataset=master"
            className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border border-emerald-300 bg-emerald-50 px-3 text-xs font-bold text-emerald-800 hover:bg-emerald-100"
          >
            <FileSpreadsheet className="h-3.5 w-3.5" />
            Export Excel (.xlsx)
          </a>
        </div>
      </div>

      {activeTab === "stock" ? (
        <div className="space-y-6">
          {/* Panel Simpel Input Stok Masuk & Stok Keluar Gudang */}
          <form
            onSubmit={handleSubmitStockIo}
            className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 shadow-xs space-y-4"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="text-base font-bold text-slate-900 dark:text-slate-100">
                  Input Cepat Stok Masuk &amp; Stok Keluar Gudang
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Otomatis memperbarui Stok Total, lokasi Gudang/Dapur/Bar, Kartu Stok, &amp; Laporan Keuangan.
                </p>
              </div>
              <div className="flex items-center gap-1.5">
                <Button
                  type="button"
                  size="sm"
                  variant={stockIoMode === "in" ? "default" : "outline"}
                  onClick={() => setStockIoMode("in")}
                  className={`min-h-10 text-xs font-bold ${
                    stockIoMode === "in"
                      ? "bg-emerald-600 text-white hover:bg-emerald-700"
                      : ""
                  }`}
                >
                  <ArrowDownCircle className="mr-1.5 h-3.5 w-3.5" />
                  Stok Masuk
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant={stockIoMode === "out" ? "default" : "outline"}
                  onClick={() => setStockIoMode("out")}
                  className={`min-h-10 text-xs font-bold ${
                    stockIoMode === "out"
                      ? "bg-rose-600 text-white hover:bg-rose-700"
                      : ""
                  }`}
                >
                  <ArrowUpCircle className="mr-1.5 h-3.5 w-3.5" />
                  Stok Keluar
                </Button>
              </div>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-6">
              <div className="lg:col-span-2">
                <label className="mb-1 block text-xs font-semibold text-slate-600 dark:text-slate-300">
                  Bahan Baku
                </label>
                <select
                  value={stockIoIngredientId}
                  onChange={(e) => {
                    const nextId = e.target.value;
                    setStockIoIngredientId(nextId);
                    const found = initialData.ingredients.find(
                      (i) => i.id === nextId
                    );
                    if (found) {
                      setStockIoUnitCost(String(found.unit_cost));
                    }
                  }}
                  className="h-10 w-full rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 text-sm text-slate-900 dark:text-slate-100"
                >
                  {initialData.ingredients.map((ing) => (
                    <option key={ing.id} value={ing.id}>
                      {ing.name} (Total: {ing.current_stock} {ing.unit})
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-600 dark:text-slate-300">
                  Lokasi {stockIoMode === "in" ? "Tujuan" : "Asal"}
                </label>
                <select
                  value={stockIoLocation}
                  onChange={(e) =>
                    setStockIoLocation(e.target.value as WarehouseLocation)
                  }
                  className="h-10 w-full rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 text-sm text-slate-900 dark:text-slate-100"
                >
                  {WAREHOUSE_LOCATIONS.map((loc) => (
                    <option key={loc} value={loc}>
                      {loc}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-600 dark:text-slate-300">
                  Jumlah (
                  {initialData.ingredients.find(
                    (i) => i.id === stockIoIngredientId
                  )?.unit ?? "unit"}
                  )
                </label>
                <Input
                  type="number"
                  step="0.01"
                  min="0.01"
                  value={stockIoQty}
                  onChange={(e) => setStockIoQty(e.target.value)}
                  required
                  className="h-10"
                />
              </div>

              {stockIoMode === "in" ? (
                <>
                  <div>
                    <label className="mb-1 block text-xs font-semibold text-slate-600 dark:text-slate-300">
                      Harga / Satuan (Rp)
                    </label>
                    <Input
                      type="number"
                      min="0"
                      value={stockIoUnitCost}
                      onChange={(e) => setStockIoUnitCost(e.target.value)}
                      className="h-10"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-semibold text-slate-600 dark:text-slate-300">
                      Sumber Stok Masuk
                    </label>
                    <select
                      value={stockIoFunding}
                      onChange={(e) =>
                        setStockIoFunding(
                          e.target.value as
                            | "belanja_tunai"
                            | "belanja_transfer"
                            | "penyesuaian"
                        )
                      }
                      className="h-10 w-full rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 text-sm text-slate-900 dark:text-slate-100"
                    >
                      <option value="belanja_tunai">Belanja Tunai</option>
                      <option value="belanja_transfer">Belanja Transfer</option>
                      <option value="penyesuaian">Penyesuaian Masuk (Non-Kas)</option>
                    </select>
                  </div>
                </>
              ) : (
                <div className="lg:col-span-2">
                  <label className="mb-1 block text-xs font-semibold text-slate-600 dark:text-slate-300">
                    Kategori Keluar
                  </label>
                  <select
                    value={stockIoOutReason}
                    onChange={(e) =>
                      setStockIoOutReason(
                        e.target.value as
                          | "Pemakaian Dapur / Bar"
                          | "R&D / Tester"
                          | "Konsumsi Internal"
                          | "Penyesuaian Keluar"
                      )
                    }
                    className="h-10 w-full rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 text-sm text-slate-900 dark:text-slate-100"
                  >
                    <option value="Pemakaian Dapur / Bar">
                      Pemakaian Dapur / Bar Non-Resep
                    </option>
                    <option value="R&D / Tester">R&amp;D / Tester Menu</option>
                    <option value="Konsumsi Internal">Konsumsi Staf / Internal</option>
                    <option value="Penyesuaian Keluar">Penyesuaian Keluar</option>
                  </select>
                </div>
              )}
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-12">
              <div className="sm:col-span-3">
                <input
                  type="date"
                  aria-label="Tanggal mutasi stok"
                  value={stockIoDate}
                  onChange={(e) => setStockIoDate(e.target.value)}
                  className="h-10 w-full rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 text-sm text-slate-900 dark:text-slate-100"
                />
              </div>
              <div className="sm:col-span-6">
                <Input
                  value={stockIoNotes}
                  onChange={(e) => setStockIoNotes(e.target.value)}
                  placeholder={
                    stockIoMode === "in"
                      ? "Keterangan masuk (cth: Beli pasar / restock mingguan)"
                      : "Keterangan keluar (cth: Uji coba menu baru bar)"
                  }
                  required
                  className="h-10"
                />
              </div>
              <div className="sm:col-span-3 flex justify-end">
                <Button
                  type="submit"
                  disabled={isPending || initialData.ingredients.length === 0}
                  className={`h-10 w-full font-bold text-white ${
                    stockIoMode === "in"
                      ? "bg-emerald-600 hover:bg-emerald-700"
                      : "bg-rose-600 hover:bg-rose-700"
                  }`}
                >
                  {isPending
                    ? "Memproses..."
                    : stockIoMode === "in"
                      ? "+ Simpan Stok Masuk"
                      : "- Simpan Stok Keluar"}
                </Button>
              </div>
            </div>
          </form>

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
                className="min-h-10 text-xs font-semibold"
              >
                <SlidersHorizontal className="mr-1.5 h-3.5 w-3.5 text-[#1E88E5]" />
                Kelola Kategori ({initialData.categories.length})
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

          {/* Form Tambah Bahan Baku Baru */}
          <form
            id="input-barang-outlet"
            ref={addIngredientFormRef}
            onSubmit={handleCreateIngredient}
            className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 shadow-2xs"
          >
            <h3 className="mb-3 flex items-center gap-1.5 text-base font-bold text-slate-900 dark:text-slate-100">
              <Plus className="h-4 w-4 text-[#1E88E5]" />
              <span>Tambah Bahan Baku Baru</span>
            </h3>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3 lg:grid-cols-6">
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-600 dark:text-slate-300">
                  Nama Bahan
                </label>
                <Input
                  ref={addIngredientNameInputRef}
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Contoh: Susu UHT Full Cream"
                  required
                />
              </div>
              <div>
                <div className="mb-1 flex items-center justify-between gap-1">
                  <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300">
                    Kategori
                  </label>
                  <button
                    type="button"
                    onClick={() => setShowCategoryModal(true)}
                    className="text-[11px] font-bold text-[#1E88E5] hover:underline cursor-pointer"
                  >
                    + Kelola
                  </button>
                </div>
                <select
                  value={category}
                  onChange={(e) => setCategory(e.target.value)}
                  className="h-9 w-full rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 text-sm text-slate-900 dark:text-slate-100"
                >
                  {categoryOptions.map((catName) => (
                    <option key={catName} value={catName}>
                      {catName}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-600 dark:text-slate-300">
                  Satuan
                </label>
                <select
                  value={unit}
                  onChange={(e) => setUnit(e.target.value as IngredientUnit)}
                  className="h-9 w-full rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 text-sm text-slate-900 dark:text-slate-100"
                >
                  {WAREHOUSE_UNITS.map((u) => (
                    <option key={u} value={u}>
                      {u}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-600 dark:text-slate-300">
                  Stok Awal
                </label>
                <Input
                  type="number"
                  step="0.1"
                  value={currentStock}
                  onChange={(e) => setCurrentStock(e.target.value)}
                  required
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-600 dark:text-slate-300">
                  Batas Minimum
                </label>
                <Input
                  type="number"
                  step="0.1"
                  value={minStock}
                  onChange={(e) => setMinStock(e.target.value)}
                  required
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-600 dark:text-slate-300">
                  Harga Beli / Satuan (Rp)
                </label>
                <Input
                  type="number"
                  value={unitCost}
                  onChange={(e) => setUnitCost(e.target.value)}
                  required
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-600 dark:text-slate-300">
                  Diskon Pembelian (Rp)
                </label>
                <Input
                  type="number"
                  min="0"
                  value={purchaseDiscount}
                  onChange={(e) => setPurchaseDiscount(e.target.value)}
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-600 dark:text-slate-300">
                  Ongkir / Satuan (Rp)
                </label>
                <Input
                  type="number"
                  min="0"
                  value={shippingCost}
                  onChange={(e) => setShippingCost(e.target.value)}
                />
              </div>
              <div>
                <div className="mb-1 flex items-center justify-between">
                  <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300">
                    PPN / Satuan (Rp)
                  </label>
                  <button
                    type="button"
                    onClick={() =>
                      setPpnAmount(
                        String(
                          Math.round(
                            Math.max(
                              0,
                              (parseInt(unitCost, 10) || 0) -
                                (parseInt(purchaseDiscount, 10) || 0)
                            ) * 0.11
                          )
                        )
                      )
                    }
                    className="text-[10px] font-bold text-[#0284C7] hover:underline"
                  >
                    +11%
                  </button>
                </div>
                <Input
                  type="number"
                  min="0"
                  value={ppnAmount}
                  onChange={(e) => setPpnAmount(e.target.value)}
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-600 dark:text-slate-300">
                  Harga Jual (Rp)
                </label>
                <Input
                  type="number"
                  min="0"
                  value={sellingPrice}
                  onChange={(e) => setSellingPrice(e.target.value)}
                />
              </div>
              <div className="rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/50 px-3 py-1.5 flex flex-col justify-center">
                {(() => {
                  const hpp = calculateEffectiveUnitHpp({
                    purchasePrice: parseInt(unitCost, 10) || 0,
                    purchaseDiscount: parseInt(purchaseDiscount, 10) || 0,
                    shippingCost: parseInt(shippingCost, 10) || 0,
                    ppnAmount: parseInt(ppnAmount, 10) || 0,
                  });
                  const m = calculateItemMargin({
                    hppUnitCost: hpp,
                    sellingPrice: parseInt(sellingPrice, 10) || 0,
                  });
                  return (
                    <>
                      <span className="text-[11px] font-bold text-sky-700 dark:text-sky-400">
                        HPP: {formatRupiah(hpp)}
                      </span>
                      <span
                        className={`text-[10px] font-bold ${
                          m.marginAmount >= 0
                            ? "text-emerald-600"
                            : "text-rose-600"
                        }`}
                      >
                        Margin: {formatRupiah(m.marginAmount)} ({m.marginPercent}%)
                      </span>
                    </>
                  );
                })()}
              </div>
            </div>
            <div className="mt-4">
              <Button
                type="submit"
                disabled={isPending}
                className="bg-blue-600 text-white hover:bg-blue-700"
              >
                {isPending ? "Menyimpan..." : "+ Simpan Bahan Baku"}
              </Button>
            </div>
          </form>
        </div>
      ) : null}

      {activeTab === "recipes" ? (
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 shadow-2xs">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
            <div>
              <h3 className="text-base font-bold text-slate-900 dark:text-slate-100">
                Komposisi Resep Menu (Bill of Materials) &amp; Auto-Deduct
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Setiap kali produk ini terjual (status <code>PAID</code>), stok
                bahan baku di bawah ini otomatis terpotong dan HPP dicatat ke
                jurnal akuntansi.
              </p>
            </div>
          </div>

          <div className="mb-4 max-w-md">
            <label className="mb-1 block text-xs font-bold text-slate-700 dark:text-slate-300">
              Pilih Produk Menu
            </label>
            <select
              value={selectedProductId}
              onChange={(e) => setSelectedProductId(e.target.value)}
              className="h-10 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 text-sm font-semibold text-slate-900 dark:text-slate-100"
            >
              {initialData.products.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name} — Harga Jual {formatRupiah(p.price)}
                </option>
              ))}
            </select>
          </div>

          {selectedProduct ? (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center gap-4 rounded-xl bg-slate-50 dark:bg-slate-800/60 p-3.5 text-xs sm:text-sm">
                <div>
                  Harga Jual:{" "}
                  <strong className="text-slate-900 dark:text-slate-100">
                    {formatRupiah(selectedProduct.price)}
                  </strong>
                </div>
                <div>
                  HPP Resep per Porsi:{" "}
                  <strong className="text-red-600 dark:text-red-400">
                    {formatRupiah(draftCogs)}
                  </strong>
                </div>
                <div>
                  Estimasi Margin Kotor:{" "}
                  <strong className="text-emerald-700 dark:text-emerald-400">
                    {formatRupiah(selectedProduct.price - draftCogs)} (
                    {selectedProduct.price > 0
                      ? Math.round(
                          ((selectedProduct.price - draftCogs) /
                            selectedProduct.price) *
                            100
                        )
                      : 0}
                    %)
                  </strong>
                </div>
              </div>

              <div className="space-y-2.5">
                {recipeDraft.map((row, idx) => {
                  const ing = initialData.ingredients.find(
                    (i) => i.id === row.ingredientId
                  );
                  const lineCost = roundRupiah(
                    (Number(row.qtyPerPortion) || 0) * (ing?.unit_cost ?? 0)
                  );
                  return (
                    <div
                      key={idx}
                      className="flex flex-wrap items-center gap-2 rounded-lg border border-slate-200 dark:border-slate-800 p-2.5"
                    >
                      <select
                        value={row.ingredientId}
                        onChange={(e) => {
                          const next = [...recipeDraft];
                          next[idx] = {
                            ...row,
                            ingredientId: e.target.value,
                          };
                          setRecipeDraft(next);
                        }}
                        className="h-9 min-w-52 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 text-sm font-medium text-slate-900 dark:text-slate-100"
                      >
                        {initialData.ingredients.map((i) => (
                          <option key={i.id} value={i.id}>
                            {i.name} ({formatRupiah(i.unit_cost)}/{i.unit})
                          </option>
                        ))}
                      </select>

                      <Input
                        type="number"
                        step="0.01"
                        value={row.qtyPerPortion}
                        onChange={(e) => {
                          const next = [...recipeDraft];
                          next[idx] = {
                            ...row,
                            qtyPerPortion: e.target.value,
                          };
                          setRecipeDraft(next);
                        }}
                        className="w-28"
                      />
                      <span className="text-xs font-semibold text-slate-600 dark:text-slate-400">
                        {ing?.unit ?? "kg"} / porsi
                      </span>
                      <span className="ml-auto text-xs font-bold text-slate-800 dark:text-slate-200">
                        Biaya: {formatRupiah(lineCost)}
                      </span>
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={() =>
                          setRecipeDraft((prev) =>
                            prev.filter((_, i) => i !== idx)
                          )
                        }
                      >
                        Hapus
                      </Button>
                    </div>
                  );
                })}
              </div>

              <div className="flex flex-wrap gap-2">
                <Button
                  type="button"
                  variant="outline"
                  onClick={handleAddRecipeRow}
                >
                  + Tambah Bahan ke Resep
                </Button>
                <Button
                  type="button"
                  disabled={isPending}
                  onClick={handleSaveRecipe}
                  className="bg-[#1E88E5] text-white hover:bg-[#1976D2]"
                >
                  <Check className="mr-1.5 h-4 w-4" />
                  {isPending ? "Menyimpan..." : "Simpan Resep & Update HPP"}
                </Button>
              </div>
            </div>
          ) : null}
        </div>
      ) : null}

      {activeTab === "movements" ? (
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 shadow-2xs">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-base font-bold text-slate-900 dark:text-slate-100">
              Riwayat Kartu Stok Outlet (Stok Masuk, Keluar, Penjualan, PO, Opname, Transfer &amp; Waste)
            </h3>
            <Link
              href="/dashboard/inventory/kartu-stok"
              className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border border-sky-300 bg-sky-50 px-3 text-xs font-bold text-sky-700 hover:bg-sky-100"
            >
              <History className="h-3.5 w-3.5" />
              Buka Kartu Stok Lengkap &amp; Export CSV
            </Link>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-left text-xs sm:text-sm">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/80 text-xs font-bold text-slate-500 dark:text-slate-400">
                  <th className="px-3 py-2.5">Datetime (WIB)</th>
                  <th className="px-3 py-2.5">Bahan</th>
                  <th className="px-3 py-2.5">Lokasi</th>
                  <th className="px-3 py-2.5">Jenis Mutasi</th>
                  <th className="px-3 py-2.5 text-right">Stok Awal</th>
                  <th className="px-3 py-2.5 text-right">Perubahan</th>
                  <th className="px-3 py-2.5 text-right">Stok Akhir</th>
                  <th className="px-3 py-2.5 text-right">Nilai Biaya</th>
                  <th className="px-3 py-2.5">User</th>
                  <th className="px-3 py-2.5">Keterangan</th>
                  <th className="px-3 py-2.5 text-right">Aksi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {initialData.movements.length === 0 ? (
                  <tr>
                    <td
                      colSpan={11}
                      className="px-3 py-8 text-center text-slate-400"
                    >
                      Belum ada riwayat mutasi stok.
                    </td>
                  </tr>
                ) : (
                  initialData.movements.map((m) => {
                    const isEditableMovement =
                      m.movement_type === "stock_in" ||
                      m.movement_type === "stock_out";

                    if (editingMovId === m.id) {
                      return (
                        <tr
                          key={m.id}
                          className="bg-sky-50/50 dark:bg-sky-950/20"
                        >
                          <td className="px-3 py-2 text-xs text-slate-500">
                            {formatDateTimeWIB(m.created_at)}
                          </td>
                          <td className="px-3 py-2 font-bold">
                            {m.ingredient_name}
                          </td>
                          <td className="px-2 py-2">
                            <select
                              value={editMovLocation}
                              onChange={(e) =>
                                setEditMovLocation(
                                  e.target.value as WarehouseLocation
                                )
                              }
                              className="h-8 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2 text-xs"
                            >
                              {WAREHOUSE_LOCATIONS.map((loc) => (
                                <option key={loc} value={loc}>
                                  {loc}
                                </option>
                              ))}
                            </select>
                          </td>
                          <td className="px-3 py-2">
                            <span className="rounded-full bg-blue-50 dark:bg-blue-950/60 px-2.5 py-0.5 text-[11px] font-bold text-blue-700 dark:text-blue-300">
                              {m.movement_type}
                            </span>
                          </td>
                          <td className="px-2 py-2">
                            <Input
                              type="number"
                              step="0.01"
                              min="0.01"
                              value={editMovQty}
                              onChange={(e) => setEditMovQty(e.target.value)}
                              className="h-8 w-20 text-right text-xs ml-auto"
                            />
                          </td>
                          <td className="px-3 py-2 text-right font-mono text-xs text-slate-500">
                            {m.unit}
                          </td>
                          <td className="px-2 py-2">
                            {m.movement_type === "stock_in" ? (
                              <Input
                                type="number"
                                min="0"
                                value={editMovUnitCost}
                                onChange={(e) =>
                                  setEditMovUnitCost(e.target.value)
                                }
                                className="h-8 w-24 text-right text-xs ml-auto"
                              />
                            ) : (
                              <span className="text-xs text-slate-400">
                                {formatRupiah(m.total_cost)}
                              </span>
                            )}
                          </td>
                          <td className="px-2 py-2">
                            <Input
                              value={editMovNotes}
                              onChange={(e) => setEditMovNotes(e.target.value)}
                              className="h-8 text-xs"
                            />
                          </td>
                          <td className="px-2 py-2 text-right">
                            <div className="inline-flex gap-1">
                              <Button
                                type="button"
                                size="sm"
                                disabled={isPending}
                                onClick={() => handleSaveEditMovement(m.id)}
                                className="h-8 bg-emerald-600 px-2 text-xs text-white hover:bg-emerald-700"
                              >
                                Simpan
                              </Button>
                              <Button
                                type="button"
                                size="sm"
                                variant="ghost"
                                onClick={() => setEditingMovId(null)}
                                className="h-8 px-1.5 text-xs"
                              >
                                <X className="h-3.5 w-3.5" />
                              </Button>
                            </div>
                          </td>
                        </tr>
                      );
                    }

                    return (
                      <tr key={m.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/60">
                        <td className="px-3 py-2 text-xs text-slate-500 dark:text-slate-400">
                          {formatDateTimeWIB(m.created_at)}
                        </td>
                        <td className="px-3 py-2 font-bold text-slate-900 dark:text-slate-100">
                          {m.ingredient_name}
                        </td>
                        <td className="px-3 py-2 text-xs text-slate-600 dark:text-slate-300">
                          {m.location ?? "—"}
                        </td>
                        <td className="px-3 py-2">
                          <span
                            className={`rounded-full px-2.5 py-0.5 text-[11px] font-bold ${
                              m.movement_type === "stock_in"
                                ? "bg-emerald-50 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300"
                                : m.movement_type === "stock_out"
                                  ? "bg-rose-50 text-rose-700 dark:bg-rose-950/60 dark:text-rose-300"
                                  : "bg-blue-50 text-blue-700 dark:bg-blue-950/60 dark:text-blue-300"
                            }`}
                          >
                            {OUTLET_MOVEMENT_LABELS[m.movement_type] ??
                              m.movement_type}
                          </span>
                        </td>
                        <td className="px-3 py-2 text-right text-xs text-slate-500">
                          {m.stock_before} {m.unit}
                        </td>
                        <td
                          className={`px-3 py-2 text-right font-bold ${
                            m.qty_delta < 0 ? "text-red-600 dark:text-red-400" : "text-emerald-600 dark:text-emerald-400"
                          }`}
                        >
                          {m.qty_delta > 0 ? `+${m.qty_delta}` : m.qty_delta}{" "}
                          {m.unit}
                        </td>
                        <td className="px-3 py-2 text-right font-mono">
                          {m.stock_after} {m.unit}
                        </td>
                        <td className="px-3 py-2 text-right font-semibold">
                          {formatRupiah(m.total_cost)}
                        </td>
                        <td className="px-3 py-2 text-xs font-semibold text-slate-700 dark:text-slate-300">
                          {m.created_by_name ?? "Sistem / POS"}
                        </td>
                        <td className="px-3 py-2 text-xs text-slate-600 dark:text-slate-400">
                          {m.notes ?? m.reference_id ?? "—"}
                        </td>
                        <td className="px-3 py-2 text-right">
                          {isEditableMovement ? (
                            <div className="inline-flex items-center gap-1">
                              <button
                                type="button"
                                disabled={isPending}
                                onClick={() => handleStartEditMovement(m)}
                                className="inline-flex items-center gap-1 rounded-md border border-slate-200 dark:border-slate-700 px-2 py-1 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                              >
                                <Edit3 className="h-3 w-3" />
                                Edit
                              </button>
                              {confirmDeleteMovId === m.id ? (
                                <>
                                  <button
                                    type="button"
                                    disabled={isPending}
                                    onClick={() => handleDeleteMovement(m.id)}
                                    className="rounded-md bg-rose-600 px-2 py-1 text-xs font-semibold text-white hover:bg-rose-700 cursor-pointer"
                                  >
                                    Batalkan
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => setConfirmDeleteMovId(null)}
                                    className="px-1 text-xs text-slate-500 cursor-pointer"
                                  >
                                    Tutup
                                  </button>
                                </>
                              ) : (
                                <button
                                  type="button"
                                  disabled={isPending}
                                  onClick={() => setConfirmDeleteMovId(m.id)}
                                  aria-label="Batalkan mutasi stok"
                                  className="rounded-md p-1 text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40 cursor-pointer"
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
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>
      ) : null}

      <InventoryCategoryModal
        open={showCategoryModal}
        onClose={() => setShowCategoryModal(false)}
        scope="ingredient"
        title="Kelola Kategori Bahan Baku"
        subtitle="Tambah, edit, atau hapus kategori bahan baku untuk cabang ini."
        categories={initialData.categories}
        onCreated={(createdName) => setCategory(createdName)}
      />

      <HppMarginCalculatorModal
        open={calcModalOpen}
        onClose={() => setCalcModalOpen(false)}
      />
    </div>
  );
}

