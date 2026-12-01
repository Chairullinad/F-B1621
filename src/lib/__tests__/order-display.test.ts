import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  formatOrderDestinationLabel,
  getOpenBillKitchenStatusLabel,
  resolveOrderPaymentNextStatus,
  splitKitchenBatchItems,
} from "../order-display.ts";

describe("src/lib/order-display.ts", () => {
  it("menampilkan nomor meja untuk order QR meja dan Atas Nama untuk order manual/Open Bill tanpa default Meja 1", () => {
    assert.equal(
      formatOrderDestinationLabel({
        orderType: "dine_in",
        tableName: "Meja 6",
        customerName: null,
      }),
      "Meja 6"
    );

    assert.equal(
      formatOrderDestinationLabel({
        orderType: "dine_in",
        tableName: null,
        customerName: "Kak Budi",
      }),
      "a.n. Kak Budi"
    );

    assert.equal(
      formatOrderDestinationLabel({
        orderType: "takeaway",
        tableName: null,
        customerName: "Ibu Sari",
      }),
      "Takeaway — a.n. Ibu Sari"
    );

    assert.equal(
      formatOrderDestinationLabel({
        orderType: "takeaway",
        tableName: null,
        customerName: null,
      }),
      "Takeaway / Bungkus"
    );
  });

  it("menentukan status akhir pembayaran Open Bill sesuai progres dapur/antar", () => {
    assert.equal(
      resolveOrderPaymentNextStatus({
        isOpenBill: false,
        openBillKitchenStatus: null,
      }),
      "paid"
    );

    assert.equal(
      resolveOrderPaymentNextStatus({
        isOpenBill: true,
        openBillKitchenStatus: "new",
      }),
      "paid"
    );

    assert.equal(
      resolveOrderPaymentNextStatus({
        isOpenBill: true,
        openBillKitchenStatus: "cooking",
      }),
      "paid"
    );

    assert.equal(
      resolveOrderPaymentNextStatus({
        isOpenBill: true,
        openBillKitchenStatus: "ready",
      }),
      "ready"
    );

    assert.equal(
      resolveOrderPaymentNextStatus({
        isOpenBill: true,
        openBillKitchenStatus: "served",
      }),
      "served"
    );

    assert.equal(
      getOpenBillKitchenStatusLabel("served"),
      "Sudah Diantar • Siap Bayar"
    );
  });

  it("memisahkan item batch tambahan dari pesanan batch sebelumnya pada Open Bill", () => {
    const items = [
      { id: "1", productName: "Shoyu Beef", kitchenBatch: 1 },
      { id: "2", productName: "Es Teh", kitchenBatch: 1 },
      { id: "3", productName: "Cornribs", kitchenBatch: 2 },
    ];

    const batch1 = splitKitchenBatchItems(items.slice(0, 2), 1);
    assert.equal(batch1.hasAdditionalBatch, false);
    assert.equal(batch1.activeItems.length, 2);
    assert.equal(batch1.previousItems.length, 0);

    const batch2 = splitKitchenBatchItems(items, 2);
    assert.equal(batch2.hasAdditionalBatch, true);
    assert.deepEqual(
      batch2.activeItems.map((i) => i.productName),
      ["Cornribs"]
    );
    assert.deepEqual(
      batch2.previousItems.map((i) => i.productName),
      ["Shoyu Beef", "Es Teh"]
    );
  });
});
