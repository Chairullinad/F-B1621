"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import {
  CalendarClock,
  Check,
  Edit3,
  SlidersHorizontal,
  Trash2,
  X,
} from "lucide-react";
import { toast } from "sonner";
import { InventoryCategoryModal } from "@/components/shared/inventory-category-modal";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { formatRupiah } from "@/lib/money";
import {
  SUPPLIER_PAYMENT_TYPES,
  computeDefaultDueDateWib,
  evaluatePoDueDateStatus,
  formatSupplierPaymentTermLabel,
  isImmediateSettlementPaymentType,
} from "@/lib/supplier-po";
import type { SupplierRow } from "@/lib/types/database";
import {
  createPurchaseOrderAction,
  createSupplierAction,
  deleteSupplierAction,
  paySupplierPurchaseOrderAction,
  receivePurchaseOrderAction,
  updateSupplierAction,
  type SupplierPageData,
} from "@/server/inventory";

function resolvePresetAndCustomType(rawType: string): {
  preset: string;
  custom: string;
} {
  const clean = rawType.trim();
  const matched = SUPPLIER_PAYMENT_TYPES.find(
    (p) => p !== "Lainnya" && p.toLowerCase() === clean.toLowerCase()
  );
  if (matched) {
    return { preset: matched, custom: "" };
  }
  return { preset: "Lainnya", custom: clean };
}

export function SupplierPoManager({
  initialData,
}: {
  initialData: SupplierPageData;
}) {
  const router = useRouter();
  const [isPending, startTransition] = React.useTransition();
  const [showAddSupplier, setShowAddSupplier] = React.useState(false);
  const [showCategoryModal, setShowCategoryModal] = React.useState(false);

  const canManageSupplierAndPo =
    initialData.currentRole === "owner" ||
    initialData.currentRole === "warehouse";
  const canPayDebt = initialData.currentRole === "owner";

  // Form tambah supplier
  const [supName, setSupName] = React.useState("");
  const [supCat, setSupCat] = React.useState(
    initialData.categories[0]?.name ?? "Daging & Ayam"
  );
  const [supContact, setSupContact] = React.useState("");
  const [supAddress, setSupAddress] = React.useState("");
  const [supPayPreset, setSupPayPreset] = React.useState<string>("Tunai");
  const [supPayCustom, setSupPayCustom] = React.useState<string>("");
  const [supTempoDays, setSupTempoDays] = React.useState<string>("14");

  // Edit / Hapus supplier
  const [editingSupId, setEditingSupId] = React.useState<string | null>(null);
  const [editSupName, setEditSupName] = React.useState("");
  const [editSupCat, setEditSupCat] = React.useState("");
  const [editSupContact, setEditSupContact] = React.useState("");
  const [editSupAddress, setEditSupAddress] = React.useState("");
  const [editSupPayPreset, setEditSupPayPreset] = React.useState("Tunai");
  const [editSupPayCustom, setEditSupPayCustom] = React.useState("");
  const [editSupTempoDays, setEditSupTempoDays] = React.useState("14");
  const [editSupActive, setEditSupActive] = React.useState(true);
  const [confirmDeleteSupId, setConfirmDeleteSupId] = React.useState<
    string | null
  >(null);

  // Form PO
  const firstSupplier = initialData.suppliers[0];
  const [poSupplierId, setPoSupplierId] = React.useState(
    firstSupplier?.id ?? ""
  );
  const [poIngredientId, setPoIngredientId] = React.useState(
    initialData.ingredients[0]?.id ?? ""
  );
  const [poQty, setPoQty] = React.useState("25");
  const [poUnitCost, setPoUnitCost] = React.useState(
    String(initialData.ingredients[0]?.unit_cost ?? 15000)
  );
  const [poPayPreset, setPoPayPreset] = React.useState<string>(() =>
    resolvePresetAndCustomType(firstSupplier?.payment_type ?? "Tunai").preset
  );
  const [poPayCustom, setPoPayCustom] = React.useState<string>(() =>
    resolvePresetAndCustomType(firstSupplier?.payment_type ?? "Tunai").custom
  );
  const [poDueDate, setPoDueDate] = React.useState<string>(() => {
    const type = firstSupplier?.payment_type ?? "Tunai";
    if (isImmediateSettlementPaymentType(type)) return "";
    return computeDefaultDueDateWib(
      initialData.todayWib,
      firstSupplier?.default_tempo_days ?? 14
    );
  });

  // Pelunasan Hutang PO (Owner)
  const [payingPoId, setPayingPoId] = React.useState<string | null>(null);
  const [payoffMethod, setPayoffMethod] = React.useState<"cash" | "transfer">(
    "transfer"
  );

  React.useEffect(() => {
    if (
      initialData.categories.length > 0 &&
      !initialData.categories.some((c) => c.name === supCat)
    ) {
      setSupCat(initialData.categories[0]!.name);
    }
  }, [initialData.categories, supCat]);

  const supplierCategoryOptions = React.useMemo(() => {
    const names = initialData.categories.map((c) => c.name);
    if (supCat && !names.includes(supCat)) names.unshift(supCat);
    return names;
  }, [initialData.categories, supCat]);

  const totalPayables = initialData.suppliers.reduce(
    (s, x) => s + Number(x.payable_balance),
    0
  );
  const activePoCount = initialData.purchaseOrders.filter(
    (p) => p.status === "pending" || p.status === "dikirim"
  ).length;
  const totalPoValue = initialData.purchaseOrders.reduce(
    (s, p) => s + Number(p.total_amount),
    0
  );

  const effectiveCreateSupPayType =
    supPayPreset === "Lainnya" ? supPayCustom.trim() : supPayPreset;
  const createSupNeedsTempo = !isImmediateSettlementPaymentType(
    effectiveCreateSupPayType || "Tempo"
  );

  const effectiveEditSupPayType =
    editSupPayPreset === "Lainnya" ? editSupPayCustom.trim() : editSupPayPreset;
  const editSupNeedsTempo = !isImmediateSettlementPaymentType(
    effectiveEditSupPayType || "Tempo"
  );

  const effectivePoPayType =
    poPayPreset === "Lainnya" ? poPayCustom.trim() : poPayPreset;
  const poRequiresDueDate = !isImmediateSettlementPaymentType(
    effectivePoPayType || "Tempo"
  );

  function handleSelectPoSupplier(supplierId: string) {
    setPoSupplierId(supplierId);
    const sup = initialData.suppliers.find((s) => s.id === supplierId);
    if (!sup) return;
    const { preset, custom } = resolvePresetAndCustomType(
      sup.payment_type || "Tunai"
    );
    setPoPayPreset(preset);
    setPoPayCustom(custom);
    if (isImmediateSettlementPaymentType(sup.payment_type || "Tunai")) {
      setPoDueDate("");
    } else {
      setPoDueDate(
        computeDefaultDueDateWib(
          initialData.todayWib,
          sup.default_tempo_days > 0 ? sup.default_tempo_days : 14
        )
      );
    }
  }

  function handlePoPaymentPresetChange(nextPreset: string) {
    setPoPayPreset(nextPreset);
    if (isImmediateSettlementPaymentType(nextPreset)) {
      setPoDueDate("");
    } else if (!poDueDate) {
      const sup = initialData.suppliers.find((s) => s.id === poSupplierId);
      const days =
        sup && sup.default_tempo_days > 0 ? sup.default_tempo_days : 14;
      setPoDueDate(computeDefaultDueDateWib(initialData.todayWib, days));
    }
  }

  function handleCreateSupplier(e: React.FormEvent) {
    e.preventDefault();
    if (!effectiveCreateSupPayType) {
      toast.error("Isi jenis pembayaran supplier.");
      return;
    }
    startTransition(async () => {
      const res = await createSupplierAction({
        name: supName,
        category: supCat,
        contact: supContact,
        address: supAddress,
        paymentType: effectiveCreateSupPayType,
        defaultTempoDays: createSupNeedsTempo
          ? Math.max(0, parseInt(supTempoDays, 10) || 0)
          : 0,
        rating: 5,
      });
      if (!res.ok) {
        toast.error(res.message);
        return;
      }
      toast.success(res.message);
      setSupName("");
      setSupContact("");
      setSupAddress("");
      setSupPayCustom("");
      setShowAddSupplier(false);
      router.refresh();
    });
  }

  function startEditSupplier(s: SupplierRow) {
    const { preset, custom } = resolvePresetAndCustomType(
      s.payment_type || "Tunai"
    );
    setEditingSupId(s.id);
    setEditSupName(s.name);
    setEditSupCat(s.category);
    setEditSupContact(s.contact);
    setEditSupAddress(s.address);
    setEditSupPayPreset(preset);
    setEditSupPayCustom(custom);
    setEditSupTempoDays(String(s.default_tempo_days || 14));
    setEditSupActive(s.is_active);
    setConfirmDeleteSupId(null);
  }

  function handleSaveEditSupplier(s: SupplierRow) {
    if (!effectiveEditSupPayType) {
      toast.error("Isi jenis pembayaran supplier.");
      return;
    }
    startTransition(async () => {
      const res = await updateSupplierAction({
        id: s.id,
        name: editSupName,
        category: editSupCat,
        contact: editSupContact,
        address: editSupAddress,
        paymentType: effectiveEditSupPayType,
        defaultTempoDays: editSupNeedsTempo
          ? Math.max(0, parseInt(editSupTempoDays, 10) || 0)
          : 0,
        rating: s.rating,
        isActive: editSupActive,
      });
      if (!res.ok) {
        toast.error(res.message);
        return;
      }
      toast.success(res.message);
      setEditingSupId(null);
      router.refresh();
    });
  }

  function handleDeleteSupplier(id: string) {
    startTransition(async () => {
      const res = await deleteSupplierAction({ id });
      if (!res.ok) {
        toast.error(res.message);
        return;
      }
      toast.success(res.message);
      setConfirmDeleteSupId(null);
      router.refresh();
    });
  }

  function handleCreatePo(e: React.FormEvent) {
    e.preventDefault();
    if (!effectivePoPayType) {
      toast.error("Pilih atau isi jenis pembayaran PO.");
      return;
    }
    if (poRequiresDueDate && !poDueDate) {
      toast.error("Pilih tanggal jatuh tempo pembayaran untuk PO Tempo.");
      return;
    }
    startTransition(async () => {
      const res = await createPurchaseOrderAction({
        supplierId: poSupplierId,
        ingredientId: poIngredientId,
        qty: Number(poQty) || 0,
        unitCost: parseInt(poUnitCost, 10) || 0,
        paymentType: effectivePoPayType,
        dueDate: poRequiresDueDate ? poDueDate : null,
      });
      if (!res.ok) {
        toast.error(res.message);
        return;
      }
      toast.success(res.message);
      router.refresh();
    });
  }

  function handleReceivePo(poId: string) {
    startTransition(async () => {
      const res = await receivePurchaseOrderAction({ poId });
      if (!res.ok) {
        toast.error(res.message);
        return;
      }
      toast.success(res.message);
      router.refresh();
    });
  }

  function handleConfirmPayPo(poId: string) {
    startTransition(async () => {
      const res = await paySupplierPurchaseOrderAction({
        poId,
        paymentMethod: payoffMethod,
      });
      if (!res.ok) {
        toast.error(res.message);
        return;
      }
      toast.success(res.message);
      setPayingPoId(null);
      router.refresh();
    });
  }

  return (
    <div className="space-y-6">
      {/* 4 KPI Stat Cards */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 shadow-xs">
          <div className="text-xs font-semibold text-slate-500 dark:text-slate-400">
            Total Supplier
          </div>
          <div className="mt-1 text-3xl font-extrabold text-slate-900 dark:text-slate-100">
            {initialData.suppliers.length}
          </div>
          <div className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            {initialData.suppliers.filter((s) => s.is_active).length} supplier
            aktif
          </div>
        </div>

        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 shadow-xs">
          <div className="text-xs font-semibold text-slate-500 dark:text-slate-400">
            Total Hutang Usaha
          </div>
          <div className="mt-1 text-2xl font-extrabold text-amber-600 dark:text-amber-400">
            {formatRupiah(totalPayables)}
          </div>
          <div className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            Tercatat di Neraca (Kewajiban)
          </div>
        </div>

        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 shadow-xs">
          <div className="text-xs font-semibold text-slate-500 dark:text-slate-400">
            PO Aktif
          </div>
          <div className="mt-1 text-3xl font-extrabold text-blue-600 dark:text-blue-400">
            {activePoCount}
          </div>
          <div className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            Menunggu penerimaan gudang
          </div>
        </div>

        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 shadow-xs">
          <div className="text-xs font-semibold text-slate-500 dark:text-slate-400">
            Total PO Periode Ini
          </div>
          <div className="mt-1 text-2xl font-extrabold text-slate-900 dark:text-slate-100">
            {formatRupiah(totalPoValue)}
          </div>
          <div className="mt-1 text-xs text-emerald-700 dark:text-emerald-400">
            Terintegrasi ke Persediaan &amp; Kas/Hutang
          </div>
        </div>
      </div>

      {/* Daftar Supplier */}
      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 shadow-xs">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-base font-bold text-slate-900 dark:text-slate-100">
            Daftar Supplier — f&amp;b1621
          </h3>
          <div className="flex flex-wrap items-center gap-2">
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
            {canManageSupplierAndPo && (
              <Button
                type="button"
                size="sm"
                onClick={() => setShowAddSupplier(!showAddSupplier)}
                className="min-h-10 bg-[#1E88E5] text-white hover:bg-[#1976D2]"
              >
                {showAddSupplier ? "Tutup Form" : "+ Tambah Supplier"}
              </Button>
            )}
          </div>
        </div>

        {showAddSupplier && canManageSupplierAndPo ? (
          <form
            onSubmit={handleCreateSupplier}
            className="mb-5 space-y-3 rounded-xl border border-blue-200 dark:border-blue-800 bg-blue-50/40 dark:bg-blue-950/30 p-4"
          >
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                  Nama Supplier
                </label>
                <Input
                  placeholder="Nama Perusahaan / Toko"
                  value={supName}
                  onChange={(e) => setSupName(e.target.value)}
                  required
                />
              </div>
              <div>
                <div className="mb-1 flex items-center justify-between">
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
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
                  value={supCat}
                  onChange={(e) => setSupCat(e.target.value)}
                  className="h-9 w-full rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 text-sm text-slate-900 dark:text-slate-100"
                >
                  {supplierCategoryOptions.map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                  No. Telepon / Kontak
                </label>
                <Input
                  placeholder="08xx / WA"
                  value={supContact}
                  onChange={(e) => setSupContact(e.target.value)}
                  required
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                  Alamat Lengkap
                </label>
                <Input
                  placeholder="Alamat supplier"
                  value={supAddress}
                  onChange={(e) => setSupAddress(e.target.value)}
                  required
                />
              </div>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3 lg:grid-cols-4 items-end">
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                  Jenis Pembayaran
                </label>
                <select
                  value={supPayPreset}
                  onChange={(e) => setSupPayPreset(e.target.value)}
                  className="h-9 w-full rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 text-sm text-slate-900 dark:text-slate-100"
                >
                  {SUPPLIER_PAYMENT_TYPES.map((pt) => (
                    <option key={pt} value={pt}>
                      {pt}
                    </option>
                  ))}
                </select>
              </div>

              {supPayPreset === "Lainnya" && (
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                    Nama Jenis Pembayaran
                  </label>
                  <Input
                    placeholder="Cth: Giro 30 Hari / Cicilan"
                    value={supPayCustom}
                    onChange={(e) => setSupPayCustom(e.target.value)}
                    required
                  />
                </div>
              )}

              {createSupNeedsTempo && (
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                    Lama Tempo Default (Hari)
                  </label>
                  <Input
                    type="number"
                    min={0}
                    max={365}
                    value={supTempoDays}
                    onChange={(e) => setSupTempoDays(e.target.value)}
                    placeholder="14"
                  />
                </div>
              )}

              <div className="flex justify-end sm:col-span-1 lg:col-start-4">
                <Button
                  type="submit"
                  disabled={isPending}
                  className="min-h-10 w-full bg-[#1E88E5] text-white hover:bg-[#1976D2]"
                >
                  Simpan Supplier
                </Button>
              </div>
            </div>
          </form>
        ) : null}

        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-left text-xs sm:text-sm">
            <thead>
              <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/80 text-xs font-bold text-slate-500 dark:text-slate-400">
                <th className="px-3 py-2.5">Nama Supplier</th>
                <th className="px-3 py-2.5">Kategori</th>
                <th className="px-3 py-2.5">Kontak</th>
                <th className="px-3 py-2.5">Jenis Bayar &amp; Tempo</th>
                <th className="px-3 py-2.5 text-right">Hutang Usaha</th>
                <th className="px-3 py-2.5">Status</th>
                {canManageSupplierAndPo && (
                  <th className="px-3 py-2.5 text-right">Aksi</th>
                )}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {initialData.suppliers.map((s) => {
                if (editingSupId === s.id) {
                  return (
                    <tr
                      key={s.id}
                      className="bg-sky-50/50 dark:bg-sky-950/20"
                    >
                      <td className="px-2 py-2 space-y-1">
                        <Input
                          value={editSupName}
                          onChange={(e) => setEditSupName(e.target.value)}
                          className="h-8 text-xs"
                          placeholder="Nama Supplier"
                        />
                        <Input
                          value={editSupAddress}
                          onChange={(e) => setEditSupAddress(e.target.value)}
                          className="h-8 text-xs"
                          placeholder="Alamat"
                        />
                      </td>
                      <td className="px-2 py-2">
                        <select
                          value={editSupCat}
                          onChange={(e) => setEditSupCat(e.target.value)}
                          className="h-8 w-full rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-1.5 text-xs"
                        >
                          {Array.from(
                            new Set([
                              ...initialData.categories.map((c) => c.name),
                              ...(editSupCat ? [editSupCat] : []),
                            ])
                          ).map((cat) => (
                            <option key={cat} value={cat}>
                              {cat}
                            </option>
                          ))}
                        </select>
                      </td>
                      <td className="px-2 py-2">
                        <Input
                          value={editSupContact}
                          onChange={(e) => setEditSupContact(e.target.value)}
                          className="h-8 text-xs"
                        />
                      </td>
                      <td className="px-2 py-2 space-y-1">
                        <select
                          value={editSupPayPreset}
                          onChange={(e) => setEditSupPayPreset(e.target.value)}
                          className="h-8 w-full rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-1.5 text-xs"
                        >
                          {SUPPLIER_PAYMENT_TYPES.map((pt) => (
                            <option key={pt} value={pt}>
                              {pt}
                            </option>
                          ))}
                        </select>
                        {editSupPayPreset === "Lainnya" && (
                          <Input
                            value={editSupPayCustom}
                            onChange={(e) => setEditSupPayCustom(e.target.value)}
                            placeholder="Jenis lain..."
                            className="h-8 text-xs"
                          />
                        )}
                        {editSupNeedsTempo && (
                          <Input
                            type="number"
                            min={0}
                            max={365}
                            value={editSupTempoDays}
                            onChange={(e) => setEditSupTempoDays(e.target.value)}
                            placeholder="Hari tempo"
                            className="h-8 text-xs"
                          />
                        )}
                      </td>
                      <td className="px-3 py-2 text-right font-bold">
                        {s.payable_balance > 0
                          ? formatRupiah(s.payable_balance)
                          : "—"}
                      </td>
                      <td className="px-2 py-2">
                        <select
                          value={editSupActive ? "active" : "inactive"}
                          onChange={(e) =>
                            setEditSupActive(e.target.value === "active")
                          }
                          className="h-8 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-1.5 text-xs"
                        >
                          <option value="active">aktif</option>
                          <option value="inactive">nonaktif</option>
                        </select>
                      </td>
                      {canManageSupplierAndPo && (
                        <td className="px-2 py-2 text-right">
                          <div className="inline-flex gap-1">
                            <Button
                              type="button"
                              size="sm"
                              disabled={isPending}
                              onClick={() => handleSaveEditSupplier(s)}
                              className="h-8 bg-emerald-600 px-2.5 text-xs text-white hover:bg-emerald-700"
                            >
                              <Check className="mr-1 h-3.5 w-3.5" />
                              Simpan
                            </Button>
                            <Button
                              type="button"
                              size="sm"
                              variant="ghost"
                              onClick={() => setEditingSupId(null)}
                              className="h-8 px-2 text-xs"
                            >
                              <X className="h-3.5 w-3.5" />
                            </Button>
                          </div>
                        </td>
                      )}
                    </tr>
                  );
                }

                return (
                  <tr
                    key={s.id}
                    className="hover:bg-slate-50 dark:hover:bg-slate-800/60"
                  >
                    <td className="px-3 py-2.5">
                      <div className="font-bold text-slate-900 dark:text-slate-100">
                        {s.name}
                      </div>
                      <div className="text-xs text-slate-500 dark:text-slate-400">
                        {s.address}
                      </div>
                    </td>
                    <td className="px-3 py-2.5">
                      <span className="inline-block rounded-full bg-blue-100 dark:bg-blue-950/60 px-2.5 py-0.5 text-[11px] font-bold text-blue-800 dark:text-blue-300">
                        {s.category}
                      </span>
                    </td>
                    <td className="px-3 py-2.5 font-mono text-xs text-slate-700 dark:text-slate-300">
                      {s.contact}
                    </td>
                    <td className="px-3 py-2.5 font-semibold text-slate-700 dark:text-slate-300">
                      {formatSupplierPaymentTermLabel(
                        s.payment_type,
                        s.default_tempo_days
                      )}
                    </td>
                    <td className="px-3 py-2.5 text-right">
                      {s.payable_balance > 0 ? (
                        <strong className="text-amber-600 dark:text-amber-400">
                          {formatRupiah(s.payable_balance)}
                        </strong>
                      ) : (
                        <span className="text-slate-400">—</span>
                      )}
                    </td>
                    <td className="px-3 py-2.5">
                      <span
                        className={`inline-block rounded-full px-2.5 py-0.5 text-[11px] font-bold ${
                          s.is_active
                            ? "bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300"
                            : "bg-red-100 text-red-800 dark:bg-red-950/60 dark:text-red-300"
                        }`}
                      >
                        {s.is_active ? "aktif" : "nonaktif"}
                      </span>
                    </td>
                    {canManageSupplierAndPo && (
                      <td className="px-3 py-2.5 text-right">
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            disabled={isPending}
                            onClick={() => startEditSupplier(s)}
                            className="inline-flex items-center gap-1 rounded-md border border-slate-200 dark:border-slate-700 px-2 py-1 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                          >
                            <Edit3 className="h-3 w-3" />
                            Edit
                          </button>
                          {confirmDeleteSupId === s.id ? (
                            <>
                              <button
                                type="button"
                                disabled={isPending}
                                onClick={() => handleDeleteSupplier(s.id)}
                                className="rounded-md bg-rose-600 px-2 py-1 text-xs font-semibold text-white hover:bg-rose-700 cursor-pointer"
                              >
                                Hapus
                              </button>
                              <button
                                type="button"
                                onClick={() => setConfirmDeleteSupId(null)}
                                className="px-1 text-xs text-slate-500 cursor-pointer"
                              >
                                Batal
                              </button>
                            </>
                          ) : (
                            <button
                              type="button"
                              disabled={isPending}
                              onClick={() => setConfirmDeleteSupId(s.id)}
                              aria-label="Hapus supplier"
                              className="rounded-md p-1 text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40 cursor-pointer"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          )}
                        </div>
                      </td>
                    )}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      {/* Buat PO Baru */}
      {canManageSupplierAndPo && (
        <form
          onSubmit={handleCreatePo}
          className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 shadow-xs space-y-4"
        >
          <h3 className="text-base font-bold text-slate-900 dark:text-slate-100">
            Buat Purchase Order (PO) Bahan Baku
          </h3>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-600 dark:text-slate-300">
                Pilih Supplier
              </label>
              <select
                value={poSupplierId}
                onChange={(e) => handleSelectPoSupplier(e.target.value)}
                className="h-10 w-full rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 text-sm text-slate-900 dark:text-slate-100"
              >
                {initialData.suppliers.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name} (
                    {formatSupplierPaymentTermLabel(
                      s.payment_type,
                      s.default_tempo_days
                    )}
                    )
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-600 dark:text-slate-300">
                Bahan Baku
              </label>
              <select
                value={poIngredientId}
                onChange={(e) => {
                  setPoIngredientId(e.target.value);
                  const found = initialData.ingredients.find(
                    (i) => i.id === e.target.value
                  );
                  if (found) setPoUnitCost(String(found.unit_cost));
                }}
                className="h-10 w-full rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 text-sm text-slate-900 dark:text-slate-100"
              >
                {initialData.ingredients.map((i) => (
                  <option key={i.id} value={i.id}>
                    {i.name} ({i.unit})
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-600 dark:text-slate-300">
                Kuantitas Beli
              </label>
              <Input
                type="number"
                step="0.5"
                min="0.1"
                value={poQty}
                onChange={(e) => setPoQty(e.target.value)}
                required
                className="h-10"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-600 dark:text-slate-300">
                Harga Beli / Satuan (Rp)
              </label>
              <Input
                type="number"
                min="100"
                value={poUnitCost}
                onChange={(e) => setPoUnitCost(e.target.value)}
                required
                className="h-10"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3 lg:grid-cols-4 items-end">
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-600 dark:text-slate-300">
                Jenis Pembayaran PO
              </label>
              <select
                value={poPayPreset}
                onChange={(e) => handlePoPaymentPresetChange(e.target.value)}
                className="h-10 w-full rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 text-sm text-slate-900 dark:text-slate-100"
              >
                {SUPPLIER_PAYMENT_TYPES.map((pt) => (
                  <option key={pt} value={pt}>
                    {pt}
                  </option>
                ))}
              </select>
            </div>

            {poPayPreset === "Lainnya" && (
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-600 dark:text-slate-300">
                  Keterangan Jenis Pembayaran
                </label>
                <Input
                  placeholder="Cth: Konsinyasi / Giro"
                  value={poPayCustom}
                  onChange={(e) => setPoPayCustom(e.target.value)}
                  required
                  className="h-10"
                />
              </div>
            )}

            {poRequiresDueDate && (
              <div>
                <label className="mb-1 flex items-center gap-1 text-xs font-semibold text-amber-700 dark:text-amber-300">
                  <CalendarClock className="h-3.5 w-3.5" />
                  <span>Tanggal Jatuh Tempo Pembayaran</span>
                </label>
                <input
                  type="date"
                  value={poDueDate}
                  onChange={(e) => setPoDueDate(e.target.value)}
                  required
                  className="h-10 w-full rounded-md border border-amber-300 dark:border-amber-700 bg-white dark:bg-slate-900 px-3 text-sm font-semibold text-slate-900 dark:text-slate-100"
                />
              </div>
            )}

            <div className="lg:col-start-4">
              <Button
                type="submit"
                disabled={isPending}
                className="min-h-10 w-full bg-[#1E88E5] text-white hover:bg-[#1976D2]"
              >
                {isPending ? "Membuat PO..." : "Terbitkan Purchase Order"}
              </Button>
            </div>
          </div>
        </form>
      )}

      {/* Daftar Purchase Order */}
      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 shadow-xs">
        <h3 className="mb-3 text-base font-bold text-slate-900 dark:text-slate-100">
          Daftar Purchase Order (PO)
        </h3>
        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-left text-xs sm:text-sm">
            <thead>
              <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/80 text-xs font-bold text-slate-500 dark:text-slate-400">
                <th className="px-3 py-2.5">No. PO</th>
                <th className="px-3 py-2.5">Supplier</th>
                <th className="px-3 py-2.5">Tanggal</th>
                <th className="px-3 py-2.5">Pembayaran &amp; Jatuh Tempo</th>
                <th className="px-3 py-2.5">Item</th>
                <th className="px-3 py-2.5 text-right">Total</th>
                <th className="px-3 py-2.5">Status</th>
                <th className="px-3 py-2.5">Aksi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {initialData.purchaseOrders.map((p) => {
                const dueInfo = evaluatePoDueDateStatus({
                  dueDate: p.due_date,
                  status: p.status,
                  todayWib: initialData.todayWib,
                });

                return (
                  <tr
                    key={p.id}
                    className="hover:bg-slate-50 dark:hover:bg-slate-800/60"
                  >
                    <td className="px-3 py-2.5 font-extrabold text-slate-900 dark:text-slate-100">
                      {p.po_no}
                    </td>
                    <td className="px-3 py-2.5 font-medium text-slate-800 dark:text-slate-200">
                      {p.supplier_name_snapshot}
                    </td>
                    <td className="px-3 py-2.5 text-slate-600 dark:text-slate-400">
                      {p.order_date}
                    </td>
                    <td className="px-3 py-2.5">
                      <div className="font-semibold text-slate-800 dark:text-slate-200">
                        {p.payment_type || "Tunai"}
                      </div>
                      {dueInfo.kind !== "none" && (
                        <span
                          className={`mt-0.5 inline-block rounded px-1.5 py-0.5 text-[11px] font-bold ${
                            dueInfo.kind === "overdue"
                              ? "bg-rose-100 text-rose-800 dark:bg-rose-950/60 dark:text-rose-300"
                              : dueInfo.kind === "due_soon"
                                ? "bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300"
                                : "bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300"
                          }`}
                        >
                          {dueInfo.label}
                        </span>
                      )}
                    </td>
                    <td className="px-3 py-2.5 text-xs text-slate-700 dark:text-slate-300">
                      {p.items_summary}
                    </td>
                    <td className="px-3 py-2.5 text-right font-bold text-slate-900 dark:text-slate-100">
                      {formatRupiah(Number(p.total_amount))}
                    </td>
                    <td className="px-3 py-2.5">
                      <span
                        className={`inline-block rounded-full px-2.5 py-0.5 text-[11px] font-bold ${
                          p.status === "lunas" || p.status === "diterima"
                            ? "bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300"
                            : p.status === "dikirim"
                              ? "bg-blue-100 text-blue-800 dark:bg-blue-950/60 dark:text-blue-300"
                              : "bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300"
                        }`}
                      >
                        {p.status}
                      </span>
                    </td>
                    <td className="px-3 py-2.5">
                      {canManageSupplierAndPo &&
                      (p.status === "pending" || p.status === "dikirim") ? (
                        <button
                          type="button"
                          disabled={isPending}
                          onClick={() => handleReceivePo(p.id)}
                          className="rounded-lg bg-emerald-100 px-3 py-1.5 text-xs font-bold text-emerald-800 hover:bg-emerald-200 dark:bg-emerald-950/60 dark:text-emerald-300 dark:hover:bg-emerald-900/70 cursor-pointer"
                        >
                          ✓ Terima Barang (+Stok)
                        </button>
                      ) : canPayDebt && p.status === "diterima" ? (
                        payingPoId === p.id ? (
                          <div className="flex flex-wrap items-center gap-1">
                            <select
                              value={payoffMethod}
                              onChange={(e) =>
                                setPayoffMethod(
                                  e.target.value as "cash" | "transfer"
                                )
                              }
                              className="h-8 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-1.5 text-xs"
                            >
                              <option value="transfer">Transfer</option>
                              <option value="cash">Kas Tunai</option>
                            </select>
                            <button
                              type="button"
                              disabled={isPending}
                              onClick={() => handleConfirmPayPo(p.id)}
                              className="rounded bg-blue-600 px-2.5 py-1 text-xs font-bold text-white hover:bg-blue-700 cursor-pointer"
                            >
                              Bayar
                            </button>
                            <button
                              type="button"
                              onClick={() => setPayingPoId(null)}
                              className="px-1 text-xs text-slate-500 cursor-pointer"
                            >
                              Batal
                            </button>
                          </div>
                        ) : (
                          <button
                            type="button"
                            disabled={isPending}
                            onClick={() => setPayingPoId(p.id)}
                            className="rounded-lg bg-blue-100 px-3 py-1.5 text-xs font-bold text-blue-800 hover:bg-blue-200 dark:bg-blue-950/60 dark:text-blue-300 dark:hover:bg-blue-900/70 cursor-pointer"
                          >
                            Lunasi Hutang
                          </button>
                        )
                      ) : (
                        <span className="text-xs text-slate-400 dark:text-slate-500">
                          {p.status === "diterima"
                            ? "Menunggu Pelunasan Owner"
                            : "Selesai"}
                        </span>
                      )}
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
        scope="supplier"
        title="Kelola Kategori Supplier"
        subtitle="Tambah, edit, atau hapus kategori supplier untuk cabang ini."
        categories={initialData.categories}
        onCreated={(createdName) => setSupCat(createdName)}
      />
    </div>
  );
}
