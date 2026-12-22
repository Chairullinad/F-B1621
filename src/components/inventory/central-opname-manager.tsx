"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { CheckCircle2, ClipboardCheck, FileSpreadsheet, ShieldAlert, XCircle } from "lucide-react";
import { toast } from "sonner";
import { TablePagination } from "@/components/shared/table-pagination";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { formatStockQty } from "@/lib/central-warehouse";
import { formatDateTimeWIB, toWibDateString } from "@/lib/datetime";
import { formatRupiah } from "@/lib/money";
import {
  approveOrRejectCentralOpnameAction,
  submitCentralOpnameAction,
  type CentralOpnamePageData,
} from "@/server/central-warehouse";
import { CentralSchemaAlert } from "./central-schema-alert";

export function CentralOpnameManager({
  initialData,
  canApprove,
}: {
  initialData: CentralOpnamePageData;
  canApprove: boolean;
}) {
  const router = useRouter();
  const [isPending, startTransition] = React.useTransition();
  const [opnameDate, setOpnameDate] = React.useState(() => toWibDateString());
  const [notes, setNotes] = React.useState("");
  const [physicalMap, setPhysicalMap] = React.useState<Record<string, string>>(
    () => ({})
  );
  const [ingPageSize, setIngPageSize] = React.useState<number>(5);
  const [ingPage, setIngPage] = React.useState<number>(1);
  const [opPageSize, setOpPageSize] = React.useState<number>(5);
  const [opPage, setOpPage] = React.useState<number>(1);

  const paginatedIngredients = initialData.ingredients.slice(
    (ingPage - 1) * ingPageSize,
    ingPage * ingPageSize
  );
  const paginatedOpnames = initialData.opnames.slice(
    (opPage - 1) * opPageSize,
    opPage * opPageSize
  );

  function handleSubmitOpname(e: React.FormEvent) {
    e.preventDefault();
    const counts = initialData.ingredients
      .filter((i) => physicalMap[i.id] !== undefined && physicalMap[i.id] !== "")
      .map((i) => ({
        ingredientId: i.id,
        physicalQty: Math.max(0, Number(physicalMap[i.id] ?? 0)),
      }));

    if (counts.length === 0) {
      toast.error("Isi minimal 1 jumlah fisik barang sebelum mengirim SO.");
      return;
    }

    startTransition(async () => {
      const res = await submitCentralOpnameAction({
        opnameDate,
        notes,
        counts,
      });
      if (!res.ok) {
        toast.error(res.message);
        return;
      }
      toast.success(res.message);
      setPhysicalMap({});
      setNotes("");
      router.refresh();
    });
  }

  function handleDecision(opnameId: string, decision: "approved" | "rejected") {
    startTransition(async () => {
      const res = await approveOrRejectCentralOpnameAction({
        opnameId,
        decision,
      });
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
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h1 className="text-xl sm:text-2xl font-extrabold text-slate-900 dark:text-slate-100 flex items-center gap-2">
            <ClipboardCheck className="h-6 w-6 text-[#0284C7]" />
            Stock Opname (SO) Gudang Umum
          </h1>
          <p className="text-xs sm:text-sm text-slate-500">
            Mode Blind Count (stok sistem disembunyikan saat penghitungan fisik) + Approval Owner sebelum memperbarui saldo Gudang Umum.
          </p>
        </div>
        <a
          href="/api/export/inventory?scope=central&dataset=opname"
          className="inline-flex min-h-[44px] items-center gap-2 rounded-lg border border-emerald-300 bg-emerald-50 px-3.5 text-sm font-bold text-emerald-800 hover:bg-emerald-100 shrink-0"
        >
          <FileSpreadsheet className="h-4 w-4" />
          Export Excel (.xlsx)
        </a>
      </div>

      {/* Form Blind Count Gudang Umum */}
      <form
        onSubmit={handleSubmitOpname}
        className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 sm:p-5 shadow-xs space-y-4"
      >
        <div className="flex flex-col sm:flex-row sm:items-end gap-3">
          <div>
            <label className="text-xs font-bold text-slate-600">
              Tanggal Stock Opname *
            </label>
            <Input
              type="date"
              value={opnameDate}
              onChange={(e) => setOpnameDate(e.target.value)}
              className="mt-1 min-h-[44px]"
              required
            />
          </div>
          <div className="flex-1">
            <label className="text-xs font-bold text-slate-600">
              Catatan Opname
            </label>
            <Input
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Contoh: SO mingguan gudang induk"
              className="mt-1 min-h-[44px]"
            />
          </div>
          <Button
            type="submit"
            disabled={isPending}
            className="min-h-[44px] bg-[#0284C7] hover:bg-[#0369a1] text-white font-bold px-6"
          >
            Kirim Hasil SO Pusat
          </Button>
        </div>

        <div className="rounded-xl border border-amber-200 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/30 p-3 text-xs font-medium text-amber-900 dark:text-amber-200 flex items-center gap-2">
          <ShieldAlert className="h-4 w-4 shrink-0 text-amber-600" />
          Stok sistem sengaja disembunyikan saat input (Blind Count). Kosongkan kolom barang yang tidak ikut dihitung hari ini.
        </div>

        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-left text-xs sm:text-sm">
            <thead>
              <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/70 text-xs font-bold text-slate-500">
                <th className="px-3 py-3">Barang Gudang Umum</th>
                <th className="px-3 py-3">Kategori</th>
                <th className="px-3 py-3">Satuan</th>
                <th className="px-3 py-3 text-right">Hitung Fisik</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {paginatedIngredients.map((item) => (
                <tr key={item.id}>
                  <td className="px-3 py-2.5 font-bold">
                    {item.name}
                    {item.sku && (
                      <span className="ml-2 font-mono text-[11px] text-slate-400">
                        ({item.sku})
                      </span>
                    )}
                  </td>
                  <td className="px-3 py-2.5 text-xs text-slate-500">
                    {item.category}
                  </td>
                  <td className="px-3 py-2.5 text-xs font-semibold">
                    {item.unit}
                  </td>
                  <td className="px-3 py-2.5 text-right w-40">
                    <Input
                      type="number"
                      step="0.001"
                      min="0"
                      placeholder="Isi qty fisik"
                      value={physicalMap[item.id] ?? ""}
                      onChange={(e) =>
                        setPhysicalMap((prev) => ({
                          ...prev,
                          [item.id]: e.target.value,
                        }))
                      }
                      className="min-h-[44px] text-right font-bold"
                    />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <TablePagination
          totalItems={initialData.ingredients.length}
          pageSize={ingPageSize}
          onPageSizeChange={setIngPageSize}
          currentPage={ingPage}
          onPageChange={setIngPage}
          itemLabel="barang gudang umum"
        />
      </form>

      {/* Riwayat & Approval SO Gudang Umum */}
      <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 sm:p-5 shadow-xs space-y-3">
        <h2 className="text-base font-extrabold text-slate-900 dark:text-slate-100">
          Riwayat Stock Opname Gudang Umum
        </h2>

        {paginatedOpnames.length === 0 ? (
          <div className="py-8 text-center text-sm text-slate-400">
            Belum ada riwayat Stock Opname Gudang Umum.
          </div>
        ) : (
          <div className="space-y-3">
            {paginatedOpnames.map((op) => (
              <div
                key={op.id}
                className="rounded-xl border border-slate-200 dark:border-slate-800 p-4 space-y-3"
              >
                <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="font-mono font-extrabold text-sm">
                        {op.opname_no}
                      </span>
                      <span
                        className={`rounded-full px-2.5 py-0.5 text-[11px] font-bold ${
                          op.status === "approved"
                            ? "bg-emerald-50 text-emerald-700"
                            : op.status === "rejected"
                              ? "bg-rose-50 text-rose-700"
                              : "bg-amber-50 text-amber-800"
                        }`}
                      >
                        {op.status === "waiting_approval"
                          ? "MENUNGGU APPROVAL"
                          : op.status.toUpperCase()}
                      </span>
                    </div>
                    <div className="mt-1 text-xs text-slate-500">
                      Hitung oleh <strong>{op.submitted_by_name}</strong> •{" "}
                      {formatDateTimeWIB(op.created_at)}
                      {op.approved_by_name && op.approved_at && (
                        <span>
                          {" "}
                          • Diproses <strong>{op.approved_by_name}</strong> (
                          {formatDateTimeWIB(op.approved_at)})
                        </span>
                      )}
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    <div className="text-right mr-2">
                      <div className="text-[11px] text-slate-400">
                        Selisih Nilai
                      </div>
                      <div
                        className={`font-extrabold text-sm ${
                          op.total_variance_amount < 0
                            ? "text-rose-600"
                            : op.total_variance_amount > 0
                              ? "text-emerald-600"
                              : "text-slate-600"
                        }`}
                      >
                        {formatRupiah(op.total_variance_amount)}
                      </div>
                    </div>
                    {canApprove && op.status === "waiting_approval" && (
                      <>
                        <Button
                          type="button"
                          size="sm"
                          disabled={isPending}
                          onClick={() => handleDecision(op.id, "approved")}
                          className="min-h-[44px] gap-1 bg-emerald-600 hover:bg-emerald-700 text-white font-bold"
                        >
                          <CheckCircle2 className="h-4 w-4" />
                          Setujui
                        </Button>
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          disabled={isPending}
                          onClick={() => handleDecision(op.id, "rejected")}
                          className="min-h-[44px] gap-1 text-rose-600 border-rose-300"
                        >
                          <XCircle className="h-4 w-4" />
                          Tolak
                        </Button>
                      </>
                    )}
                  </div>
                </div>

                <div className="overflow-x-auto">
                  <table className="w-full text-xs border-collapse">
                    <thead>
                      <tr className="border-b border-slate-100 dark:border-slate-800 text-slate-400">
                        <th className="py-1.5 text-left">Barang</th>
                        <th className="py-1.5 text-right">Stok Sistem</th>
                        <th className="py-1.5 text-right">Hitung Fisik</th>
                        <th className="py-1.5 text-right">Selisih</th>
                        <th className="py-1.5 text-right">Selisih (Rp)</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-50 dark:divide-slate-800/60">
                      {op.items_json.map((it, idx) => (
                        <tr key={idx}>
                          <td className="py-1.5 font-semibold">
                            {it.ingredient_name}
                          </td>
                          <td className="py-1.5 text-right text-slate-500">
                            {formatStockQty(it.system_qty)} {it.unit}
                          </td>
                          <td className="py-1.5 text-right font-bold">
                            {formatStockQty(it.physical_qty)} {it.unit}
                          </td>
                          <td
                            className={`py-1.5 text-right font-bold ${
                              it.variance_qty < 0
                                ? "text-rose-600"
                                : it.variance_qty > 0
                                  ? "text-emerald-600"
                                  : "text-slate-500"
                            }`}
                          >
                            {it.variance_qty > 0 ? "+" : ""}
                            {formatStockQty(it.variance_qty)} {it.unit}
                          </td>
                          <td className="py-1.5 text-right">
                            {formatRupiah(it.variance_amount)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            ))}
          </div>
        )}
        <TablePagination
          totalItems={initialData.opnames.length}
          pageSize={opPageSize}
          onPageSizeChange={setOpPageSize}
          currentPage={opPage}
          onPageChange={setOpPage}
          itemLabel="riwayat stock opname"
        />
      </div>
    </div>
  );
}
