"use client";

import { AlertTriangle } from "lucide-react";

export function CentralSchemaAlert({ message }: { message?: string }) {
  return (
    <div className="rounded-2xl border border-amber-300 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/40 p-5 text-amber-950 dark:text-amber-100 shadow-xs">
      <div className="flex items-start gap-3">
        <AlertTriangle className="h-5 w-5 shrink-0 text-amber-600 dark:text-amber-400 mt-0.5" />
        <div className="space-y-1.5 text-sm">
          <h3 className="font-bold">
            Migrasi Database Gudang Umum Diperlukan
          </h3>
          <p className="text-xs sm:text-sm leading-relaxed text-amber-900 dark:text-amber-200">
            {message ||
              "Skema Gudang Umum & Distribusi Multi-Outlet belum tersedia di database Supabase Anda."}
          </p>
          <p className="text-xs font-mono bg-white/80 dark:bg-slate-900/80 border border-amber-200 dark:border-amber-800 rounded-lg px-3 py-2 text-amber-950 dark:text-amber-100">
            Jalankan file: supabase/migrations/20261218000026_central_warehouse_and_distribution.sql
          </p>
        </div>
      </div>
    </div>
  );
}
