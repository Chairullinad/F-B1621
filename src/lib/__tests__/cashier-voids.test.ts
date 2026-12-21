import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  buildFullOrderVoidDraft,
  computePartialVoidTotals,
  diffOrderItemsForVoid,
} from "../cashier-voids.ts";

describe("diffOrderItemsForVoid", () => {
  it("mencatat item yang dihapus penuh atau dikurangi qty-nya", () => {
    const voids = diffOrderItemsForVoid({
      beforeItems: [
        {
          productId: "p1",
          productName: "Tori Paitan Ramen",
          unitPrice: 45000,
          qty: 3,
          lineTotal: 135000,
        },
        {
          productId: "p2",
          productName: "Cold Ocha",
          unitPrice: 10000,
          qty: 2,
          lineTotal: 20000,
        },
      ],
      afterItems: [
        {
          productId: "p1",
          productName: "Tori Paitan Ramen",
          unitPrice: 45000,
          qty: 1,
          lineTotal: 45000,
        },
        {
          productId: "p3",
          productName: "Gyoza",
          unitPrice: 22000,
          qty: 1,
          lineTotal: 22000,
        },
      ],
    });

    assert.equal(voids.length, 2);
    assert.deepEqual(voids[0], {
      productId: "p1",
      productName: "Tori Paitan Ramen",
      qtyBefore: 3,
      qtyAfter: 1,
      qtyCancelled: 2,
      unitPrice: 45000,
      voidAmount: 90000,
    });
    assert.deepEqual(voids[1], {
      productId: "p2",
      productName: "Cold Ocha",
      qtyBefore: 2,
      qtyAfter: 0,
      qtyCancelled: 2,
      unitPrice: 10000,
      voidAmount: 20000,
    });
  });

  it("mengembalikan array kosong jika hanya menambah item atau tidak mengurangi qty", () => {
    const voids = diffOrderItemsForVoid({
      beforeItems: [
        {
          productId: "p1",
          productName: "Tori Paitan Ramen",
          unitPrice: 45000,
          qty: 1,
          lineTotal: 45000,
        },
      ],
      afterItems: [
        {
          productId: "p1",
          productName: "Tori Paitan Ramen",
          unitPrice: 45000,
          qty: 2,
          lineTotal: 90000,
        },
      ],
    });

    assert.equal(voids.length, 0);
  });
});

describe("buildFullOrderVoidDraft", () => {
  it("merangkum beberapa item menjadi 1 baris pembatalan penuh sesuai total tagihan", () => {
    const draft = buildFullOrderVoidDraft({
      items: [
        {
          productId: "p1",
          productName: "Tori Paitan Ramen",
          unitPrice: 45000,
          qty: 2,
          lineTotal: 90000,
        },
        {
          productId: "p2",
          productName: "Cold Ocha",
          unitPrice: 10000,
          qty: 1,
          lineTotal: 10000,
        },
      ],
      orderTotal: 110000,
    });

    assert.equal(draft.productId, null);
    assert.equal(draft.productName, "2x Tori Paitan Ramen, 1x Cold Ocha");
    assert.equal(draft.qtyBefore, 3);
    assert.equal(draft.qtyAfter, 0);
    assert.equal(draft.qtyCancelled, 3);
    assert.equal(draft.unitPrice, 110000);
    assert.equal(draft.voidAmount, 110000);
  });
});

describe("computePartialVoidTotals", () => {
  it("menghitung total baru dan nominal refund saat sebagian item dibatalkan", () => {
    const res = computePartialVoidTotals({
      remainingItems: [{ unitPrice: 32000, qty: 1 }],
      oldDiscount: 0,
      oldTotal: 82000,
      config: {
        taxEnabled: false,
        taxPercent: null,
        serviceEnabled: false,
        servicePercent: null,
        priceIncludesTax: false,
      },
    });

    assert.equal(res.nextTotals.subtotal, 32000);
    assert.equal(res.nextTotals.total, 32000);
    assert.equal(res.refundIncrement, 50000);
  });

  it("membatasi diskon lama terhadap sisa subtotal agar tidak error saat item bernilai besar dibatalkan", () => {
    const res = computePartialVoidTotals({
      remainingItems: [{ unitPrice: 15000, qty: 1 }],
      oldDiscount: 20000,
      oldTotal: 40000, // mis. awal subtotal 60.000 - diskon 20.000 = 40.000, item 45.000 dibatalkan
      config: {
        taxEnabled: true,
        taxPercent: 10,
        serviceEnabled: false,
        servicePercent: null,
        priceIncludesTax: false,
      },
    });

    assert.equal(res.nextTotals.subtotal, 15000);
    assert.equal(res.nextTotals.discount, 15000);
    assert.equal(res.nextTotals.taxAmount, 0);
    assert.equal(res.nextTotals.total, 0);
    assert.equal(res.refundIncrement, 40000);
  });
});
