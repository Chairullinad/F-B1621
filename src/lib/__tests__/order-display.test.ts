import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  DEFAULT_CUSTOMER_NAME_PREFIX,
  buildQrisOverrideOrderIdSet,
  canReopenOrderToOpenBill,
  formatOrderDestinationLabel,
  getOpenBillKitchenStatusLabel,
  isCustomerNameUnfilled,
  mapSettledStatusToOpenBillKitchenStatus,
  resolveDefaultCustomerNameInput,
  resolveEffectivePaymentMethod,
  resolveOrderPaymentNextStatus,
  splitKitchenBatchItems,
  validateManualCustomerName,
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

  it("memberikan default Kak pada isian Atas Nama dan menolak Kak saja tanpa nama", () => {
    assert.equal(DEFAULT_CUSTOMER_NAME_PREFIX, "Kak ");
    assert.equal(resolveDefaultCustomerNameInput(null), "Kak ");
    assert.equal(resolveDefaultCustomerNameInput(""), "Kak ");
    assert.equal(resolveDefaultCustomerNameInput("Kak "), "Kak ");
    assert.equal(resolveDefaultCustomerNameInput("Kak"), "Kak ");
    assert.equal(resolveDefaultCustomerNameInput("Kak Budi"), "Kak Budi");

    assert.equal(isCustomerNameUnfilled(""), true);
    assert.equal(isCustomerNameUnfilled("Kak "), true);
    assert.equal(isCustomerNameUnfilled("kak"), true);
    assert.equal(isCustomerNameUnfilled("A"), true);
    assert.equal(isCustomerNameUnfilled("Kak Budi"), false);
    assert.equal(isCustomerNameUnfilled("Pak Budi"), false);

    const emptyCheck = validateManualCustomerName("");
    assert.equal(emptyCheck.ok, false);
    if (!emptyCheck.ok) {
      assert.equal(emptyCheck.prefill, "Kak ");
    }

    const kakOnlyCheck = validateManualCustomerName("Kak ");
    assert.equal(kakOnlyCheck.ok, false);
    if (!kakOnlyCheck.ok) {
      assert.equal(kakOnlyCheck.prefill, "Kak ");
    }

    const validCheck = validateManualCustomerName("  Kak Budi  ");
    assert.deepEqual(validCheck, { ok: true, value: "Kak Budi" });

    const nonKakCheck = validateManualCustomerName("Ibu Sari");
    assert.deepEqual(nonKakCheck, { ok: true, value: "Ibu Sari" });
  });

  it("mengizinkan reopen order paid/ready/served (non-entertain) menjadi Open Bill & menjaga progres dapur", () => {
    assert.equal(canReopenOrderToOpenBill({ status: "paid", isEntertain: false }), true);
    assert.equal(canReopenOrderToOpenBill({ status: "ready", isEntertain: false }), true);
    assert.equal(canReopenOrderToOpenBill({ status: "served", isEntertain: false }), true);

    assert.equal(canReopenOrderToOpenBill({ status: "paid", isEntertain: true }), false);
    assert.equal(canReopenOrderToOpenBill({ status: "pending", isEntertain: false }), false);
    assert.equal(canReopenOrderToOpenBill({ status: "cancelled", isEntertain: false }), false);
    assert.equal(canReopenOrderToOpenBill({ status: "expired", isEntertain: false }), false);

    // Round-trip status dapur saat dibuka ulang lalu dibayar lagi
    const kPaid = mapSettledStatusToOpenBillKitchenStatus("paid");
    const kReady = mapSettledStatusToOpenBillKitchenStatus("ready");
    const kServed = mapSettledStatusToOpenBillKitchenStatus("served");
    assert.equal(kPaid, "new");
    assert.equal(kReady, "ready");
    assert.equal(kServed, "served");

    assert.equal(
      resolveOrderPaymentNextStatus({ isOpenBill: true, openBillKitchenStatus: kPaid }),
      "paid"
    );
    assert.equal(
      resolveOrderPaymentNextStatus({ isOpenBill: true, openBillKitchenStatus: kReady }),
      "ready"
    );
    assert.equal(
      resolveOrderPaymentNextStatus({ isOpenBill: true, openBillKitchenStatus: kServed }),
      "served"
    );
  });

  it("menjaga metode Split/Tunai baru agar tidak tertimpa audit QRIS lama setelah order di-reopen", () => {
    // Urutan audit terbaru ke terlama: order-a pernah QRIS lalu di-reopen; order-b QRIS normal
    const overrides = buildQrisOverrideOrderIdSet([
      { entity_id: "order-a", action: "order.reopened_to_open_bill" },
      { entity_id: "order-a", action: "payment.qris_verified" },
      { entity_id: "order-b", action: "payment.qris_verified" },
    ]);

    assert.equal(overrides.has("order-a"), false);
    assert.equal(overrides.has("order-b"), true);

    assert.equal(
      resolveEffectivePaymentMethod({
        dbMethod: "split",
        hasQrisVerifiedOverride: true,
      }),
      "split"
    );
    assert.equal(
      resolveEffectivePaymentMethod({
        dbMethod: "cash",
        hasQrisVerifiedOverride: overrides.has("order-a"),
      }),
      "cash"
    );
    assert.equal(
      resolveEffectivePaymentMethod({
        dbMethod: "cash",
        hasQrisVerifiedOverride: overrides.has("order-b"),
      }),
      "qris"
    );
  });
});
