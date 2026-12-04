import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  computeStorageStockDiscrepancy,
  reconcileStorageStockWithPhysicalTotal,
  sumStorageStock,
} from "../inventory-sync.ts";

describe("src/lib/inventory-sync.ts", () => {
  it("menghitung selisih antara Stok Total dengan penjumlahan Gudang + Dapur + Bar", () => {
    const synced = computeStorageStockDiscrepancy(25, {
      gudang: 15,
      dapur: 7,
      bar: 3,
    });
    assert.equal(synced.storageTotal, 25);
    assert.equal(synced.diff, 0);
    assert.equal(synced.isSynced, true);

    const unsynced = computeStorageStockDiscrepancy(18, {
      gudang: 10,
      dapur: 5,
      bar: 0,
    });
    assert.equal(unsynced.storageTotal, 15);
    assert.equal(unsynced.diff, 3);
    assert.equal(unsynced.isSynced, false);
  });

  it("menyelaraskan rincian Gudang/Dapur/Bar saat Stock Opname mengisi total fisik atau rincian eksplisit", () => {
    const explicit = reconcileStorageStockWithPhysicalTotal({
      currentStorage: { gudang: 10, dapur: 5, bar: 2 },
      physicalTotal: 20,
      explicitBreakdown: { gudang: 12, dapur: 6, bar: 2 },
    });
    assert.deepEqual(explicit, { gudang: 12, dapur: 6, bar: 2 });
    assert.equal(sumStorageStock(explicit), 20);

    const deficit = reconcileStorageStockWithPhysicalTotal({
      currentStorage: { gudang: 10, dapur: 4, bar: 2 },
      physicalTotal: 9,
    });
    assert.equal(sumStorageStock(deficit), 9);
    assert.ok(deficit.gudang >= 0 && deficit.dapur >= 0 && deficit.bar >= 0);

    const surplus = reconcileStorageStockWithPhysicalTotal({
      currentStorage: { gudang: 10, dapur: 4, bar: 2 },
      physicalTotal: 21,
    });
    assert.equal(sumStorageStock(surplus), 21);
    assert.equal(surplus.dapur, 9);
  });
});
