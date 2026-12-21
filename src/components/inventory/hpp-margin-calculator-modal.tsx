"use client";

import * as React from "react";
import { Calculator, X } from "lucide-react";
import { Input } from "@/components/ui/input";
import {
  calculateEffectiveUnitHpp,
  calculateItemMargin,
} from "@/lib/central-warehouse";
import { formatRupiah } from "@/lib/money";

export function HppMarginCalculatorModal({
  open,
  onClose,
}: {
  open: boolean;
  onClose: () => void;
}) {
  const [qty, setQty] = React.useState("1");
  const [purchasePrice, setPurchasePrice] = React.useState("120000");
  const [discountTotal, setDiscountTotal] = React.useState("0");
  const [shippingTotal, setShippingTotal] = React.useState("10000");
  const [ppnTotal, setPpnTotal] = React.useState("0");
  const [sellingPrice, setSellingPrice] = React.useState("160000");

  const safeQty = Math.max(0.001, Number(qty || 1));
  const safeBuyPerUnit = Math.max(0, Math.round(Number(purchasePrice || 0)));
  const grossBuy = Math.round(safeBuyPerUnit * safeQty);
  const discTotal = Math.max(0, Math.round(Number(discountTotal || 0)));
  const shipTotal = Math.max(0, Math.round(Number(shippingTotal || 0)));
  const ppnAmt = Math.max(0, Math.round(Number(ppnTotal || 0)));

  const discPerUnit = Math.round(discTotal / safeQty);
  const shipPerUnit = Math.round(shipTotal / safeQty);
  const ppnPerUnit = Math.round(ppnAmt / safeQty);

  const unitHpp = calculateEffectiveUnitHpp({
    purchasePrice: safeBuyPerUnit,
    purchaseDiscount: discPerUnit,
    shippingCost: shipPerUnit,
    ppnAmount: ppnPerUnit,
  });
  const totalNetCost = Math.max(
    0,
    grossBuy - discTotal + shipTotal + ppnAmt
  );
  const sellUnit = Math.max(0, Math.round(Number(sellingPrice || 0)));
  const margin = calculateItemMargin({
    hppUnitCost: unitHpp,
    sellingPrice: sellUnit,
  });

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
      <div className="w-full max-w-xl rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 shadow-2xl space-y-4 max-h-[90vh] overflow-y-auto">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Calculator className="h-5 w-5 text-[#0284C7]" />
            <div>
              <h2 className="text-lg font-extrabold text-slate-900 dark:text-slate-100">
                Kalkulator HPP &amp; Margin Penjualan
              </h2>
              <p className="text-xs text-slate-500">
                Hitung manual HPP (Harga Beli − Diskon + Ongkir + PPN) serta Margin Jual.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="flex h-10 w-10 items-center justify-center rounded-xl hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label className="text-xs font-bold text-slate-600 dark:text-slate-300">
              Jumlah Qty Pembelian
            </label>
            <Input
              type="number"
              step="0.001"
              min="0.001"
              value={qty}
              onChange={(e) => setQty(e.target.value)}
              className="mt-1 min-h-[44px]"
            />
          </div>
          <div>
            <label className="text-xs font-bold text-slate-600 dark:text-slate-300">
              Harga Beli / Satuan (Rp)
            </label>
            <Input
              type="number"
              min="0"
              value={purchasePrice}
              onChange={(e) => setPurchasePrice(e.target.value)}
              className="mt-1 min-h-[44px]"
            />
          </div>
          <div>
            <label className="text-xs font-bold text-slate-600 dark:text-slate-300">
              Total Diskon (Rp)
            </label>
            <Input
              type="number"
              min="0"
              value={discountTotal}
              onChange={(e) => setDiscountTotal(e.target.value)}
              className="mt-1 min-h-[44px]"
            />
          </div>
          <div>
            <label className="text-xs font-bold text-slate-600 dark:text-slate-300">
              Total Ongkir (Rp)
            </label>
            <Input
              type="number"
              min="0"
              value={shippingTotal}
              onChange={(e) => setShippingTotal(e.target.value)}
              className="mt-1 min-h-[44px]"
            />
          </div>
          <div>
            <div className="flex items-center justify-between">
              <label className="text-xs font-bold text-slate-600 dark:text-slate-300">
                Total PPN (Rp)
              </label>
              <button
                type="button"
                onClick={() =>
                  setPpnTotal(
                    String(Math.round(Math.max(0, grossBuy - discTotal) * 0.11))
                  )
                }
                className="text-[11px] font-bold text-[#0284C7] hover:underline"
              >
                + Hitung PPN 11%
              </button>
            </div>
            <Input
              type="number"
              min="0"
              value={ppnTotal}
              onChange={(e) => setPpnTotal(e.target.value)}
              className="mt-1 min-h-[44px]"
            />
          </div>
          <div>
            <label className="text-xs font-bold text-slate-600 dark:text-slate-300">
              Rencana Harga Jual / Satuan (Rp)
            </label>
            <Input
              type="number"
              min="0"
              value={sellingPrice}
              onChange={(e) => setSellingPrice(e.target.value)}
              className="mt-1 min-h-[44px] font-bold"
            />
          </div>
        </div>

        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/60 p-4 space-y-2.5 text-sm">
          <div className="flex justify-between text-xs text-slate-500">
            <span>Total Modal Bersih ({safeQty} unit):</span>
            <strong className="text-slate-800 dark:text-slate-100">
              {formatRupiah(totalNetCost)}
            </strong>
          </div>
          <div className="flex justify-between items-center border-t border-slate-200 dark:border-slate-700 pt-2">
            <span className="font-bold text-slate-700 dark:text-slate-200">
              HPP Modal / Satuan:
            </span>
            <span className="text-lg font-extrabold text-sky-700 dark:text-sky-400">
              {formatRupiah(unitHpp)}
            </span>
          </div>
          <div className="flex justify-between items-center">
            <span className="font-bold text-slate-700 dark:text-slate-200">
              Margin Penjualan / Satuan:
            </span>
            <span
              className={`text-lg font-extrabold ${
                margin.marginAmount >= 0
                  ? "text-emerald-600 dark:text-emerald-400"
                  : "text-rose-600 dark:text-rose-400"
              }`}
            >
              {formatRupiah(margin.marginAmount)} ({margin.marginPercent}% dari Harga Jual)
            </span>
          </div>
          <div className="flex justify-between text-xs text-slate-500">
            <span>Markup atas HPP:</span>
            <strong>{margin.markupPercent}%</strong>
          </div>
        </div>
      </div>
    </div>
  );
}
