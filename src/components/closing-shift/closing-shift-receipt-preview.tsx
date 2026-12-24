"use client";

import * as React from "react";
import { formatDateTimeWIB, formatTimeWIB } from "@/lib/datetime";
import { formatRupiah } from "@/lib/money";
import {
  summarizeShiftExpensesByCategory,
  type ShiftCashAdjustmentItem,
  type ShiftExpenseCategorySummary,
  type TransferBookkeepingEntryView,
} from "@/lib/shift-closing";
import type { ShiftTransactionMetrics } from "@/server/cashier-shift";

interface ClosingShiftReceiptBookkeepingItem {
  id: string;
  journalNo?: string;
  category: string;
  description: string;
  amount: number;
}

interface ClosingShiftReceiptPreviewProps {
  outletName: string;
  outletAddress: string | null;
  reportNo: string;
  shiftInCashierName: string;
  shiftOutCashierName: string;
  openingCash: number;
  actualClosingCash: number;
  expectedClosingCash: number;
  cashDifference: number;
  totalIncomes: number;
  totalExpenses: number;
  closingNotes: string;
  incomes: ReadonlyArray<ShiftCashAdjustmentItem>;
  expenses: ReadonlyArray<ShiftCashAdjustmentItem>;
  bookkeepingCashInEntries?: ReadonlyArray<ClosingShiftReceiptBookkeepingItem>;
  bookkeepingCashOutEntries?: ReadonlyArray<ClosingShiftReceiptBookkeepingItem>;
  transferIncomeEntries?: ReadonlyArray<ClosingShiftReceiptBookkeepingItem>;
  transferEntries: ReadonlyArray<TransferBookkeepingEntryView>;
  metrics: ShiftTransactionMetrics;
}

export function ClosingShiftReceiptPreview({
  outletName,
  outletAddress,
  reportNo,
  shiftInCashierName,
  shiftOutCashierName,
  openingCash,
  actualClosingCash,
  expectedClosingCash,
  cashDifference,
  totalIncomes,
  totalExpenses,
  closingNotes,
  incomes,
  expenses,
  bookkeepingCashInEntries = [],
  bookkeepingCashOutEntries = [],
  transferIncomeEntries = [],
  transferEntries,
  metrics,
}: ClosingShiftReceiptPreviewProps) {
  const expenseCategorySummary: ShiftExpenseCategorySummary[] = React.useMemo(
    () => summarizeShiftExpensesByCategory(expenses),
    [expenses]
  );

  const totalBookkeepingCashIn = React.useMemo(
    () => bookkeepingCashInEntries.reduce((sum, item) => sum + item.amount, 0),
    [bookkeepingCashInEntries]
  );
  const totalBookkeepingCashOut = React.useMemo(
    () => bookkeepingCashOutEntries.reduce((sum, item) => sum + item.amount, 0),
    [bookkeepingCashOutEntries]
  );
  const totalTransferIncomes = React.useMemo(
    () => transferIncomeEntries.reduce((sum, item) => sum + item.amount, 0),
    [transferIncomeEntries]
  );
  const totalTransferExpenses = React.useMemo(
    () => transferEntries.reduce((sum, item) => sum + item.amount, 0),
    [transferEntries]
  );

  return (
    <div
      id="shift-closing-printable"
      className="mx-auto w-full max-w-[380px] rounded-2xl border-2 border-slate-900 dark:border-slate-700 bg-white p-5 font-mono text-xs text-black shadow-md"
    >
      {/* HEADER STRUK TUTUPAN SHIFT */}
      <div className="border-b-2 border-dashed border-black pb-3 text-center">
        <p className="text-sm font-black uppercase tracking-wider">
          1621 GROUP — {outletName}
        </p>
        {outletAddress && (
          <p className="mt-0.5 text-[10px] leading-snug">{outletAddress}</p>
        )}
        <div className="mt-2 inline-block rounded border border-black px-2.5 py-0.5 text-[11px] font-black uppercase">
          STRUK LAPORAN CLOSING SHIFT
        </div>
        <p className="mt-1 text-[10px]">No: #{reportNo}</p>
      </div>

      {/* BAGIAN 1: PETUGAS SHIFT IN & SHIFT OUT */}
      <div className="space-y-1 border-b border-dashed border-black py-2.5 text-[11px]">
        <div className="flex justify-between">
          <span>Kasir Shift In:</span>
          <strong className="text-right">{shiftInCashierName || "-"}</strong>
        </div>
        <div className="flex justify-between">
          <span>Kasir Shift Out:</span>
          <strong className="text-right">{shiftOutCashierName || "-"}</strong>
        </div>
        <div className="flex justify-between">
          <span>Mulai Shift:</span>
          <span>{formatDateTimeWIB(metrics.shiftStartIso)}</span>
        </div>
        <div className="flex justify-between">
          <span>Tutup Shift:</span>
          <span>{formatDateTimeWIB(metrics.shiftEndIso)}</span>
        </div>
      </div>

      {/* BAGIAN A: REKONSILIASI KAS LACI & SELISIH */}
      <div className="space-y-1 border-b border-dashed border-black py-2.5 text-[11px]">
        <p className="font-black uppercase underline">
          A. PERHITUNGAN KAS &amp; PEMBAYARAN
        </p>
        <div className="flex justify-between">
          <span>Kas Awal (Modal Laci):</span>
          <span>{formatRupiah(openingCash)}</span>
        </div>
        <div className="flex justify-between">
          <span>(+) Bayar Tunai ({metrics.cashOrderCount}x):</span>
          <span>{formatRupiah(metrics.cashRevenue)}</span>
        </div>
        <div className="flex justify-between">
          <span>(+) Pemasukan Kas Shift ({incomes.length}x):</span>
          <span>{formatRupiah(totalIncomes)}</span>
        </div>
        {bookkeepingCashInEntries.length > 0 && (
          <div className="flex justify-between">
            <span>
              (+) Pembukuan Masuk Tunai ({bookkeepingCashInEntries.length}x):
            </span>
            <span>+{formatRupiah(totalBookkeepingCashIn)}</span>
          </div>
        )}
        <div className="flex justify-between">
          <span>(i) Bayar QRIS ({metrics.qrisOrderCount}x):</span>
          <span>{formatRupiah(metrics.qrisRevenue)}</span>
        </div>
        {transferIncomeEntries.length > 0 && (
          <div className="flex justify-between">
            <span>
              (i) Pembukuan Masuk / Event TF ({transferIncomeEntries.length}x
              Non-Laci):
            </span>
            <span>{formatRupiah(totalTransferIncomes)}</span>
          </div>
        )}
        {metrics.cashRefundTotal > 0 && (
          <div className="flex justify-between">
            <span>(-) Refund Tunai:</span>
            <span>-{formatRupiah(metrics.cashRefundTotal)}</span>
          </div>
        )}
        <div className="flex justify-between">
          <span>(-) Pengeluaran Shift ({expenses.length}x):</span>
          <span>-{formatRupiah(totalExpenses)}</span>
        </div>
        {bookkeepingCashOutEntries.length > 0 && (
          <div className="flex justify-between">
            <span>
              (-) Pembukuan Keluar Tunai ({bookkeepingCashOutEntries.length}x):
            </span>
            <span>-{formatRupiah(totalBookkeepingCashOut)}</span>
          </div>
        )}
        {transferEntries.length > 0 && (
          <div className="flex justify-between">
            <span>(i) Pengeluaran TF (Non-Laci):</span>
            <span>{formatRupiah(totalTransferExpenses)}</span>
          </div>
        )}

        <div className="mt-1.5 border-t border-dotted border-black pt-1.5">
          <div className="flex justify-between font-bold">
            <span>Total Kas Akhir (Sistem):</span>
            <span>{formatRupiah(expectedClosingCash)}</span>
          </div>
          <div className="flex justify-between font-bold">
            <span>Kas Akhir Fisik (Aktual):</span>
            <span>{formatRupiah(actualClosingCash)}</span>
          </div>
          <div className="flex justify-between font-black">
            <span>Selisih Kas Laci:</span>
            <span>
              {cashDifference === 0
                ? "PAS (Rp 0)"
                : cashDifference > 0
                  ? `LEBIH +${formatRupiah(cashDifference)}`
                  : `KURANG -${formatRupiah(Math.abs(cashDifference))}`}
            </span>
          </div>
        </div>
      </div>

      {/* BAGIAN B: PEMBAYARAN SELF-ORDER VS ORDER MANUAL KASIR */}
      <div className="space-y-1 border-b border-dashed border-black py-2.5 text-[11px]">
        <p className="font-black uppercase underline">
          B. SELF-ORDER MEJA VS KASIR MANUAL
        </p>
        <div className="flex justify-between font-bold">
          <span>1. Self-Order QR ({metrics.selfOrderCount} trx):</span>
          <span>{formatRupiah(metrics.selfOrderTotal)}</span>
        </div>
        <div className="flex justify-between pl-3 text-[10px]">
          <span>- via QRIS Meja:</span>
          <span>{formatRupiah(metrics.selfOrderQrisTotal)}</span>
        </div>
        <div className="flex justify-between pl-3 text-[10px]">
          <span>- via Tunai Kasir:</span>
          <span>{formatRupiah(metrics.selfOrderCashTotal)}</span>
        </div>

        <div className="flex justify-between pt-1 font-bold">
          <span>2. Order Manual ({metrics.manualOrderCount} trx):</span>
          <span>{formatRupiah(metrics.manualOrderTotal)}</span>
        </div>
        <div className="flex justify-between pl-3 text-[10px]">
          <span>- via QRIS Kasir:</span>
          <span>{formatRupiah(metrics.manualOrderQrisTotal)}</span>
        </div>
        <div className="flex justify-between pl-3 text-[10px]">
          <span>- via Tunai Kasir:</span>
          <span>{formatRupiah(metrics.manualOrderCashTotal)}</span>
        </div>

        <div className="mt-1 flex justify-between border-t border-dotted border-black pt-1 font-black">
          <span>TOTAL OMZET BERSIH ({metrics.paidOrders.length} trx):</span>
          <span>{formatRupiah(metrics.netSales)}</span>
        </div>
        {((metrics.entertainCount ?? 0) > 0 ||
          (metrics.entertainTotal ?? 0) > 0) && (
          <div className="flex justify-between text-[10px] font-bold text-zinc-800">
            <span>
              Entertain / Menu Gratis ({metrics.entertainCount ?? 0}x Non-Kas):
            </span>
            <span>{formatRupiah(metrics.entertainTotal ?? 0)}</span>
          </div>
        )}
      </div>

      {/* BAGIAN C: RINCIAN PEMASUKAN KAS SHIFT */}
      <div className="space-y-1 border-b border-dashed border-black py-2.5 text-[11px]">
        <p className="font-black uppercase underline">
          C. PEMASUKAN KAS DI SHIFT INI ({incomes.length})
        </p>
        {incomes.length === 0 ? (
          <p className="text-[10px] italic">
            Tidak ada pemasukan kas tambahan di shift ini.
          </p>
        ) : (
          <>
            {incomes.map((inc, idx) => (
              <div key={inc.id} className="flex justify-between">
                <span>
                  {idx + 1}. {inc.itemName} ({inc.qtyLabel})
                </span>
                <span>+{formatRupiah(inc.amount)}</span>
              </div>
            ))}
            <div className="flex justify-between border-t border-dotted border-black pt-1 font-bold">
              <span>Total Pemasukan Kas Shift:</span>
              <span>+{formatRupiah(totalIncomes)}</span>
            </div>
          </>
        )}
      </div>

      {/* BAGIAN D: RINCIAN PENGELUARAN SHIFT */}
      <div className="space-y-1 border-b border-dashed border-black py-2.5 text-[11px]">
        <p className="font-black uppercase underline">
          D. PENGELUARAN DI SHIFT INI ({expenses.length})
        </p>
        {expenses.length === 0 ? (
          <p className="text-[10px] italic">
            Tidak ada pengeluaran kas di shift ini.
          </p>
        ) : (
          <>
            {expenses.map((exp, idx) => (
              <div key={exp.id} className="space-y-0.5">
                <div className="flex justify-between">
                  <span>
                    {idx + 1}. {exp.itemName} ({exp.qtyLabel})
                  </span>
                  <span>{formatRupiah(exp.amount)}</span>
                </div>
                {exp.category && (
                  <div className="pl-3 text-[10px] text-zinc-700">
                    Kategori: {exp.category}
                  </div>
                )}
              </div>
            ))}
            {expenseCategorySummary.length > 0 && (
              <div className="mt-1 border-t border-dotted border-black pt-1 text-[10px]">
                <p className="font-bold">Rekap per Kategori:</p>
                {expenseCategorySummary.map((cat) => (
                  <div key={cat.category} className="flex justify-between">
                    <span>
                      - {cat.category} ({cat.count}x)
                    </span>
                    <span>{formatRupiah(cat.totalAmount)}</span>
                  </div>
                ))}
              </div>
            )}
            <div className="flex justify-between border-t border-dotted border-black pt-1 font-bold">
              <span>Total Pengeluaran Shift:</span>
              <span>{formatRupiah(totalExpenses)}</span>
            </div>
          </>
        )}
      </div>

      {/* RINCIAN PEMBUKUAN UANG MASUK / EVENT & PENGELUARAN TUNAI */}
      {(bookkeepingCashInEntries.length > 0 ||
        transferIncomeEntries.length > 0) && (
        <div className="space-y-1 border-b border-dashed border-black py-2.5 text-[11px]">
          <p className="font-black uppercase underline">
            PEMBUKUAN UANG MASUK / EVENT (
            {bookkeepingCashInEntries.length + transferIncomeEntries.length})
          </p>
          {bookkeepingCashInEntries.map((entry, idx) => (
            <div key={entry.id} className="space-y-0.5">
              <div className="flex justify-between">
                <span>
                  {idx + 1}. [TUNAI LACI] {entry.description}
                </span>
                <span>+{formatRupiah(entry.amount)}</span>
              </div>
              <div className="pl-3 text-[10px] text-zinc-700">
                [{entry.category}]
                {entry.journalNo ? ` • ${entry.journalNo}` : ""}
              </div>
            </div>
          ))}
          {transferIncomeEntries.map((entry, idx) => (
            <div key={entry.id} className="space-y-0.5">
              <div className="flex justify-between">
                <span>
                  {idx + 1}. [TF NON-LACI] {entry.description}
                </span>
                <span>{formatRupiah(entry.amount)}</span>
              </div>
              <div className="pl-3 text-[10px] text-zinc-700">
                [{entry.category}]
                {entry.journalNo ? ` • ${entry.journalNo}` : ""}
              </div>
            </div>
          ))}
          <div className="flex justify-between border-t border-dotted border-black pt-1 font-bold">
            <span>Total Uang Masuk / Event:</span>
            <span>
              {formatRupiah(totalBookkeepingCashIn + totalTransferIncomes)}
            </span>
          </div>
        </div>
      )}

      {bookkeepingCashOutEntries.length > 0 && (
        <div className="space-y-1 border-b border-dashed border-black py-2.5 text-[11px]">
          <p className="font-black uppercase underline">
            PEMBUKUAN KELUAR TUNAI — LACI ({bookkeepingCashOutEntries.length})
          </p>
          {bookkeepingCashOutEntries.map((entry, idx) => (
            <div key={entry.id} className="space-y-0.5">
              <div className="flex justify-between">
                <span>
                  {idx + 1}. {entry.description}
                </span>
                <span>-{formatRupiah(entry.amount)}</span>
              </div>
              <div className="pl-3 text-[10px] text-zinc-700">
                [{entry.category}]
                {entry.journalNo ? ` • ${entry.journalNo}` : ""}
              </div>
            </div>
          ))}
          <div className="flex justify-between border-t border-dotted border-black pt-1 font-bold">
            <span>Total Pembukuan Keluar Tunai:</span>
            <span>-{formatRupiah(totalBookkeepingCashOut)}</span>
          </div>
        </div>
      )}

      {/* INFO TERPISAH: PENGELUARAN TF NON-LACI */}
      {transferEntries.length > 0 && (
        <div className="space-y-1 border-b border-dashed border-black py-2.5 text-[11px]">
          <p className="font-black uppercase underline">
            INFO PENGELUARAN TF — NON-LACI ({transferEntries.length})
          </p>
          <p className="text-[10px] italic text-zinc-700">
            Masuk Pembukuan Admin, tidak memotong kas laci.
          </p>
          {transferEntries.map((entry, idx) => (
            <div key={entry.id} className="space-y-0.5">
              <div className="flex justify-between">
                <span>
                  {idx + 1}. {entry.description}
                </span>
                <span>{formatRupiah(entry.amount)}</span>
              </div>
              <div className="pl-3 text-[10px] text-zinc-700">
                [{entry.category}] &bull; {entry.journalNo}
              </div>
            </div>
          ))}
          <div className="flex justify-between border-t border-dotted border-black pt-1 font-bold">
            <span>Total Pengeluaran TF (Non-Laci):</span>
            <span>{formatRupiah(totalTransferExpenses)}</span>
          </div>
        </div>
      )}

      {/* BAGIAN E: RINGKASAN SEMUA TRANSAKSI SHIFT */}
      <div className="space-y-1 border-b border-dashed border-black py-2.5 text-[11px]">
        <p className="font-black uppercase underline">
          E. RINGKASAN TRANSAKSI ({metrics.paidOrders.length} ORDER)
        </p>
        {metrics.paidOrders.length === 0 ? (
          <p className="text-[10px] italic">
            Belum ada transaksi lunas pada rentang shift ini.
          </p>
        ) : (
          <div className="space-y-1.5">
            {metrics.paidOrders.map((ord) => (
              <div
                key={ord.id}
                className="border-b border-dotted border-slate-300 pb-1 last:border-none"
              >
                <div className="flex justify-between font-bold">
                  <span>
                    #{ord.orderNo.slice(-4)} &bull; {ord.tableName} (
                    {ord.source === "customer_qr" ? "Self" : "Kasir"}/
                    {ord.paymentMethod.toUpperCase()})
                  </span>
                  <span>{formatRupiah(ord.total)}</span>
                </div>
                <p className="text-[10px] leading-tight text-slate-700">
                  {formatTimeWIB(ord.createdAt)} — {ord.itemsSummary}
                </p>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* BAGIAN F: DAFTAR PEMBATALAN / REFUND */}
      <div className="space-y-1 border-b border-dashed border-black py-2.5 text-[11px]">
        <p className="font-black uppercase underline">
          F. PEMBATALAN &amp; REFUND ({metrics.cancelledOrders.length})
        </p>
        {metrics.cancelledOrders.length === 0 ? (
          <p className="text-[10px] italic">
            Tidak ada pembatalan pesanan di shift ini.
          </p>
        ) : (
          <div className="space-y-1.5">
            {metrics.cancelledOrders.map((canc) => (
              <div
                key={canc.id}
                className="border-b border-dotted border-slate-300 pb-1 last:border-none"
              >
                <div className="flex justify-between font-bold">
                  <span>
                    #{canc.orderNo.slice(-4)} &bull; {canc.tableName} (
                    {canc.status.toUpperCase()})
                  </span>
                  <span>{formatRupiah(canc.total)}</span>
                </div>
                <p className="text-[10px] leading-tight">
                  Alasan: {canc.cancelReason}
                  {canc.refundAmount > 0
                    ? ` • Refund: ${formatRupiah(canc.refundAmount)}`
                    : ""}
                </p>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* BAGIAN G: CATATAN PENUTUP & TANDA TANGAN SERAH TERIMA */}
      <div className="space-y-2 pt-2.5 text-[11px]">
        <div>
          <p className="font-black uppercase underline">
            G. CATATAN PENUTUP SHIFT:
          </p>
          <p className="mt-0.5 text-[10px] leading-snug">
            {closingNotes || "-"}
          </p>
        </div>

        <div className="grid grid-cols-2 gap-4 pt-4 text-center text-[10px]">
          <div>
            <p className="font-bold">Kasir Shift In</p>
            <div className="h-12" />
            <p className="border-t border-black pt-1 font-bold">
              ({shiftInCashierName || "................"})
            </p>
          </div>
          <div>
            <p className="font-bold">Kasir Shift Out</p>
            <div className="h-12" />
            <p className="border-t border-black pt-1 font-bold">
              ({shiftOutCashierName || "................"})
            </p>
          </div>
        </div>

        <p className="pt-2 text-center text-[10px]">
          Dicetak: {formatDateTimeWIB(new Date().toISOString())} WIB
        </p>
      </div>
    </div>
  );
}
