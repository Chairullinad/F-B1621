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

  it("menyusun menu terlaris & kurang laris dari data penjualan nyata + katalog aktif sesuai jumlah hari filter tanpa fallback dummy", () => {
    const products = [
      { name: "Steak Barbeque", sales: 320000, qty: 14 },
      { name: "Mix Platter", sales: 240000, qty: 8 },
      { name: "Cappucinno", sales: 200000, qty: 7 },
      { name: "Black", sales: 150000, qty: 6 },
      { name: "Leci Tea", sales: 120000, qty: 5 },
      { name: "Lemon Tea", sales: 20000, qty: 1 },
    ];

    const res = buildBusinessTipsProducts({
      topSortedProducts: products.slice(0, 5),
      allProducts: products,
      catalogProductNames: [...products.map((p) => p.name), "Roti Bakar Coklat"],
      periodDays: 7,
    });

    assert.equal(res.topProducts.length, 5);
    assert.equal(res.bottomProducts.length, 2);

    // 14 porsi / 7 hari = 2 porsi/hari -> mingguan 14 porsi, harian 2 porsi
    assert.deepEqual(res.topProducts[0], {
      name: "Steak Barbeque",
      dailySuggestedStock: 2,
      weeklySuggestedStock: 14,
      soldQty: 14,
      totalSales: 320000,
    });

    // Item katalog belum terjual pada periode filter muncul paling atas di Kurang Laris
    assert.deepEqual(res.bottomProducts[0], {
      name: "Roti Bakar Coklat",
      dailySuggestedStock: 1,
      weeklySuggestedStock: 1,
      soldQty: 0,
      totalSales: 0,
    });
    assert.equal(res.bottomProducts[1]?.name, "Lemon Tea");
  });

  it("tidak menimpa penjualan nyata dengan data dummy saat item terjual < 5 atau 0", () => {
    const fewRes = buildBusinessTipsProducts({
      topSortedProducts: [{ name: "Ramen", sales: 50000, qty: 2 }],
      allProducts: [{ name: "Ramen", sales: 50000, qty: 2 }],
      catalogProductNames: ["Ramen", "Gyoza"],
      periodDays: 1,
    });

    assert.equal(fewRes.topProducts.length, 1);
    assert.equal(fewRes.topProducts[0]?.name, "Ramen");
    assert.equal(fewRes.topProducts[0]?.dailySuggestedStock, 2);
    assert.equal(fewRes.topProducts[0]?.weeklySuggestedStock, 14);
    assert.equal(fewRes.bottomProducts.length, 1);
    assert.equal(fewRes.bottomProducts[0]?.name, "Gyoza");

    const emptyRes = buildBusinessTipsProducts({
      topSortedProducts: [],
      allProducts: [],
      catalogProductNames: [],
      periodDays: 1,
    });
    assert.equal(emptyRes.topProducts.length, 0);
    assert.equal(emptyRes.bottomProducts.length, 0);
  });
});
