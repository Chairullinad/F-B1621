import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { buildAccurateCompositionSlices } from "../analytics-composition.ts";

describe("src/lib/analytics-composition.ts", () => {
  it("menampilkan 100% Tunai dan 0% QRIS bila semua penjualan dibayar Tunai", () => {
    const slices = buildAccurateCompositionSlices([
      { label: "Tunai", value: 2234000, count: 14, color: "#CDA36E" },
      { label: "Non Tunai (QRIS)", value: 0, count: 0, color: "#3B7097" },
    ]);

    assert.equal(slices[0]?.percentage, 100);
    assert.equal(slices[1]?.percentage, 0);
    assert.equal(slices[0]!.percentage + slices[1]!.percentage, 100);
  });

  it("menjumlahkan persentase tepat 100.0% untuk kombinasi Tunai dan QRIS", () => {
    const slices = buildAccurateCompositionSlices([
      { label: "Tunai", value: 100000, count: 1, color: "#CDA36E" },
      { label: "Non Tunai (QRIS)", value: 200000, count: 2, color: "#3B7097" },
    ]);

    const sum = Number(
      slices.reduce((acc, s) => acc + s.percentage, 0).toFixed(1)
    );
    assert.equal(sum, 100);
    assert.equal(slices[0]?.percentage, 33.3);
    assert.equal(slices[1]?.percentage, 66.7);
  });

  it("mengembalikan 0% untuk seluruh slice ketika belum ada transaksi", () => {
    const slices = buildAccurateCompositionSlices([
      { label: "Tunai", value: 0, count: 0, color: "#CDA36E" },
      { label: "Non Tunai (QRIS)", value: 0, count: 0, color: "#3B7097" },
    ]);

    assert.equal(slices[0]?.percentage, 0);
    assert.equal(slices[1]?.percentage, 0);
  });
});
