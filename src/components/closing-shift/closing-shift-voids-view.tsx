"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { Ban } from "lucide-react";
import { ClosingShiftSubmenuNav } from "@/components/closing-shift/closing-shift-submenu-nav";
import { DateRangeFilter } from "@/components/dashboard/date-range-filter";
import { VoidRecordsPanel } from "@/components/shared/void-records-panel";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import type { ClosingShiftVoidRecordsData } from "@/server/manual-order-and-transactions";

type PeriodKey = "month" | "today" | "7d" | "30d" | "all";

/**
 * Halaman submenu Closing Shift -> Pembatalan & Void Item (/closing-shift/pembatalan).
 */
export function ClosingShiftVoidsView({
  initialData,
  activePeriod,
}: {
  initialData: ClosingShiftVoidRecordsData;
  activePeriod: PeriodKey;
}) {
  const router = useRouter();

  const orderCashierByOrderId = React.useMemo(
    () => new Map<string, string | null>(initialData.orderCashierEntries),
    [initialData.orderCashierEntries]
  );

  function pushPeriodFilter(period: PeriodKey) {
    const qs = new URLSearchParams();
    qs.set("period", period);
    router.push(`/closing-shift/pembatalan?${qs.toString()}`);
  }

  function pushCustomRange(range: { startDate: string; endDate: string }) {
    const qs = new URLSearchParams();
    qs.set("startDate", range.startDate);
    qs.set("endDate", range.endDate);
    router.push(`/closing-shift/pembatalan?${qs.toString()}`);
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-col gap-3 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 shadow-2xs">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="flex items-center gap-2 text-lg font-extrabold text-slate-900 dark:text-slate-100">
                <Ban className="h-5 w-5 text-red-600 dark:text-red-400" />
                <span>Closing Shift &bull; Pembatalan &amp; Void Item</span>
              </h1>
              <Badge variant="outline">{initialData.outletName}</Badge>
            </div>
            <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
              Rekap pembatalan pesanan penuh dan pengurangan item (void) periode{" "}
              <strong className="text-slate-700 dark:text-slate-200">
                {initialData.periodLabel}
              </strong>
              .
            </p>
          </div>
        </div>

        <ClosingShiftSubmenuNav activeView="pembatalan" />
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-3.5 shadow-2xs">
        <div className="flex flex-wrap items-center gap-1.5">
          {(
            [
              { key: "month" as const, label: "Bulan Ini (Tgl 1–Hari Ini)" },
              { key: "today" as const, label: "Hari Ini (WIB)" },
              { key: "7d" as const, label: "7 Hari Terakhir" },
              { key: "30d" as const, label: "30 Hari Terakhir" },
              { key: "all" as const, label: "Semua Periode" },
            ] as const
          ).map((item) => {
            const selected =
              !initialData.isCustomRange && activePeriod === item.key;
            return (
              <Button
                key={item.key}
                type="button"
                size="sm"
                variant={selected ? "default" : "outline"}
                onClick={() => pushPeriodFilter(item.key)}
                className="min-h-10 text-xs"
              >
                {item.label}
              </Button>
            );
          })}
        </div>

        <DateRangeFilter
          startDate={initialData.activeStartDate ?? ""}
          endDate={initialData.activeEndDate ?? ""}
          hasActiveCustomRange={initialData.isCustomRange}
          onApply={pushCustomRange}
          onReset={() => pushPeriodFilter("month")}
        />
      </div>

      <VoidRecordsPanel
        voidRecords={initialData.voidRecords}
        voidTableReady={initialData.voidTableReady}
        orderCashierByOrderId={orderCashierByOrderId}
        cashiers={initialData.cashiers}
        currentUserId={initialData.staff.userId}
        selectedOutletId={initialData.staff.outletId}
        periodLabel={initialData.periodLabel}
        exportFilenameSuffix={
          initialData.isCustomRange &&
          initialData.activeStartDate &&
          initialData.activeEndDate
            ? `${initialData.activeStartDate}_${initialData.activeEndDate}`
            : activePeriod
        }
      />
    </div>
  );
}
