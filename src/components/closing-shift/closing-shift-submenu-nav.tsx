"use client";

import Link from "next/link";
import {
  ArrowDownCircle,
  ArrowUpCircle,
  Ban,
  ClipboardList,
  History,
  LayoutGrid,
  ShoppingBag,
  Wallet,
} from "lucide-react";

export type ClosingShiftView =
  | "all"
  | "kas"
  | "riwayat"
  | "pemasukan"
  | "pengeluaran"
  | "pembukuan"
  | "pembukuan-masuk"
  | "pembukuan-keluar"
  | "so-shift"
  | "penjualan"
  | "pembatalan";

export const CLOSING_SHIFT_SUBMENU_TABS: ReadonlyArray<{
  key: ClosingShiftView;
  href: string;
  label: string;
}> = [
  {
    key: "kas",
    href: "/closing-shift/kas",
    label: "Kas Awal, Kas Akhir & Penutup",
  },
  {
    key: "riwayat",
    href: "/closing-shift/riwayat",
    label: "Riwayat Closing Shift",
  },
  {
    key: "pembukuan-masuk",
    href: "/closing-shift/pembukuan-masuk",
    label: "Pembukuan Uang Masuk",
  },
  {
    key: "pembukuan-keluar",
    href: "/closing-shift/pembukuan-keluar",
    label: "Pembukuan Uang Keluar",
  },
  {
    key: "penjualan",
    href: "/closing-shift/penjualan",
    label: "Penjualan Menu",
  },
  {
    key: "pembatalan",
    href: "/closing-shift/pembatalan",
    label: "Pembatalan & Void Item",
  },
];

function renderSubmenuIcon(key: ClosingShiftView) {
  switch (key) {
    case "all":
      return <LayoutGrid className="h-4 w-4" />;
    case "kas":
      return <Wallet className="h-4 w-4" />;
    case "riwayat":
      return <History className="h-4 w-4" />;
    case "pemasukan":
    case "pembukuan-masuk":
      return <ArrowDownCircle className="h-4 w-4" />;
    case "pengeluaran":
    case "pembukuan-keluar":
      return <ArrowUpCircle className="h-4 w-4" />;
    case "so-shift":
      return <ClipboardList className="h-4 w-4" />;
    case "pembukuan":
      return <ArrowDownCircle className="h-4 w-4" />;
    case "penjualan":
      return <ShoppingBag className="h-4 w-4" />;
    case "pembatalan":
      return <Ban className="h-4 w-4" />;
  }
}

/**
 * Bar navigasi submenu Closing Shift (dipakai di ClosingShiftWorkspace & /closing-shift/pembatalan).
 */
export function ClosingShiftSubmenuNav({
  activeView,
}: {
  activeView: ClosingShiftView;
}) {
  return (
    <nav
      aria-label="Navigasi Submenu Closing Shift"
      className="flex flex-wrap items-center gap-2 border-t border-slate-100 dark:border-slate-800 pt-3"
    >
      {CLOSING_SHIFT_SUBMENU_TABS.map((tab) => {
        const isActive = activeView === tab.key;
        return (
          <Link
            key={tab.key}
            href={tab.href}
            className={`inline-flex min-h-11 items-center gap-2 rounded-xl px-4 py-2 text-xs sm:text-sm font-semibold transition-colors ${
              isActive
                ? tab.key === "pembatalan"
                  ? "bg-red-600 text-white shadow-xs dark:bg-red-700"
                  : "bg-[#1B5E86] text-white shadow-xs"
                : "bg-slate-100 text-slate-700 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:hover:bg-slate-700"
            }`}
          >
            {renderSubmenuIcon(tab.key)}
            <span>{tab.label}</span>
          </Link>
        );
      })}
    </nav>
  );
}
