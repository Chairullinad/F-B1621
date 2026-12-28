import assert from "node:assert/strict";
import test from "node:test";
import {
  appendMobileOpenBillSchema,
  filterMobileOrdersBySearch,
  mobileOrderIdSchema,
  payMobileOrderSchema,
  reviseMobileOrderSchema,
  voidMobileOrderSchema,
} from "../mobile-orders-api.ts";

const UUID_1 = "11111111-1111-4111-8111-111111111111";
const UUID_2 = "22222222-2222-4222-8222-222222222222";

test("mobileOrderIdSchema menerima UUID valid dan menolak string acak", () => {
  assert.equal(mobileOrderIdSchema.safeParse(UUID_1).success, true);
  assert.equal(mobileOrderIdSchema.safeParse("bukan-uuid").success, false);
});

test("payMobileOrderSchema menerima tunai, QRIS, dan split valid", () => {
  assert.equal(
    payMobileOrderSchema.safeParse({
      expectedVersion: 1,
      method: "cash",
      amountReceived: 50000,
    }).success,
    true
  );

  assert.equal(
    payMobileOrderSchema.safeParse({
      expectedVersion: 2,
      method: "split",
      amountReceived: 95000,
      splitCashAmount: 45000,
      splitCashReceived: 50000,
      splitQrisAmount: 50000,
    }).success,
    true
  );

  // Split invalid jika porsi QRIS 0 atau float
  assert.equal(
    payMobileOrderSchema.safeParse({
      expectedVersion: 2,
      method: "split",
      amountReceived: 50000,
      splitCashAmount: 50000,
      splitQrisAmount: 0,
    }).success,
    false
  );

  assert.equal(
    payMobileOrderSchema.safeParse({
      expectedVersion: 1,
      method: "cash",
      amountReceived: 25000.5,
    }).success,
    false
  );
});

test("appendMobileOpenBillSchema mewajibkan minimal 1 item", () => {
  assert.equal(
    appendMobileOpenBillSchema.safeParse({
      expectedVersion: 1,
      items: [{ productId: UUID_1, qty: 2, note: "Less ice" }],
    }).success,
    true
  );

  assert.equal(
    appendMobileOpenBillSchema.safeParse({
      expectedVersion: 1,
      items: [],
    }).success,
    false
  );
});

test("reviseMobileOrderSchema memvalidasi item+alasan atau perubahan diskon", () => {
  assert.equal(
    reviseMobileOrderSchema.safeParse({
      expectedVersion: 1,
      reason: "Pelanggan tambah porsi",
      items: [{ productId: UUID_1, qty: 3, note: null }],
    }).success,
    true
  );

  assert.equal(
    reviseMobileOrderSchema.safeParse({
      expectedVersion: 1,
      discountType: "percent",
      discountValue: 10,
      discountReason: "Promo Member",
    }).success,
    true
  );

  // Revisi item tanpa alasan minimal 3 karakter harus ditolak
  assert.equal(
    reviseMobileOrderSchema.safeParse({
      expectedVersion: 1,
      reason: "ok",
      items: [{ productId: UUID_1, qty: 1 }],
    }).success,
    false
  );

  // Tanpa perubahan item maupun diskon harus ditolak
  assert.equal(
    reviseMobileOrderSchema.safeParse({
      expectedVersion: 1,
      reason: "Tidak ada isi",
    }).success,
    false
  );
});

test("voidMobileOrderSchema mendukung mode full dan partial_items", () => {
  assert.equal(
    voidMobileOrderSchema.safeParse({
      mode: "full",
      expectedVersion: 3,
      reasonCategory: "outlet_fault",
      reason: "Kesalahan input dapur",
    }).success,
    true
  );

  assert.equal(
    voidMobileOrderSchema.safeParse({
      mode: "partial_items",
      expectedVersion: 3,
      reasonCategory: "outlet_fault",
      reason: "Bahan item habis",
      itemsToVoid: [{ orderItemId: UUID_2, cancelQty: 1 }],
    }).success,
    true
  );

  assert.equal(
    voidMobileOrderSchema.safeParse({
      mode: "partial_items",
      expectedVersion: 3,
      reasonCategory: "other",
      reason: "Salah item",
      itemsToVoid: [],
    }).success,
    false
  );
});

test("filterMobileOrdersBySearch memfilter nomor order, tujuan, pelanggan, dan menu", () => {
  const sample = [
    {
      orderNo: "ORD-2412-0142",
      tableName: "Meja 02",
      customerName: "Andi",
      items: [{ productName: "Kopi Susu" }, { productName: "Croissant" }],
    },
    {
      orderNo: "ORD-2412-0141",
      tableName: "Takeaway",
      customerName: "Budi",
      items: [{ productName: "Americano" }],
    },
  ];

  assert.equal(filterMobileOrdersBySearch(sample, "").length, 2);
  assert.equal(filterMobileOrdersBySearch(sample, "0142").length, 1);
  assert.equal(filterMobileOrdersBySearch(sample, "budi").length, 1);
  assert.equal(filterMobileOrdersBySearch(sample, "croissant").length, 1);
  assert.equal(filterMobileOrdersBySearch(sample, "tidak-ada").length, 0);
});
