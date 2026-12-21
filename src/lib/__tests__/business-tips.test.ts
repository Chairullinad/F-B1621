import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  buildBusinessTipsProduct,
  buildBusinessTipsProducts,
  computeDailySuggestedStock,
} from "../business-tips.ts";

describe("src/lib/business-tips.ts", () => {
  it("menghitung saran stok harian dari target mingguan secara konsisten dan aman untuk input invalid", () => {
    assert.equal(computeDailySuggestedStock(38), 6);
    assert.equal(computeDailySuggestedStock(31), 5);
    assert.equal(computeDailySuggestedStock(27), 4);
    assert.equal(computeDailySuggestedStock(2), 1);
    assert.equal(computeDailySuggestedStock(0), 1);
    assert.equal(computeDailySuggestedStock(-10), 1);
    assert.equal(computeDailySuggestedStock(Number.NaN), 1);

    const item = buildBusinessTipsProduct("Steak Barbeque", 38);
    assert.deepEqual(item, {
      name: "Steak Barbeque",
      dailySuggestedStock: 6,
      weeklySuggestedStock: 38,
    });
  });

  it("menyusun menu terlaris & kurang laris dengan saran stok harian dan mingguan dari data penjualan nyata", () => {
    const products = [
      { name: "Steak Barbeque", sales: 320000, qty: 10 },
      { name: "Mix Platter", sales: 240000, qty: 8 },
      { name: "Cappucinno", sales: 200000, qty: 8 },
      { name: "Black", sales: 150000, qty: 6 },
      { name: "Leci Tea", sales: 120000, qty: 5 },
      { name: "Lemon Tea", sales: 20000, qty: 1 },
    ];

    const res = buildBusinessTipsProducts({
      topSortedProducts: products.slice(0, 5),
      allProducts: products,
      outletName: "LATTE SPACE",
    });

    assert.equal(res.topProducts.length, 5);
    assert.equal(res.bottomProducts.length, 5);

    assert.deepEqual(res.topProducts[0], {
      name: "Steak Barbeque",
      weeklySuggestedStock: 55, // Math.round(10 * 3.5 + 20)
      dailySuggestedStock: 8, // Math.ceil(55 / 7)
    });

    assert.deepEqual(res.bottomProducts[0], {
      name: "Lemon Tea",
      weeklySuggestedStock: 2, // Math.round(1 * 0.5 + 1)
      dailySuggestedStock: 1,
    });
  });

  it("menyediakan fallback harian dan mingguan saat data penjualan belum mencapai 5 menu", () => {
    const res = buildBusinessTipsProducts({
      topSortedProducts: [{ name: "Ramen", sales: 50000, qty: 1 }],
      allProducts: [{ name: "Ramen", sales: 50000, qty: 1 }],
      outletName: "SAIKO RAMEN",
    });

    assert.equal(res.topProducts.length, 5);
    assert.equal(res.bottomProducts.length, 5);
    for (const p of [...res.topProducts, ...res.bottomProducts]) {
      assert.ok(p.dailySuggestedStock >= 1);
      assert.ok(p.weeklySuggestedStock >= p.dailySuggestedStock);
    }
  });
});
