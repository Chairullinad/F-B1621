import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  allocatePoItemLandedUnitCosts,
  calculateEffectiveUnitHpp,
  calculateItemMargin,
  calculateProfitThresholdFromPurchaseCost,
  calculatePurchaseOrderTotals,
  calculateWeightedAverageUnitCost,
  computeStockAfterDelta,
  evaluateMarginVsTolerance,
  evaluateMaxMinStockStatus,
  formatStockQty,
  validateTransferEndpoints,
} from "../central-warehouse.ts";

describe("src/lib/central-warehouse.ts", () => {
  it("menghitung saldo akhir kartu stok bebas galat floating point", () => {
    assert.equal(computeStockAfterDelta(10.5, -2.25), 8.25);
    assert.equal(computeStockAfterDelta(0.1, 0.2), 0.3);
    assert.equal(formatStockQty(12.5), "12,5");
    assert.equal(formatStockQty(10), "10");
  });

  it("menghitung HPP efektif per unit dari Harga Beli, Diskon, Ongkir, dan PPN serta Margin Jual", () => {
    // Beli Rp 120.000 - Diskon Rp 10.000 + Ongkir Rp 5.000 + PPN Rp 12.100 = Rp 127.100
    const hpp = calculateEffectiveUnitHpp({
      purchasePrice: 120000,
      purchaseDiscount: 10000,
      shippingCost: 5000,
      ppnAmount: 12100,
    });
    assert.equal(hpp, 127100);

    const margin = calculateItemMargin({
      hppUnitCost: hpp,
      sellingPrice: 160000,
    });
    assert.equal(margin.marginAmount, 32900);
    assert.equal(margin.marginPercent, 20.6); // 32900 / 160000 = 20.5625%
    assert.equal(margin.markupPercent, 25.9); // 32900 / 127100 = 25.885%
  });

  it("menghitung total PO (Subtotal - Diskon + Ongkir + PPN) dan alokasi HPP landed ke item", () => {
    const totals = calculatePurchaseOrderTotals({
      subtotalAmount: 1732000,
      discountAmount: 32000,
      shippingCost: 50000,
      ppnAmount: 187000,
    });
    assert.equal(totals.totalAmount, 1937000);

    const landedMap = allocatePoItemLandedUnitCosts(
      [
        { ingredientId: "kopi", qty: 10, subtotal: 1300000, unitCost: 130000 },
        { ingredientId: "susu", qty: 24, subtotal: 432000, unitCost: 18000 },
      ],
      { discountAmount: 32000, shippingCost: 50000, ppnAmount: 187000 }
    );
    // Net overhead = +205.000; porsi kopi = round(205000 * 1300000 / 1732000) = 153868 -> total 1453868 / 10 = 145387
    assert.equal(landedMap.get("kopi"), 145387);
    // Porsi susu = round(205000 * 432000 / 1732000) = 51132 -> total 483132 / 24 = 20131
    assert.equal(landedMap.get("susu"), 20131);
  });

  it("mensimulasikan alur lengkap Kartu Stok Pusat & Outlet (Initial -> PO -> Mutasi -> Tolak Retur -> POS -> Waste -> SO)", () => {
    // 1. Pusat: Initial 10 kg @ 120.000, PO +10 kg @ 130.000
    const avgKopi = calculateWeightedAverageUnitCost({
      existingQty: 10,
      existingUnitCost: 120000,
      incomingQty: 10,
      incomingUnitCost: 130000,
    });
    assert.equal(avgKopi, 125000);

    let pusatKopi = computeStockAfterDelta(0, 10);
    pusatKopi = computeStockAfterDelta(pusatKopi, 10);
    pusatKopi = computeStockAfterDelta(pusatKopi, -5); // kirim ke Outlet A
    pusatKopi = computeStockAfterDelta(pusatKopi, -0.5); // SO pusat (-0.5 kg)
    assert.equal(pusatKopi, 14.5);

    // 2. Outlet A Susu: Terima +12 -> Mutasi keluar -4 -> Ditolak retur +4 -> POS -0.30 -> Waste -0.70 -> SO -0.50
    let outletASusu = 0;
    outletASusu = computeStockAfterDelta(outletASusu, 12);
    outletASusu = computeStockAfterDelta(outletASusu, -4);
    assert.equal(outletASusu, 8);
    outletASusu = computeStockAfterDelta(outletASusu, 4); // retur karena ditolak Outlet B
    assert.equal(outletASusu, 12);
    outletASusu = computeStockAfterDelta(outletASusu, -0.3);
    outletASusu = computeStockAfterDelta(outletASusu, -0.7);
    outletASusu = computeStockAfterDelta(outletASusu, -0.5);
    assert.equal(outletASusu, 10.5);
  });

  it("memvalidasi asal dan tujuan mutasi antar Gudang Umum dan Outlet", () => {
    assert.equal(
      validateTransferEndpoints({
        sourceType: "central",
        targetType: "outlet",
        targetOutletId: "out-a",
      }).ok,
      true
    );

    assert.equal(
      validateTransferEndpoints({
        sourceType: "outlet",
        sourceOutletId: "out-a",
        targetType: "outlet",
        targetOutletId: "out-a",
      }).ok,
      false
    );

    assert.equal(
      validateTransferEndpoints({
        sourceType: "central",
        targetType: "central",
      }).ok,
      false
    );
  });

  it("menghitung batas toleransi rugi (%) dan status kontrol Min/Max stok", () => {
    // Contoh bisnis: Beli 10.000, Jual target 20.000, Toleransi 50% -> Batas Untung 15.000
    assert.equal(
      calculateProfitThresholdFromPurchaseCost({
        purchaseCost: 10000,
        lossTolerancePercent: 50,
      }),
      15000
    );

    const safeEval = evaluateMarginVsTolerance({
      purchaseCost: 10000,
      sellingPrice: 15000,
      lossTolerancePercent: 50,
    });
    assert.equal(safeEval.status, "profit");
    assert.equal(safeEval.minProfitThreshold, 15000);

    const lossEval = evaluateMarginVsTolerance({
      purchaseCost: 10000,
      sellingPrice: 14000,
      lossTolerancePercent: 50,
    });
    assert.equal(lossEval.status, "loss");

    assert.equal(
      evaluateMaxMinStockStatus({ currentStock: 3, minStock: 5, maxStock: 20 }),
      "low"
    );
    assert.equal(
      evaluateMaxMinStockStatus({ currentStock: 12, minStock: 5, maxStock: 20 }),
      "normal"
    );
    assert.equal(
      evaluateMaxMinStockStatus({ currentStock: 25, minStock: 5, maxStock: 20 }),
      "overstock"
    );
  });
});
