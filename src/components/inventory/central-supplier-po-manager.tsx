"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import {
  Building2,
  CheckCircle2,
  CreditCard,
  Edit3,
  FilePlus2,
  FileSpreadsheet,
  Plus,
  Trash2,
  Truck,
  X,
  XCircle,
} from "lucide-react";
import { toast } from "sonner";
import { TablePagination } from "@/components/shared/table-pagination";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { calculatePurchaseOrderTotals } from "@/lib/central-warehouse";
import { formatDateTimeWIB, toWibDateString } from "@/lib/datetime";
import { formatRupiah } from "@/lib/money";
import {
  computeDefaultDueDateWib,
  evaluatePoDueDateStatus,
  formatSupplierPaymentTermLabel,
  isImmediateSettlementPaymentType,
  SUPPLIER_PAYMENT_TYPES,
} from "@/lib/supplier-po";
import type { CentralSupplierRow } from "@/lib/types/database";
import {
  cancelCentralPurchaseOrderAction,
  createCentralPurchaseOrderAction,
  deleteCentralSupplierAction,
  payCentralPurchaseOrderAction,
  receiveCentralPurchaseOrderAction,
  upsertCentralSupplierAction,
  type CentralSupplierAndPoData,
} from "@/server/central-warehouse";
import { CentralSchemaAlert } from "./central-schema-alert";

export function CentralSupplierPoManager({
  initialData,
  mode = "all",
}: {
  initialData: CentralSupplierAndPoData;
  mode?: "suppliers" | "po" | "all";
}) {
  const router = useRouter();
  const [isPending, startTransition] = React.useTransition();
  const [activeTab, setActiveTab] = React.useState<"suppliers" | "po">(
    mode === "po" ? "po" : "suppliers"
  );
  const [supPageSize, setSupPageSize] = React.useState<number>(5);
  const [supPage, setSupPage] = React.useState<number>(1);
  const [poPageSize, setPoPageSize] = React.useState<number>(5);
  const [poPage, setPoPage] = React.useState<number>(1);
  const [poStatusFilter, setPoStatusFilter] = React.useState<
    "all" | "pending" | "diterima" | "lunas" | "cancelled"
  >("all");
  const [filterStartDate, setFilterStartDate] = React.useState<string>(
    initialData.activeStartDate
  );
  const [filterEndDate, setFilterEndDate] = React.useState<string>(
    initialData.activeEndDate
  );

  React.useEffect(() => {
    setFilterStartDate(initialData.activeStartDate);
    setFilterEndDate(initialData.activeEndDate);
  }, [initialData.activeStartDate, initialData.activeEndDate]);

  React.useEffect(() => {
    if (mode === "suppliers") setActiveTab("suppliers");
    else if (mode === "po") setActiveTab("po");
  }, [mode]);

  // Modal Supplier
  const [supModalOpen, setSupModalOpen] = React.useState(false);
  const [editingSup, setEditingSup] =
    React.useState<CentralSupplierRow | null>(null);
  const [supName, setSupName] = React.useState("");
  const [supCategoryId, setSupCategoryId] = React.useState(
    initialData.categories[0]?.id ?? ""
  );
  const [supContact, setSupContact] = React.useState("");
  const [supAddress, setSupAddress] = React.useState("");
  const [supBank, setSupBank] = React.useState("");
  const [supPaymentType, setSupPaymentType] = React.useState<string>("Tunai");
  const [supCustomPayType, setSupCustomPayType] = React.useState("");
  const [supTempoDays, setSupTempoDays] = React.useState("14");
  const [supTempoNotes, setSupTempoNotes] = React.useState("");

  // Form Buat PO Gudang Umum
  const [poModalOpen, setPoModalOpen] = React.useState(false);
  const [poSupplierId, setPoSupplierId] = React.useState(
    initialData.suppliers[0]?.id ?? ""
  );
  const [poOrderDate, setPoOrderDate] = React.useState(() => toWibDateString());
  const [poPaymentType, setPoPaymentType] = React.useState("Tunai");
  const [poTempoDays, setPoTempoDays] = React.useState("0");
  const [poDueDate, setPoDueDate] = React.useState("");
  const [poDiscount, setPoDiscount] = React.useState("0");
  const [poShipping, setPoShipping] = React.useState("0");
  const [poPpn, setPoPpn] = React.useState("0");
  const [poNotes, setPoNotes] = React.useState("");
  const [poItems, setPoItems] = React.useState<
    Array<{ ingredientId: string; qty: string; unitCost: string }>
  >(() =>
    initialData.ingredients[0]
      ? [
          {
            ingredientId: initialData.ingredients[0].id,
            qty: "10",
            unitCost: String(initialData.ingredients[0].unit_cost),
          },
        ]
      : []
  );

  // Modal Pelunasan Hutang PO
  const [payPoId, setPayPoId] = React.useState<string | null>(null);
  const [payMethod, setPayMethod] = React.useState<"cash" | "transfer">(
    "transfer"
  );

  // Modal Batalkan PO
  const [cancelPoTarget, setCancelPoTarget] = React.useState<{
    id: string;
    poNo: string;
  } | null>(null);
  const [cancelPoReason, setCancelPoReason] = React.useState("");

  const todayWib = React.useMemo(() => toWibDateString(), []);
  const poSubtotal = React.useMemo(
    () =>
      poItems.reduce(
        (sum, row) =>
          sum + Math.round(Number(row.qty || 0) * Number(row.unitCost || 0)),
        0
      ),
    [poItems]
  );
  const poCalculated = React.useMemo(
    () =>
      calculatePurchaseOrderTotals({
        subtotalAmount: poSubtotal,
        discountAmount: Number(poDiscount || 0),
        shippingCost: Number(poShipping || 0),
        ppnAmount: Number(poPpn || 0),
      }),
    [poSubtotal, poDiscount, poShipping, poPpn]
  );

  function openNewSupplier() {
    setEditingSup(null);
    setSupName("");
    setSupCategoryId(initialData.categories[0]?.id ?? "");
    setSupContact("");
    setSupAddress("");
    setSupBank("");
    setSupPaymentType("Tunai");
    setSupCustomPayType("");
    setSupTempoDays("14");
    setSupTempoNotes("");
    setSupModalOpen(true);
  }

  function openEditSupplier(sup: CentralSupplierRow) {
    setEditingSup(sup);
    setSupName(sup.name);
    setSupCategoryId(sup.category_id ?? initialData.categories[0]?.id ?? "");
    setSupContact(sup.contact);
    setSupAddress(sup.address);
    setSupBank(sup.bank_account ?? "");
    const presetMatch = SUPPLIER_PAYMENT_TYPES.find(
      (t) => t.toLowerCase() === sup.payment_type.toLowerCase() && t !== "Lainnya"
    );
    if (presetMatch) {
      setSupPaymentType(presetMatch);
      setSupCustomPayType("");
    } else {
      setSupPaymentType("Lainnya");
      setSupCustomPayType(sup.payment_type);
    }
    setSupTempoDays(String(sup.default_tempo_days ?? 0));
    setSupTempoNotes(sup.tempo_due_notes ?? "");
    setSupModalOpen(true);
  }

  function handleSaveSupplier(e: React.FormEvent) {
    e.preventDefault();
    const resolvedPayType =
      supPaymentType === "Lainnya" ? supCustomPayType.trim() : supPaymentType;
    if (!resolvedPayType) {
      toast.error("Isi nama jenis pembayaran kustom.");
      return;
    }

    startTransition(async () => {
      const res = await upsertCentralSupplierAction({
        id: editingSup?.id,
        name: supName,
        categoryId: supCategoryId,
        contact: supContact,
        address: supAddress || "-",
        bankAccount: supBank,
        paymentType: resolvedPayType,
        defaultTempoDays: isImmediateSettlementPaymentType(resolvedPayType)
          ? 0
          : Math.max(0, Math.round(Number(supTempoDays || 0))),
        tempoDueNotes: supTempoNotes,
        rating: 5,
      });
      if (!res.ok) {
        toast.error(res.message);
        return;
      }
      toast.success(res.message);
      setSupModalOpen(false);
      router.refresh();
    });
  }

  function handleDeleteSupplier(id: string) {
    startTransition(async () => {
      const res = await deleteCentralSupplierAction(id);
      if (!res.ok) {
        toast.error(res.message);
        return;
      }
      toast.success(res.message);
      router.refresh();
    });
  }

  function applySupplierToPoForm(supplierId: string, orderDateVal: string) {
    setPoSupplierId(supplierId);
    const sup = initialData.suppliers.find((s) => s.id === supplierId);
    if (!sup) return;
    setPoPaymentType(sup.payment_type);
    const days = sup.default_tempo_days ?? 0;
    setPoTempoDays(String(days));
    setPoDueDate(
      isImmediateSettlementPaymentType(sup.payment_type)
        ? orderDateVal
        : computeDefaultDueDateWib(orderDateVal, days)
    );
  }

  function openNewPoModal() {
    const firstSup = initialData.suppliers[0];
    const d = toWibDateString();
    setPoOrderDate(d);
    setPoNotes("");
    if (firstSup) {
      applySupplierToPoForm(firstSup.id, d);
    }
    setPoModalOpen(true);
  }

  function handleCreatePo(e: React.FormEvent) {
    e.preventDefault();
    startTransition(async () => {
      const res = await createCentralPurchaseOrderAction({
        supplierId: poSupplierId,
        orderDate: poOrderDate,
        paymentType: poPaymentType,
        tempoDays: Math.max(0, Math.round(Number(poTempoDays || 0))),
        dueDate: poDueDate || null,
        discountAmount: Math.max(0, Math.round(Number(poDiscount || 0))),
        shippingCost: Math.max(0, Math.round(Number(poShipping || 0))),
        ppnAmount: Math.max(0, Math.round(Number(poPpn || 0))),
        notes: poNotes,
        items: poItems.map((i) => ({
          ingredientId: i.ingredientId,
          qty: Number(i.qty || 0),
          unitCost: Math.max(0, Math.round(Number(i.unitCost || 0))),
        })),
      });
      if (!res.ok) {
        toast.error(res.message);
        return;
      }
      toast.success(res.message);
      setPoModalOpen(false);
      router.refresh();
    });
  }

  function handleReceivePo(poId: string) {
    startTransition(async () => {
      const res = await receiveCentralPurchaseOrderAction(poId);
      if (!res.ok) {
        toast.error(res.message);
        return;
      }
      toast.success(res.message);
      router.refresh();
    });
  }

  function handlePayPo() {
    if (!payPoId) return;
    startTransition(async () => {
      const res = await payCentralPurchaseOrderAction({
        poId: payPoId,
        method: payMethod,
      });
      if (!res.ok) {
        toast.error(res.message);
        return;
      }
      toast.success(res.message);
      setPayPoId(null);
      router.refresh();
    });
  }

  function handleConfirmCancelPo(e: React.FormEvent) {
    e.preventDefault();
    if (!cancelPoTarget) return;
    startTransition(async () => {
      const res = await cancelCentralPurchaseOrderAction({
        poId: cancelPoTarget.id,
        reason: cancelPoReason,
      });
      if (!res.ok) {
        toast.error(res.message);
        return;
      }
      toast.success(res.message);
      setCancelPoTarget(null);
      setCancelPoReason("");
      router.refresh();
    });
  }

  const poCountsByStatus = React.useMemo(() => {
    let pending = 0;
    let diterima = 0;
    let lunas = 0;
    let cancelled = 0;
    for (const po of initialData.purchaseOrders) {
      if (po.status === "pending" || po.status === "dikirim") pending += 1;
      else if (po.status === "diterima") diterima += 1;
      else if (po.status === "lunas") lunas += 1;
      else if (po.status === "cancelled") cancelled += 1;
    }
    return {
      all: initialData.purchaseOrders.length,
      pending,
      diterima,
      lunas,
      cancelled,
    };
  }, [initialData.purchaseOrders]);

  const filteredPos = React.useMemo(() => {
    return initialData.purchaseOrders.filter((po) => {
      if (poStatusFilter === "all") return true;
      if (poStatusFilter === "pending") {
        return po.status === "pending" || po.status === "dikirim";
      }
      return po.status === poStatusFilter;
    });
  }, [initialData.purchaseOrders, poStatusFilter]);

  if (!initialData.schemaReady) {
    return <CentralSchemaAlert message={initialData.schemaMessage} />;
  }

  const paginatedSuppliers = initialData.suppliers.slice(
    (supPage - 1) * supPageSize,
    supPage * supPageSize
  );
  const paginatedPos = filteredPos.slice(
    (poPage - 1) * poPageSize,
    poPage * poPageSize
  );

  const pageTitle =
    mode === "suppliers"
      ? "Master Supplier Gudang Umum"
      : mode === "po"
        ? "PO Masuk Gudang Umum"
        : "Master Supplier & PO Gudang Umum";
  const pageSubtitle =
    mode === "suppliers"
      ? "Daftar supplier Gudang Umum berdasarkan kategori barang umum, metode pembayaran & tempo jatuh tempo."
      : mode === "po"
        ? `Riwayat Purchase Order (PO) masuk Gudang Umum (${filterStartDate} s/d ${filterEndDate}).`
        : "Kategori supplier mengikuti Master Kategori Gudang Umum, lengkap dengan jenis pembayaran & tempo jatuh tempo.";

  function applyPoDateFilter(start: string, end: string, showAll = false) {
    setPoPage(1);
    const params = new URLSearchParams();
    if (showAll) {
      params.set("all", "1");
    } else {
      if (start) params.set("startDate", start);
      if (end) params.set("endDate", end);
    }
    const basePath =
      mode === "po"
        ? "/dashboard/gudang-umum/po"
        : "/dashboard/gudang-umum/supplier";
    router.push(`${basePath}?${params.toString()}`);
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h1 className="text-xl sm:text-2xl font-extrabold text-slate-900 dark:text-slate-100">
            {pageTitle}
          </h1>
          <p className="text-xs sm:text-sm text-slate-500">{pageSubtitle}</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <a
            href="/api/export/inventory?scope=central&dataset=supplier_po"
            className="inline-flex min-h-[44px] items-center gap-2 rounded-lg border border-emerald-300 bg-emerald-50 px-3.5 text-sm font-bold text-emerald-800 hover:bg-emerald-100"
          >
            <FileSpreadsheet className="h-4 w-4" />
            Export Excel (.xlsx)
          </a>
          {mode !== "po" && (
            <Button
              type="button"
              variant={mode === "suppliers" ? "default" : "outline"}
              onClick={openNewSupplier}
              className={`min-h-[44px] gap-2 font-bold ${
                mode === "suppliers"
                  ? "bg-[#0284C7] hover:bg-[#0369a1] text-white"
                  : ""
              }`}
            >
              <Building2 className="h-4 w-4" />
              Tambah Supplier
            </Button>
          )}
          {mode !== "suppliers" && (
            <Button
              type="button"
              onClick={openNewPoModal}
              className="min-h-[44px] gap-2 bg-[#0284C7] hover:bg-[#0369a1] text-white font-bold"
            >
              <FilePlus2 className="h-4 w-4" />
              Buat PO Gudang Umum
            </Button>
          )}
        </div>
      </div>

      {/* Ringkasan */}
      {mode === "suppliers" ? (
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
            <div className="text-xs font-semibold text-slate-500">Total Supplier Aktif</div>
            <div className="mt-1 text-2xl font-extrabold text-slate-900 dark:text-slate-100">
              {initialData.suppliers.length}
            </div>
          </div>
          <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
            <div className="text-xs font-semibold text-slate-500">Kategori Master Supplier</div>
            <div className="mt-1 text-2xl font-extrabold text-sky-700 dark:text-sky-400">
              {initialData.categories.length}
            </div>
          </div>
        </div>
      ) : (
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
          <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
            <div className="text-xs font-semibold text-slate-500">Total PO Pusat</div>
            <div className="mt-1 text-2xl font-extrabold text-sky-700 dark:text-sky-400">
              {poCountsByStatus.all}
            </div>
          </div>
          <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
            <div className="text-xs font-semibold text-slate-500">Pending / Dikirim</div>
            <div className="mt-1 text-2xl font-extrabold text-slate-900 dark:text-slate-100">
              {poCountsByStatus.pending}
            </div>
          </div>
          <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
            <div className="text-xs font-semibold text-slate-500">Diterima (Tempo)</div>
            <div className="mt-1 text-2xl font-extrabold text-amber-600 dark:text-amber-400">
              {poCountsByStatus.diterima}
            </div>
          </div>
          <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
            <div className="text-xs font-semibold text-slate-500">Lunas / Selesai</div>
            <div className="mt-1 text-2xl font-extrabold text-emerald-600 dark:text-emerald-400">
              {poCountsByStatus.lunas}
            </div>
          </div>
        </div>
      )}

      {/* Switcher Tab (hanya saat mode === "all") */}
      {mode === "all" && (
        <div className="inline-flex rounded-xl bg-slate-100 dark:bg-slate-800 p-1 gap-1">
          <button
            type="button"
            onClick={() => setActiveTab("suppliers")}
            className={`min-h-[44px] px-4 rounded-lg text-sm font-bold transition ${
              activeTab === "suppliers"
                ? "bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs"
                : "text-slate-500 hover:text-slate-800"
            }`}
          >
            Master Supplier ({initialData.suppliers.length})
          </button>
          <button
            type="button"
            onClick={() => setActiveTab("po")}
            className={`min-h-[44px] px-4 rounded-lg text-sm font-bold transition ${
              activeTab === "po"
                ? "bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs"
                : "text-slate-500 hover:text-slate-800"
            }`}
          >
            Purchase Order Masuk ({initialData.purchaseOrders.length})
          </button>
        </div>
      )}

      {(mode === "suppliers" || (mode === "all" && activeTab === "suppliers")) ? (
        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 space-y-3 overflow-x-auto">
          <table className="w-full border-collapse text-left text-xs sm:text-sm">
            <thead>
              <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/70 text-xs font-bold text-slate-500">
                <th className="px-3 py-3">Supplier &amp; Kategori</th>
                <th className="px-3 py-3">Kontak &amp; Alamat</th>
                <th className="px-3 py-3">Jenis Pembayaran &amp; Tempo</th>
                <th className="px-3 py-3">Diinput Oleh</th>
                <th className="px-3 py-3 text-right">Aksi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {paginatedSuppliers.length === 0 ? (
                <tr>
                  <td colSpan={5} className="py-10 text-center text-slate-400">
                    Belum ada Master Supplier Umum.
                  </td>
                </tr>
              ) : (
                paginatedSuppliers.map((sup) => (
                  <tr key={sup.id}>
                    <td className="px-3 py-3">
                      <div className="font-bold text-slate-900 dark:text-slate-100">
                        {sup.name}
                      </div>
                      <span className="inline-block mt-0.5 rounded-md bg-sky-50 dark:bg-sky-950/60 px-2 py-0.5 text-[11px] font-semibold text-sky-700 dark:text-sky-300">
                        {sup.category}
                      </span>
                    </td>
                    <td className="px-3 py-3 text-xs text-slate-600 dark:text-slate-300">
                      <div className="font-semibold">{sup.contact}</div>
                      <div className="text-slate-400">{sup.address}</div>
                      {sup.bank_account && (
                        <div className="text-[11px] text-sky-700">
                          Rek: {sup.bank_account}
                        </div>
                      )}
                    </td>
                    <td className="px-3 py-3">
                      <span className="rounded-full bg-amber-50 dark:bg-amber-950/50 border border-amber-200 dark:border-amber-800 px-2.5 py-0.5 text-xs font-bold text-amber-800 dark:text-amber-300">
                        {formatSupplierPaymentTermLabel(
                          sup.payment_type,
                          sup.default_tempo_days
                        )}
                      </span>
                      {sup.tempo_due_notes && (
                        <div className="mt-1 text-[11px] text-slate-400">
                          {sup.tempo_due_notes}
                        </div>
                      )}
                    </td>
                    <td className="px-3 py-3 text-xs text-slate-500">
                      <div>{sup.created_by_name ?? "Owner"}</div>
                      <div>{formatDateTimeWIB(sup.created_at)}</div>
                    </td>
                    <td className="px-3 py-3 text-right">
                      <div className="inline-flex gap-1">
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          onClick={() => openEditSupplier(sup)}
                          className="min-h-[40px] px-2.5"
                        >
                          <Edit3 className="h-3.5 w-3.5" />
                        </Button>
                        <Button
                          type="button"
                          size="sm"
                          variant="ghost"
                          disabled={isPending}
                          onClick={() => handleDeleteSupplier(sup.id)}
                          className="min-h-[40px] px-2.5 text-rose-600"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </Button>
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
          <TablePagination
            totalItems={initialData.suppliers.length}
            pageSize={supPageSize}
            onPageSizeChange={setSupPageSize}
            currentPage={supPage}
            onPageChange={setSupPage}
            itemLabel="supplier"
          />
        </div>
      ) : (
        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 space-y-3 overflow-x-auto">
          <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-2.5">
            <div className="inline-flex flex-wrap rounded-xl bg-slate-100 dark:bg-slate-800 p-1 gap-1">
              {(
                [
                  { key: "all", label: `Semua (${poCountsByStatus.all})` },
                  { key: "pending", label: `Pending (${poCountsByStatus.pending})` },
                  { key: "diterima", label: `Diterima (${poCountsByStatus.diterima})` },
                  { key: "lunas", label: `Lunas / Selesai (${poCountsByStatus.lunas})` },
                  { key: "cancelled", label: `Dibatalkan (${poCountsByStatus.cancelled})` },
                ] as const
              ).map((st) => (
                <button
                  key={st.key}
                  type="button"
                  onClick={() => {
                    setPoStatusFilter(st.key);
                    setPoPage(1);
                  }}
                  className={`min-h-[38px] px-3 rounded-lg text-xs font-bold transition ${
                    poStatusFilter === st.key
                      ? "bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs"
                      : "text-slate-500 hover:text-slate-800"
                  }`}
                >
                  {st.label}
                </button>
              ))}
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <Input
                type="date"
                value={filterStartDate}
                onChange={(e) => setFilterStartDate(e.target.value)}
                className="min-h-[42px] w-36 text-xs"
              />
              <span className="text-xs text-slate-400">s/d</span>
              <Input
                type="date"
                value={filterEndDate}
                onChange={(e) => setFilterEndDate(e.target.value)}
                className="min-h-[42px] w-36 text-xs"
              />
              <Button
                type="button"
                variant="outline"
                onClick={() => applyPoDateFilter(filterStartDate, filterEndDate)}
                className="min-h-[42px] text-xs font-bold"
              >
                Terapkan Tanggal
              </Button>
              <Button
                type="button"
                variant="outline"
                onClick={() => applyPoDateFilter(todayWib, todayWib)}
                className="min-h-[42px] text-xs font-bold"
              >
                Hari Ini
              </Button>
              <Button
                type="button"
                variant="ghost"
                onClick={() => applyPoDateFilter("", "", true)}
                className="min-h-[42px] text-xs font-bold text-slate-600"
              >
                Semua Tanggal
              </Button>
            </div>
          </div>
          <table className="w-full border-collapse text-left text-xs sm:text-sm">
            <thead>
              <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/70 text-xs font-bold text-slate-500">
                <th className="px-3 py-3">No. PO & Tanggal</th>
                <th className="px-3 py-3">Supplier & Jenis Bayar</th>
                <th className="px-3 py-3">Ringkasan Barang</th>
                <th className="px-3 py-3 text-right">Total</th>
                <th className="px-3 py-3">Status & Jatuh Tempo</th>
                <th className="px-3 py-3">User & Waktu</th>
                <th className="px-3 py-3 text-right">Aksi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {paginatedPos.length === 0 ? (
                <tr>
                  <td colSpan={7} className="py-10 text-center text-slate-400">
                    Belum ada Purchase Order Gudang Umum pada rentang tanggal ini.
                  </td>
                </tr>
              ) : (
                paginatedPos.map((po) => {
                  const dueStatus = evaluatePoDueDateStatus({
                    dueDate: po.due_date,
                    status: po.status,
                    todayWib,
                  });
                  return (
                    <tr key={po.id}>
                      <td className="px-3 py-3">
                        <div className="font-mono font-bold">{po.po_no}</div>
                        <div className="text-[11px] text-slate-400">
                          Tgl PO: {po.order_date}
                        </div>
                      </td>
                      <td className="px-3 py-3">
                        <div className="font-bold">
                          {po.supplier_name_snapshot}
                        </div>
                        <div className="text-[11px] text-slate-500">
                          {formatSupplierPaymentTermLabel(
                            po.payment_type,
                            po.tempo_days
                          )}
                        </div>
                      </td>
                      <td className="px-3 py-3 text-xs text-slate-600 max-w-[240px]">
                        {po.items_summary}
                      </td>
                      <td className="px-3 py-3 text-right">
                        <div className="font-extrabold">
                          {formatRupiah(po.total_amount)}
                        </div>
                        {(Number(po.discount_amount ?? 0) > 0 ||
                          Number(po.shipping_cost ?? 0) > 0 ||
                          Number(po.ppn_amount ?? 0) > 0) && (
                          <div className="text-[10px] text-slate-400">
                            Disc -{formatRupiah(Number(po.discount_amount ?? 0))} • Ongkir +
                            {formatRupiah(Number(po.shipping_cost ?? 0))} • PPN +
                            {formatRupiah(Number(po.ppn_amount ?? 0))}
                          </div>
                        )}
                      </td>
                      <td className="px-3 py-3">
                        <span
                          className={`inline-block rounded-full px-2.5 py-0.5 text-[11px] font-bold ${
                            po.status === "lunas"
                              ? "bg-emerald-50 text-emerald-700"
                              : po.status === "diterima"
                                ? "bg-amber-50 text-amber-800"
                                : po.status === "cancelled"
                                  ? "bg-rose-50 text-rose-700"
                                  : "bg-sky-50 text-sky-700"
                          }`}
                        >
                          {po.status === "cancelled"
                            ? "DIBATALKAN"
                            : po.status === "lunas"
                              ? "LUNAS / SELESAI"
                              : po.status.toUpperCase()}
                        </span>
                        {po.due_date && (
                          <div
                            className={`mt-1 text-[11px] font-semibold ${
                              dueStatus.kind === "overdue"
                                ? "text-rose-600"
                                : dueStatus.kind === "due_soon"
                                  ? "text-amber-600"
                                  : "text-slate-400"
                            }`}
                          >
                            {dueStatus.label}
                          </div>
                        )}
                      </td>
                      <td className="px-3 py-3 text-xs text-slate-500">
                        <div>Buat: {po.created_by_name}</div>
                        <div>{formatDateTimeWIB(po.created_at)}</div>
                        {po.received_by_name && po.received_at && (
                          <div className="text-[11px] text-emerald-700">
                            Terima: {po.received_by_name} (
                            {formatDateTimeWIB(po.received_at)})
                          </div>
                        )}
                        {po.notes && (
                          <div className="text-[11px] text-slate-400 mt-0.5">
                            {po.notes}
                          </div>
                        )}
                      </td>
                      <td className="px-3 py-3 text-right">
                        {po.status === "pending" || po.status === "dikirim" ? (
                          <div className="inline-flex flex-wrap justify-end gap-1.5">
                            <Button
                              type="button"
                              size="sm"
                              disabled={isPending}
                              onClick={() => handleReceivePo(po.id)}
                              className="min-h-[40px] gap-1 bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs"
                            >
                              <Truck className="h-3.5 w-3.5" />
                              Terima Barang
                            </Button>
                            <Button
                              type="button"
                              size="sm"
                              variant="outline"
                              disabled={isPending}
                              onClick={() => {
                                setCancelPoTarget({ id: po.id, poNo: po.po_no });
                                setCancelPoReason("");
                              }}
                              className="min-h-[40px] gap-1 border-rose-300 text-rose-600 hover:bg-rose-50 font-bold text-xs"
                            >
                              <XCircle className="h-3.5 w-3.5" />
                              Batalkan PO
                            </Button>
                          </div>
                        ) : po.status === "diterima" ? (
                          <Button
                            type="button"
                            size="sm"
                            disabled={isPending}
                            onClick={() => setPayPoId(po.id)}
                            className="min-h-[40px] gap-1 bg-amber-600 hover:bg-amber-700 text-white font-bold text-xs"
                          >
                            <CreditCard className="h-3.5 w-3.5" />
                            Lunasi Tempo
                          </Button>
                        ) : po.status === "cancelled" ? (
                          <span className="inline-flex items-center gap-1 text-xs font-bold text-rose-600">
                            <XCircle className="h-4 w-4" />
                            Dibatalkan
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 text-xs font-bold text-emerald-600">
                            <CheckCircle2 className="h-4 w-4" />
                            Selesai
                          </span>
                        )}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
          <TablePagination
            totalItems={filteredPos.length}
            pageSize={poPageSize}
            onPageSizeChange={setPoPageSize}
            currentPage={poPage}
            onPageChange={setPoPage}
            itemLabel="PO masuk"
          />
        </div>
      )}

      {/* Modal Tambah/Edit Supplier Umum */}
      {supModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="w-full max-w-lg rounded-2xl bg-white dark:bg-slate-900 p-5 shadow-2xl border border-slate-200 dark:border-slate-800 space-y-4 max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between">
              <h2 className="text-lg font-extrabold">
                {editingSup
                  ? "Edit Master Supplier Umum"
                  : "Tambah Master Supplier Umum"}
              </h2>
              <button
                type="button"
                onClick={() => setSupModalOpen(false)}
                className="flex h-10 w-10 items-center justify-center rounded-xl hover:bg-slate-100"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <form onSubmit={handleSaveSupplier} className="space-y-3">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="text-xs font-bold text-slate-600">
                    Nama Supplier *
                  </label>
                  <Input
                    value={supName}
                    onChange={(e) => setSupName(e.target.value)}
                    placeholder="PT Pangan Nusantara"
                    className="mt-1 min-h-[44px]"
                    required
                  />
                </div>
                <div>
                  <label className="text-xs font-bold text-slate-600">
                    Kategori Master Umum *
                  </label>
                  <select
                    value={supCategoryId}
                    onChange={(e) => setSupCategoryId(e.target.value)}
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
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="text-xs font-bold text-slate-600">
                    No. Telp / WA *
                  </label>
                  <Input
                    value={supContact}
                    onChange={(e) => setSupContact(e.target.value)}
                    placeholder="0812..."
                    className="mt-1 min-h-[44px]"
                    required
                  />
                </div>
                <div>
                  <label className="text-xs font-bold text-slate-600">
                    No. Rekening / Bank
                  </label>
                  <Input
                    value={supBank}
                    onChange={(e) => setSupBank(e.target.value)}
                    placeholder="BCA 123456 a.n ..."
                    className="mt-1 min-h-[44px]"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="text-xs font-bold text-slate-600">
                    Jenis Pembayaran *
                  </label>
                  <select
                    value={supPaymentType}
                    onChange={(e) => setSupPaymentType(e.target.value)}
                    className="mt-1 w-full min-h-[44px] rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 text-sm"
                  >
                    {SUPPLIER_PAYMENT_TYPES.map((t) => (
                      <option key={t} value={t}>
                        {t}
                      </option>
                    ))}
                  </select>
                </div>
                {!isImmediateSettlementPaymentType(
                  supPaymentType === "Lainnya"
                    ? supCustomPayType
                    : supPaymentType
                ) && (
                  <div>
                    <label className="text-xs font-bold text-slate-600">
                      Tempo Pembayaran (Hari)
                    </label>
                    <Input
                      type="number"
                      min="0"
                      max="365"
                      value={supTempoDays}
                      onChange={(e) => setSupTempoDays(e.target.value)}
                      className="mt-1 min-h-[44px]"
                    />
                  </div>
                )}
              </div>

              {supPaymentType === "Lainnya" && (
                <div>
                  <label className="text-xs font-bold text-slate-600">
                    Nama Jenis Pembayaran Kustom *
                  </label>
                  <Input
                    value={supCustomPayType}
                    onChange={(e) => setSupCustomPayType(e.target.value)}
                    placeholder="Contoh: Giro 30 Hari"
                    className="mt-1 min-h-[44px]"
                    required
                  />
                </div>
              )}

              <div>
                <label className="text-xs font-bold text-slate-600">
                  Catatan Tempo / Jadwal Pembayaran
                </label>
                <Input
                  value={supTempoNotes}
                  onChange={(e) => setSupTempoNotes(e.target.value)}
                  placeholder="Contoh: Tagihan direkap setiap tanggal 15 & 30"
                  className="mt-1 min-h-[44px]"
                />
              </div>

              <div>
                <label className="text-xs font-bold text-slate-600">Alamat</label>
                <Input
                  value={supAddress}
                  onChange={(e) => setSupAddress(e.target.value)}
                  placeholder="Alamat supplier..."
                  className="mt-1 min-h-[44px]"
                />
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => setSupModalOpen(false)}
                  className="min-h-[44px]"
                >
                  Batal
                </Button>
                <Button
                  type="submit"
                  disabled={isPending}
                  className="min-h-[44px] bg-[#0284C7] hover:bg-[#0369a1] text-white font-bold"
                >
                  Simpan Supplier
                </Button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal Buat PO Gudang Umum */}
      {poModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="w-full max-w-2xl rounded-2xl bg-white dark:bg-slate-900 p-5 shadow-2xl border border-slate-200 dark:border-slate-800 space-y-4 max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between">
              <h2 className="text-lg font-extrabold">
                Buat Purchase Order (PO) Gudang Umum
              </h2>
              <button
                type="button"
                onClick={() => setPoModalOpen(false)}
                className="flex h-10 w-10 items-center justify-center rounded-xl hover:bg-slate-100"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <form onSubmit={handleCreatePo} className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="text-xs font-bold text-slate-600">
                    Pilih Supplier *
                  </label>
                  <select
                    value={poSupplierId}
                    onChange={(e) =>
                      applySupplierToPoForm(e.target.value, poOrderDate)
                    }
                    className="mt-1 w-full min-h-[44px] rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 text-sm"
                    required
                  >
                    {initialData.suppliers.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.name} ({s.payment_type})
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="text-xs font-bold text-slate-600">
                    Tanggal Order *
                  </label>
                  <Input
                    type="date"
                    value={poOrderDate}
                    onChange={(e) => {
                      setPoOrderDate(e.target.value);
                      if (!isImmediateSettlementPaymentType(poPaymentType)) {
                        setPoDueDate(
                          computeDefaultDueDateWib(
                            e.target.value,
                            Number(poTempoDays || 0)
                          )
                        );
                      }
                    }}
                    className="mt-1 min-h-[44px]"
                    required
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="text-xs font-bold text-slate-600">
                    Jenis Pembayaran
                  </label>
                  <select
                    value={poPaymentType}
                    onChange={(e) => {
                      const val = e.target.value;
                      setPoPaymentType(val);
                      if (isImmediateSettlementPaymentType(val)) {
                        setPoTempoDays("0");
                        setPoDueDate(poOrderDate);
                      }
                    }}
                    className="mt-1 w-full min-h-[44px] rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 text-sm"
                  >
                    {SUPPLIER_PAYMENT_TYPES.filter((t) => t !== "Lainnya").map(
                      (t) => (
                        <option key={t} value={t}>
                          {t}
                        </option>
                      )
                    )}
                  </select>
                </div>
                <div>
                  <label className="text-xs font-bold text-slate-600">
                    Tempo (Hari)
                  </label>
                  <Input
                    type="number"
                    min="0"
                    max="365"
                    disabled={isImmediateSettlementPaymentType(poPaymentType)}
                    value={poTempoDays}
                    onChange={(e) => {
                      setPoTempoDays(e.target.value);
                      setPoDueDate(
                        computeDefaultDueDateWib(
                          poOrderDate,
                          Number(e.target.value || 0)
                        )
                      );
                    }}
                    className="mt-1 min-h-[44px]"
                  />
                </div>
                <div>
                  <label className="text-xs font-bold text-slate-600">
                    Tanggal Jatuh Tempo
                  </label>
                  <Input
                    type="date"
                    value={poDueDate}
                    onChange={(e) => setPoDueDate(e.target.value)}
                    className="mt-1 min-h-[44px]"
                  />
                </div>
              </div>

              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <label className="text-xs font-bold text-slate-600">
                    Daftar Barang PO
                  </label>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={() => {
                      const first = initialData.ingredients[0];
                      if (!first) return;
                      setPoItems((prev) => [
                        ...prev,
                        {
                          ingredientId: first.id,
                          qty: "1",
                          unitCost: String(first.unit_cost),
                        },
                      ]);
                    }}
                    className="min-h-[38px] gap-1 text-xs font-bold"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    Tambah Baris
                  </Button>
                </div>

                {poItems.map((row, idx) => (
                  <div
                    key={idx}
                    className="grid grid-cols-12 gap-2 items-center"
                  >
                    <select
                      value={row.ingredientId}
                      onChange={(e) => {
                        const ing = initialData.ingredients.find(
                          (i) => i.id === e.target.value
                        );
                        setPoItems((prev) =>
                          prev.map((it, iIdx) =>
                            iIdx === idx
                              ? {
                                  ...it,
                                  ingredientId: e.target.value,
                                  unitCost: ing
                                    ? String(ing.unit_cost)
                                    : it.unitCost,
                                }
                              : it
                          )
                        );
                      }}
                      className="col-span-5 min-h-[44px] rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2 text-xs sm:text-sm"
                    >
                      {initialData.ingredients.map((i) => (
                        <option key={i.id} value={i.id}>
                          {i.name} ({i.unit})
                        </option>
                      ))}
                    </select>
                    <Input
                      type="number"
                      step="0.001"
                      min="0.001"
                      value={row.qty}
                      onChange={(e) =>
                        setPoItems((prev) =>
                          prev.map((it, iIdx) =>
                            iIdx === idx ? { ...it, qty: e.target.value } : it
                          )
                        )
                      }
                      placeholder="Qty"
                      className="col-span-3 min-h-[44px] text-xs sm:text-sm"
                    />
                    <Input
                      type="number"
                      min="0"
                      value={row.unitCost}
                      onChange={(e) =>
                        setPoItems((prev) =>
                          prev.map((it, iIdx) =>
                            iIdx === idx
                              ? { ...it, unitCost: e.target.value }
                              : it
                          )
                        )
                      }
                      placeholder="Harga/unit"
                      className="col-span-3 min-h-[44px] text-xs sm:text-sm"
                    />
                    <button
                      type="button"
                      onClick={() =>
                        setPoItems((prev) =>
                          prev.filter((_, iIdx) => iIdx !== idx)
                        )
                      }
                      className="col-span-1 flex h-10 items-center justify-center text-rose-500"
                    >
                      <X className="h-4 w-4" />
                    </button>
                  </div>
                ))}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/40 p-3">
                <div>
                  <label className="text-xs font-bold text-slate-600">
                    Diskon PO (Rp)
                  </label>
                  <Input
                    type="number"
                    min="0"
                    value={poDiscount}
                    onChange={(e) => setPoDiscount(e.target.value)}
                    className="mt-1 min-h-[44px] bg-white dark:bg-slate-900"
                  />
                </div>
                <div>
                  <label className="text-xs font-bold text-slate-600">
                    Ongkir PO (Rp)
                  </label>
                  <Input
                    type="number"
                    min="0"
                    value={poShipping}
                    onChange={(e) => setPoShipping(e.target.value)}
                    className="mt-1 min-h-[44px] bg-white dark:bg-slate-900"
                  />
                </div>
                <div>
                  <div className="flex items-center justify-between">
                    <label className="text-xs font-bold text-slate-600">
                      PPN PO (Rp)
                    </label>
                    <button
                      type="button"
                      onClick={() =>
                        setPoPpn(
                          String(
                            Math.round(
                              Math.max(0, poSubtotal - Number(poDiscount || 0)) *
                                0.11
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
                    value={poPpn}
                    onChange={(e) => setPoPpn(e.target.value)}
                    className="mt-1 min-h-[44px] bg-white dark:bg-slate-900"
                  />
                </div>
                <div className="sm:col-span-3 flex flex-wrap justify-between text-xs font-bold text-slate-700 dark:text-slate-200 border-t border-slate-200 dark:border-slate-700 pt-2">
                  <span>Subtotal: {formatRupiah(poCalculated.subtotalAmount)}</span>
                  <span className="text-sm font-extrabold text-sky-700 dark:text-sky-400">
                    Total Tagihan PO: {formatRupiah(poCalculated.totalAmount)}
                  </span>
                </div>
              </div>

              <div>
                <label className="text-xs font-bold text-slate-600">
                  Catatan PO
                </label>
                <Input
                  value={poNotes}
                  onChange={(e) => setPoNotes(e.target.value)}
                  placeholder="Catatan pengiriman ke Gudang Umum..."
                  className="mt-1 min-h-[44px]"
                />
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => setPoModalOpen(false)}
                  className="min-h-[44px]"
                >
                  Batal
                </Button>
                <Button
                  type="submit"
                  disabled={isPending || poItems.length === 0}
                  className="min-h-[44px] bg-[#0284C7] hover:bg-[#0369a1] text-white font-bold"
                >
                  Simpan PO Gudang Umum
                </Button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal Pelunasan Hutang PO */}
      {payPoId && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="w-full max-w-sm rounded-2xl bg-white dark:bg-slate-900 p-5 shadow-2xl space-y-4">
            <h3 className="text-base font-extrabold">
              Pelunasan Hutang PO Gudang Umum
            </h3>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => setPayMethod("transfer")}
                className={`min-h-[44px] rounded-xl border font-bold text-sm ${
                  payMethod === "transfer"
                    ? "border-sky-600 bg-sky-50 text-sky-800"
                    : "border-slate-200 text-slate-600"
                }`}
              >
                Bank / Transfer
              </button>
              <button
                type="button"
                onClick={() => setPayMethod("cash")}
                className={`min-h-[44px] rounded-xl border font-bold text-sm ${
                  payMethod === "cash"
                    ? "border-sky-600 bg-sky-50 text-sky-800"
                    : "border-slate-200 text-slate-600"
                }`}
              >
                Kas Tunai
              </button>
            </div>
            <div className="flex justify-end gap-2">
              <Button
                type="button"
                variant="outline"
                onClick={() => setPayPoId(null)}
                className="min-h-[44px]"
              >
                Batal
              </Button>
              <Button
                type="button"
                disabled={isPending}
                onClick={handlePayPo}
                className="min-h-[44px] bg-emerald-600 hover:bg-emerald-700 text-white font-bold"
              >
                Konfirmasi Lunas
              </Button>
            </div>
          </div>
        </div>
      )}

      {/* Modal Batalkan PO */}
      {cancelPoTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="w-full max-w-md rounded-2xl bg-white dark:bg-slate-900 p-5 shadow-2xl space-y-4">
            <h3 className="text-base font-extrabold text-slate-900 dark:text-slate-100">
              Batalkan Purchase Order {cancelPoTarget.poNo}
            </h3>
            <p className="text-xs text-slate-500">
              Hanya PO yang belum diterima barangnya yang dapat dibatalkan. Stok Gudang Umum tidak berubah.
            </p>
            <form onSubmit={handleConfirmCancelPo} className="space-y-3">
              <Input
                value={cancelPoReason}
                onChange={(e) => setCancelPoReason(e.target.value)}
                placeholder="Alasan pembatalan PO (wajib minimal 5 karakter)..."
                className="min-h-[44px]"
                required
              />
              <div className="flex justify-end gap-2">
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => setCancelPoTarget(null)}
                  className="min-h-[44px]"
                >
                  Tutup
                </Button>
                <Button
                  type="submit"
                  disabled={isPending}
                  className="min-h-[44px] bg-rose-600 hover:bg-rose-700 text-white font-bold"
                >
                  Konfirmasi Batalkan PO
                </Button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
