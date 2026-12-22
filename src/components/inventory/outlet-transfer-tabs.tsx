"use client";

import * as React from "react";
import { TransferStockManager } from "@/components/dashboard/transfer-stock-manager";
import { WarehouseDistributionManager } from "@/components/inventory/warehouse-distribution-manager";
import type { StockTransferPageData } from "@/server/inventory";
import type { WarehouseDistributionPageData } from "@/server/warehouse-distribution";

export function OutletTransferTabs({
  distributionData,
  internalTransferData,
}: {
  distributionData: WarehouseDistributionPageData;
  internalTransferData: StockTransferPageData;
}) {
  const [tab, setTab] = React.useState<"inter_warehouse" | "internal">(
    "inter_warehouse"
  );

  const pendingIncomingCount = distributionData.incomingPendingTransfers.length;
  const pendingInternalCount = internalTransferData.transfers.filter(
    (t) => t.status === "pending" || t.status === "in_transit"
  ).length;

  return (
    <div className="space-y-5">
      <div className="inline-flex flex-wrap rounded-xl bg-slate-100 dark:bg-slate-800 p-1 gap-1">
        <button
          type="button"
          onClick={() => setTab("inter_warehouse")}
          className={`min-h-[44px] px-4 rounded-lg text-sm font-bold transition flex items-center gap-2 ${
            tab === "inter_warehouse"
              ? "bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs"
              : "text-slate-500 hover:text-slate-800"
          }`}
        >
          <span>Mutasi Gudang Umum / Antar Outlet & Request</span>
          {pendingIncomingCount > 0 && (
            <span className="rounded-full bg-rose-600 px-2 py-0.5 text-[11px] font-extrabold text-white">
              {pendingIncomingCount} Masuk
            </span>
          )}
        </button>
        <button
          type="button"
          onClick={() => setTab("internal")}
          className={`min-h-[44px] px-4 rounded-lg text-sm font-bold transition flex items-center gap-2 ${
            tab === "internal"
              ? "bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs"
              : "text-slate-500 hover:text-slate-800"
          }`}
        >
          <span>Transfer Internal Lokasi Outlet (Gudang / Dapur / Bar)</span>
          {pendingInternalCount > 0 && (
            <span className="rounded-full bg-amber-500 px-2 py-0.5 text-[11px] font-extrabold text-white">
              {pendingInternalCount}
            </span>
          )}
        </button>
      </div>

      {tab === "inter_warehouse" ? (
        <WarehouseDistributionManager
          initialData={distributionData}
          mode="transfers"
        />
      ) : (
        <TransferStockManager initialData={internalTransferData} />
      )}
    </div>
  );
}
