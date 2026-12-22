"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import {
  Boxes,
  Calculator,
  Check,
  Edit3,
  FileSpreadsheet,
  FolderCog,
  Link2,
  PackagePlus,
  Plus,
  RefreshCw,
  Search,
  SlidersHorizontal,
  Store,
  Trash2,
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
  adjustCentralStockManualAction,
  assignCentralItemToOutletsAction,
  deleteCentralCategoryAction,
  deleteCentralIngredientAction,
  removeCentralOutletMappingAction,
  syncOutletIngredientsToCentralWarehouseAction,
  upsertCentralCategoryAction,
  upsertCentralIngredientAction,
  type CentralCatalogData,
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

  // Modal Master Kategori Gudang Umum (CRUD)
  const [catModalOpen, setCatModalOpen] = React.useState(false);
  const [editingCatId, setEditingCatId] = React.useState<string | null>(null);
  const [catName, setCatName] = React.useState("");
  const [catDesc, setCatDesc] = React.useState("");

  // Modal Tambah/Edit Barang Gudang Umum
  const [itemModalOpen, setItemModalOpen] = React.useState(false);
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

  const computedItemHpp = React.useMemo(
    () =>
      calculateEffectiveUnitHpp({
        purchasePrice: Number(itemPurchasePrice || 0),
        purchaseDiscount: Number(itemDiscount || 0),
        shippingCost: Number(itemShipping || 0),
        ppnAmount: Number(itemPpn || 0),
      }),
    [itemPurchasePrice, itemDiscount, itemShipping, itemPpn]
  );

  const computedItemMargin = React.useMemo(
    () =>
      calculateItemMargin({
        hppUnitCost: computedItemHpp,
        sellingPrice: Number(itemSellingPrice || 0),
      }),
    [computedItemHpp, itemSellingPrice]
  );

  const computedProfitThreshold = React.useMemo(
    () =>
      calculateProfitThresholdFromPurchaseCost({
        purchaseCost: computedItemHpp,
        lossTolerancePercent: Number(itemLossTolerance || 0),
      }),
    [computedItemHpp, itemLossTolerance]
  );

  const computedToleranceEval = React.useMemo(
    () =>
      evaluateMarginVsTolerance({
        purchaseCost: computedItemHpp,
        sellingPrice: Number(itemSellingPrice || 0),
        lossTolerancePercent: Number(itemLossTolerance || 0),
      }),
    [computedItemHpp, itemSellingPrice, itemLossTolerance]
  );

  // Modal Pemetaan Barang -> Multi-Outlet
  const [mapTargetItem, setMapTargetItem] =
    React.useState<CentralIngredientRow | null>(null);
  const [selectedOutletIds, setSelectedOutletIds] = React.useState<string[]>(
    []
  );

  // Modal Penyesuaian Stok Cepat
  const [adjTargetItem, setAdjTargetItem] =
    React.useState<CentralIngredientRow | null>(null);
  const [adjDirection, setAdjDirection] = React.useState<"in" | "out">("in");
  const [adjQty, setAdjQty] = React.useState("1");
  const [adjUnitCost, setAdjUnitCost] = React.useState("0");
  const [adjReason, setAdjReason] = React.useState("");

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

  function openNewItemModal() {
    setEditingItem(null);
    setItemSku("");
    setItemName("");
    setItemCatId(initialData.categories[0]?.id ?? "");
    setItemUnit("kg");
    setItemOutletId(
      selectedOutletFilter !== "all" && selectedOutletFilter !== "unmapped"
        ? selectedOutletFilter
        : ""
    );
    setItemInitialStock("0");
    setItemMinStock("5");
    setItemMaxStock("0");
    setItemPurchasePrice("0");
    setItemDiscount("0");
    setItemShipping("0");
    setItemPpn("0");
    setItemSellingPrice("0");
    setItemLossTolerance("0");
    setItemNotes("");
    setItemModalOpen(true);
  }

  React.useEffect(() => {
    if (initialAction === "input" && initialData.schemaReady) {
      setEditingItem(null);
      setItemSku("");
      setItemName("");
      setItemCatId(initialData.categories[0]?.id ?? "");
      setItemUnit("kg");
      setItemOutletId("");
      setItemInitialStock("0");
      setItemMinStock("5");
      setItemMaxStock("0");
      setItemPurchasePrice("0");
      setItemDiscount("0");
      setItemShipping("0");
      setItemPpn("0");
      setItemSellingPrice("0");
      setItemLossTolerance("0");
      setItemNotes("");
      setItemModalOpen(true);
      router.replace("/dashboard/gudang-umum", { scroll: false });
    }
  }, [initialAction, initialData.schemaReady, initialData.categories, router]);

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
    setItemModalOpen(true);
  }

  function openMappingModal(item: CentralIngredientRow) {
    const existing = mappingsByCentralId.get(item.id) ?? [];
    setMapTargetItem(item);
    setSelectedOutletIds(existing[0] ? [existing[0].outlet_id] : []);
  }

  function openAdjustModal(item: CentralIngredientRow) {
    setAdjTargetItem(item);
    setAdjDirection("in");
    setAdjQty("1");
    setAdjUnitCost(String(item.unit_cost));
    setAdjReason("");
  }

  function handleSaveCategory(e: React.FormEvent) {
    e.preventDefault();
    startTransition(async () => {
      const res = await upsertCentralCategoryAction({
        id: editingCatId ?? undefined,
        name: catName,
        description: catDesc,
        sortOrder: initialData.categories.length + 1,
      });
      if (!res.ok) {
        toast.error(res.message);
        return;
      }
      toast.success(res.message);
      setEditingCatId(null);
      setCatName("");
      setCatDesc("");
      router.refresh();
    });
  }

  function handleDeleteCategory(id: string) {
    startTransition(async () => {
      const res = await deleteCentralCategoryAction(id);
      if (!res.ok) {
        toast.error(res.message);
        return;
      }
      toast.success(res.message);
      router.refresh();
    });
  }

  function handleSaveItem(e: React.FormEvent) {
    e.preventDefault();
    startTransition(async () => {
      const res = await upsertCentralIngredientAction({
        id: editingItem?.id,
        sku: itemSku,
        name: itemName,
        categoryId: itemCatId,
        unit: itemUnit,
        outletId: itemOutletId || null,
        initialStock: Number(itemInitialStock || 0),
        minStock: Number(itemMinStock || 0),
        maxStock: Math.max(0, Number(itemMaxStock || 0)),
        unitCost: computedItemHpp,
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
      setItemModalOpen(false);
      router.refresh();
    });
  }

  function handleSaveMapping() {
    if (!mapTargetItem) return;
    startTransition(async () => {
      const res = await assignCentralItemToOutletsAction({
        centralIngredientId: mapTargetItem.id,
        outletIds: selectedOutletIds.slice(0, 1),
      });
      if (!res.ok) {
        toast.error(res.message);
        return;
      }
      toast.success(res.message);
      setMapTargetItem(null);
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

  function handleSaveAdjust(e: React.FormEvent) {
    e.preventDefault();
    if (!adjTargetItem) return;
    startTransition(async () => {
      const res = await adjustCentralStockManualAction({
        centralIngredientId: adjTargetItem.id,
        direction: adjDirection,
        qty: Number(adjQty || 0),
        unitCost: Math.max(0, Math.round(Number(adjUnitCost || 0))),
        reason: adjReason,
      });
      if (!res.ok) {
        toast.error(res.message);
        return;
      }
      toast.success(res.message);
      setAdjTargetItem(null);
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

  if (!initialData.schemaReady) {
    return <CentralSchemaAlert message={initialData.schemaMessage} />;
  }

  return (
    <div className="space-y-5">
      {/* Header & Aksi Utama */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h1 className="text-xl sm:text-2xl font-extrabold text-slate-900 dark:text-slate-100 tracking-tight">
            Gudang Umum (Stok Induk & Pemetaan Outlet)
          </h1>
          <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400">
            Kelola stok bahan sebelum masuk ke outlet, master kategori umum, dan pemetaan barang ke cabang.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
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
          <Button
            type="button"
            variant="outline"
            onClick={() => setCatModalOpen(true)}
            className="min-h-[44px] gap-2 font-bold"
          >
            <FolderCog className="h-4 w-4" />
            Master Kategori Umum ({initialData.categories.length})
          </Button>
          <Button
            type="button"
            onClick={openNewItemModal}
            className="min-h-[44px] gap-2 bg-[#0284C7] hover:bg-[#0369a1] text-white font-bold"
          >
            <PackagePlus className="h-4 w-4" />
            Tambah Barang Gudang Umum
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
          <div className="text-xs font-semibold text-slate-500">Request & Retur Masuk</div>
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

      {/* Filter & Pencarian */}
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

        {/* Daftar Barang Gudang Umum + Pemetaan Outlet */}
        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-left text-xs sm:text-sm">
            <thead>
              <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/70 text-xs font-bold text-slate-500">
                <th className="px-3 py-3">Barang & Kategori</th>
                <th className="px-3 py-3 text-right">Stok Pusat (Min/Max)</th>
                <th className="px-3 py-3 text-right">Beli / HPP Modal</th>
                <th className="px-3 py-3 text-right">Harga Jual, Margin & Toleransi</th>
                <th className="px-3 py-3">Pemetaan ke Outlet</th>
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
                  const itemMaps = mappingsByCentralId.get(item.id) ?? [];
                  const maxStockVal = Number(item.max_stock ?? 0);
                  const stockControlStatus = evaluateMaxMinStockStatus({
                    currentStock: item.current_stock,
                    minStock: item.min_stock,
                    maxStock: maxStockVal,
                  });
                  const buyPrice = Number(item.purchase_price ?? item.unit_cost ?? 0);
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
                      <td className="px-3 py-3 text-right">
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
                      <td className="px-3 py-3 text-right">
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
                      <td className="px-3 py-3 text-right">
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
                      <td className="px-3 py-3">
                        <div className="flex flex-wrap gap-1.5">
                          {itemMaps.length === 0 ? (
                            <span className="text-xs text-slate-400 italic">
                              Belum dipetakan
                            </span>
                          ) : (
                            itemMaps.map((m) => (
                              <span
                                key={m.id}
                                className="inline-flex items-center gap-1 rounded-full border border-emerald-200 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-950/40 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-800 dark:text-emerald-300"
                              >
                                <Store className="h-3 w-3" />
                                {m.outlet_name} ({formatStockQty(m.outlet_stock)})
                                <button
                                  type="button"
                                  title="Lepas pemetaan outlet ini"
                                  onClick={() => handleRemoveMapping(m.id)}
                                  className="ml-0.5 text-emerald-600 hover:text-rose-600"
                                >
                                  <X className="h-3 w-3" />
                                </button>
                              </span>
                            ))
                          )}
                        </div>
                      </td>
                      <td className="px-3 py-3 text-xs text-slate-500">
                        <div className="font-semibold text-slate-700 dark:text-slate-300">
                          {item.created_by_name ?? "Owner / Gudang"}
                        </div>
                        <div>{formatDateTimeWIB(item.created_at)}</div>
                      </td>
                      <td className="px-3 py-3 text-right">
                        <div className="inline-flex flex-wrap justify-end gap-1.5">
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            onClick={() => openMappingModal(item)}
                            className="min-h-[40px] gap-1 text-xs font-bold border-sky-300 text-sky-700 hover:bg-sky-50"
                          >
                            <Link2 className="h-3.5 w-3.5" />
                            Outlet
                          </Button>
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            onClick={() => openAdjustModal(item)}
                            className="min-h-[40px] gap-1 text-xs font-bold"
                          >
                            <SlidersHorizontal className="h-3.5 w-3.5" />
                            Stok
                          </Button>
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            onClick={() => openEditItemModal(item)}
                            className="min-h-[40px] px-2.5"
                            title="Edit barang"
                          >
                            <Edit3 className="h-3.5 w-3.5" />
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

      {/* Modal CRUD Master Kategori Gudang Umum */}
      {catModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="w-full max-w-lg rounded-2xl bg-white dark:bg-slate-900 p-5 shadow-2xl border border-slate-200 dark:border-slate-800 space-y-4">
            <div className="flex items-center justify-between">
              <div>
                <h2 className="text-lg font-extrabold text-slate-900 dark:text-slate-100">
                  Master Kategori Gudang Umum
                </h2>
                <p className="text-xs text-slate-500">
                  Dipakai bersama oleh Barang Gudang Umum dan Master Supplier Umum.
                </p>
              </div>
              <button
                type="button"
                onClick={() => {
                  setCatModalOpen(false);
                  setEditingCatId(null);
                  setCatName("");
                  setCatDesc("");
                }}
                className="flex h-10 w-10 items-center justify-center rounded-xl hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <form onSubmit={handleSaveCategory} className="flex flex-col sm:flex-row gap-2">
              <Input
                value={catName}
                onChange={(e) => setCatName(e.target.value)}
                placeholder="Nama kategori baru (mis. Kopi & Susu)..."
                className="min-h-[44px] flex-1"
                required
              />
              <Button
                type="submit"
                disabled={isPending}
                className="min-h-[44px] gap-1.5 bg-[#0284C7] hover:bg-[#0369a1] text-white font-bold"
              >
                <Plus className="h-4 w-4" />
                {editingCatId ? "Simpan" : "Tambah"}
              </Button>
            </form>

            <div className="max-h-72 overflow-y-auto rounded-xl border border-slate-200 dark:border-slate-800 divide-y divide-slate-100 dark:divide-slate-800">
              {initialData.categories.map((cat) => (
                <div
                  key={cat.id}
                  className="flex items-center justify-between px-3.5 py-2.5 text-sm"
                >
                  <div>
                    <div className="font-bold text-slate-800 dark:text-slate-100">
                      {cat.name}
                    </div>
                    {cat.created_by_name && (
                      <div className="text-[11px] text-slate-400">
                        Oleh {cat.created_by_name}
                      </div>
                    )}
                  </div>
                  <div className="flex items-center gap-1">
                    <Button
                      type="button"
                      size="sm"
                      variant="ghost"
                      onClick={() => {
                        setEditingCatId(cat.id);
                        setCatName(cat.name);
                        setCatDesc(cat.description ?? "");
                      }}
                      className="min-h-[40px] text-xs font-bold text-sky-600"
                    >
                      Edit
                    </Button>
                    <Button
                      type="button"
                      size="sm"
                      variant="ghost"
                      disabled={isPending}
                      onClick={() => handleDeleteCategory(cat.id)}
                      className="min-h-[40px] text-xs font-bold text-rose-600"
                    >
                      Hapus
                    </Button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* Modal Tambah / Edit Barang Gudang Umum */}
      {itemModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="w-full max-w-lg rounded-2xl bg-white dark:bg-slate-900 p-5 shadow-2xl border border-slate-200 dark:border-slate-800 space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="text-lg font-extrabold text-slate-900 dark:text-slate-100">
                {editingItem
                  ? "Edit Barang Gudang Umum"
                  : "Tambah Barang Gudang Umum"}
              </h2>
              <button
                type="button"
                onClick={() => setItemModalOpen(false)}
                className="flex h-10 w-10 items-center justify-center rounded-xl hover:bg-slate-100"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <form onSubmit={handleSaveItem} className="space-y-3">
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
                    {editingItem ? "Stok Pusat Saat Ini" : "Stok Awal Pusat"}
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
                      {formatRupiah(computedItemHpp)}
                    </span>
                    <span className="mx-2 text-slate-300">•</span>
                    <span
                      className={`text-xs font-bold ${
                        computedItemMargin.marginAmount >= 0
                          ? "text-emerald-600"
                          : "text-rose-600"
                      }`}
                    >
                      Margin: {formatRupiah(computedItemMargin.marginAmount)} (
                      {computedItemMargin.marginPercent}%)
                    </span>
                  </div>
                  <div className="flex items-center gap-2 text-xs">
                    <span className="text-slate-500">
                      Batas Aman Untung ({Number(itemLossTolerance || 0)}%):{" "}
                      <strong className="text-slate-900 dark:text-slate-100">
                        {formatRupiah(computedProfitThreshold)}
                      </strong>
                    </span>
                    {Number(itemSellingPrice || 0) > 0 && (
                      <span
                        className={`rounded-full px-2 py-0.5 text-[10px] font-extrabold ${
                          computedToleranceEval.status === "profit"
                            ? "bg-emerald-100 text-emerald-800"
                            : "bg-rose-100 text-rose-700"
                        }`}
                      >
                        {computedToleranceEval.status === "profit"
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
                  onClick={() => setItemModalOpen(false)}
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

      {/* Modal Pemetaan Barang ke Outlet */}
      {mapTargetItem && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="w-full max-w-md rounded-2xl bg-white dark:bg-slate-900 p-5 shadow-2xl border border-slate-200 dark:border-slate-800 space-y-4">
            <div className="flex items-center justify-between">
              <div>
                <h2 className="text-lg font-extrabold text-slate-900 dark:text-slate-100">
                  Petakan Barang ke 1 Outlet
                </h2>
                <p className="text-xs text-slate-500">
                  Aturan 1 barang = 1 outlet. Pilih outlet pemilik{" "}
                  <strong>{mapTargetItem.name}</strong> ({mapTargetItem.unit}) agar stok &amp; mutasi tercatat jelas.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setMapTargetItem(null)}
                className="flex h-10 w-10 items-center justify-center rounded-xl hover:bg-slate-100"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="space-y-2 max-h-64 overflow-y-auto">
              <label
                className={`flex items-center justify-between rounded-xl border p-3.5 cursor-pointer min-h-[48px] transition ${
                  selectedOutletIds.length === 0
                    ? "border-slate-500 bg-slate-50 dark:bg-slate-800/60"
                    : "border-slate-200 dark:border-slate-800 hover:bg-slate-50"
                }`}
              >
                <span className="font-semibold text-sm text-slate-600 dark:text-slate-300">
                  Belum Dipetakan (Lepas Pemetaan Outlet)
                </span>
                <input
                  type="radio"
                  name="central-single-outlet-map"
                  checked={selectedOutletIds.length === 0}
                  onChange={() => setSelectedOutletIds([])}
                  className="h-4 w-4 text-sky-600"
                />
              </label>
              {initialData.outlets.map((outlet) => {
                const checked = selectedOutletIds[0] === outlet.id;
                return (
                  <label
                    key={outlet.id}
                    className={`flex items-center justify-between rounded-xl border p-3.5 cursor-pointer min-h-[52px] transition ${
                      checked
                        ? "border-sky-500 bg-sky-50/70 dark:bg-sky-950/40"
                        : "border-slate-200 dark:border-slate-800 hover:bg-slate-50"
                    }`}
                  >
                    <div className="flex items-center gap-2.5">
                      <Boxes className="h-4 w-4 text-sky-600" />
                      <span className="font-bold text-sm text-slate-800 dark:text-slate-100">
                        {outlet.name}
                      </span>
                    </div>
                    <input
                      type="radio"
                      name="central-single-outlet-map"
                      checked={checked}
                      onChange={() => setSelectedOutletIds([outlet.id])}
                      className="h-4 w-4 text-sky-600"
                    />
                  </label>
                );
              })}
            </div>

            <div className="flex justify-end gap-2">
              <Button
                type="button"
                variant="outline"
                onClick={() => setMapTargetItem(null)}
                className="min-h-[44px]"
              >
                Batal
              </Button>
              <Button
                type="button"
                disabled={isPending}
                onClick={handleSaveMapping}
                className="min-h-[44px] gap-1.5 bg-[#0284C7] hover:bg-[#0369a1] text-white font-bold"
              >
                <Check className="h-4 w-4" />
                Simpan Pemetaan
              </Button>
            </div>
          </div>
        </div>
      )}

      {/* Modal Penyesuaian Stok Cepat Gudang Umum */}
      {adjTargetItem && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="w-full max-w-md rounded-2xl bg-white dark:bg-slate-900 p-5 shadow-2xl border border-slate-200 dark:border-slate-800 space-y-4">
            <div className="flex items-center justify-between">
              <div>
                <h2 className="text-lg font-extrabold text-slate-900 dark:text-slate-100">
                  Penyesuaian Stok Gudang Umum
                </h2>
                <p className="text-xs text-slate-500">
                  {adjTargetItem.name} — Stok sekarang:{" "}
                  <strong>
                    {formatStockQty(adjTargetItem.current_stock)}{" "}
                    {adjTargetItem.unit}
                  </strong>
                </p>
              </div>
              <button
                type="button"
                onClick={() => setAdjTargetItem(null)}
                className="flex h-10 w-10 items-center justify-center rounded-xl hover:bg-slate-100"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <form onSubmit={handleSaveAdjust} className="space-y-3">
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => setAdjDirection("in")}
                  className={`min-h-[44px] rounded-xl border font-bold text-sm ${
                    adjDirection === "in"
                      ? "border-emerald-600 bg-emerald-50 text-emerald-800"
                      : "border-slate-200 text-slate-600"
                  }`}
                >
                  + Stok Masuk
                </button>
                <button
                  type="button"
                  onClick={() => setAdjDirection("out")}
                  className={`min-h-[44px] rounded-xl border font-bold text-sm ${
                    adjDirection === "out"
                      ? "border-rose-600 bg-rose-50 text-rose-800"
                      : "border-slate-200 text-slate-600"
                  }`}
                >
                  - Stok Keluar
                </button>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="text-xs font-bold text-slate-600">
                    Jumlah ({adjTargetItem.unit}) *
                  </label>
                  <Input
                    type="number"
                    step="0.001"
                    min="0.001"
                    value={adjQty}
                    onChange={(e) => setAdjQty(e.target.value)}
                    className="mt-1 min-h-[44px]"
                    required
                  />
                </div>
                {adjDirection === "in" && (
                  <div>
                    <label className="text-xs font-bold text-slate-600">
                      Harga / {adjTargetItem.unit} (Rp)
                    </label>
                    <Input
                      type="number"
                      min="0"
                      value={adjUnitCost}
                      onChange={(e) => setAdjUnitCost(e.target.value)}
                      className="mt-1 min-h-[44px]"
                    />
                  </div>
                )}
              </div>

              <div>
                <label className="text-xs font-bold text-slate-600">
                  Alasan Penyesuaian *
                </label>
                <Input
                  value={adjReason}
                  onChange={(e) => setAdjReason(e.target.value)}
                  placeholder="Contoh: Koreksi hitung fisik / stok awal tambahan"
                  className="mt-1 min-h-[44px]"
                  required
                />
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => setAdjTargetItem(null)}
                  className="min-h-[44px]"
                >
                  Batal
                </Button>
                <Button
                  type="submit"
                  disabled={isPending}
                  className="min-h-[44px] bg-[#0284C7] hover:bg-[#0369a1] text-white font-bold"
                >
                  Simpan Kartu Stok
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
