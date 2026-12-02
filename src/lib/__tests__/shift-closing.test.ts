import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  SHIFT_EXPENSE_CATEGORIES,
  calculateShiftCashSummary,
  formatTransferBookkeepingDescription,
  isValidShiftExpenseCategory,
  mapShiftExpenseCategoryToAccounting,
  parseTransferBookkeepingDescription,
  summarizeShiftExpensesByCategory,
  summarizeShiftOrderFinancials,
} from "../shift-closing.ts";

describe("src/lib/shift-closing.ts", () => {
  it("menghitung kas akhir ekspektasi dengan menambahkan pemasukan kas dan mengurangi refund serta pengeluaran", () => {
    const result = calculateShiftCashSummary({
      openingCash: 200000,
      cashRevenue: 450000,
      cashRefundTotal: 25000,
      incomes: [
        { amount: 100000 },
        { amount: 15000 },
      ],
      expenses: [
        { amount: 30000 },
        { amount: 20000 },
      ],
      actualClosingCash: 690000,
    });

    assert.equal(result.totalIncomes, 115000);
    assert.equal(result.totalExpenses, 50000);
    // 200.000 + 450.000 + 115.000 - 25.000 - 50.000 = 690.000
    assert.equal(result.expectedClosingCash, 690000);
    assert.equal(result.actualClosingCash, 690000);
    assert.equal(result.cashDifference, 0);
  });

  it("menghitung selisih kas kurang dan lebih secara akurat", () => {
    const shortage = calculateShiftCashSummary({
      openingCash: 100000,
      cashRevenue: 50000,
      cashRefundTotal: 0,
      incomes: [{ amount: 25000 }],
      expenses: [],
      actualClosingCash: 165000,
    });

    assert.equal(shortage.expectedClosingCash, 175000);
    assert.equal(shortage.cashDifference, -10000);

    const surplus = calculateShiftCashSummary({
      openingCash: 100000,
      cashRevenue: 50000,
      cashRefundTotal: 0,
      incomes: [{ amount: 25000 }],
      expenses: [{ amount: 5000 }],
      actualClosingCash: 180000,
    });

    assert.equal(surplus.expectedClosingCash, 170000);
    assert.equal(surplus.cashDifference, 10000);
  });

  it("memvalidasi 7 kategori pengeluaran resmi dan menghitung rekap per kategori", () => {
    assert.deepEqual([...SHIFT_EXPENSE_CATEGORIES], [
      "Operasional Bahan Kitchen",
      "Operasional Bahan Bar",
      "Operasional Floor/Kasir",
      "Operasional Cafe",
      "Operasional Perfom/Event",
      "Transportasi",
      "Gaji Staff",
    ]);

    assert.equal(isValidShiftExpenseCategory("Operasional Bahan Kitchen"), true);
    assert.equal(isValidShiftExpenseCategory("Operasional Perfom/Event"), true);
    assert.equal(isValidShiftExpenseCategory("Gaji Staff"), true);
    assert.equal(isValidShiftExpenseCategory("Kategori Liar"), false);
    assert.equal(isValidShiftExpenseCategory(""), false);

    const summary = summarizeShiftExpensesByCategory([
      { category: "Transportasi", amount: 25000 },
      { category: "Operasional Bahan Kitchen", amount: 30000 },
      { category: "Operasional Bahan Kitchen", amount: 15000 },
      { amount: 10000 },
    ]);

    assert.deepEqual(summary, [
      { category: "Operasional Bahan Kitchen", count: 2, totalAmount: 45000 },
      { category: "Transportasi", count: 1, totalAmount: 25000 },
      { category: "Tanpa Kategori", count: 1, totalAmount: 10000 },
    ]);
  });

  it("tidak memotong kas laci dua kali ketika order tunai dibatalkan/refund penuh pada shift yang sama", () => {
    const metrics = summarizeShiftOrderFinancials([
      {
        status: "paid",
        source: "cashier",
        paidAt: "2026-12-01T10:00:00.000Z",
        hasRecordedPayment: true,
        paymentMethod: "cash",
        subtotal: 1707000,
        discount: 0,
        serviceAmount: 0,
        taxAmount: 0,
        total: 1707000,
        refundAmount: 0,
      },
      {
        status: "cancelled",
        source: "cashier",
        paidAt: "2026-12-01T11:00:00.000Z",
        hasRecordedPayment: true,
        paymentMethod: "cash",
        subtotal: 187000,
        discount: 0,
        serviceAmount: 0,
        taxAmount: 0,
        total: 187000,
        refundAmount: 187000,
      },
      {
        status: "expired",
        source: "customer_qr",
        paidAt: null,
        hasRecordedPayment: false,
        paymentMethod: "cash",
        subtotal: 27000,
        discount: 0,
        serviceAmount: 0,
        taxAmount: 0,
        total: 27000,
        refundAmount: 0,
      },
    ]);

    assert.equal(metrics.cashRevenue, 1894000);
    assert.equal(metrics.cashRefundTotal, 187000);
    assert.equal(metrics.netSales, 1707000);

    const closing = calculateShiftCashSummary({
      openingCash: 220000,
      cashRevenue: metrics.cashRevenue,
      cashRefundTotal: metrics.cashRefundTotal,
      incomes: [],
      expenses: [],
    });
    // 220.000 + 1.894.000 - 187.000 = 1.927.000 (tidak menjadi 1.740.000)
    assert.equal(closing.expectedClosingCash, 1927000);
  });

  it("memetakan kategori pembukuan transfer ke accounting_journals dengan aman dan memformat deskripsi", () => {
    const salaryMap = mapShiftExpenseCategoryToAccounting("Gaji Staff");
    assert.deepEqual(salaryMap, {
      sourceType: "expense_salary",
      debitAccount: "Beban Gaji Karyawan (TF)",
      creditAccount: "Bank / Transfer",
    });

    const kitchenMap = mapShiftExpenseCategoryToAccounting(
      "Operasional Bahan Kitchen"
    );
    assert.deepEqual(kitchenMap, {
      sourceType: "expense_other",
      debitAccount: "Beban Operasional Bahan Kitchen (TF)",
      creditAccount: "Bank / Transfer",
    });

    const formatted = formatTransferBookkeepingDescription({
      category: "Transportasi",
      description: "Beli BBM kurir antar bahan",
    });
    assert.equal(formatted, "[TF - Transportasi] Beli BBM kurir antar bahan");

    const parsed = parseTransferBookkeepingDescription(formatted);
    assert.deepEqual(parsed, {
      category: "Transportasi",
      description: "Beli BBM kurir antar bahan",
    });
  });
});
