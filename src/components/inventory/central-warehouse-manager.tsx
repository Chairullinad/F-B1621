"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import {
  Calculator,
  ChevronDown,
  ChevronUp,
  Download,
  Edit3,
  FileSpreadsheet,
  PackagePlus,
  RefreshCw,
  Search,
  Store,
  Trash2,
  Upload,
  X,
} from "lucide-react";
import { toast } from "sonner";
import { TablePagination } from "@/components/shared/table-pagination";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  calculateEffectiveUnitHpp,
  calculateItemMargin,
  calculateProfitThresholdFromPurchaseCost,
  evaluateMarginVsTolerance,
  evaluateMaxMinStockStatus,
  formatStockQty,
  WAREHOUSE_UNITS,
} from "@/lib/central-warehouse";
import { formatDateTimeWIB } from "@/lib/datetime";
import { formatRupiah } from "@/lib/money";
import type { CentralIngredientRow, IngredientUnit } from "@/lib/types/database";
import {
  deleteCentralIngredientAction,
  importCentralIngredientsFromExcelAction,
  removeCentralOutletMappingAction,
  syncOutletIngredientsToCentralWarehouseAction,
  upsertCentralIngredientAction,
  type CentralCatalogData,
  type CentralImportExcelResult,
} from "@/server/central-warehouse";
import { CentralSchemaAlert } from "./central-schema-alert";
import { HppMarginCalculatorModal } from "./hpp-margin-calculator-modal";

export function CentralWarehouseManager({
  initialData,
  initialAction,
}: {
  initialData: CentralCatalogData;
  initialAction?: string;
}) {
  const router = useRouter();
  const [isPending, startTransition] = React.useTransition();
  const [search, setSearch] = React.useState("");
  const [selectedCategoryFilter, setSelectedCategoryFilter] =
    React.useState<string>("all");
  const [selectedOutletFilter, setSelectedOutletFilter] =
    React.useState<string>("all");
  const [pageSize, setPageSize] = React.useState<number>(5);
  const [currentPage, setCurrentPage] = React.useState<number>(1);
  const [createPanelOpen, setCreatePanelOpen] = React.useState<boolean>(true);
  const fileInputRef = React.useRef<HTMLInputElement | null>(null);
  const [importResult, setImportResult] =
    React.useState<CentralImportExcelResult | null>(null);

  // State Form Tambah Barang Baru (Inline di atas tabel, di bawah KPI)
  const [newSku, setNewSku] = React.useState("");
  const [newName, setNewName] = React.useState("");
  const [newCatId, setNewCatId] = React.useState(
    initialData.categories[0]?.id ?? ""
  );
  const [newUnit, setNewUnit] = React.useState<IngredientUnit>("kg");
  const [newOutletId, setNewOutletId] = React.useState<string>("");
  const [newInitialStock, setNewInitialStock] = React.useState("0");
  const [newMinStock, setNewMinStock] = React.useState("5");
  const [newMaxStock, setNewMaxStock] = React.useState("0");
  const [newPurchasePrice, setNewPurchasePrice] = React.useState("0");
  const [newDiscount, setNewDiscount] = React.useState("0");
  const [newShipping, setNewShipping] = React.useState("0");
  const [newPpn, setNewPpn] = React.useState("0");
  const [newSellingPrice, setNewSellingPrice] = React.useState("0");
  const [newLossTolerance, setNewLossTolerance] = React.useState("0");
  const [newNotes, setNewNotes] = React.useState("");

  // State Modal Edit Barang Existing
  const [editModalOpen, setEditModalOpen] = React.useState(false);
  const [editingItem, setEditingItem] =
    React.useState<CentralIngredientRow | null>(null);
  const [itemSku, setItemSku] = React.useState("");
  const [itemName, setItemName] = React.useState("");
  const [itemCatId, setItemCatId] = React.useState(
    initialData.categories[0]?.id ?? ""
  );
  const [itemUnit, setItemUnit] = React.useState<IngredientUnit>("kg");
  const [itemOutletId, setItemOutletId] = React.useState<string>("");
  const [itemInitialStock, setItemInitialStock] = React.useState("0");
  const [itemMinStock, setItemMinStock] = React.useState("5");
  const [itemMaxStock, setItemMaxStock] = React.useState("0");
  const [itemPurchasePrice, setItemPurchasePrice] = React.useState("0");
  const [itemDiscount, setItemDiscount] = React.useState("0");
  const [itemShipping, setItemShipping] = React.useState("0");
  const [itemPpn, setItemPpn] = React.useState("0");
  const [itemSellingPrice, setItemSellingPrice] = React.useState("0");
  const [itemLossTolerance, setItemLossTolerance] = React.useState("0");
  const [itemNotes, setItemNotes] = React.useState("");
  const [calcOpen, setCalcOpen] = React.useState(false);

  const computedNewHpp = React.useMemo(
    () =>
      calculateEffectiveUnitHpp({
        purchasePrice: Number(newPurchasePrice || 0),
        purchaseDiscount: Number(newDiscount || 0),
        shippingCost: Number(newShipping || 0),
        ppnAmount: Number(newPpn || 0),
      }),
    [newPurchasePrice, newDiscount, newShipping, newPpn]
  );

  const computedNewMargin = React.useMemo(
    () =>
      calculateItemMargin({
        hppUnitCost: computedNewHpp,
        sellingPrice: Number(newSellingPrice || 0),
      }),
    [computedNewHpp, newSellingPrice]
  );

  const computedNewThreshold = React.useMemo(
    () =>
      calculateProfitThresholdFromPurchaseCost({
        purchaseCost: computedNewHpp,
        lossTolerancePercent: Number(newLossTolerance || 0),
      }),
    [computedNewHpp, newLossTolerance]
  );

  const computedNewToleranceEval = React.useMemo(
    () =>
      evaluateMarginVsTolerance({
        purchaseCost: computedNewHpp,
        sellingPrice: Number(newSellingPrice || 0),
        lossTolerancePercent: Number(newLossTolerance || 0),
      }),
    [computedNewHpp, newSellingPrice, newLossTolerance]
  );

  const computedEditHpp = React.useMemo(
    () =>
      calculateEffectiveUnitHpp({
        purchasePrice: Number(itemPurchasePrice || 0),
        purchaseDiscount: Number(itemDiscount || 0),
        shippingCost: Number(itemShipping || 0),
        ppnAmount: Number(itemPpn || 0),
      }),
    [itemPurchasePrice, itemDiscount, itemShipping, itemPpn]
  );

  const computedEditMargin = React.useMemo(
    () =>
      calculateItemMargin({
        hppUnitCost: computedEditHpp,
        sellingPrice: Number(itemSellingPrice || 0),
      }),
    [computedEditHpp, itemSellingPrice]
  );

  const computedEditThreshold = React.useMemo(
    () =>
      calculateProfitThresholdFromPurchaseCost({
        purchaseCost: computedEditHpp,
        lossTolerancePercent: Number(itemLossTolerance || 0),
      }),
    [computedEditHpp, itemLossTolerance]
  );

  const computedEditToleranceEval = React.useMemo(
    () =>
      evaluateMarginVsTolerance({
        purchaseCost: computedEditHpp,
        sellingPrice: Number(itemSellingPrice || 0),
        lossTolerancePercent: Number(itemLossTolerance || 0),
      }),
    [computedEditHpp, itemSellingPrice, itemLossTolerance]
  );

  const mappingsByCentralId = React.useMemo(() => {
    const map = new Map<string, CentralCatalogData["mappings"]>();
    for (const m of initialData.mappings) {
      const list = map.get(m.central_ingredient_id) ?? [];
      list.push(m);
      map.set(m.central_ingredient_id, list);
    }
    return map;
  }, [initialData.mappings]);

  const filteredIngredients = React.useMemo(() => {
    const q = search.trim().toLowerCase();
    return initialData.ingredients.filter((item) => {
      if (
        selectedCategoryFilter !== "all" &&
        item.category_id !== selectedCategoryFilter
      ) {
        return false;
      }
      if (selectedOutletFilter !== "all") {
        const itemMaps = mappingsByCentralId.get(item.id) ?? [];
        if (selectedOutletFilter === "unmapped") {
          if (itemMaps.length > 0) return false;
        } else if (!itemMaps.some((m) => m.outlet_id === selectedOutletFilter)) {
          return false;
        }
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
    mappingsByCentralId,
    search,
    selectedCategoryFilter,
    selectedOutletFilter,
  ]);

  const paginatedIngredients = React.useMemo(() => {
    const start = (Math.max(1, currentPage) - 1) * pageSize;
    return filteredIngredients.slice(start, start + pageSize);
  }, [filteredIngredients, currentPage, pageSize]);

  React.useEffect(() => {
    setCurrentPage(1);
  }, [search, selectedCategoryFilter, selectedOutletFilter]);

  React.useEffect(() => {
    if (initialAction === "input" && initialData.schemaReady) {
      setCreatePanelOpen(true);
      router.replace("/dashboard/gudang-umum", { scroll: false });
    }
  }, [initialAction, initialData.schemaReady, router]);

  function resetCreateForm() {
    setNewSku("");
    setNewName("");
    setNewCatId(initialData.categories[0]?.id ?? "");
    setNewUnit("kg");
    setNewOutletId("");
    setNewInitialStock("0");
    setNewMinStock("5");
    setNewMaxStock("0");
    setNewPurchasePrice("0");
    setNewDiscount("0");
    setNewShipping("0");
    setNewPpn("0");
    setNewSellingPrice("0");
    setNewLossTolerance("0");
    setNewNotes("");
  }

  function handleCreateItem(e: React.FormEvent) {
    e.preventDefault();
    startTransition(async () => {
      const res = await upsertCentralIngredientAction({
        sku: newSku,
        name: newName,
        categoryId: newCatId,
        unit: newUnit,
        outletId: newOutletId || null,
        initialStock: Number(newInitialStock || 0),
        minStock: Number(newMinStock || 0),
        maxStock: Math.max(0, Number(newMaxStock || 0)),
        unitCost: computedNewHpp,
        purchasePrice: Math.max(0, Math.round(Number(newPurchasePrice || 0))),
        purchaseDiscount: Math.max(0, Math.round(Number(newDiscount || 0))),
        shippingCost: Math.max(0, Math.round(Number(newShipping || 0))),
        ppnAmount: Math.max(0, Math.round(Number(newPpn || 0))),
        sellingPrice: Math.max(0, Math.round(Number(newSellingPrice || 0))),
        lossTolerancePercent: Math.max(
          0,
          Math.min(1000, Number(newLossTolerance || 0))
        ),
        notes: newNotes,
      });
      if (!res.ok) {
        toast.error(res.message);
        return;
      }
      toast.success(res.message);
      resetCreateForm();
      router.refresh();
    });
  }

  function openEditItemModal(item: CentralIngredientRow) {
    const itemMaps = mappingsByCentralId.get(item.id) ?? [];
    const resolvedBuyPrice =
      Number(item.purchase_price ?? 0) > 0
        ? Number(item.purchase_price)
        : Number(item.unit_cost ?? 0);

    setEditingItem(item);
    setItemSku(item.sku ?? "");
    setItemName(item.name);
    setItemCatId(item.category_id ?? initialData.categories[0]?.id ?? "");
    setItemUnit(item.unit);
    setItemOutletId(itemMaps[0]?.outlet_id ?? "");
    setItemInitialStock(String(item.current_stock ?? 0));
    setItemMinStock(String(item.min_stock ?? 0));
    setItemMaxStock(String(item.max_stock ?? 0));
    setItemPurchasePrice(String(resolvedBuyPrice));
    setItemDiscount(String(item.purchase_discount ?? 0));
    setItemShipping(String(item.shipping_cost ?? 0));
    setItemPpn(String(item.ppn_amount ?? 0));
    setItemSellingPrice(String(item.selling_price ?? 0));
    setItemLossTolerance(String(item.loss_tolerance_percent ?? 0));
    setItemNotes(item.notes ?? "");
    setEditModalOpen(true);
  }

  function handleSaveEditItem(e: React.FormEvent) {
    e.preventDefault();
    if (!editingItem) return;
    startTransition(async () => {
      const res = await upsertCentralIngredientAction({
        id: editingItem.id,
        sku: itemSku,
        name: itemName,
        categoryId: itemCatId,
        unit: itemUnit,
        outletId: itemOutletId || null,
        initialStock: Number(itemInitialStock || 0),
        minStock: Number(itemMinStock || 0),
        maxStock: Math.max(0, Number(itemMaxStock || 0)),
        unitCost: computedEditHpp,
        purchasePrice: Math.max(0, Math.round(Number(itemPurchasePrice || 0))),
        purchaseDiscount: Math.max(0, Math.round(Number(itemDiscount || 0))),
        shippingCost: Math.max(0, Math.round(Number(itemShipping || 0))),
        ppnAmount: Math.max(0, Math.round(Number(itemPpn || 0))),
        sellingPrice: Math.max(0, Math.round(Number(itemSellingPrice || 0))),
        lossTolerancePercent: Math.max(
          0,
          Math.min(1000, Number(itemLossTolerance || 0))
        ),
        notes: itemNotes,
      });
      if (!res.ok) {
        toast.error(res.message);
        return;
      }
      toast.success(res.message);
      setEditModalOpen(false);
      router.refresh();
    });
  }

  function handleRemoveMapping(mappingId: string) {
    startTransition(async () => {
      const res = await removeCentralOutletMappingAction(mappingId);
      if (!res.ok) {
        toast.error(res.message);
        return;
      }
      toast.success(res.message);
      router.refresh();
    });
  }

  function handleDeleteIngredient(item: CentralIngredientRow) {
    startTransition(async () => {
      const res = await deleteCentralIngredientAction(item.id);
      if (!res.ok) {
        toast.error(res.message);
        return;
      }
      toast.success(res.message);
      router.refresh();
    });
  }

  function handleSyncFromOutlets() {
    startTransition(async () => {
      const res = await syncOutletIngredientsToCentralWarehouseAction();
      if (!res.ok) {
        toast.error(res.message);
        return;
      }
      toast.success(res.message);
      router.refresh();
    });
  }

  function handleExcelFileChange(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    e.target.value = "";
    const formData = new FormData();
    formData.append("file", file);

    startTransition(async () => {
      const res = await importCentralIngredientsFromExcelAction(formData);
      setImportResult(res);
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
      {/* Header & Aksi Excel / Kalkulator */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h1 className="text-xl sm:text-2xl font-extrabold text-slate-900 dark:text-slate-100 tracking-tight">
            Gudang Umum (Master Barang &amp; Pemetaan 1 Outlet)
          </h1>
          <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400">
            Aturan 1 baris barang = 1 outlet. Stok pusat masuk via PO / Mutasi &amp; keluar via Distribusi Outlet.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <a
            href="/api/export/inventory?scope=central&dataset=central_template"
            className="inline-flex min-h-[44px] items-center gap-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3.5 text-sm font-bold text-slate-700 dark:text-slate-200 hover:bg-slate-50"
          >
            <Download className="h-4 w-4 text-sky-600" />
            Download Template (.xlsx)
          </a>
          <input
            ref={fileInputRef}
            type="file"
            accept=".xlsx"
            onChange={handleExcelFileChange}
            className="hidden"
          />
          <Button
            type="button"
            variant="outline"
            disabled={isPending}
            onClick={() => fileInputRef.current?.click()}
            className="min-h-[44px] gap-2 font-bold border-sky-300 text-sky-700 hover:bg-sky-50"
          >
            <Upload className="h-4 w-4" />
            Import Excel (.xlsx)
          </Button>
          <a
            href="/api/export/inventory?scope=central&dataset=master"
            className="inline-flex min-h-[44px] items-center gap-2 rounded-lg border border-emerald-300 bg-emerald-50 px-3.5 text-sm font-bold text-emerald-800 hover:bg-emerald-100"
          >
            <FileSpreadsheet className="h-4 w-4" />
            Export Excel (.xlsx)
          </a>
          <Button
            type="button"
            variant="outline"
            onClick={() => setCalcOpen(true)}
            className="min-h-[44px] gap-2 font-bold border-sky-300 text-sky-700"
          >
            <Calculator className="h-4 w-4" />
            Hitung Manual HPP/Margin
          </Button>
          <Button
            type="button"
            variant="outline"
            disabled={isPending}
            onClick={handleSyncFromOutlets}
            className="min-h-[44px] gap-2 font-bold border-amber-300 text-amber-800 hover:bg-amber-50"
          >
            <RefreshCw className={`h-4 w-4 ${isPending ? "animate-spin" : ""}`} />
            Tarik Barang Outlet
          </Button>
        </div>
      </div>

      {/* KPI Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 shadow-xs">
          <div className="text-xs font-semibold text-slate-500">Total Barang Induk</div>
          <div className="mt-1 text-2xl font-extrabold text-slate-900 dark:text-slate-100">
            {initialData.stats.totalItems}
          </div>
          <div className="text-[11px] text-slate-400">
            {initialData.stats.lowStockCount} stok di bawah minimum
          </div>
        </div>
        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 shadow-xs">
          <div className="text-xs font-semibold text-slate-500">Nilai Aset Pusat</div>
          <div className="mt-1 text-2xl font-extrabold text-sky-700 dark:text-sky-400">
            {formatRupiah(initialData.stats.totalAssetValue)}
          </div>
          <div className="text-[11px] text-slate-400">Total nilai stok gudang umum</div>
        </div>
        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 shadow-xs">
          <div className="text-xs font-semibold text-slate-500">Pemetaan ke Outlet</div>
          <div className="mt-1 text-2xl font-extrabold text-emerald-700 dark:text-emerald-400">
            {initialData.stats.mappedOutletsCount}
          </div>
          <div className="text-[11px] text-slate-400">
            Tersambung ke {initialData.outlets.length} cabang aktif
          </div>
        </div>
        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 shadow-xs">
          <div className="text-xs font-semibold text-slate-500">Request &amp; Retur Masuk</div>
          <div className="mt-1 text-2xl font-extrabold text-amber-600 dark:text-amber-400">
            {initialData.stats.pendingRequestsCount +
              initialData.stats.incomingCentralTransfersCount}
          </div>
          <div className="text-[11px] text-slate-400">
            {initialData.stats.pendingRequestsCount} request •{" "}
            {initialData.stats.incomingCentralTransfersCount} retur
          </div>
        </div>
      </div>

      {/* Ringkasan Hasil Import Excel */}
      {importResult && (
        <div
          className={`rounded-2xl border p-4 text-xs sm:text-sm space-y-2 ${
            importResult.ok
              ? "border-emerald-300 bg-emerald-50 text-emerald-900 dark:border-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-100"
              : "border-rose-300 bg-rose-50 text-rose-900 dark:border-rose-800 dark:bg-rose-950/40 dark:text-rose-100"
          }`}
        >
          <div className="flex items-center justify-between gap-2">
            <span className="font-bold">{importResult.message}</span>
            <button
              type="button"
              onClick={() => setImportResult(null)}
              className="rounded-lg p-1 hover:bg-black/10"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
          {importResult.skippedErrors && importResult.skippedErrors.length > 0 && (
            <ul className="list-disc pl-5 text-xs space-y-0.5 max-h-28 overflow-y-auto">
              {importResult.skippedErrors.map((err, idx) => (
                <li key={idx}>{err}</li>
              ))}
            </ul>
          )}
        </div>
      )}

      {/* FORM TAMBAH BARANG GUDANG UMUM (DI BAWAH KPI, DI ATAS TABEL) */}
      <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-xs overflow-hidden">
        <button
          type="button"
          onClick={() => setCreatePanelOpen((v) => !v)}
          className="w-full flex items-center justify-between px-4 sm:px-5 py-3.5 bg-slate-50/70 dark:bg-slate-800/40 border-b border-slate-200 dark:border-slate-800 text-left"
        >
          <div className="flex items-center gap-2">
            <PackagePlus className="h-5 w-5 text-[#0284C7]" />
            <div>
              <span className="text-sm sm:text-base font-extrabold text-slate-900 dark:text-slate-100">
                Tambah Barang Gudang Umum
              </span>
              <p className="text-[11px] text-slate-500">
                Input barang baru sekaligus pemetaan outlet tujuan (1 barang = 1 outlet), stok awal, HPP, &amp; batas untung.
              </p>
            </div>
          </div>
          {createPanelOpen ? (
            <ChevronUp className="h-5 w-5 text-slate-500" />
          ) : (
            <ChevronDown className="h-5 w-5 text-slate-500" />
          )}
        </button>

        {createPanelOpen && (
          <form onSubmit={handleCreateItem} className="p-4 sm:p-5 space-y-3">
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
              <div className="lg:col-span-2">
                <label className="text-xs font-bold text-slate-600 dark:text-slate-300">
                  Nama Barang *
                </label>
                <Input
                  value={newName}
                  onChange={(e) => setNewName(e.target.value)}
                  placeholder="Contoh: Biji Kopi Arabika"
                  className="mt-1 min-h-[42px]"
                  required
                />
              </div>
              <div>
                <label className="text-xs font-bold text-slate-600 dark:text-slate-300">
                  Kode / SKU (Opsional)
                </label>
                <Input
                  value={newSku}
                  onChange={(e) => setNewSku(e.target.value)}
                  placeholder="Contoh: KP-001"
                  className="mt-1 min-h-[42px]"
                />
              </div>
              <div>
                <label className="text-xs font-bold text-slate-600 dark:text-slate-300">
                  Kategori Master Umum *
                </label>
                <select
                  value={newCatId}
                  onChange={(e) => setNewCatId(e.target.value)}
                  className="mt-1 w-full min-h-[42px] rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 text-sm"
                  required
                >
                  {initialData.categories.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="text-xs font-bold text-slate-600 dark:text-slate-300">
                  Satuan *
                </label>
                <select
                  value={newUnit}
                  onChange={(e) => setNewUnit(e.target.value as IngredientUnit)}
                  className="mt-1 w-full min-h-[42px] rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 text-sm"
                >
                  {WAREHOUSE_UNITS.map((u) => (
                    <option key={u} value={u}>
                      {u}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
              <div>
                <label className="text-xs font-bold text-slate-600 dark:text-slate-300">
                  Outlet Tujuan (1 Barang = 1 Outlet)
                </label>
                <select
                  value={newOutletId}
                  onChange={(e) => setNewOutletId(e.target.value)}
                  className="mt-1 w-full min-h-[42px] rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 text-sm"
                >
                  <option value="">-- Belum Dipetakan --</option>
                  {initialData.outlets.map((o) => (
                    <option key={o.id} value={o.id}>
                      {o.name}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="text-xs font-bold text-slate-600 dark:text-slate-300">
                  Stok Awal Pusat
                </label>
                <Input
                  type="number"
                  step="0.001"
                  min="0"
                  value={newInitialStock}
                  onChange={(e) => setNewInitialStock(e.target.value)}
                  className="mt-1 min-h-[42px]"
                />
              </div>
              <div>
                <label className="text-xs font-bold text-slate-600 dark:text-slate-300">
                  Batas Minimum (Min)
                </label>
                <Input
                  type="number"
                  step="0.001"
                  min="0"
                  value={newMinStock}
                  onChange={(e) => setNewMinStock(e.target.value)}
                  className="mt-1 min-h-[42px]"
                />
              </div>
              <div>
                <label className="text-xs font-bold text-slate-600 dark:text-slate-300">
                  Batas Maksimum (Max)
                </label>
                <Input
                  type="number"
                  step="0.001"
                  min="0"
                  value={newMaxStock}
                  onChange={(e) => setNewMaxStock(e.target.value)}
                  placeholder="0 = tanpa batas"
                  className="mt-1 min-h-[42px]"
                />
              </div>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/40 p-3">
              <div>
                <label className="text-xs font-bold text-slate-600 dark:text-slate-300">
                  Harga Beli (Rp)
                </label>
                <Input
                  type="number"
                  min="0"
                  value={newPurchasePrice}
                  onChange={(e) => setNewPurchasePrice(e.target.value)}
                  className="mt-1 min-h-[40px] bg-white dark:bg-slate-900"
                />
              </div>
              <div>
                <label className="text-xs font-bold text-slate-600 dark:text-slate-300">
                  Diskon (Rp)
                </label>
                <Input
                  type="number"
                  min="0"
                  value={newDiscount}
                  onChange={(e) => setNewDiscount(e.target.value)}
                  className="mt-1 min-h-[40px] bg-white dark:bg-slate-900"
                />
              </div>
              <div>
                <label className="text-xs font-bold text-slate-600 dark:text-slate-300">
                  Ongkir / Unit (Rp)
                </label>
                <Input
                  type="number"
                  min="0"
                  value={newShipping}
                  onChange={(e) => setNewShipping(e.target.value)}
                  className="mt-1 min-h-[40px] bg-white dark:bg-slate-900"
                />
              </div>
              <div>
                <div className="flex items-center justify-between">
                  <label className="text-xs font-bold text-slate-600 dark:text-slate-300">
                    PPN (Rp)
                  </label>
                  <button
                    type="button"
                    onClick={() =>
                      setNewPpn(
                        String(
                          Math.round(
                            Math.max(
                              0,
                              Number(newPurchasePrice || 0) -
                                Number(newDiscount || 0)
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
                  value={newPpn}
                  onChange={(e) => setNewPpn(e.target.value)}
                  className="mt-1 min-h-[40px] bg-white dark:bg-slate-900"
                />
              </div>
              <div>
                <label className="text-xs font-bold text-slate-600 dark:text-slate-300">
                  Harga Jual (Rp)
                </label>
                <Input
                  type="number"
                  min="0"
                  value={newSellingPrice}
                  onChange={(e) => setNewSellingPrice(e.target.value)}
                  className="mt-1 min-h-[40px] bg-white dark:bg-slate-900 font-bold"
                />
              </div>
              <div>
                <label className="text-xs font-bold text-slate-600 dark:text-slate-300">
                  Toleransi Untung (%)
                </label>
                <Input
                  type="number"
                  step="0.5"
                  min="0"
                  max="1000"
                  value={newLossTolerance}
                  onChange={(e) => setNewLossTolerance(e.target.value)}
                  placeholder="Contoh: 50"
                  className="mt-1 min-h-[40px] bg-white dark:bg-slate-900 font-bold"
                />
              </div>
              <div className="col-span-2 sm:col-span-3 lg:col-span-6 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 px-3 py-2 text-xs">
                <div>
                  <span className="text-slate-500">HPP Modal: </span>
                  <strong className="text-sky-700 dark:text-sky-400">
                    {formatRupiah(computedNewHpp)}
                  </strong>
                  <span className="mx-2 text-slate-300">•</span>
                  <span
                    className={`font-bold ${
                      computedNewMargin.marginAmount >= 0
                        ? "text-emerald-600"
                        : "text-rose-600"
                    }`}
                  >
                    Margin: {formatRupiah(computedNewMargin.marginAmount)} (
                    {computedNewMargin.marginPercent}%)
                  </span>
                </div>
                <div className="flex items-center gap-2">
                  <span className="text-slate-500">
                    Batas Aman Untung ({Number(newLossTolerance || 0)}%):{" "}
                    <strong className="text-slate-900 dark:text-slate-100">
                      {formatRupiah(computedNewThreshold)}
                    </strong>
                  </span>
                  {Number(newSellingPrice || 0) > 0 && (
                    <span
                      className={`rounded-full px-2 py-0.5 text-[10px] font-extrabold ${
                        computedNewToleranceEval.status === "profit"
                          ? "bg-emerald-100 text-emerald-800"
                          : "bg-rose-100 text-rose-700"
                      }`}
                    >
                      {computedNewToleranceEval.status === "profit"
                        ? "UNTUNG"
                        : "RUGI"}
                    </span>
                  )}
                </div>
              </div>
            </div>

            <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
              <div className="flex-1">
                <label className="text-xs font-bold text-slate-600 dark:text-slate-300">
                  Catatan Barang (Opsional)
                </label>
                <Input
                  value={newNotes}
                  onChange={(e) => setNewNotes(e.target.value)}
                  placeholder="Keterangan penyimpanan/kemasan..."
                  className="mt-1 min-h-[42px]"
                />
              </div>
              <Button
                type="submit"
                disabled={isPending}
                className="min-h-[44px] gap-2 bg-[#0284C7] hover:bg-[#0369a1] text-white font-bold px-5 shrink-0"
              >
                <PackagePlus className="h-4 w-4" />
                {isPending ? "Menyimpan..." : "+ Simpan Barang Gudang Umum"}
              </Button>
            </div>
          </form>
        )}
      </div>

      {/* Filter & Tabel Master Barang Gudang Umum */}
      <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 shadow-xs space-y-3">
        <div className="flex flex-col sm:flex-row gap-3">
          <div className="relative flex-1">
            <Search className="h-4 w-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <Input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Cari nama barang, SKU, atau kategori..."
              className="pl-9 min-h-[44px]"
            />
          </div>
          <select
            aria-label="Filter kategori Gudang Umum"
            value={selectedCategoryFilter}
            onChange={(e) => setSelectedCategoryFilter(e.target.value)}
            className="min-h-[44px] rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 text-sm font-medium"
          >
            <option value="all">Semua Kategori Umum</option>
            {initialData.categories.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
          <select
            aria-label="Filter outlet pada master barang"
            value={selectedOutletFilter}
            onChange={(e) => setSelectedOutletFilter(e.target.value)}
            className="min-h-[44px] rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 text-sm font-medium"
          >
            <option value="all">Semua Outlet ({initialData.outlets.length})</option>
            <option value="unmapped">Belum Dipetakan</option>
            {initialData.outlets.map((o) => (
              <option key={o.id} value={o.id}>
                Outlet: {o.name}
              </option>
            ))}
          </select>
        </div>

        {/* Daftar Barang Gudang Umum (Rapi: 1 Barang = 1 Outlet) */}
        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-left text-xs sm:text-sm">
            <thead>
              <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/70 text-xs font-bold text-slate-500">
                <th className="px-3 py-3">Barang &amp; Kategori</th>
                <th className="px-3 py-3">Outlet (1:1)</th>
                <th className="px-3 py-3 text-right">Stok Pusat (Min/Max)</th>
                <th className="px-3 py-3 text-right">Beli &amp; HPP Modal</th>
                <th className="px-3 py-3 text-right">Jual, Margin &amp; Toleransi</th>
                <th className="px-3 py-3">Diinput Oleh</th>
                <th className="px-3 py-3 text-right">Aksi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {paginatedIngredients.length === 0 ? (
                <tr>
                  <td colSpan={7} className="py-10 text-center text-slate-400">
                    Belum ada barang di Gudang Umum yang sesuai filter.
                  </td>
                </tr>
              ) : (
                paginatedIngredients.map((item) => {
                  const primaryMap = (mappingsByCentralId.get(item.id) ?? [])[0] ?? null;
                  const maxStockVal = Number(item.max_stock ?? 0);
                  const stockControlStatus = evaluateMaxMinStockStatus({
                    currentStock: item.current_stock,
                    minStock: item.min_stock,
                    maxStock: maxStockVal,
                  });
                  const buyPrice =
                    Number(item.purchase_price ?? 0) > 0
                      ? Number(item.purchase_price)
                      : Number(item.unit_cost ?? 0);
                  const disc = Number(item.purchase_discount ?? 0);
                  const ship = Number(item.shipping_cost ?? 0);
                  const ppn = Number(item.ppn_amount ?? 0);
                  const sellPrice = Number(item.selling_price ?? 0);
                  const tolerancePct = Number(item.loss_tolerance_percent ?? 0);
                  const margin = calculateItemMargin({
                    hppUnitCost: item.unit_cost,
                    sellingPrice: sellPrice,
                  });
                  const toleranceEval = evaluateMarginVsTolerance({
                    purchaseCost: item.unit_cost,
                    sellingPrice: sellPrice,
                    lossTolerancePercent: tolerancePct,
                  });
                  return (
                    <tr
                      key={item.id}
                      className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40"
                    >
                      <td className="px-3 py-3">
                        <div className="font-bold text-slate-900 dark:text-slate-100">
                          {item.name}
                        </div>
                        <div className="mt-0.5 flex flex-wrap items-center gap-1.5 text-[11px] text-slate-500">
                          <span className="rounded-md bg-sky-50 dark:bg-sky-950/60 px-2 py-0.5 font-semibold text-sky-700 dark:text-sky-300">
                            {item.category}
                          </span>
                          {item.sku && (
                            <span className="font-mono text-slate-400">
                              SKU: {item.sku}
                            </span>
                          )}
                        </div>
                      </td>
                      <td className="px-3 py-3">
                        {primaryMap ? (
                          <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-200 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-950/40 px-2.5 py-1 text-[11px] font-semibold text-emerald-800 dark:text-emerald-300 whitespace-nowrap">
                            <Store className="h-3 w-3 shrink-0" />
                            <span>
                              {primaryMap.outlet_name} (Stok Outlet:{" "}
                              {formatStockQty(primaryMap.outlet_stock)})
                            </span>
                            <button
                              type="button"
                              title="Lepas pemetaan outlet ini"
                              onClick={() => handleRemoveMapping(primaryMap.id)}
                              className="ml-0.5 text-emerald-600 hover:text-rose-600"
                            >
                              <X className="h-3 w-3" />
                            </button>
                          </span>
                        ) : (
                          <span className="text-xs text-slate-400 italic">
                            Belum dipetakan
                          </span>
                        )}
                      </td>
                      <td className="px-3 py-3 text-right whitespace-nowrap">
                        <div
                          className={`font-extrabold ${
                            stockControlStatus === "low"
                              ? "text-rose-600 dark:text-rose-400"
                              : stockControlStatus === "overstock"
                                ? "text-amber-600 dark:text-amber-400"
                                : "text-slate-900 dark:text-slate-100"
                          }`}
                        >
                          {formatStockQty(item.current_stock)} {item.unit}
                        </div>
                        <div className="text-[11px] text-slate-400">
                          Min: {formatStockQty(item.min_stock)}
                          {maxStockVal > 0 ? ` • Max: ${formatStockQty(maxStockVal)}` : ""}
                        </div>
                        <span
                          className={`mt-1 inline-block rounded-full px-2 py-0.5 text-[10px] font-bold ${
                            stockControlStatus === "low"
                              ? "bg-rose-50 text-rose-700"
                              : stockControlStatus === "overstock"
                                ? "bg-amber-50 text-amber-800"
                                : "bg-emerald-50 text-emerald-700"
                          }`}
                        >
                          {stockControlStatus === "low"
                            ? "Stok Kurang"
                            : stockControlStatus === "overstock"
                              ? "Overstock"
                              : "Aman"}
                        </span>
                      </td>
                      <td className="px-3 py-3 text-right whitespace-nowrap">
                        <div className="font-extrabold text-slate-900 dark:text-slate-100">
                          HPP: {formatRupiah(item.unit_cost)}
                        </div>
                        <div className="text-[10px] text-slate-400">
                          Beli {formatRupiah(buyPrice)}
                          {disc > 0 ? ` • Disc -${formatRupiah(disc)}` : ""}
                          {ship > 0 ? ` • Ongkir +${formatRupiah(ship)}` : ""}
                          {ppn > 0 ? ` • PPN +${formatRupiah(ppn)}` : ""}
                        </div>
                      </td>
                      <td className="px-3 py-3 text-right whitespace-nowrap">
                        {sellPrice > 0 ? (
                          <>
                            <div className="font-bold text-slate-900 dark:text-slate-100">
                              Jual: {formatRupiah(sellPrice)}
                            </div>
                            <div
                              className={`text-[11px] font-extrabold ${
                                margin.marginAmount >= 0
                                  ? "text-emerald-600 dark:text-emerald-400"
                                  : "text-rose-600 dark:text-rose-400"
                              }`}
                            >
                              Margin: {formatRupiah(margin.marginAmount)} ({margin.marginPercent}%)
                            </div>
                            <div className="mt-0.5 flex flex-wrap justify-end gap-1 items-center">
                              <span className="text-[10px] text-slate-400">
                                Toleransi {tolerancePct}% (≥{" "}
                                {formatRupiah(toleranceEval.minProfitThreshold)})
                              </span>
                              <span
                                className={`rounded-full px-1.5 py-0.5 text-[10px] font-extrabold ${
                                  toleranceEval.status === "profit"
                                    ? "bg-emerald-50 text-emerald-700"
                                    : "bg-rose-100 text-rose-700"
                                }`}
                              >
                                {toleranceEval.status === "profit"
                                  ? "UNTUNG"
                                  : "RUGI"}
                              </span>
                            </div>
                          </>
                        ) : (
                          <>
                            <span className="text-xs text-slate-400 italic">
                              Belum diatur
                            </span>
                            {tolerancePct > 0 && (
                              <div className="text-[10px] text-slate-400">
                                Toleransi: {tolerancePct}%
                              </div>
                            )}
                          </>
                        )}
                      </td>
                      <td className="px-3 py-3 text-xs text-slate-500 whitespace-nowrap">
                        <div className="font-semibold text-slate-700 dark:text-slate-300">
                          {item.created_by_name ?? "Owner / Gudang"}
                        </div>
                        <div>{formatDateTimeWIB(item.created_at)}</div>
                      </td>
                      <td className="px-3 py-3 text-right">
                        <div className="inline-flex items-center justify-end gap-1.5">
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            onClick={() => openEditItemModal(item)}
                            className="min-h-[40px] px-2.5 gap-1 text-xs font-semibold"
                            title="Edit barang & outlet"
                          >
                            <Edit3 className="h-3.5 w-3.5" />
                            Edit
                          </Button>
                          <Button
                            type="button"
                            size="sm"
                            variant="ghost"
                            disabled={isPending}
                            onClick={() => handleDeleteIngredient(item)}
                            className="min-h-[40px] px-2.5 text-rose-600 hover:bg-rose-50"
                            title="Nonaktifkan barang"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </Button>
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
        <TablePagination
          totalItems={filteredIngredients.length}
          pageSize={pageSize}
          onPageSizeChange={setPageSize}
          currentPage={currentPage}
          onPageChange={setCurrentPage}
          itemLabel="barang gudang umum"
        />
      </div>

      {/* Modal Edit Barang Gudang Umum */}
      {editModalOpen && editingItem && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 overflow-y-auto">
          <div className="w-full max-w-lg rounded-2xl bg-white dark:bg-slate-900 p-5 shadow-2xl border border-slate-200 dark:border-slate-800 space-y-4 my-auto">
            <div className="flex items-center justify-between">
              <h2 className="text-lg font-extrabold text-slate-900 dark:text-slate-100">
                Edit Barang Gudang Umum
              </h2>
              <button
                type="button"
                onClick={() => setEditModalOpen(false)}
                className="flex h-10 w-10 items-center justify-center rounded-xl hover:bg-slate-100"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <form onSubmit={handleSaveEditItem} className="space-y-3">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="text-xs font-bold text-slate-600 dark:text-slate-300">
                    Nama Barang *
                  </label>
                  <Input
                    value={itemName}
                    onChange={(e) => setItemName(e.target.value)}
                    placeholder="Contoh: Biji Kopi Arabika"
                    className="mt-1 min-h-[44px]"
                    required
                  />
                </div>
                <div>
                  <label className="text-xs font-bold text-slate-600 dark:text-slate-300">
                    Kode / SKU (Opsional)
                  </label>
                  <Input
                    value={itemSku}
                    onChange={(e) => setItemSku(e.target.value)}
                    placeholder="Contoh: KP-001"
                    className="mt-1 min-h-[44px]"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="text-xs font-bold text-slate-600 dark:text-slate-300">
                    Kategori Master Umum *
                  </label>
                  <select
                    value={itemCatId}
                    onChange={(e) => setItemCatId(e.target.value)}
                    className="mt-1 w-full min-h-[44px] rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 text-sm"
                    required
                  >
                    {initialData.categories.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="text-xs font-bold text-slate-600 dark:text-slate-300">
                    Satuan *
                  </label>
                  <select
                    value={itemUnit}
                    onChange={(e) => setItemUnit(e.target.value as IngredientUnit)}
                    className="mt-1 w-full min-h-[44px] rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 text-sm"
                  >
                    {WAREHOUSE_UNITS.map((u) => (
                      <option key={u} value={u}>
                        {u}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="text-xs font-bold text-slate-600 dark:text-slate-300">
                    Outlet Tujuan (1 Barang = 1 Outlet)
                  </label>
                  <select
                    value={itemOutletId}
                    onChange={(e) => setItemOutletId(e.target.value)}
                    className="mt-1 w-full min-h-[44px] rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 text-sm"
                  >
                    <option value="">-- Belum Dipetakan --</option>
                    {initialData.outlets.map((o) => (
                      <option key={o.id} value={o.id}>
                        {o.name}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="text-xs font-bold text-slate-600 dark:text-slate-300">
                    Stok Pusat Saat Ini
                  </label>
                  <Input
                    type="number"
                    step="0.001"
                    min="0"
                    value={itemInitialStock}
                    onChange={(e) => setItemInitialStock(e.target.value)}
                    className="mt-1 min-h-[44px]"
                  />
                </div>
                <div>
                  <label className="text-xs font-bold text-slate-600 dark:text-slate-300">
                    Batas Minimum (Min)
                  </label>
                  <Input
                    type="number"
                    step="0.001"
                    min="0"
                    value={itemMinStock}
                    onChange={(e) => setItemMinStock(e.target.value)}
                    className="mt-1 min-h-[44px]"
                  />
                </div>
                <div>
                  <label className="text-xs font-bold text-slate-600 dark:text-slate-300">
                    Batas Maksimum (Max)
                  </label>
                  <Input
                    type="number"
                    step="0.001"
                    min="0"
                    value={itemMaxStock}
                    onChange={(e) => setItemMaxStock(e.target.value)}
                    placeholder="0 = tanpa batas"
                    className="mt-1 min-h-[44px]"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/40 p-3">
                <div>
                  <label className="text-xs font-bold text-slate-600 dark:text-slate-300">
                    Harga Beli (Rp)
                  </label>
                  <Input
                    type="number"
                    min="0"
                    value={itemPurchasePrice}
                    onChange={(e) => setItemPurchasePrice(e.target.value)}
                    className="mt-1 min-h-[44px] bg-white dark:bg-slate-900"
                  />
                </div>
                <div>
                  <label className="text-xs font-bold text-slate-600 dark:text-slate-300">
                    Diskon (Rp)
                  </label>
                  <Input
                    type="number"
                    min="0"
                    value={itemDiscount}
                    onChange={(e) => setItemDiscount(e.target.value)}
                    className="mt-1 min-h-[44px] bg-white dark:bg-slate-900"
                  />
                </div>
                <div>
                  <label className="text-xs font-bold text-slate-600 dark:text-slate-300">
                    Ongkir / Unit (Rp)
                  </label>
                  <Input
                    type="number"
                    min="0"
                    value={itemShipping}
                    onChange={(e) => setItemShipping(e.target.value)}
                    className="mt-1 min-h-[44px] bg-white dark:bg-slate-900"
                  />
                </div>
                <div>
                  <div className="flex items-center justify-between">
                    <label className="text-xs font-bold text-slate-600 dark:text-slate-300">
                      PPN (Rp)
                    </label>
                    <button
                      type="button"
                      onClick={() =>
                        setItemPpn(
                          String(
                            Math.round(
                              Math.max(
                                0,
                                Number(itemPurchasePrice || 0) -
                                  Number(itemDiscount || 0)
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
                    value={itemPpn}
                    onChange={(e) => setItemPpn(e.target.value)}
                    className="mt-1 min-h-[44px] bg-white dark:bg-slate-900"
                  />
                </div>
                <div>
                  <label className="text-xs font-bold text-slate-600 dark:text-slate-300">
                    Harga Jual (Rp)
                  </label>
                  <Input
                    type="number"
                    min="0"
                    value={itemSellingPrice}
                    onChange={(e) => setItemSellingPrice(e.target.value)}
                    className="mt-1 min-h-[44px] bg-white dark:bg-slate-900 font-bold"
                  />
                </div>
                <div>
                  <label className="text-xs font-bold text-slate-600 dark:text-slate-300">
                    Toleransi Untung (%)
                  </label>
                  <Input
                    type="number"
                    step="0.5"
                    min="0"
                    max="1000"
                    value={itemLossTolerance}
                    onChange={(e) => setItemLossTolerance(e.target.value)}
                    placeholder="Contoh: 50"
                    className="mt-1 min-h-[44px] bg-white dark:bg-slate-900 font-bold"
                  />
                </div>
                <div className="col-span-2 sm:col-span-3 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 px-3 py-2">
                  <div>
                    <span className="text-[11px] text-slate-500">HPP Modal: </span>
                    <span className="text-sm font-extrabold text-sky-700 dark:text-sky-400">
                      {formatRupiah(computedEditHpp)}
                    </span>
                    <span className="mx-2 text-slate-300">•</span>
                    <span
                      className={`text-xs font-bold ${
                        computedEditMargin.marginAmount >= 0
                          ? "text-emerald-600"
                          : "text-rose-600"
                      }`}
                    >
                      Margin: {formatRupiah(computedEditMargin.marginAmount)} (
                      {computedEditMargin.marginPercent}%)
                    </span>
                  </div>
                  <div className="flex items-center gap-2 text-xs">
                    <span className="text-slate-500">
                      Batas Aman Untung ({Number(itemLossTolerance || 0)}%):{" "}
                      <strong className="text-slate-900 dark:text-slate-100">
                        {formatRupiah(computedEditThreshold)}
                      </strong>
                    </span>
                    {Number(itemSellingPrice || 0) > 0 && (
                      <span
                        className={`rounded-full px-2 py-0.5 text-[10px] font-extrabold ${
                          computedEditToleranceEval.status === "profit"
                            ? "bg-emerald-100 text-emerald-800"
                            : "bg-rose-100 text-rose-700"
                        }`}
                      >
                        {computedEditToleranceEval.status === "profit"
                          ? "UNTUNG"
                          : "RUGI (Di Bawah Toleransi)"}
                      </span>
                    )}
                  </div>
                </div>
              </div>

              <div>
                <label className="text-xs font-bold text-slate-600 dark:text-slate-300">
                  Catatan Barang
                </label>
                <Input
                  value={itemNotes}
                  onChange={(e) => setItemNotes(e.target.value)}
                  placeholder="Keterangan penyimpanan/kemasan..."
                  className="mt-1 min-h-[44px]"
                />
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => setEditModalOpen(false)}
                  className="min-h-[44px]"
                >
                  Batal
                </Button>
                <Button
                  type="submit"
                  disabled={isPending}
                  className="min-h-[44px] bg-[#0284C7] hover:bg-[#0369a1] text-white font-bold"
                >
                  {isPending ? "Menyimpan..." : "Simpan Barang"}
                </Button>
              </div>
            </form>
          </div>
        </div>
      )}

      <HppMarginCalculatorModal
        open={calcOpen}
        onClose={() => setCalcOpen(false)}
      />
    </div>
  );
}
