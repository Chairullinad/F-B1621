import assert from "node:assert/strict";
import test from "node:test";
import { validateSplitPayment } from "../money.ts";

test("validateSplitPayment menerima gabungan tunai + QRIS yang tepat sama dengan total", () => {
  const res = validateSplitPayment({
    total: 75000,
    cashAmount: 25000,
    cashReceived: 50000,
    qrisAmount: 50000,
  });
  assert.equal(res.cashAmount, 25000);
  assert.equal(res.qrisAmount, 50000);
  assert.equal(res.changeAmount, 25000);
});

test("validateSplitPayment menolak jika salah satu metode bernilai 0 atau jumlah tidak sama dengan total", () => {
  assert.throws(() =>
    validateSplitPayment({
      total: 50000,
      cashAmount: 0,
      cashReceived: 0,
      qrisAmount: 50000,
    })
  );
  assert.throws(() =>
    validateSplitPayment({
      total: 50000,
      cashAmount: 20000,
      cashReceived: 20000,
      qrisAmount: 25000,
    })
  );
  assert.throws(() =>
    validateSplitPayment({
      total: 50000,
      cashAmount: 30000,
      cashReceived: 20000,
      qrisAmount: 20000,
    })
  );
});
