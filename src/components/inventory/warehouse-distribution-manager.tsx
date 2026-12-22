"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ArrowRightLeft,
  BellRing,
  CheckCircle2,
  FileSpreadsheet,
  PackageCheck,
  Plus,
  Send,
  X,
  XCircle,
} from "lucide-react";
import { toast } from "sonner";
import { TablePagination } from "@/components/shared/table-pagination";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  formatStockQty,
  OUTLET_REQUEST_STATUS_LABELS,
  WAREHOUSE_TRANSFER_STATUS_LABELS,
} from "@/lib/central-warehouse";
import { formatDateTimeWIB, toWibDateString } from "@/lib/datetime";
import { formatRupiah } from "@/lib/money";
import {
  createOutletStockRequestAction,
  createWarehouseTransferAction,
  rejectOutletStockRequestAction,
  requestOutletIngredientToCentralAction,
  respondWarehouseTransferAction,
  type OutletStockRequestWithItems,
  type WarehouseDistributionPageData,
} from "@/server/warehouse-distribution";
import { CentralSchemaAlert } from "./central-schema-alert";

export function WarehouseDistributionManager({
  initialData,
  mode = "all",
}: {
  initialData: WarehouseDistributionPageData;
  mode?: "transfers" | "requests" | "all";
}) {
  const router = useRouter();
  const [isPending, startTransition] = React.useTransition();
  const isCentral = initialData.activeScope === "central";
  const canSelectAnySource = initialData.canManageCentral;

  const [activeTab, setActiveTab] = React.useState<
    "transfers" | "requests" | "history"
  >(() => {
    if (mode === "requests") return "requests";
    if (!isCentral && mode === "transfers") return "history";
    if (initialData.incomingPendingTransfers.length > 0) return "history";
    return "transfers";
  });

  const [stockSearch, setStockSearch] = React.useState("");
  const [stockViewFilter, setStockViewFilter] = React.useState<"low" | "all">(
    "low"
  );
  const [reqRowQtys, setReqRowQtys] = React.useState<Record<string, string>>(
    {}
  );
  const [stockPageSize, setStockPageSize] = React.useState<number>(5);
  const [stockPage, setStockPage] = React.useState<number>(1);
  const [reqPageSize, setReqPageSize] = React.useState<number>(5);
  const [reqPage, setReqPage] = React.useState<number>(1);
  const [histDateFilter, setHistDateFilter] = React.useState<string>(() =>
    toWibDateString()
  );
  const [histShowAllDates, setHistShowAllDates] = React.useState<boolean>(false);
  const [histPageSize, setHistPageSize] = React.useState<number>(5);
  const [histPage, setHistPage] = React.useState<number>(1);

  React.useEffect(() => {
    if (mode === "requests") setActiveTab("requests");
  }, [mode]);

  // Form Mutasi / Transfer Antar Entitas
  const [sourceType, setSourceType] = React.useState<"central" | "outlet">(
    canSelectAnySource ? "central" : "outlet"
  );
  const [sourceOutletId, setSourceOutletId] = React.useState<string>(
    initialData.activeOutletId ?? initialData.outlets[0]?.id ?? ""
  );
  const [selectedCategoryFilter, setSelectedCategoryFilter] =
    React.useState<string>("ALL");
  const [targetType, setTargetType] = React.useState<"central" | "outlet">(
    "outlet"
  );
  const [targetOutletId, setTargetOutletId] = React.useState<string>(() => {
    if (canSelectAnySource) {
      return initialData.activeOutletId ?? initialData.outlets[0]?.id ?? "";
    }
    const firstDiff = initialData.outlets.find(
      (o) => o.id !== initialData.activeOutletId
    );
    return firstDiff?.id ?? initialData.outlets[0]?.id ?? "";
  });
  const [transferDate, setTransferDate] = React.useState(() =>
    toWibDateString()
  );
  const [transferNotes, setTransferNotes] = React.useState("");
  const [transferLines, setTransferLines] = React.useState<
    Array<{ itemId: string; qty: string }>
  >([]);

  // Form Request Barang Outlet -> Gudang Umum
  const [reqPriority, setReqPriority] = React.useState<"normal" | "urgent">(
    "normal"
  );
  const [reqNotes, setReqNotes] = React.useState("");
  const [reqLines, setReqLines] = React.useState<
    Array<{ centralIngredientId: string; qty: string }>
  >(() =>
    initialData.centralIngredients[0]
      ? [
          {
            centralIngredientId: initialData.centralIngredients[0].id,
            qty: "5",
          },
        ]
      : []
  );

  // Pop-up feedback konfirmasi kirim Request ke Gudang Umum
  const [requestFeedbackModal, setRequestFeedbackModal] = React.useState<{
    ok: boolean;
    title: string;
    message: string;
  } | null>(null);

  // Modal Tolak Kiriman / Tolak Request
  const [rejectModal, setRejectModal] = React.useState<{
    kind: "transfer" | "request";
    id: string;
    docNo: string;
  } | null>(null);
  const [rejectReason, setRejectReason] = React.useState("");

  // Modal Setujui & Kirim Request -> Mutasi (Gudang Umum)
  const [approveReqTarget, setApproveReqTarget] =
    React.useState<OutletStockRequestWithItems | null>(null);
  const [approveQtys, setApproveQtys] = React.useState<Record<string, string>>(
    {}
  );

  const availableSourceItems = React.useMemo(() => {
    if (sourceType === "central") {
      const catFilter = selectedCategoryFilter.startsWith("CENTRAL_CAT:")
        ? selectedCategoryFilter.replace("CENTRAL_CAT:", "").toLowerCase()
        : null;
      const outletNameById = new Map(
        initialData.outlets.map((o) => [o.id, o.name])
      );
      const mappedOutletByCentralId = new Map<string, string>();
      for (const m of initialData.outletMappings) {
        if (!mappedOutletByCentralId.has(m.central_ingredient_id)) {
          mappedOutletByCentralId.set(m.central_ingredient_id, m.outlet_id);
        }
      }
      return initialData.centralIngredients
        .filter((i) =>
          catFilter ? i.category.trim().toLowerCase() === catFilter : true
        )
        .filter((i) => {
          if (targetType !== "outlet" || !targetOutletId) return true;
          const mappedOutlet = mappedOutletByCentralId.get(i.id);
          return !mappedOutlet || mappedOutlet === targetOutletId;
        })
        .map((i) => {
          const mappedOutlet = mappedOutletByCentralId.get(i.id);
          const outletLabel = mappedOutlet
            ? outletNameById.get(mappedOutlet) ?? "Outlet"
            : "Belum Dipetakan";
          return {
            id: i.id,
            name: `${i.name} (${outletLabel})`,
            category: i.category,
            unit: i.unit,
            stock: i.current_stock,
          };
        });
    }

    const catPrefix = `OUTLET_CAT:${sourceOutletId}::`;
    const outletCatFilter = selectedCategoryFilter.startsWith(catPrefix)
      ? selectedCategoryFilter.replace(catPrefix, "").toLowerCase()
      : null;

    return initialData.outletIngredients
      .filter((i) => i.outlet_id === sourceOutletId)
      .filter((i) =>
        outletCatFilter
          ? i.category.trim().toLowerCase() === outletCatFilter
          : true
      )
      .map((i) => ({
        id: i.id,
        name: i.name,
        category: i.category,
        unit: i.unit,
        stock: i.current_stock,
      }));
  }, [
    sourceType,
    sourceOutletId,
    targetType,
    targetOutletId,
    selectedCategoryFilter,
    initialData.centralIngredients,
    initialData.outletIngredients,
    initialData.outletMappings,
    initialData.outlets,
  ]);

  const categoryFilterOutlets = React.useMemo(() => {
    if (canSelectAnySource) return initialData.outlets;
    return initialData.outlets.filter(
      (o) => o.id === (initialData.activeOutletId ?? sourceOutletId)
    );
  }, [canSelectAnySource, initialData.outlets, initialData.activeOutletId, sourceOutletId]);

  const firstOutletWithItems = React.useMemo(() => {
    for (const o of initialData.outlets) {
      if (initialData.outletIngredients.some((i) => i.outlet_id === o.id)) {
        return o;
      }
    }
    return null;
  }, [initialData.outlets, initialData.outletIngredients]);

  function switchSourceToOutlet(outletId: string) {
    setTransferLines([]);
    setSelectedCategoryFilter("ALL");
    setSourceType("outlet");
    setSourceOutletId(outletId);
    if (targetType === "outlet" && targetOutletId === outletId) {
      const altOutlet = initialData.outlets.find((o) => o.id !== outletId);
      if (altOutlet) {
        setTargetOutletId(altOutlet.id);
      } else {
        setTargetType("central");
      }
    }
  }

  React.useEffect(() => {
    if (transferLines.length === 0 && availableSourceItems[0]) {
      setTransferLines([{ itemId: availableSourceItems[0].id, qty: "1" }]);
    }
  }, [availableSourceItems, transferLines.length]);

  function handleSendTransfer(e: React.FormEvent) {
    e.preventDefault();
    if (transferLines.length === 0) {
      toast.error("Pilih minimal 1 barang untuk ditransfer.");
      return;
    }

    startTransition(async () => {
      const res = await createWarehouseTransferAction({
        sourceType,
        sourceOutletId: sourceType === "outlet" ? sourceOutletId : null,
        targetType,
        targetOutletId: targetType === "outlet" ? targetOutletId : null,
        transferDate,
        notes: transferNotes,
        items: transferLines.map((line) => ({
          centralIngredientId: sourceType === "central" ? line.itemId : null,
          sourceOutletIngredientId:
            sourceType === "outlet" ? line.itemId : null,
          qty: Number(line.qty || 0),
        })),
      });

      if (!res.ok) {
        toast.error(res.message);
        return;
      }
      toast.success(res.message);
      setTransferNotes("");
      setTransferLines(
        availableSourceItems[0]
          ? [{ itemId: availableSourceItems[0].id, qty: "1" }]
          : []
      );
      router.refresh();
    });
  }

  function handleReceiveTransfer(transferId: string) {
    startTransition(async () => {
      const res = await respondWarehouseTransferAction({
        transferId,
        decision: "receive",
      });
      if (!res.ok) {
        toast.error(res.message);
        return;
      }
      toast.success(res.message);
      router.refresh();
    });
  }

  function handleConfirmReject(e: React.FormEvent) {
    e.preventDefault();
    if (!rejectModal) return;

    startTransition(async () => {
      const res =
        rejectModal.kind === "transfer"
          ? await respondWarehouseTransferAction({
              transferId: rejectModal.id,
              decision: "reject",
              rejectionReason: rejectReason,
            })
          : await rejectOutletStockRequestAction({
              requestId: rejectModal.id,
              rejectionReason: rejectReason,
            });

      if (!res.ok) {
        toast.error(res.message);
        return;
      }
      toast.success(res.message);
      setRejectModal(null);
      setRejectReason("");
      router.refresh();
    });
  }

  function handleSubmitRequest(e: React.FormEvent) {
    e.preventDefault();
    startTransition(async () => {
      try {
        const res = await createOutletStockRequestAction({
          outletId: initialData.activeOutletId ?? undefined,
          priority: reqPriority,
          notes: reqNotes,
          items: reqLines.map((l) => ({
            centralIngredientId: l.centralIngredientId,
            qtyRequested: Number(l.qty || 0),
          })),
        });
        if (!res.ok) {
          toast.error(res.message);
          setRequestFeedbackModal({
            ok: false,
            title: "Gagal Mengirim Request",
            message: res.message,
          });
          return;
        }
        toast.success(res.message);
        setRequestFeedbackModal({
          ok: true,
          title: "Request Berhasil Dikirim",
          message: res.message,
        });
        setReqNotes("");
        router.refresh();
      } catch (err) {
        const msg =
          err instanceof Error
            ? err.message
            : "Terjadi kendala saat mengirim request ke Gudang Umum.";
        toast.error(msg);
        setRequestFeedbackModal({
          ok: false,
          title: "Gagal Mengirim Request",
          message: msg,
        });
      }
    });
  }

  function handleQuickRequestItem(
    outletIngredientId: string,
    defaultSuggestedQty: number
  ) {
    const qtyNum = Number(
      reqRowQtys[outletIngredientId] ?? defaultSuggestedQty
    );
    if (Number.isNaN(qtyNum) || qtyNum <= 0) {
      const msg = "Masukkan jumlah qty request lebih dari 0.";
      toast.error(msg);
      setRequestFeedbackModal({
        ok: false,
        title: "Gagal Mengirim Request",
        message: msg,
      });
      return;
    }
    startTransition(async () => {
      try {
        const res = await requestOutletIngredientToCentralAction({
          outletIngredientId,
          qtyRequested: qtyNum,
          priority: reqPriority,
          notes: reqNotes.trim() || undefined,
        });
        if (!res.ok) {
          toast.error(res.message);
          setRequestFeedbackModal({
            ok: false,
            title: "Gagal Mengirim Request",
            message: res.message,
          });
          return;
        }
        toast.success(res.message);
        setRequestFeedbackModal({
          ok: true,
          title: "Request Berhasil Dikirim",
          message: res.message,
        });
        router.refresh();
      } catch (err) {
        const msg =
          err instanceof Error
            ? err.message
            : "Terjadi kendala saat mengirim request ke Gudang Umum.";
        toast.error(msg);
        setRequestFeedbackModal({
          ok: false,
          title: "Gagal Mengirim Request",
          message: msg,
        });
      }
    });
  }

  function openApproveRequestModal(req: OutletStockRequestWithItems) {
    setApproveReqTarget(req);
    const initialMap: Record<string, string> = {};
    for (const item of req.items) {
      initialMap[item.central_ingredient_id] = String(item.qty_requested);
    }
    setApproveQtys(initialMap);
  }

  function handleApproveAndSendRequest(e: React.FormEvent) {
    e.preventDefault();
    if (!approveReqTarget) return;

    startTransition(async () => {
      const res = await createWarehouseTransferAction({
        sourceType: "central",
        sourceOutletId: null,
        targetType: "outlet",
        targetOutletId: approveReqTarget.outlet_id,
        requestId: approveReqTarget.id,
        notes: `Pengiriman atas Request ${approveReqTarget.request_no}`,
        items: approveReqTarget.items.map((item) => ({
          centralIngredientId: item.central_ingredient_id,
          qty: Number(
            approveQtys[item.central_ingredient_id] ?? item.qty_requested
          ),
        })),
      });

      if (!res.ok) {
        toast.error(res.message);
        return;
      }
      toast.success(res.message);
      setApproveReqTarget(null);
      router.refresh();
    });
  }

  const allActiveOutletStocks = React.useMemo(() => {
    if (!initialData.activeOutletId) return [];
    return initialData.outletIngredients.filter(
      (i) => i.outlet_id === initialData.activeOutletId
    );
  }, [initialData.outletIngredients, initialData.activeOutletId]);

  const lowStockOutletCount = React.useMemo(
    () =>
      allActiveOutletStocks.filter((i) => i.current_stock <= i.min_stock)
        .length,
    [allActiveOutletStocks]
  );

  const activeOutletStocks = React.useMemo(() => {
    const q = stockSearch.trim().toLowerCase();
    return allActiveOutletStocks
      .filter((i) =>
        mode === "requests" && stockViewFilter === "low"
          ? i.current_stock <= i.min_stock
          : true
      )
      .filter((i) =>
        !q
          ? true
          : i.name.toLowerCase().includes(q) ||
            i.category.toLowerCase().includes(q)
      );
  }, [allActiveOutletStocks, mode, stockViewFilter, stockSearch]);

  const paginatedOutletStocks = activeOutletStocks.slice(
    (stockPage - 1) * stockPageSize,
    stockPage * stockPageSize
  );

  const filteredRequests = initialData.requests;
  const paginatedRequests = filteredRequests.slice(
    (reqPage - 1) * reqPageSize,
    reqPage * reqPageSize
  );

  const filteredHistoryTransfers = React.useMemo(() => {
    if (histShowAllDates || !histDateFilter) {
      return initialData.transfers;
    }
    return initialData.transfers.filter(
      (t) =>
        t.transfer_date === histDateFilter || t.status === "pending_receipt"
    );
  }, [initialData.transfers, histDateFilter, histShowAllDates]);

  const paginatedHistoryTransfers = filteredHistoryTransfers.slice(
    (histPage - 1) * histPageSize,
    histPage * histPageSize
  );

  if (!initialData.schemaReady) {
    return <CentralSchemaAlert message={initialData.schemaMessage} />;
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h1 className="text-xl sm:text-2xl font-extrabold text-slate-900 dark:text-slate-100 flex items-center gap-2">
            <ArrowRightLeft className="h-6 w-6 text-[#0284C7]" />
            {isCentral
              ? "Distribusi Gudang Umum & Request Outlet"
              : mode === "requests"
                ? `Request Barang ke Gudang Umum (${initialData.activeOutletName})`
                : `Konfirmasi & Mutasi Barang (${initialData.activeOutletName})`}
          </h1>
          <p className="text-xs sm:text-sm text-slate-500">
            {mode === "requests"
              ? "Pantau stok outlet di bawah minimal stok, ajukan permintaan barang ke Gudang Umum, dan cek status pengirimannya."
              : isCentral
                ? "Kirim mutasi antar gudang/outlet, proses request outlet, dan pantau riwayat mutasi."
                : "Konfirmasi penerimaan atau penolakan stok kiriman dari Gudang Umum serta pantau riwayat mutasi."}
          </p>
        </div>
        <a
          href={`/api/export/inventory?scope=${initialData.activeScope}&dataset=distribution`}
          className="inline-flex min-h-[44px] items-center gap-2 rounded-lg border border-emerald-300 bg-emerald-50 px-3.5 text-sm font-bold text-emerald-800 hover:bg-emerald-100 shrink-0"
        >
          <FileSpreadsheet className="h-4 w-4" />
          Export Excel (.xlsx)
        </a>
      </div>

      {/* Daftar Stok Outlet (Di Bawah Minimal Stok) -> Khusus Halaman Request Barang */}
      {!isCentral && mode === "requests" && (
        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 shadow-xs space-y-3">
          <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3">
            <div>
              <h2 className="text-sm sm:text-base font-extrabold text-slate-900 dark:text-slate-100">
                Daftar Stok Outlet ({initialData.activeOutletName})
              </h2>
              <p className="text-xs text-slate-500">
                Menampilkan stok yang berada di bawah/sama dengan acuan{" "}
                <Link
                  href="/dashboard/inventory/min-stok"
                  className="font-bold text-[#0284C7] underline"
                >
                  Master Minimal Stok
                </Link>
                . Isi Qty lalu tekan Request ke Gudang.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <div className="inline-flex rounded-lg bg-slate-100 dark:bg-slate-800 p-1 gap-1">
                <button
                  type="button"
                  onClick={() => {
                    setStockViewFilter("low");
                    setStockPage(1);
                  }}
                  className={`min-h-[34px] px-2.5 rounded-md text-xs font-bold transition ${
                    stockViewFilter === "low"
                      ? "bg-white dark:bg-slate-900 text-rose-600 shadow-xs"
                      : "text-slate-500"
                  }`}
                >
                  Di Bawah Min. Stok ({lowStockOutletCount})
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setStockViewFilter("all");
                    setStockPage(1);
                  }}
                  className={`min-h-[34px] px-2.5 rounded-md text-xs font-bold transition ${
                    stockViewFilter === "all"
                      ? "bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs"
                      : "text-slate-500"
                  }`}
                >
                  Semua ({allActiveOutletStocks.length})
                </button>
              </div>
              <Input
                value={stockSearch}
                onChange={(e) => {
                  setStockSearch(e.target.value);
                  setStockPage(1);
                }}
                placeholder="Cari barang stok outlet..."
                className="min-h-[40px] sm:w-56 text-xs"
              />
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-left text-xs sm:text-sm">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/70 text-xs font-bold text-slate-500">
                  <th className="px-3 py-2.5">Barang & Kategori</th>
                  <th className="px-3 py-2.5 text-right">Stok Saat Ini</th>
                  <th className="px-3 py-2.5 text-right">Min. Stok</th>
                  <th className="px-3 py-2.5 text-right">
                    Request ke Gudang (Qty)
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {paginatedOutletStocks.length === 0 ? (
                  <tr>
                    <td colSpan={4} className="py-6 text-center text-slate-400">
                      {stockViewFilter === "low"
                        ? "Semua stok outlet saat ini masih di atas batas minimal stok."
                        : "Belum ada daftar barang di outlet ini."}
                    </td>
                  </tr>
                ) : (
                  paginatedOutletStocks.map((ing) => {
                    const isLow = ing.current_stock <= ing.min_stock;
                    const suggestedQty = Math.max(
                      1,
                      Math.ceil(ing.min_stock - ing.current_stock)
                    );
                    const qtyValue =
                      reqRowQtys[ing.id] ?? String(suggestedQty);
                    return (
                      <tr key={ing.id}>
                        <td className="px-3 py-2.5">
                          <div className="font-bold text-slate-900 dark:text-slate-100">
                            {ing.name}
                          </div>
                          <div className="text-[11px] text-slate-400">
                            {ing.category}
                          </div>
                        </td>
                        <td
                          className={`px-3 py-2.5 text-right font-extrabold tabular-nums ${
                            isLow
                              ? "text-rose-600"
                              : "text-slate-900 dark:text-slate-100"
                          }`}
                        >
                          {formatStockQty(ing.current_stock)} {ing.unit}
                        </td>
                        <td className="px-3 py-2.5 text-right text-slate-500 tabular-nums">
                          {formatStockQty(ing.min_stock)} {ing.unit}
                        </td>
                        <td className="px-3 py-2.5 text-right">
                          <div className="inline-flex items-center justify-end gap-2">
                            <Input
                              type="number"
                              step="0.001"
                              min="0.001"
                              value={qtyValue}
                              onChange={(e) =>
                                setReqRowQtys((prev) => ({
                                  ...prev,
                                  [ing.id]: e.target.value,
                                }))
                              }
                              className="w-24 min-h-[40px] text-right font-bold text-xs"
                            />
                            <span className="text-xs text-slate-500">
                              {ing.unit}
                            </span>
                            <Button
                              type="button"
                              size="sm"
                              disabled={isPending}
                              onClick={() =>
                                handleQuickRequestItem(ing.id, suggestedQty)
                              }
                              className="min-h-[40px] gap-1 bg-[#0284C7] hover:bg-[#0369a1] text-white font-bold text-xs px-3"
                            >
                              <Send className="h-3.5 w-3.5" />
                              Request ke Gudang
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
            totalItems={activeOutletStocks.length}
            pageSize={stockPageSize}
            onPageSizeChange={setStockPageSize}
            currentPage={stockPage}
            onPageChange={setStockPage}
            itemLabel="stok outlet"
          />
        </div>
      )}

      {/* TABEL DAFTAR STOK DIKIRIM DARI GUDANG (MENUNGGU KONFIRMASI TERIMA / TOLAK) -> KONFIRMASI & MUTASI OUTLET */}
      {!isCentral && mode === "transfers" && (
        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 shadow-xs space-y-3">
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
            <div>
              <h2 className="text-sm sm:text-base font-extrabold text-slate-900 dark:text-slate-100 flex items-center gap-2">
                <BellRing
                  className={`h-5 w-5 ${
                    initialData.incomingPendingTransfers.length > 0
                      ? "text-amber-600 animate-bounce"
                      : "text-slate-400"
                  }`}
                />
                Daftar Stok Dikirim dari Gudang ({initialData.activeOutletName})
              </h2>
              <p className="text-xs text-slate-500">
                Konfirmasi stok kiriman masuk dari Gudang Umum dengan tombol Terima atau Tolak (wajib alasan).
              </p>
            </div>
            {initialData.incomingPendingTransfers.length > 0 && (
              <span className="inline-flex items-center rounded-full bg-amber-100 px-3 py-1 text-xs font-extrabold text-amber-800">
                {initialData.incomingPendingTransfers.length} Kiriman Menunggu Konfirmasi
              </span>
            )}
          </div>

          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-left text-xs sm:text-sm">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/70 text-xs font-bold text-slate-500">
                  <th className="px-3 py-2.5">No. Mutasi & Tanggal</th>
                  <th className="px-3 py-2.5">Pengirim & Waktu</th>
                  <th className="px-3 py-2.5">Daftar Barang & Qty</th>
                  <th className="px-3 py-2.5 text-right">Aksi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {initialData.incomingPendingTransfers.length === 0 ? (
                  <tr>
                    <td colSpan={4} className="py-8 text-center text-slate-400">
                      Belum ada stok kiriman dari Gudang yang menunggu konfirmasi.
                    </td>
                  </tr>
                ) : (
                  initialData.incomingPendingTransfers.map((trf) => (
                    <tr key={trf.id}>
                      <td className="px-3 py-3 align-top">
                        <div className="font-mono font-extrabold text-slate-900 dark:text-slate-100">
                          {trf.transfer_no}
                        </div>
                        <div className="text-[11px] text-slate-400">
                          {trf.transfer_date}
                        </div>
                      </td>
                      <td className="px-3 py-3 align-top text-xs">
                        <div className="font-bold text-sky-700 dark:text-sky-400">
                          {trf.source_label}
                        </div>
                        <div className="text-slate-500">
                          {trf.created_by_name} •{" "}
                          {formatDateTimeWIB(trf.created_at)}
                        </div>
                        {trf.notes && (
                          <div className="mt-1 text-[11px] text-slate-500">
                            Catatan: {trf.notes}
                          </div>
                        )}
                      </td>
                      <td className="px-3 py-3 align-top">
                        <div className="flex flex-wrap gap-1.5">
                          {trf.items.map((item) => (
                            <span
                              key={item.id}
                              className="rounded-lg bg-slate-100 dark:bg-slate-800 px-2.5 py-1 text-xs font-bold text-slate-800 dark:text-slate-100"
                            >
                              {item.item_name_snapshot}:{" "}
                              <span className="text-sky-700 dark:text-sky-400">
                                {formatStockQty(item.qty)} {item.unit}
                              </span>
                            </span>
                          ))}
                        </div>
                      </td>
                      <td className="px-3 py-3 align-top text-right">
                        <div className="inline-flex flex-wrap justify-end gap-2">
                          <Button
                            type="button"
                            disabled={isPending}
                            onClick={() => handleReceiveTransfer(trf.id)}
                            className="min-h-[42px] gap-1 bg-emerald-600 hover:bg-emerald-700 text-white font-bold px-3.5 text-xs"
                          >
                            <CheckCircle2 className="h-4 w-4" />
                            Terima
                          </Button>
                          <Button
                            type="button"
                            variant="outline"
                            disabled={isPending}
                            onClick={() => {
                              setRejectModal({
                                kind: "transfer",
                                id: trf.id,
                                docNo: trf.transfer_no,
                              });
                              setRejectReason("");
                            }}
                            className="min-h-[42px] gap-1 border-rose-300 text-rose-600 hover:bg-rose-50 font-bold px-3.5 text-xs"
                          >
                            <XCircle className="h-4 w-4" />
                            Tolak
                          </Button>
                        </div>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* BANNER NOTIFIKASI KIRIMAN MASUK YANG WAJIB DIKONFIRMASI (KHUSUS GUDANG PUSAT) */}
      {isCentral && initialData.incomingPendingTransfers.length > 0 && (
        <div className="rounded-2xl border-2 border-amber-400 dark:border-amber-600 bg-amber-50 dark:bg-amber-950/50 p-4 sm:p-5 shadow-md space-y-3">
          <div className="flex items-center gap-2.5 text-amber-950 dark:text-amber-100">
            <BellRing className="h-6 w-6 text-amber-600 animate-bounce shrink-0" />
            <div>
              <h2 className="text-base font-extrabold">
                Ada {initialData.incomingPendingTransfers.length} Kiriman Barang Masuk Menunggu Konfirmasi!
              </h2>
              <p className="text-xs text-amber-800 dark:text-amber-200">
                Periksa fisik barang lalu tekan Terima Barang atau Tolak Barang (jika tidak sesuai).
              </p>
            </div>
          </div>

          <div className="space-y-3">
            {initialData.incomingPendingTransfers.map((trf) => (
              <div
                key={trf.id}
                className="rounded-xl bg-white dark:bg-slate-900 border border-amber-200 dark:border-amber-800 p-4 space-y-3"
              >
                <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono font-extrabold text-sm">
                        {trf.transfer_no}
                      </span>
                      <span className="rounded-full bg-sky-50 text-sky-800 px-2.5 py-0.5 text-xs font-bold">
                        Dari: {trf.source_label}
                      </span>
                    </div>
                    <div className="mt-1 text-xs text-slate-500">
                      Dikirim oleh <strong>{trf.created_by_name}</strong> •{" "}
                      {formatDateTimeWIB(trf.created_at)}
                      {trf.notes && ` • Catatan: ${trf.notes}`}
                    </div>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <Button
                      type="button"
                      disabled={isPending}
                      onClick={() => handleReceiveTransfer(trf.id)}
                      className="min-h-[44px] gap-1.5 bg-emerald-600 hover:bg-emerald-700 text-white font-bold px-4"
                    >
                      <CheckCircle2 className="h-4 w-4" />
                      Terima Barang
                    </Button>
                    <Button
                      type="button"
                      variant="outline"
                      disabled={isPending}
                      onClick={() => {
                        setRejectModal({
                          kind: "transfer",
                          id: trf.id,
                          docNo: trf.transfer_no,
                        });
                        setRejectReason("");
                      }}
                      className="min-h-[44px] gap-1.5 border-rose-300 text-rose-600 hover:bg-rose-50 font-bold px-4"
                    >
                      <XCircle className="h-4 w-4" />
                      Tolak Barang
                    </Button>
                  </div>
                </div>

                <div className="flex flex-wrap gap-2">
                  {trf.items.map((item) => (
                    <span
                      key={item.id}
                      className="rounded-lg bg-slate-100 dark:bg-slate-800 px-3 py-1.5 text-xs font-bold text-slate-800 dark:text-slate-100"
                    >
                      {item.item_name_snapshot}:{" "}
                      <span className="text-sky-700 dark:text-sky-400">
                        {formatStockQty(item.qty)} {item.unit}
                      </span>
                    </span>
                  ))}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Tab Switcher (Hanya untuk Gudang Umum / mode all) */}
      {(isCentral || mode === "all") && (
        <div className="inline-flex flex-wrap rounded-xl bg-slate-100 dark:bg-slate-800 p-1 gap-1">
          <button
            type="button"
            onClick={() => setActiveTab("transfers")}
            className={`min-h-[44px] px-4 rounded-lg text-sm font-bold transition ${
              activeTab === "transfers"
                ? "bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs"
                : "text-slate-500"
            }`}
          >
            Kirim Mutasi / Transfer Stok
          </button>
          <button
            type="button"
            onClick={() => setActiveTab("requests")}
            className={`min-h-[44px] px-4 rounded-lg text-sm font-bold transition ${
              activeTab === "requests"
                ? "bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs"
                : "text-slate-500"
            }`}
          >
            {isCentral
              ? `Request Barang Outlet (${initialData.requests.filter((r) => r.status === "pending").length})`
              : `Request ke Gudang Umum (${initialData.requests.length})`}
          </button>
          <button
            type="button"
            onClick={() => setActiveTab("history")}
            className={`min-h-[44px] px-4 rounded-lg text-sm font-bold transition ${
              activeTab === "history"
                ? "bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs"
                : "text-slate-500"
            }`}
          >
            Riwayat Mutasi ({initialData.transfers.length})
          </button>
        </div>
      )}

      {/* TAB 1: KIRIM MUTASI / TRANSFER */}
      {activeTab === "transfers" && (
        <form
          onSubmit={handleSendTransfer}
          className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 sm:p-5 shadow-xs space-y-4"
        >
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            <div>
              <label className="text-xs font-bold text-slate-600">
                Asal Pengiriman *
              </label>
              <select
                value={
                  sourceType === "central" ? "CENTRAL" : `OUTLET:${sourceOutletId}`
                }
                disabled={!canSelectAnySource}
                onChange={(e) => {
                  const val = e.target.value;
                  setTransferLines([]);
                  setSelectedCategoryFilter("ALL");
                  if (val === "CENTRAL") {
                    setSourceType("central");
                    if (targetType === "central") {
                      setTargetType("outlet");
                      setTargetOutletId(
                        initialData.activeOutletId ??
                          initialData.outlets[0]?.id ??
                          ""
                      );
                    }
                  } else {
                    const nextOutletId = val.replace("OUTLET:", "");
                    setSourceType("outlet");
                    setSourceOutletId(nextOutletId);
                    if (
                      targetType === "outlet" &&
                      targetOutletId === nextOutletId
                    ) {
                      const altOutlet = initialData.outlets.find(
                        (o) => o.id !== nextOutletId
                      );
                      if (altOutlet) {
                        setTargetOutletId(altOutlet.id);
                      } else {
                        setTargetType("central");
                      }
                    }
                  }
                }}
                className="mt-1 w-full min-h-[44px] rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 text-sm font-semibold"
              >
                {canSelectAnySource && (
                  <option value="CENTRAL">Gudang Umum (Pusat)</option>
                )}
                {(canSelectAnySource
                  ? initialData.outlets
                  : initialData.outlets.filter(
                      (o) => o.id === (initialData.activeOutletId ?? sourceOutletId)
                    )
                ).map((o) => (
                  <option key={o.id} value={`OUTLET:${o.id}`}>
                    Outlet: {o.name}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="text-xs font-bold text-slate-600">
                Kategori Sumber Barang
              </label>
              <select
                value={selectedCategoryFilter}
                onChange={(e) => {
                  const val = e.target.value;
                  setSelectedCategoryFilter(val);
                  setTransferLines([]);
                  if (
                    (val === "CENTRAL_ALL" || val.startsWith("CENTRAL_CAT:")) &&
                    canSelectAnySource
                  ) {
                    setSourceType("central");
                    if (targetType === "central") {
                      setTargetType("outlet");
                      setTargetOutletId(
                        initialData.activeOutletId ??
                          initialData.outlets[0]?.id ??
                          ""
                      );
                    }
                  } else if (
                    val.startsWith("OUTLET_ALL:") ||
                    val.startsWith("OUTLET_CAT:")
                  ) {
                    const outletId = val.startsWith("OUTLET_ALL:")
                      ? val.replace("OUTLET_ALL:", "")
                      : val.replace("OUTLET_CAT:", "").split("::")[0] ?? "";
                    if (outletId && (canSelectAnySource || outletId === sourceOutletId)) {
                      setSourceType("outlet");
                      setSourceOutletId(outletId);
                      if (targetType === "outlet" && targetOutletId === outletId) {
                        const altOutlet = initialData.outlets.find(
                          (o) => o.id !== outletId
                        );
                        if (altOutlet) {
                          setTargetOutletId(altOutlet.id);
                        } else {
                          setTargetType("central");
                        }
                      }
                    }
                  }
                }}
                className="mt-1 w-full min-h-[44px] rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 text-sm font-semibold"
              >
                <option value="ALL">Semua Kategori (Sesuai Asal)</option>
                {canSelectAnySource && (
                  <optgroup label="Gudang Umum (Pusat)">
                    <option value="CENTRAL_ALL">
                      Gudang Umum — Semua Kategori
                    </option>
                    {initialData.centralCategories.map((c) => (
                      <option key={c.id} value={`CENTRAL_CAT:${c.name}`}>
                        Gudang Umum — {c.name}
                      </option>
                    ))}
                  </optgroup>
                )}
                {categoryFilterOutlets.map((o) => {
                  const oCats = initialData.outletCategories.filter(
                    (c) => c.outletId === o.id
                  );
                  return (
                    <optgroup key={o.id} label={`Outlet: ${o.name}`}>
                      <option value={`OUTLET_ALL:${o.id}`}>
                        {o.name} — Semua Kategori
                      </option>
                      {oCats.map((c) => (
                        <option
                          key={`${o.id}::${c.name}`}
                          value={`OUTLET_CAT:${o.id}::${c.name}`}
                        >
                          {o.name} — {c.name}
                        </option>
                      ))}
                    </optgroup>
                  );
                })}
              </select>
            </div>

            <div>
              <label className="text-xs font-bold text-slate-600">
                Tujuan Pengiriman *
              </label>
              <select
                value={
                  targetType === "central" ? "CENTRAL" : `OUTLET:${targetOutletId}`
                }
                onChange={(e) => {
                  const val = e.target.value;
                  if (val === "CENTRAL") {
                    setTargetType("central");
                  } else {
                    setTargetType("outlet");
                    setTargetOutletId(val.replace("OUTLET:", ""));
                  }
                }}
                className="mt-1 w-full min-h-[44px] rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 text-sm font-semibold"
              >
                {sourceType === "outlet" && (
                  <option value="CENTRAL">Retur ke Gudang Umum (Pusat)</option>
                )}
                {initialData.outlets
                  .filter(
                    (o) => !(sourceType === "outlet" && o.id === sourceOutletId)
                  )
                  .map((o) => (
                    <option key={o.id} value={`OUTLET:${o.id}`}>
                      Outlet: {o.name}
                    </option>
                  ))}
              </select>
            </div>

            <div>
              <label className="text-xs font-bold text-slate-600">
                Tanggal Mutasi *
              </label>
              <Input
                type="date"
                value={transferDate}
                onChange={(e) => setTransferDate(e.target.value)}
                className="mt-1 min-h-[44px]"
                required
              />
            </div>
          </div>

          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <label className="text-xs font-bold text-slate-600">
                Barang yang Ditransfer
              </label>
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={() => {
                  if (availableSourceItems.length === 0) {
                    toast.error(
                      sourceType === "central"
                        ? "Belum ada barang di Gudang Umum. Input barang ke Gudang Umum dulu atau ganti Asal Pengiriman ke Outlet yang punya stok."
                        : "Belum ada barang tersedia pada asal pengiriman dan kategori ini."
                    );
                    return;
                  }
                  const usedIds = new Set(transferLines.map((l) => l.itemId));
                  const nextItem =
                    availableSourceItems.find((it) => !usedIds.has(it.id)) ??
                    availableSourceItems[0]!;
                  setTransferLines((prev) => [
                    ...prev,
                    { itemId: nextItem.id, qty: "1" },
                  ]);
                }}
                className="min-h-[44px] gap-1 text-xs font-bold"
              >
                <Plus className="h-3.5 w-3.5" />
                Tambah Barang
              </Button>
            </div>

            {availableSourceItems.length === 0 ? (
              <div className="rounded-xl border border-amber-200 dark:border-amber-800/70 bg-amber-50/70 dark:bg-amber-950/30 p-4 text-xs text-slate-700 dark:text-slate-200 space-y-2.5">
                <p className="font-semibold">
                  {sourceType === "central"
                    ? "Belum ada barang tersedia di Gudang Umum (Pusat)."
                    : "Belum ada barang tersedia pada outlet & kategori asal pengiriman ini."}
                </p>
                <div className="flex flex-wrap items-center gap-2">
                  <Link
                    href={
                      sourceType === "central"
                        ? "/dashboard/gudang-umum"
                        : "/dashboard/request-barang"
                    }
                    className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg bg-[#0284C7] px-3 text-xs font-bold text-white hover:bg-[#0369a1]"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    {sourceType === "central"
                      ? "Kelola Master Barang Gudang Umum"
                      : "Request Barang ke Gudang Umum"}
                  </Link>
                  {sourceType === "central" &&
                    canSelectAnySource &&
                    firstOutletWithItems && (
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        onClick={() =>
                          switchSourceToOutlet(firstOutletWithItems.id)
                        }
                        className="min-h-[40px] border-sky-300 bg-white dark:bg-slate-900 text-xs font-bold text-sky-700"
                      >
                        Kirim dari Outlet: {firstOutletWithItems.name}
                      </Button>
                    )}
                </div>
              </div>
            ) : (
              transferLines.map((line, idx) => (
                <div
                  key={idx}
                  className="grid grid-cols-12 gap-2 items-center"
                >
                  <select
                    value={line.itemId}
                    onChange={(e) =>
                      setTransferLines((prev) =>
                        prev.map((l, i) =>
                          i === idx ? { ...l, itemId: e.target.value } : l
                        )
                      )
                    }
                    className="col-span-7 sm:col-span-8 min-h-[44px] rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 text-sm"
                  >
                    {availableSourceItems.map((it) => (
                      <option key={it.id} value={it.id}>
                        {it.name} [{it.category}] (Stok: {formatStockQty(it.stock)} {it.unit})
                      </option>
                    ))}
                  </select>
                  <Input
                    type="number"
                    step="0.001"
                    min="0.001"
                    value={line.qty}
                    onChange={(e) =>
                      setTransferLines((prev) =>
                        prev.map((l, i) =>
                          i === idx ? { ...l, qty: e.target.value } : l
                        )
                      )
                    }
                    className="col-span-4 sm:col-span-3 min-h-[44px] text-right font-bold"
                    required
                  />
                  <button
                    type="button"
                    onClick={() =>
                      setTransferLines((prev) =>
                        prev.filter((_, i) => i !== idx)
                      )
                    }
                    className="col-span-1 flex h-11 items-center justify-center text-rose-500"
                  >
                    <X className="h-4 w-4" />
                  </button>
                </div>
              ))
            )}
          </div>

          <div>
            <label className="text-xs font-bold text-slate-600">
              Catatan Pengiriman
            </label>
            <Input
              value={transferNotes}
              onChange={(e) => setTransferNotes(e.target.value)}
              placeholder="Contoh: Pengiriman stok rutin via kurir internal..."
              className="mt-1 min-h-[44px]"
            />
          </div>

          <div className="flex justify-end">
            <Button
              type="submit"
              disabled={isPending || availableSourceItems.length === 0}
              className="min-h-[48px] gap-2 bg-[#0284C7] hover:bg-[#0369a1] text-white font-bold px-6"
            >
              <Send className="h-4 w-4" />
              Kirim Mutasi Stok
            </Button>
          </div>
        </form>
      )}

      {/* TAB 2: REQUEST BARANG OUTLET <-> GUDANG UMUM */}
      {activeTab === "requests" && (
        <div className="space-y-5">
          {!isCentral && (
            <form
              onSubmit={handleSubmitRequest}
              className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 sm:p-5 shadow-xs space-y-4"
            >
              <h2 className="text-base font-extrabold">
                Ajukan Request Barang ke Gudang Umum
              </h2>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="text-xs font-bold text-slate-600">
                    Prioritas
                  </label>
                  <select
                    value={reqPriority}
                    onChange={(e) =>
                      setReqPriority(e.target.value as "normal" | "urgent")
                    }
                    className="mt-1 w-full min-h-[44px] rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 text-sm"
                  >
                    <option value="normal">Normal (Pengiriman Reguler)</option>
                    <option value="urgent">Urgent (Butuh Cepat)</option>
                  </select>
                </div>
                <div>
                  <label className="text-xs font-bold text-slate-600">
                    Catatan Permintaan
                  </label>
                  <Input
                    value={reqNotes}
                    onChange={(e) => setReqNotes(e.target.value)}
                    placeholder="Contoh: Stok kopi di bar menipis"
                    className="mt-1 min-h-[44px]"
                  />
                </div>
              </div>

              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <label className="text-xs font-bold text-slate-600">
                    Pilih Barang dari Katalog Gudang Umum
                  </label>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={() => {
                      const first = initialData.centralIngredients[0];
                      if (!first) return;
                      setReqLines((prev) => [
                        ...prev,
                        { centralIngredientId: first.id, qty: "1" },
                      ]);
                    }}
                    className="min-h-[40px] gap-1 text-xs font-bold"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    Tambah Baris
                  </Button>
                </div>

                {reqLines.map((line, idx) => (
                  <div
                    key={idx}
                    className="grid grid-cols-12 gap-2 items-center"
                  >
                    <select
                      value={line.centralIngredientId}
                      onChange={(e) =>
                        setReqLines((prev) =>
                          prev.map((l, i) =>
                            i === idx
                              ? { ...l, centralIngredientId: e.target.value }
                              : l
                          )
                        )
                      }
                      className="col-span-7 sm:col-span-8 min-h-[44px] rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 text-sm"
                    >
                      {initialData.centralIngredients.map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.name} (Pusat: {formatStockQty(c.current_stock)}{" "}
                          {c.unit})
                        </option>
                      ))}
                    </select>
                    <Input
                      type="number"
                      step="0.001"
                      min="0.001"
                      value={line.qty}
                      onChange={(e) =>
                        setReqLines((prev) =>
                          prev.map((l, i) =>
                            i === idx ? { ...l, qty: e.target.value } : l
                          )
                        )
                      }
                      className="col-span-4 sm:col-span-3 min-h-[44px] text-right font-bold"
                      required
                    />
                    <button
                      type="button"
                      onClick={() =>
                        setReqLines((prev) => prev.filter((_, i) => i !== idx))
                      }
                      className="col-span-1 flex h-11 items-center justify-center text-rose-500"
                    >
                      <X className="h-4 w-4" />
                    </button>
                  </div>
                ))}
              </div>

              <div className="flex justify-end">
                <Button
                  type="submit"
                  disabled={isPending || reqLines.length === 0}
                  className="min-h-[48px] gap-2 bg-[#0284C7] hover:bg-[#0369a1] text-white font-bold px-6"
                >
                  <Send className="h-4 w-4" />
                  Kirim Request ke Gudang Umum
                </Button>
              </div>
            </form>
          )}

          {/* Daftar Request */}
          <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 sm:p-5 shadow-xs space-y-3">
            <h2 className="text-base font-extrabold">
              Daftar Request Barang Outlet
            </h2>
            {paginatedRequests.length === 0 ? (
              <div className="py-8 text-center text-sm text-slate-400">
                Belum ada request barang.
              </div>
            ) : (
              <div className="space-y-3">
                {paginatedRequests.map((req) => (
                  <div
                    key={req.id}
                    className="rounded-xl border border-slate-200 dark:border-slate-800 p-4 space-y-2.5"
                  >
                    <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
                      <div>
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-mono font-extrabold text-sm">
                            {req.request_no}
                          </span>
                          <span className="rounded-md bg-slate-100 dark:bg-slate-800 px-2 py-0.5 text-xs font-bold">
                            {req.outlet_name_snapshot}
                          </span>
                          {req.priority === "urgent" && (
                            <span className="rounded-full bg-rose-100 text-rose-700 px-2 py-0.5 text-[11px] font-extrabold">
                              URGENT
                            </span>
                          )}
                          <span
                            className={`rounded-full px-2.5 py-0.5 text-[11px] font-bold ${
                              req.status === "approved_transfer"
                                ? "bg-emerald-50 text-emerald-700"
                                : req.status === "rejected"
                                  ? "bg-rose-50 text-rose-700"
                                  : "bg-amber-50 text-amber-800"
                            }`}
                          >
                            {OUTLET_REQUEST_STATUS_LABELS[req.status]}
                          </span>
                        </div>
                        <div className="mt-1 text-xs text-slate-500">
                          Pemohon: <strong>{req.requested_by_name}</strong> •{" "}
                          {formatDateTimeWIB(req.created_at)}
                          {req.processed_by_name && req.processed_at && (
                            <span>
                              {" "}
                              • Diproses:{" "}
                              <strong>{req.processed_by_name}</strong> (
                              {formatDateTimeWIB(req.processed_at)})
                            </span>
                          )}
                        </div>
                        {req.rejection_reason && (
                          <div className="mt-1 text-xs font-semibold text-rose-600">
                            Alasan Tolak: {req.rejection_reason}
                          </div>
                        )}
                      </div>

                      {isCentral && req.status === "pending" && (
                        <div className="flex flex-wrap gap-2">
                          <Button
                            type="button"
                            disabled={isPending}
                            onClick={() => openApproveRequestModal(req)}
                            className="min-h-[44px] gap-1.5 bg-emerald-600 hover:bg-emerald-700 text-white font-bold"
                          >
                            <PackageCheck className="h-4 w-4" />
                            Proses & Kirim
                          </Button>
                          <Button
                            type="button"
                            variant="outline"
                            disabled={isPending}
                            onClick={() => {
                              setRejectModal({
                                kind: "request",
                                id: req.id,
                                docNo: req.request_no,
                              });
                              setRejectReason("");
                            }}
                            className="min-h-[44px] border-rose-300 text-rose-600 font-bold"
                          >
                            Tolak
                          </Button>
                        </div>
                      )}
                    </div>

                    <div className="flex flex-wrap gap-2">
                      {req.items.map((it) => (
                        <span
                          key={it.id}
                          className="rounded-lg bg-slate-100 dark:bg-slate-800 px-3 py-1 text-xs font-semibold"
                        >
                          {it.item_name_snapshot}:{" "}
                          <strong>
                            {formatStockQty(it.qty_requested)} {it.unit}
                          </strong>
                        </span>
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            )}
            <TablePagination
              totalItems={filteredRequests.length}
              pageSize={reqPageSize}
              onPageSizeChange={setReqPageSize}
              currentPage={reqPage}
              onPageChange={setReqPage}
              itemLabel="request barang"
            />
          </div>
        </div>
      )}

      {/* TAB 3: RIWAYAT MUTASI */}
      {activeTab === "history" && (
        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 space-y-3 overflow-x-auto">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-sm sm:text-base font-extrabold text-slate-900 dark:text-slate-100">
              Riwayat Mutasi Barang ({filteredHistoryTransfers.length})
            </h2>
            <div className="flex flex-wrap items-center gap-2">
              <Input
                type="date"
                value={histDateFilter}
                onChange={(e) => {
                  setHistDateFilter(e.target.value);
                  setHistShowAllDates(false);
                  setHistPage(1);
                }}
                className="min-h-[40px] w-40 text-xs"
              />
              <Button
                type="button"
                variant={!histShowAllDates ? "default" : "outline"}
                onClick={() => {
                  setHistDateFilter(toWibDateString());
                  setHistShowAllDates(false);
                  setHistPage(1);
                }}
                className="min-h-[40px] text-xs font-bold"
              >
                Hari Ini
              </Button>
              <Button
                type="button"
                variant={histShowAllDates ? "default" : "outline"}
                onClick={() => {
                  setHistShowAllDates(true);
                  setHistPage(1);
                }}
                className="min-h-[40px] text-xs font-bold"
              >
                Semua Tanggal
              </Button>
            </div>
          </div>
          <table className="w-full border-collapse text-left text-xs sm:text-sm">
            <thead>
              <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/70 text-xs font-bold text-slate-500">
                <th className="px-3 py-3">No. Mutasi & Tanggal</th>
                <th className="px-3 py-3">Asal → Tujuan</th>
                <th className="px-3 py-3">Daftar Barang</th>
                <th className="px-3 py-3 text-right">Nilai</th>
                <th className="px-3 py-3">Pengirim (User & Waktu)</th>
                <th className="px-3 py-3">Penerima / Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {paginatedHistoryTransfers.length === 0 ? (
                <tr>
                  <td colSpan={6} className="py-10 text-center text-slate-400">
                    Belum ada riwayat mutasi stok pada filter tanggal ini.
                  </td>
                </tr>
              ) : (
                paginatedHistoryTransfers.map((trf) => (
                  <tr key={trf.id}>
                    <td className="px-3 py-3">
                      <div className="font-mono font-bold">
                        {trf.transfer_no}
                      </div>
                      <div className="text-[11px] text-slate-400">
                        {trf.transfer_date}
                      </div>
                    </td>
                    <td className="px-3 py-3 text-xs font-bold">
                      {trf.source_label} → {trf.target_label}
                    </td>
                    <td className="px-3 py-3 text-xs">
                      {trf.items
                        .map(
                          (it) =>
                            `${it.item_name_snapshot} (${formatStockQty(it.qty)} ${it.unit})`
                        )
                        .join(", ")}
                    </td>
                    <td className="px-3 py-3 text-right font-bold">
                      {formatRupiah(trf.total_value)}
                    </td>
                    <td className="px-3 py-3 text-xs text-slate-500">
                      <div className="font-semibold text-slate-700 dark:text-slate-300">
                        {trf.created_by_name}
                      </div>
                      <div>{formatDateTimeWIB(trf.created_at)}</div>
                    </td>
                    <td className="px-3 py-3 text-xs">
                      <span
                        className={`inline-block rounded-full px-2.5 py-0.5 text-[11px] font-bold ${
                          trf.status === "received"
                            ? "bg-emerald-50 text-emerald-700"
                            : trf.status === "rejected"
                              ? "bg-rose-50 text-rose-700"
                              : "bg-amber-50 text-amber-800"
                        }`}
                      >
                        {WAREHOUSE_TRANSFER_STATUS_LABELS[trf.status]}
                      </span>
                      {trf.responded_by_name && trf.responded_at && (
                        <div className="mt-1 text-slate-500">
                          {trf.responded_by_name} (
                          {formatDateTimeWIB(trf.responded_at)})
                        </div>
                      )}
                      {trf.rejection_reason && (
                        <div className="mt-0.5 font-semibold text-rose-600">
                          Alasan: {trf.rejection_reason}
                        </div>
                      )}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
          <TablePagination
            totalItems={filteredHistoryTransfers.length}
            pageSize={histPageSize}
            onPageSizeChange={setHistPageSize}
            currentPage={histPage}
            onPageChange={setHistPage}
            itemLabel="riwayat mutasi"
          />
        </div>
      )}

      {/* Modal Konfirmasi Berhasil / Gagal Request ke Gudang Umum */}
      {requestFeedbackModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="w-full max-w-md rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 shadow-2xl space-y-4">
            <div className="flex items-start gap-3">
              {requestFeedbackModal.ok ? (
                <CheckCircle2 className="h-6 w-6 text-emerald-600 shrink-0 mt-0.5" />
              ) : (
                <XCircle className="h-6 w-6 text-rose-600 shrink-0 mt-0.5" />
              )}
              <div className="space-y-1">
                <h3
                  className={`text-base font-extrabold ${
                    requestFeedbackModal.ok
                      ? "text-emerald-700 dark:text-emerald-400"
                      : "text-rose-700 dark:text-rose-400"
                  }`}
                >
                  {requestFeedbackModal.title}
                </h3>
                <p className="text-sm text-slate-600 dark:text-slate-300">
                  {requestFeedbackModal.message}
                </p>
              </div>
            </div>
            <div className="flex justify-end">
              <Button
                type="button"
                onClick={() => setRequestFeedbackModal(null)}
                className={`min-h-[44px] px-5 font-bold text-white ${
                  requestFeedbackModal.ok
                    ? "bg-emerald-600 hover:bg-emerald-700"
                    : "bg-rose-600 hover:bg-rose-700"
                }`}
              >
                OK
              </Button>
            </div>
          </div>
        </div>
      )}

      {/* Modal Alasan Tolak (Kiriman / Request) */}
      {rejectModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="w-full max-w-md rounded-2xl bg-white dark:bg-slate-900 p-5 shadow-2xl space-y-4">
            <h3 className="text-base font-extrabold">
              Tolak {rejectModal.kind === "transfer" ? "Kiriman" : "Request"}{" "}
              {rejectModal.docNo}
            </h3>
            <p className="text-xs text-slate-500">
              {rejectModal.kind === "transfer"
                ? "Stok akan otomatis dikembalikan ke pengirim setelah penolakan dicatat."
                : "Tuliskan alasan agar outlet mengetahui kenapa permintaan ditolak."}
            </p>
            <form onSubmit={handleConfirmReject} className="space-y-3">
              <Input
                value={rejectReason}
                onChange={(e) => setRejectReason(e.target.value)}
                placeholder="Alasan penolakan (wajib minimal 5 karakter)..."
                className="min-h-[44px]"
                required
              />
              <div className="flex justify-end gap-2">
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => setRejectModal(null)}
                  className="min-h-[44px]"
                >
                  Batal
                </Button>
                <Button
                  type="submit"
                  disabled={isPending}
                  className="min-h-[44px] bg-rose-600 hover:bg-rose-700 text-white font-bold"
                >
                  Konfirmasi Tolak
                </Button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal Setujui & Kirim Request (Gudang Umum) */}
      {approveReqTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="w-full max-w-lg rounded-2xl bg-white dark:bg-slate-900 p-5 shadow-2xl space-y-4">
            <h3 className="text-base font-extrabold">
              Proses & Kirim Request {approveReqTarget.request_no} ke{" "}
              {approveReqTarget.outlet_name_snapshot}
            </h3>
            <form onSubmit={handleApproveAndSendRequest} className="space-y-3">
              {approveReqTarget.items.map((item) => {
                const cIng = initialData.centralIngredients.find(
                  (c) => c.id === item.central_ingredient_id
                );
                return (
                  <div
                    key={item.id}
                    className="flex items-center justify-between gap-3 rounded-xl border border-slate-200 dark:border-slate-800 p-3"
                  >
                    <div>
                      <div className="font-bold text-sm">
                        {item.item_name_snapshot}
                      </div>
                      <div className="text-xs text-slate-400">
                        Diminta: {formatStockQty(item.qty_requested)} {item.unit}{" "}
                        • Stok Pusat:{" "}
                        {formatStockQty(cIng?.current_stock ?? 0)} {item.unit}
                      </div>
                    </div>
                    <Input
                      type="number"
                      step="0.001"
                      min="0.001"
                      value={
                        approveQtys[item.central_ingredient_id] ??
                        String(item.qty_requested)
                      }
                      onChange={(e) =>
                        setApproveQtys((prev) => ({
                          ...prev,
                          [item.central_ingredient_id]: e.target.value,
                        }))
                      }
                      className="w-28 min-h-[44px] text-right font-bold"
                      required
                    />
                  </div>
                );
              })}

              <div className="flex justify-end gap-2 pt-2">
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => setApproveReqTarget(null)}
                  className="min-h-[44px]"
                >
                  Batal
                </Button>
                <Button
                  type="submit"
                  disabled={isPending}
                  className="min-h-[44px] bg-emerald-600 hover:bg-emerald-700 text-white font-bold"
                >
                  Kirim Sekarang ke Outlet
                </Button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
