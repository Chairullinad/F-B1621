import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  summarizeAmountByWibDay,
  summarizeMenuSalesByWibDay,
  summarizeTransactionsByWibDay,
} from "../report-daily.ts";

describe("src/lib/report-daily.ts", () => {
  it("mengelompokkan transaksi lintas hari WIB dengan Subtotal Per Hari dan Grand Total yang konsisten", () => {
    const res = summarizeTransactionsByWibDay([
      {
        id: "o1",
        status: "paid",
        total: 100000,
        discount: 0,
        cashierId: "k1",
        paymentMethod: "cash",
        paidAt: "2026-12-01T08:00:00.000Z",
        createdAt: "2026-12-01T08:00:00.000Z",
        refund: null,
      },
      {
        id: "o2",
        status: "cancelled",
        total: 30000,
        discount: 0,
        cashierId: "k1",
        paymentMethod: "cash",
        paidAt: "2026-12-01T18:00:00.000Z", // 01:00 WIB tanggal 2 Des
        createdAt: "2026-12-01T18:00:00.000Z",
        refund: { amount: 30000 },
      },
      {
        id: "o3",
        status: "served",
        total: 75000,
        discount: 5000,
        cashierId: "k2",
        paymentMethod: "qris",
        paidAt: "2026-12-02T03:00:00.000Z", // 10:00 WIB tanggal 2 Des
        createdAt: "2026-12-02T03:00:00.000Z",
        refund: null,
      },
      {
        id: "o4",
        status: "paid",
        total: 50000,
        discount: 0,
        cashierId: "k2",
        paymentMethod: "cash",
        paidAt: "2026-12-02T04:00:00.000Z",
        createdAt: "2026-12-02T04:00:00.000Z",
        isEntertain: true,
        refund: null,
      },
    ]);

    assert.equal(res.days.length, 2);
    assert.equal(res.days[0]?.dateYmd, "2026-12-02");
    assert.equal(res.days[0]?.grossSales, 105000);
    assert.equal(res.days[0]?.totalRefund, 30000);
    assert.equal(res.days[0]?.netSales, 75000);
    assert.equal(res.days[0]?.entertainOrdersCount, 1);

    assert.equal(res.days[1]?.dateYmd, "2026-12-01");
    assert.equal(res.days[1]?.grossSales, 100000);
    assert.equal(res.days[1]?.netSales, 100000);

    assert.equal(res.grandTotal.daysCount, 2);
    assert.equal(res.grandTotal.grossSales, 205000);
    assert.equal(res.grandTotal.totalRefund, 30000);
    assert.equal(res.grandTotal.netSales, 175000);
    assert.equal(res.grandTotal.entertainTotal, 50000);
  });

  it("menghitung Subtotal Per Hari dan Grand Total penjualan menu dari total bill", () => {
    const res = summarizeMenuSalesByWibDay([
      {
        status: "paid",
        total: 45000,
        createdAt: "2026-12-01T10:00:00+07:00",
        items: [{ productName: "Shoyu Ramen", qty: 2, lineTotal: 45000 }],
      },
      {
        status: "served",
        total: 30000,
        createdAt: "2026-12-02T11:00:00+07:00",
        items: [{ productName: "Matcha", qty: 1, lineTotal: 30000 }],
      },
      {
        status: "paid",
        total: 25000,
        isEntertain: true,
        createdAt: "2026-12-02T12:00:00+07:00",
        items: [{ productName: "Tea", qty: 1, lineTotal: 25000 }],
      },
    ]);

    assert.equal(res.days.length, 2);
    assert.equal(res.days[0]?.dateYmd, "2026-12-02");
    assert.equal(res.days[0]?.totalPayment, 30000);
    assert.equal(res.days[0]?.entertainQty, 1);
    assert.equal(res.days[1]?.dateYmd, "2026-12-01");
    assert.equal(res.days[1]?.totalPayment, 45000);

    assert.equal(res.grandTotalBillsCount, 2);
    assert.equal(res.grandTotalQty, 3);
    assert.equal(res.grandTotalPayment, 75000);
    assert.equal(res.grandTotalEntertainQty, 1);
  });

  it("menghitung Subtotal Per Hari dan Grand Total generik untuk jurnal/opname/waste/transfer", () => {
    const res = summarizeAmountByWibDay(
      [
        { dt: "2026-12-03", amount: 12000 },
        { dt: "2026-12-03", amount: 8000 },
        { dt: "2026-12-04", amount: 50000 },
      ],
      (r) => r.dt,
      (r) => r.amount
    );

    assert.equal(res.days.length, 2);
    assert.equal(res.days[0]?.subtotalAmount, 50000);
    assert.equal(res.days[1]?.subtotalAmount, 20000);
    assert.equal(res.grandTotalCount, 3);
    assert.equal(res.grandTotalAmount, 70000);
  });

  it("menyaring Subtotal Per Hari penjualan menu berdasarkan kategori dengan total tepat", () => {
    const res = summarizeMenuSalesByWibDay(
      [
        {
          status: "paid",
          total: 45000, // diskon 5.000 dari 50.000 -> Minuman 18.000 (20k*0.9), Makanan 27.000 (30k*0.9)
          createdAt: "2026-12-03T10:00:00+07:00",
          items: [
            {
              productName: "Applecano",
              categoryName: "Minuman",
              qty: 1,
              lineTotal: 20000,
            },
            {
              productName: "Nasi Goreng",
              categoryName: "Makanan",
              qty: 1,
              lineTotal: 30000,
            },
          ],
        },
        {
          status: "served",
          total: 32000,
          createdAt: "2026-12-04T12:00:00+07:00",
          items: [
            {
              productName: "Ayam Bakar",
              categoryName: "Makanan",
              qty: 1,
              lineTotal: 32000,
            },
          ],
        },
      ],
      "desc",
      { categoryName: "Minuman" }
    );

    assert.equal(res.days.length, 1);
    assert.equal(res.days[0]?.dateYmd, "2026-12-03");
    assert.equal(res.days[0]?.paidBillsCount, 1);
    assert.equal(res.days[0]?.totalQty, 1);
    assert.equal(res.days[0]?.totalPayment, 18000);
    assert.equal(res.grandTotalPayment, 18000);
  });
});
