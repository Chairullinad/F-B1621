"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { DailySubtotalCard } from "@/components/shared/daily-subtotal-card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { formatDateTimeWIB } from "@/lib/datetime";
import { formatRupiah } from "@/lib/money";
import { summarizeAmountByWibDay } from "@/lib/report-daily";
import { filterVoidRecordsByAccount } from "@/lib/transactions";
import type { UserRole } from "@/lib/types/database";
import type { OrderVoidRecordView } from "@/server/manual-order-and-transactions";

export interface AccountFilterOption {
  id: string;
  fullName: string;
  role: UserRole;
}

/**
 * Dropdown filter akun staf/kasir yang dipakai bersama di Riwayat Transaksi,
 * Tabel Pembatalan & Void Item, dan Submenu Closing Shift Pembatalan.
 */
export function AccountFilterSelect({
  value,
  onChange,
  accounts,
  currentUserId,
  allLabel,
  ariaLabel,
}: {
  value: string;
  onChange: (nextValue: string) => void;
  accounts: ReadonlyArray<AccountFilterOption>;
  currentUserId: string;
  allLabel: string;
  ariaLabel: string;
}) {
  return (
    <select
      aria-label={ariaLabel}
      value={value}
      onChange={(e) => onChange(e.target.value)}
      className="h-11 rounded-lg border border-zinc-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 text-sm text-zinc-900 dark:text-slate-100"
    >
      <option value="all">{allLabel}</option>
      {accounts.map((c) => (
        <option key={c.id} value={c.id}>
          {c.fullName} ({c.role.toUpperCase()}
          {c.id === currentUserId ? " — Akun Anda" : ""})
        </option>
      ))}
    </select>
  );
}

function escapeCsvCell(value: string | number): string {
  const raw = String(value);
  const safe = /^[=+\-@\t\r]/.test(raw) ? `'${raw}` : raw;
  return `"${safe.replace(/"/g, '""')}"`;
}

export interface VoidRecordsPanelProps {
  voidRecords: ReadonlyArray<OrderVoidRecordView>;
  voidTableReady?: boolean;
  orderCashierByOrderId?: ReadonlyMap<string, string | null>;
  cashiers: ReadonlyArray<AccountFilterOption>;
  currentUserId: string;
  selectedOutletId: string;
  periodLabel: string;
  exportFilenameSuffix?: string;
  cashierFilter?: string;
  onCashierFilterChange?: (nextValue: string) => void;
  onInspectOrder?: (orderId: string) => void;
}

/**
 * Panel lengkap Tabel Pembatalan & Void Item (3 KPI ringkas, filter jenis/akun/cari,
 * export CSV, tabel riwayat, Grand Total, dan Subtotal Per Hari WIB).
 */
export function VoidRecordsPanel({
  voidRecords,
  voidTableReady = true,
  orderCashierByOrderId,
  cashiers,
  currentUserId,
  selectedOutletId,
  periodLabel,
  exportFilenameSuffix = "periode",
  cashierFilter,
  onCashierFilterChange,
  onInspectOrder,
}: VoidRecordsPanelProps) {
  const [localCashierFilter, setLocalCashierFilter] = useState<string>("all");
  const [voidScopeFilter, setVoidScopeFilter] = useState<
    "all" | "full_order" | "partial_item"
  >("all");
  const [voidSearchQuery, setVoidSearchQuery] = useState<string>("");

  const activeCashierValue = cashierFilter ?? localCashierFilter;
  const activeCashierId =
    activeCashierValue === "all" ||
    cashiers.some((c) => c.id === activeCashierValue)
      ? activeCashierValue
      : "all";

  const handleCashierChange = (nextValue: string) => {
    if (onCashierFilterChange) {
      onCashierFilterChange(nextValue);
    } else {
      setLocalCashierFilter(nextValue);
    }
  };

  const accountVoidRecords = useMemo(
    () =>
      filterVoidRecordsByAccount(
        [...voidRecords],
        activeCashierId,
        orderCashierByOrderId ?? new Map<string, string | null>()
      ),
    [voidRecords, activeCashierId, orderCashierByOrderId]
  );

  const filteredVoidRecords = useMemo(() => {
    const q = voidSearchQuery.trim().toLowerCase();
    return accountVoidRecords.filter((rec) => {
      if (voidScopeFilter !== "all" && rec.voidScope !== voidScopeFilter) {
        return false;
      }
      if (
        q &&
        !rec.orderNo.toLowerCase().includes(q) &&
        !rec.tableName.toLowerCase().includes(q) &&
        !rec.productName.toLowerCase().includes(q) &&
        !rec.reason.toLowerCase().includes(q) &&
        !rec.actorName.toLowerCase().includes(q)
      ) {
        return false;
      }
      return true;
    });
  }, [accountVoidRecords, voidScopeFilter, voidSearchQuery]);

  const voidMetrics = useMemo(() => {
    let fullOrderCount = 0;
    let partialItemCount = 0;
    let totalVoidAmount = 0;
    for (const rec of filteredVoidRecords) {
      if (rec.voidScope === "full_order") {
        fullOrderCount += 1;
      } else {
        partialItemCount += 1;
      }
      totalVoidAmount += rec.voidAmount;
    }
    return { fullOrderCount, partialItemCount, totalVoidAmount };
  }, [filteredVoidRecords]);

  const voidDailySummary = useMemo(
    () =>
      summarizeAmountByWibDay(
        filteredVoidRecords,
        (rec) => rec.createdAt,
        (rec) => rec.voidAmount
      ),
    [filteredVoidRecords]
  );

  function handleExportVoidCsv() {
    const headers = [
      "Waktu (WIB)",
      "Outlet",
      "No Order",
      "Meja",
      "Jenis",
      "Status Saat Void",
      "Menu / Item",
      "Qty Awal",
      "Qty Akhir",
      "Qty Dibatalkan",
      "Nominal Batal (Rp)",
      "Kategori Alasan",
      "Alasan",
      "Pelaku",
    ];
    const rows = filteredVoidRecords.map((rec: OrderVoidRecordView) => [
      formatDateTimeWIB(rec.createdAt),
      rec.outletName,
      `#${rec.orderNo}`,
      rec.tableName,
      rec.voidScope === "full_order" ? "Batal Pesanan" : "Batal Item",
      rec.orderStatusAtVoid.toUpperCase(),
      rec.productName,
      rec.qtyBefore,
      rec.qtyAfter,
      rec.qtyCancelled,
      rec.voidAmount,
      rec.reasonCategory === "outlet_fault" ? "Kesalahan Outlet" : "Lainnya",
      rec.reason,
      rec.actorName,
    ]);
    const csvContent =
      "\uFEFF" +
      [headers, ...rows]
        .map((cols) => cols.map(escapeCsvCell).join(","))
        .join("\r\n");
    const blob = new Blob([csvContent], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `pembatalan-void-${exportFilenameSuffix}.csv`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
  }

  return (
    <div className="space-y-4">
      {!voidTableReady && (
        <div className="rounded-xl border border-amber-300 bg-amber-50 px-4 py-3 text-xs text-amber-950 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-200">
          <p className="font-bold">
            Tabel <code>order_void_records</code> belum dibuat di database.
          </p>
          <p className="mt-1">
            Saat ini tampilan menampilkan fallback pembatalan pesanan penuh
            dari data transaksi. Jalankan migrasi{" "}
            <code>
              supabase/migrations/20261107000014_order_void_records.sql
            </code>{" "}
            di Supabase SQL Editor agar catatan void per item (
            <code>partial_item</code>) ikut tersimpan permanen.
          </p>
        </div>
      )}

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <Card>
          <CardHeader className="pb-2">
            <CardDescription>Pembatalan Pesanan Penuh</CardDescription>
            <CardTitle className="text-xl font-extrabold text-red-600 dark:text-red-400">
              {voidMetrics.fullOrderCount} Pesanan
            </CardTitle>
          </CardHeader>
        </Card>
        <Card>
          <CardHeader className="pb-2">
            <CardDescription>Void / Kurangi Item</CardDescription>
            <CardTitle className="text-xl font-extrabold text-amber-600 dark:text-amber-400">
              {voidMetrics.partialItemCount} Kejadian
            </CardTitle>
          </CardHeader>
        </Card>
        <Card>
          <CardHeader className="pb-2">
            <CardDescription>Total Nominal Batal &amp; Void</CardDescription>
            <CardTitle className="text-xl font-extrabold text-zinc-900 dark:text-slate-100">
              {formatRupiah(voidMetrics.totalVoidAmount)}
            </CardTitle>
          </CardHeader>
        </Card>
      </div>

      <div className="flex flex-wrap items-center gap-3 rounded-xl border border-zinc-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-3.5">
        <select
          aria-label="Filter Jenis Pembatalan"
          value={voidScopeFilter}
          onChange={(e) =>
            setVoidScopeFilter(
              e.target.value as "all" | "full_order" | "partial_item"
            )
          }
          className="h-11 rounded-lg border border-zinc-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 text-sm text-zinc-900 dark:text-slate-100"
        >
          <option value="all">
            Semua Jenis ({accountVoidRecords.length})
          </option>
          <option value="full_order">Batal Pesanan (Full Order)</option>
          <option value="partial_item">Batal / Kurangi Item (Void Item)</option>
        </select>

        <AccountFilterSelect
          ariaLabel="Filter Akun Pembatalan"
          value={activeCashierId}
          onChange={handleCashierChange}
          accounts={cashiers}
          currentUserId={currentUserId}
          allLabel={
            selectedOutletId === "ALL"
              ? "Semua Akun (Semua Outlet)"
              : "Semua Akun di Outlet Ini"
          }
        />

        <Input
          type="search"
          placeholder="Cari no. order, meja, menu, alasan, atau staf..."
          value={voidSearchQuery}
          onChange={(e) => setVoidSearchQuery(e.target.value)}
          className="flex-1 min-w-52"
        />

        <Button
          type="button"
          variant="outline"
          disabled={filteredVoidRecords.length === 0}
          onClick={handleExportVoidCsv}
          className="min-h-[44px]"
        >
          Export CSV Pembatalan
        </Button>
      </div>

      <Card>
        <CardContent className="p-0">
          {filteredVoidRecords.length === 0 ? (
            <div className="py-14 text-center text-sm text-zinc-500 dark:text-slate-400">
              Belum ada data pembatalan pesanan maupun void item pada periode
              ini.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="border-b border-zinc-200 dark:border-slate-800 bg-zinc-50 dark:bg-slate-800/80 text-xs uppercase text-zinc-500 dark:text-slate-400">
                  <tr>
                    <th className="px-4 py-3">Waktu (WIB)</th>
                    <th className="px-4 py-3">Order &amp; Meja</th>
                    <th className="px-4 py-3">Jenis</th>
                    <th className="px-4 py-3">Item &amp; Perubahan Qty</th>
                    <th className="px-4 py-3 text-right">Nominal</th>
                    <th className="px-4 py-3">Alasan &amp; Pelaku</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-zinc-200 dark:divide-slate-800">
                  {filteredVoidRecords.map((rec) => (
                    <tr
                      key={rec.id}
                      className="hover:bg-zinc-50 dark:hover:bg-slate-800/50"
                    >
                      <td className="px-4 py-3 whitespace-nowrap text-xs text-zinc-600 dark:text-slate-300">
                        {formatDateTimeWIB(rec.createdAt)}
                        {selectedOutletId === "ALL" && (
                          <div className="mt-0.5 font-semibold text-[#1E88E5] dark:text-sky-400">
                            {rec.outletName}
                          </div>
                        )}
                      </td>
                      <td className="px-4 py-3">
                        <div className="font-mono font-bold text-zinc-900 dark:text-slate-100">
                          #{rec.orderNo}
                        </div>
                        <div className="text-xs text-zinc-500 dark:text-slate-400">
                          {rec.tableName}
                        </div>
                        {onInspectOrder ? (
                          <button
                            type="button"
                            onClick={() => onInspectOrder(rec.orderId)}
                            className="mt-1 text-xs font-semibold text-[#1E88E5] hover:underline dark:text-sky-400 cursor-pointer"
                          >
                            Lihat Order &rarr;
                          </button>
                        ) : (
                          <Link
                            href={`/kasir?tab=history&orderId=${encodeURIComponent(rec.orderId)}`}
                            className="mt-1 inline-block text-xs font-semibold text-[#1E88E5] hover:underline dark:text-sky-400"
                          >
                            Lihat Order &rarr;
                          </Link>
                        )}
                      </td>
                      <td className="px-4 py-3">
                        <Badge
                          variant={
                            rec.voidScope === "full_order"
                              ? "destructive"
                              : "warning"
                          }
                        >
                          {rec.voidScope === "full_order"
                            ? "BATAL PESANAN"
                            : "VOID ITEM"}
                        </Badge>
                        <div className="mt-1 text-[11px] uppercase text-zinc-500 dark:text-slate-400">
                          Status awal: {rec.orderStatusAtVoid}
                        </div>
                      </td>
                      <td className="px-4 py-3 max-w-xs">
                        <div className="font-semibold text-zinc-900 dark:text-slate-100">
                          {rec.productName}
                        </div>
                        <div className="text-xs text-zinc-600 dark:text-slate-400">
                          {rec.voidScope === "partial_item"
                            ? `Qty: ${rec.qtyBefore} → ${rec.qtyAfter} (Dibatalkan: ${rec.qtyCancelled})`
                            : `Total item dibatalkan: ${rec.qtyCancelled}`}
                        </div>
                      </td>
                      <td className="px-4 py-3 text-right whitespace-nowrap font-extrabold text-red-600 dark:text-red-400">
                        {formatRupiah(rec.voidAmount)}
                      </td>
                      <td className="px-4 py-3 max-w-xs">
                        <div className="text-xs font-medium text-zinc-800 dark:text-slate-200">
                          &ldquo;{rec.reason}&rdquo;
                        </div>
                        <div className="mt-0.5 text-[11px] text-zinc-500 dark:text-slate-400">
                          {rec.reasonCategory === "outlet_fault"
                            ? "Kesalahan Outlet"
                            : "Lainnya"}{" "}
                          • Oleh: {rec.actorName}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
                <tfoot className="border-t-2 border-red-200 dark:border-red-900/60 bg-red-50/60 dark:bg-red-950/30 font-extrabold text-zinc-900 dark:text-slate-100">
                  <tr>
                    <td
                      colSpan={4}
                      className="px-4 py-3 text-xs uppercase tracking-wider"
                    >
                      Grand Total Pembatalan &amp; Void (
                      {filteredVoidRecords.length} kejadian)
                    </td>
                    <td className="px-4 py-3 text-right whitespace-nowrap text-red-700 dark:text-red-400 tabular-nums">
                      {formatRupiah(voidMetrics.totalVoidAmount)}
                    </td>
                    <td className="px-4 py-3" />
                  </tr>
                </tfoot>
              </table>
            </div>
          )}
        </CardContent>
      </Card>

      <DailySubtotalCard
        title="Subtotal Pembatalan & Void Per Hari & Grand Total"
        subtitle={`Akumulasi harian WIB untuk ${periodLabel}`}
        columns={[
          { key: "count", label: "Kejadian", align: "right" },
          { key: "subtotal", label: "Sub Total Batal/Void", align: "right" },
        ]}
        rows={voidDailySummary.days.map((d) => ({
          dateYmd: d.dateYmd,
          cells: {
            count: { text: `${d.count}x`, tone: "muted" },
            subtotal: {
              text: formatRupiah(d.subtotalAmount),
              tone: "negative",
            },
          },
        }))}
        grandTotalLabel={`GRAND TOTAL (${voidDailySummary.days.length} HARI)`}
        grandTotalCells={{
          count: {
            text: `${voidDailySummary.grandTotalCount}x`,
            tone: "muted",
          },
          subtotal: {
            text: formatRupiah(voidDailySummary.grandTotalAmount),
            tone: "negative",
          },
        }}
      />
    </div>
  );
}
