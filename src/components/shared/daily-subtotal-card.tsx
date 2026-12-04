"use client";

import { CalendarDays } from "lucide-react";
import { formatWibDateShortHeading } from "@/lib/datetime";

export interface DailySubtotalColumn {
  key: string;
  label: string;
  align?: "left" | "right";
}

export interface DailySubtotalCell {
  text: string;
  tone?: "default" | "positive" | "negative" | "muted" | "accent";
}

export interface DailySubtotalRowView {
  dateYmd: string;
  cells: Record<string, DailySubtotalCell>;
}

const TONE_CLASS: Record<NonNullable<DailySubtotalCell["tone"]>, string> = {
  default: "text-slate-800 dark:text-slate-200",
  positive: "text-emerald-700 dark:text-emerald-400 font-bold",
  negative: "text-rose-600 dark:text-rose-400 font-bold",
  muted: "text-slate-500 dark:text-slate-400",
  accent: "text-[#1E88E5] dark:text-sky-300 font-bold",
};

/**
 * Komponen tabel ringkas Rekap Subtotal Per Hari (WIB) & Grand Total
 * yang dipakai bersama oleh seluruh halaman laporan.
 */
export function DailySubtotalCard({
  title,
  subtitle,
  columns,
  rows,
  grandTotalCells,
  grandTotalLabel = "GRAND TOTAL",
  emptyText = "Belum ada transaksi/aktivitas pada rentang tanggal yang dipilih.",
}: {
  title: string;
  subtitle?: string;
  columns: ReadonlyArray<DailySubtotalColumn>;
  rows: ReadonlyArray<DailySubtotalRowView>;
  grandTotalCells: Record<string, DailySubtotalCell>;
  grandTotalLabel?: string;
  emptyText?: string;
}) {
  return (
    <div className="overflow-hidden rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-2xs">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 dark:border-slate-800 bg-slate-50/80 dark:bg-slate-950/50 px-4 py-3">
        <div>
          <h3 className="flex items-center gap-2 text-sm sm:text-base font-bold text-slate-900 dark:text-slate-100">
            <CalendarDays className="h-4 w-4 text-[#1E88E5]" />
            <span>{title}</span>
          </h3>
          {subtitle && (
            <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
              {subtitle}
            </p>
          )}
        </div>
        <span className="rounded-full border border-sky-200 dark:border-sky-800 bg-sky-50 dark:bg-sky-950/60 px-2.5 py-0.5 text-[11px] font-semibold text-[#1E88E5] dark:text-sky-300 tabular-nums">
          {rows.length} hari tercatat
        </span>
      </div>

      {rows.length === 0 ? (
        <div className="px-4 py-8 text-center text-xs text-slate-500 dark:text-slate-400">
          {emptyText}
        </div>
      ) : (
        <div className="max-h-80 overflow-auto">
          <table className="w-full border-collapse text-left text-xs sm:text-sm">
            <thead className="sticky top-0 z-10 border-b border-slate-200 dark:border-slate-800 bg-slate-100/95 dark:bg-slate-800/95 text-[11px] font-bold uppercase tracking-wider text-slate-600 dark:text-slate-300">
              <tr>
                <th className="px-4 py-2.5 whitespace-nowrap">Tanggal (WIB)</th>
                {columns.map((col) => (
                  <th
                    key={col.key}
                    className={`px-4 py-2.5 whitespace-nowrap ${
                      col.align === "right" ? "text-right" : "text-left"
                    }`}
                  >
                    {col.label}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {rows.map((row) => (
                <tr
                  key={row.dateYmd}
                  className="hover:bg-slate-50/80 dark:hover:bg-slate-800/40"
                >
                  <td className="px-4 py-2.5 font-semibold text-slate-900 dark:text-slate-100 whitespace-nowrap">
                    {formatWibDateShortHeading(row.dateYmd)}
                  </td>
                  {columns.map((col) => {
                    const cell = row.cells[col.key] ?? { text: "-" };
                    return (
                      <td
                        key={col.key}
                        className={`px-4 py-2.5 tabular-nums whitespace-nowrap ${
                          col.align === "right" ? "text-right" : "text-left"
                        } ${TONE_CLASS[cell.tone ?? "default"]}`}
                      >
                        {cell.text}
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
            <tfoot className="sticky bottom-0 z-10 border-t-2 border-[#1E88E5]/40 bg-sky-50/95 dark:bg-sky-950/90 text-xs sm:text-sm font-extrabold text-slate-900 dark:text-slate-100">
              <tr>
                <td className="px-4 py-3 whitespace-nowrap text-[#1B5E86] dark:text-sky-300">
                  {grandTotalLabel}
                </td>
                {columns.map((col) => {
                  const cell = grandTotalCells[col.key] ?? { text: "-" };
                  return (
                    <td
                      key={col.key}
                      className={`px-4 py-3 tabular-nums whitespace-nowrap ${
                        col.align === "right" ? "text-right" : "text-left"
                      } ${TONE_CLASS[cell.tone ?? "default"]}`}
                    >
                      {cell.text}
                    </td>
                  );
                })}
              </tr>
            </tfoot>
          </table>
        </div>
      )}
    </div>
  );
}
