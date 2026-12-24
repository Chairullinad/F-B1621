"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import {
  ChefHat,
  MonitorSmartphone,
  Utensils,
} from "lucide-react";
import { CashierWorkspace } from "@/components/cashier/cashier-workspace";
import { KitchenBoard } from "@/components/kitchen/kitchen-board";
import { WaiterBoard } from "@/components/waiter/waiter-board";
import type { CashierWorkspaceData } from "@/server/cashier";
import type {
  KitchenWorkspaceData,
  WaiterWorkspaceData,
} from "@/server/kitchen-waiter";

export function OperationalTabsShell({
  cashierData,
  kitchenData,
  waiterData,
  initialTab = "kasir",
  initialCashierTab = "pending",
  initialOrderId = null,
}: {
  cashierData: CashierWorkspaceData;
  kitchenData: KitchenWorkspaceData | null;
  waiterData: WaiterWorkspaceData | null;
  initialTab?: "kasir" | "kitchen" | "antar";
  initialCashierTab?: "pending" | "history";
  initialOrderId?: string | null;
}) {
  const router = useRouter();
  const [, startTabRefresh] = React.useTransition();
  const safeInitialTab =
    (initialTab === "kitchen" && !kitchenData) ||
    (initialTab === "antar" && !waiterData)
      ? "kasir"
      : initialTab;

  const [activeTab, setActiveTab] = React.useState<
    "kasir" | "kitchen" | "antar"
  >(safeInitialTab);
  const [livePendingCount, setLivePendingCount] = React.useState(
    cashierData.pendingOrders.length
  );

  React.useEffect(() => {
    setLivePendingCount(cashierData.pendingOrders.length);
  }, [cashierData.pendingOrders.length]);

  React.useEffect(() => {
    setActiveTab(safeInitialTab);
  }, [safeInitialTab]);

  function handleSelectTab(nextTab: "kasir" | "kitchen" | "antar") {
    if (nextTab === "kitchen" && !kitchenData) return;
    if (nextTab === "antar" && !waiterData) return;
    setActiveTab(nextTab);
    try {
      const nextUrl = nextTab === "kasir" ? "/kasir" : `/kasir?tab=${nextTab}`;
      if (window.location.pathname === "/kasir") {
        window.history.replaceState(null, "", nextUrl);
      }
    } catch {
      // Abaikan jika browser membatasi history API
    }
    if (nextTab === "kitchen" || nextTab === "antar") {
      startTabRefresh(() => {
        router.refresh();
      });
    }
  }

  const hasSecondaryTabs = Boolean(kitchenData || waiterData);
  const pendingCount = livePendingCount;
  const kitchenCount = kitchenData?.paidTickets.length ?? 0;
  const waiterCount = waiterData?.readyTickets.length ?? 0;

  return (
    <div className="space-y-4">
      {hasSecondaryTabs && (
        <div className="flex flex-wrap items-center justify-between gap-2 sm:gap-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-2 shadow-2xs print:hidden">
          <div className="flex w-full sm:w-auto items-center gap-1.5 overflow-x-auto pb-0.5 sm:pb-0">
            <button
              type="button"
              onClick={() => handleSelectTab("kasir")}
              className={`inline-flex min-h-11 shrink-0 items-center gap-2 rounded-lg px-3.5 sm:px-4 py-2 text-xs font-bold transition-all cursor-pointer ${
                activeTab === "kasir"
                  ? "bg-[#1B5E86] text-white shadow-xs"
                  : "text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
              }`}
            >
              <MonitorSmartphone className="h-4 w-4" />
              <span>Layar Kasir</span>
              <span
                className={`inline-flex h-5 min-w-5 items-center justify-center rounded-full px-1.5 text-[11px] font-extrabold ${
                  activeTab === "kasir"
                    ? "bg-white/20 text-white"
                    : pendingCount > 0
                      ? "bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300"
                      : "bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300"
                }`}
              >
                {pendingCount}
              </span>
            </button>

            {kitchenData && (
              <button
                type="button"
                onClick={() => handleSelectTab("kitchen")}
                className={`inline-flex min-h-11 shrink-0 items-center gap-2 rounded-lg px-3.5 sm:px-4 py-2 text-xs font-bold transition-all cursor-pointer ${
                  activeTab === "kitchen"
                    ? "bg-[#1B5E86] text-white shadow-xs"
                    : "text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
                }`}
              >
                <ChefHat className="h-4 w-4" />
                <span>Layar Kitchen (KDS)</span>
                <span
                  className={`inline-flex h-5 min-w-5 items-center justify-center rounded-full px-1.5 text-[11px] font-extrabold ${
                    activeTab === "kitchen"
                      ? "bg-white/20 text-white"
                      : kitchenCount > 0
                        ? "bg-sky-100 text-sky-800 dark:bg-sky-950/60 dark:text-sky-300"
                        : "bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300"
                  }`}
                >
                  {kitchenCount}
                </span>
              </button>
            )}

            {waiterData && (
              <button
                type="button"
                onClick={() => handleSelectTab("antar")}
                className={`inline-flex min-h-11 shrink-0 items-center gap-2 rounded-lg px-3.5 sm:px-4 py-2 text-xs font-bold transition-all cursor-pointer ${
                  activeTab === "antar"
                    ? "bg-[#1B5E86] text-white shadow-xs"
                    : "text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
                }`}
              >
                <Utensils className="h-4 w-4" />
                <span>Layar Antar</span>
                <span
                  className={`inline-flex h-5 min-w-5 items-center justify-center rounded-full px-1.5 text-[11px] font-extrabold ${
                    activeTab === "antar"
                      ? "bg-white/20 text-white"
                      : waiterCount > 0
                        ? "bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300"
                        : "bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300"
                  }`}
                >
                  {waiterCount}
                </span>
              </button>
            )}
          </div>

          <p className="hidden pr-2 text-xs text-slate-500 xl:block">
            Sinkronisasi Real-Time Aktif: Kasir &rarr; Kitchen &rarr; Antar Meja
          </p>
        </div>
      )}

      {/* Konten Tab Aktif (CashierWorkspace tetap ter-mount agar WebSocket & alarm order meja tidak putus saat ganti tab) */}
      <CashierWorkspace
        initialData={cashierData}
        initialOrderId={initialOrderId}
        initialCashierTab={initialCashierTab}
        isActiveTab={activeTab === "kasir"}
        onSwitchToKasirTab={() => handleSelectTab("kasir")}
        onPendingCountChange={setLivePendingCount}
      />
      {activeTab === "kitchen" && kitchenData && (
        <KitchenBoard
          initialData={kitchenData}
          receiptReturnTo="/kasir?tab=kitchen"
        />
      )}
      {activeTab === "antar" && waiterData && (
        <WaiterBoard initialData={waiterData} />
      )}
    </div>
  );
}

