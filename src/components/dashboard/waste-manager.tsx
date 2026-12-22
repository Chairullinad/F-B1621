"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { DateRangeFilter } from "@/components/dashboard/date-range-filter";
import { DailySubtotalCard } from "@/components/shared/daily-subtotal-card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { formatRupiah } from "@/lib/money";
import { summarizeAmountByWibDay } from "@/lib/report-daily";
import { getDefaultTodayRangeWIB } from "@/lib/shift-closing";
import { recordWasteAction, type WastePageData } from "@/server/inventory";
import { switchActiveOutletAction } from "@/server/outlets";

export function WasteManager({ initialData }: { initialData: WastePageData }) {
  const router = useRouter();
  const [isPending, startTransition] = React.useTransition();

  const [selectedOutletId, setSelectedOutletId] = React.useState(
    initialData.activeOutletId
  );
  const [ingredientId, setIngredientId] = React.useState(
    initialData.ingredients[0]?.id ?? ""
  );
  const [qty, setQty] = React.useState("0.5");

  React.useEffect(() => {
    setSelectedOutletId(initialData.activeOutletId);
    setIngredientId(initialData.ingredients[0]?.id ?? "");
  }, [initialData.activeOutletId, initialData.ingredients]);
  const [reason, setReason] = React.useState<
    "Busuk" | "Expired" | "Tumpah" | "Rusak Produksi" | "Lainnya"
  >("Busuk");
  const [notes, setNotes] = React.useState("");
  const [dateFilter, setDateFilter] = React.useState<{
    startDate: string;
    endDate: string;
  } | null>(() => getDefaultTodayRangeWIB());

  const filteredWasteLogs = React.useMemo(() => {
    if (!dateFilter) return initialData.wasteLogs;
    return initialData.wasteLogs.filter(
      (w) =>
        w.waste_date >= dateFilter.startDate &&
        w.waste_date <= dateFilter.endDate
    );
  }, [initialData.wasteLogs, dateFilter]);

  const wasteDailySummary = React.useMemo(
    () =>
      summarizeAmountByWibDay(
        filteredWasteLogs,
        (w) => w.waste_date,
        (w) => w.cost_amount
      ),
    [filteredWasteLogs]
  );

  const totalWaste = filteredWasteLogs.reduce(
    (s, x) => s + x.cost_amount,
    0
  );
  const wastePercent =
    initialData.totalRevenueMonth > 0
      ? ((totalWaste / initialData.totalRevenueMonth) * 100).toFixed(2)
      : "0.00";

  const selectedIngredient = initialData.ingredients.find(
    (i) => i.id === ingredientId
  );
  const estimatedUnitCost = selectedIngredient
    ? selectedIngredient.unit_cost > 0
      ? selectedIngredient.unit_cost
      : Number(selectedIngredient.purchase_price ?? 0)
    : 0;
  const estimatedLoss = Math.round((Number(qty) || 0) * estimatedUnitCost);

  function handleOutletChange(nextOutletId: string) {
    setSelectedOutletId(nextOutletId);
    if (!initialData.canSelectOutlet) return;
    startTransition(async () => {
      const res = await switchActiveOutletAction(nextOutletId);
      if (!res.ok) {
        toast.error(res.message);
        setSelectedOutletId(initialData.activeOutletId);
        return;
      }
      router.refresh();
    });
  }

  function handleRecordWaste(e: React.FormEvent) {
    e.preventDefault();
    startTransition(async () => {
      const res = await recordWasteAction({
        ingredientId,
        outletId: selectedOutletId,
        qty: Number(qty) || 0,
        reason,
        notes,
      });
      if (!res.ok) {
        toast.error(res.message);
        return;
      }
      toast.success(res.message);
      setNotes("");
      router.refresh();
    });
  }

  return (
    <div className="space-y-6">
      {/* 3 KPI Stat Cards */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 shadow-xs">
          <div className="text-xs font-semibold text-slate-500 dark:text-slate-400">
            Total Kerugian Waste
          </div>
          <div className="mt-1 text-2xl font-extrabold text-red-600 dark:text-red-400">
            {formatRupiah(totalWaste)}
          </div>
          <div className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            Otomatis mengurangi laba di Laba Rugi
          </div>
        </div>
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 shadow-xs">
          <div className="text-xs font-semibold text-slate-500 dark:text-slate-400">
            % dari Penjualan
          </div>
          <div className="mt-1 text-2xl font-extrabold text-slate-900 dark:text-slate-100">
            {wastePercent}%
          </div>
          <div className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            Target efisiensi waste &lt; 2.0%
          </div>
        </div>
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 shadow-xs">
          <div className="text-xs font-semibold text-slate-500 dark:text-slate-400">
            Kategori Paling Sering
          </div>
          <div className="mt-1 text-lg font-extrabold text-slate-900 dark:text-slate-100">
            Sayur, Bumbu &amp; Protein
          </div>
          <div className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            Berdasarkan {initialData.wasteLogs.length} catatan waste
          </div>
        </div>
      </div>

      {/* Form Catat Waste Baru */}
      <form
        onSubmit={handleRecordWaste}
        className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 shadow-xs"
      >
        <h3 className="mb-3 text-base font-bold text-slate-900 dark:text-slate-100">
          Catat Waste &amp; Spoilage Baru
        </h3>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-5">
          <div>
            <label className="mb-1 block text-xs font-semibold text-slate-600 dark:text-slate-300">
              Bahan Baku
            </label>
            <select
              value={ingredientId}
              onChange={(e) => setIngredientId(e.target.value)}
              className="h-9 w-full rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 text-sm text-slate-900 dark:text-slate-100"
            >
              {initialData.ingredients.map((i) => (
                <option key={i.id} value={i.id}>
                  {i.name} (Stok: {i.current_stock} {i.unit})
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="mb-1 block text-xs font-semibold text-slate-600 dark:text-slate-300">
              Lokasi Outlet Terdampak
            </label>
            {initialData.canSelectOutlet ? (
              <select
                value={selectedOutletId}
                disabled={isPending}
                onChange={(e) => handleOutletChange(e.target.value)}
                className="h-9 w-full rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 text-sm text-slate-900 dark:text-slate-100"
              >
                {initialData.outlets.map((outlet) => (
                  <option key={outlet.id} value={outlet.id}>
                    {outlet.name}
                  </option>
                ))}
              </select>
            ) : (
              <Input
                value={initialData.activeOutletName}
                readOnly
                className="bg-slate-50 dark:bg-slate-800/70 font-semibold"
              />
            )}
          </div>
          <div>
            <label className="mb-1 block text-xs font-semibold text-slate-600 dark:text-slate-300">
              Kuantitas Terbuang
            </label>
            <Input
              type="number"
              step="0.1"
              min="0.01"
              value={qty}
              onChange={(e) => setQty(e.target.value)}
              required
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-semibold text-slate-600 dark:text-slate-300">
              Alasan Waste
            </label>
            <select
              value={reason}
              onChange={(e) =>
                setReason(
                  e.target.value as
                  | "Busuk"
                  | "Expired"
                  | "Tumpah"
                  | "Rusak Produksi"
                  | "Lainnya"
                )
              }
              className="h-9 w-full rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 text-sm text-slate-900 dark:text-slate-100"
            >
              <option value="Busuk">Busuk</option>
              <option value="Expired">Expired</option>
              <option value="Tumpah">Tumpah</option>
              <option value="Rusak Produksi">Rusak Produksi</option>
              <option value="Lainnya">Lainnya</option>
            </select>
          </div>
          <div>
            <label className="mb-1 block text-xs font-semibold text-slate-600 dark:text-slate-300">
              Catatan Tambahan
            </label>
            <Input
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Opsional"
            />
          </div>
        </div>
        <div className="mt-4 flex flex-wrap items-center justify-between gap-2">
          <div className="text-xs text-slate-600 dark:text-slate-300">
            Estimasi Nilai Kerugian:{" "}
            <strong className="text-red-600 dark:text-red-400">
              {formatRupiah(estimatedLoss)}
            </strong>{" "}
            <span className="text-slate-400">
              (otomatis masuk ke Beban Waste pada Laporan Laba Rugi)
            </span>
          </div>
          <Button
            type="submit"
            disabled={isPending || !ingredientId}
            className="bg-blue-600 text-white hover:bg-blue-700"
          >
            {isPending ? "Mencatat..." : "+ Catat Waste & Potong Stok"}
          </Button>
        </div>
      </form>

      {/* Tabel Riwayat Waste */}
      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 shadow-xs space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-base font-bold text-slate-900 dark:text-slate-100">
            Riwayat Waste &amp; Spoilage ({filteredWasteLogs.length})
          </h3>
          <DateRangeFilter
            startDate={dateFilter?.startDate ?? ""}
            endDate={dateFilter?.endDate ?? ""}
            hasActiveCustomRange={Boolean(dateFilter)}
            onApply={(range) => setDateFilter(range)}
            onReset={() => setDateFilter(getDefaultTodayRangeWIB())}
          />
        </div>
        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-left text-xs sm:text-sm">
            <thead>
              <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/80 text-xs font-bold text-slate-500 dark:text-slate-400">
                <th className="px-3 py-2.5">Tanggal</th>
                <th className="px-3 py-2.5">Outlet</th>
                <th className="px-3 py-2.5">Bahan</th>
                <th className="px-3 py-2.5">Qty</th>
                <th className="px-3 py-2.5">Alasan</th>
                <th className="px-3 py-2.5 text-right">Nilai Kerugian</th>
                <th className="px-3 py-2.5">Dicatat Oleh</th>
                <th className="px-3 py-2.5">Catatan</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {filteredWasteLogs.map((w) => {
                const logOutletName =
                  initialData.outlets.find((o) => o.id === w.outlet_id)
                    ?.name ?? initialData.activeOutletName;
                return (
                  <tr key={w.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/60">
                    <td className="px-3 py-2.5 text-slate-600 dark:text-slate-400">{w.waste_date}</td>
                    <td className="px-3 py-2.5 text-xs font-semibold text-slate-700 dark:text-slate-300">
                      {logOutletName}
                    </td>
                    <td className="px-3 py-2.5 font-bold text-slate-900 dark:text-slate-100">
                      {w.ingredient_name_snapshot}
                    </td>
                    <td className="px-3 py-2.5 font-mono">
                      {w.qty} {w.unit}
                    </td>
                    <td className="px-3 py-2.5">
                      <span className="inline-block rounded-full bg-red-100 px-2.5 py-0.5 text-[11px] font-bold text-red-800 dark:bg-red-950/60 dark:text-red-300">
                        {w.reason}
                      </span>
                    </td>
                    <td className="px-3 py-2.5 text-right font-bold text-red-600 dark:text-red-400">
                      {formatRupiah(w.cost_amount)}
                    </td>
                    <td className="px-3 py-2.5 text-slate-700 dark:text-slate-300">
                      {w.recorded_by_name}
                    </td>
                    <td className="px-3 py-2.5 text-xs text-slate-500 dark:text-slate-400">
                      {w.notes ?? "—"}
                    </td>
                  </tr>
                );
              })}
            </tbody>
            <tfoot className="border-t-2 border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/80 font-extrabold text-slate-900 dark:text-slate-100">
              <tr>
                <td colSpan={5} className="px-3 py-3 text-xs uppercase tracking-wider">
                  Grand Total Kerugian Waste ({filteredWasteLogs.length} catatan)
                </td>
                <td className="px-3 py-3 text-right text-red-600 dark:text-red-400 tabular-nums">
                  {formatRupiah(totalWaste)}
                </td>
                <td colSpan={2} className="px-3 py-3" />
              </tr>
            </tfoot>
          </table>
        </div>

        <DailySubtotalCard
          title="Subtotal Kerugian Waste Per Hari & Grand Total"
          subtitle={
            dateFilter
              ? `Periode ${dateFilter.startDate} s/d ${dateFilter.endDate}`
              : "Semua periode waste"
          }
          columns={[
            { key: "count", label: "Catatan", align: "right" },
            { key: "subtotal", label: "Sub Total Hari", align: "right" },
          ]}
          rows={wasteDailySummary.days.map((d) => ({
            dateYmd: d.dateYmd,
            cells: {
              count: { text: `${d.count}x`, tone: "muted" },
              subtotal: { text: formatRupiah(d.subtotalAmount), tone: "negative" },
            },
          }))}
          grandTotalLabel={`GRAND TOTAL (${wasteDailySummary.days.length} HARI)`}
          grandTotalCells={{
            count: { text: `${wasteDailySummary.grandTotalCount}x`, tone: "muted" },
            subtotal: {
              text: formatRupiah(wasteDailySummary.grandTotalAmount),
              tone: "negative",
            },
          }}
        />
      </div>
    </div>
  );
}

