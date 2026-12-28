import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  UNCATEGORIZED_MENU_LABEL,
  buildMenuCategoryLookup,
  buildOutletAccountOptions,
  filterTransactionsByAccount,
  filterVoidRecordsByAccount,
  matchesMenuSalesFilter,
  summarizeMenuSalesFromOrders,
  summarizeTransactionsSummary,
  type TransactionSummaryInput,
} from "../transactions.ts";

const SAMPLE_TRANSACTIONS: TransactionSummaryInput[] = [
  {
    id: "ord-1",
    status: "paid",
    total: 233000,
    discount: 0,
    cashierId: "kasir-1",
    paymentMethod: "cash",
    paidAt: "2026-12-01T10:16:00.000Z",
    refund: null,
  },
  {
    id: "ord-2",
    status: "served",
    total: 120000,
    discount: 10000,
    cashierId: "kasir-1",
    paymentMethod: "qris",
    paidAt: "2026-12-01T11:00:00.000Z",
    refund: null,
  },
  {
    id: "ord-3",
    status: "cancelled",
    total: 50000,
    discount: 0,
    cashierId: "kasir-1",
    paymentMethod: "cash",
    paidAt: "2026-12-01T11:15:00.000Z",
    refund: { amount: 50000 },
  },
  {
    id: "ord-4",
    status: "paid",
    total: 90000,
    discount: 5000,
    cashierId: "kasir-2",
    paymentMethod: "qris",
    paidAt: "2026-12-01T12:00:00.000Z",
    refund: null,
  },
  {
    id: "ord-5",
    status: "pending",
    total: 40000,
    discount: 0,
    cashierId: null,
    paymentMethod: null,
    paidAt: null,
    refund: null,
  },
];

describe("src/lib/transactions.ts", () => {
  it("menghitung ringkasan penjualan seluruh outlet dan per akun kasir untuk cocokan", () => {
    const allSummary = summarizeTransactionsSummary(
      SAMPLE_TRANSACTIONS,
      "Hari Ini (WIB)"
    );
    assert.deepEqual(allSummary, {
      periodLabel: "Hari Ini (WIB)",
      totalOrdersCount: 5,
      paidOrdersCount: 4,
      cancelledOrdersCount: 1,
      entertainOrdersCount: 0,
      entertainTotal: 0,
      grossSales: 493000,
      totalDiscount: 15000,
      totalRefund: 50000,
      netSales: 443000,
      cashGrossSales: 283000,
      qrisGrossSales: 210000,
      cashNetSales: 233000,
      qrisNetSales: 210000,
    });

    const kasir1Rows = filterTransactionsByAccount(SAMPLE_TRANSACTIONS, "kasir-1");
    assert.equal(kasir1Rows.length, 3);
    const kasir1Summary = summarizeTransactionsSummary(
      kasir1Rows,
      "Hari Ini (WIB)"
    );
    assert.deepEqual(kasir1Summary, {
      periodLabel: "Hari Ini (WIB)",
      totalOrdersCount: 3,
      paidOrdersCount: 3,
      cancelledOrdersCount: 1,
      entertainOrdersCount: 0,
      entertainTotal: 0,
      grossSales: 403000,
      totalDiscount: 10000,
      totalRefund: 50000,
      netSales: 353000,
      cashGrossSales: 283000,
      qrisGrossSales: 120000,
      cashNetSales: 233000,
      qrisNetSales: 120000,
    });
  });

  it("mengecualikan bill QRIS yang sudah divoid dari qrisNetSales (cocokan EDC)", () => {
    const qrisVoidSummary = summarizeTransactionsSummary(
      [
        {
          id: "qris-void-308",
          status: "cancelled",
          total: 308000,
          discount: 0,
          cashierId: "kasir-1",
          paymentMethod: "qris",
          paidAt: "2026-12-28T01:00:00.000Z",
          refund: { amount: 308000 },
        },
        {
          id: "qris-valid-244",
          status: "paid",
          total: 244000,
          discount: 0,
          cashierId: "kasir-1",
          paymentMethod: "qris",
          paidAt: "2026-12-28T01:05:00.000Z",
          refund: null,
        },
      ],
      "Hari Ini (WIB)"
    );
    assert.equal(qrisVoidSummary.grossSales, 552000);
    assert.equal(qrisVoidSummary.totalRefund, 308000);
    assert.equal(qrisVoidSummary.netSales, 244000);
    assert.equal(qrisVoidSummary.qrisNetSales, 244000);
    assert.equal(qrisVoidSummary.cashNetSales, 0);
  });

  it("memisahkan order Entertain (Non-Kas) dan menghitung refund per item tanpa double deduction", () => {
    const summary = summarizeTransactionsSummary(
      [
        {
          id: "ent-1",
          status: "paid",
          total: 85000,
          discount: 0,
          cashierId: "kasir-1",
          paymentMethod: null,
          paidAt: "2026-12-04T02:00:00.000Z",
          isEntertain: true,
          refund: null,
        },
        {
          id: "partial-void-1",
          status: "paid",
          total: 75000, // awal 100rb, 1 item 25rb dibatalkan
          discount: 0,
          cashierId: "kasir-1",
          paymentMethod: "cash",
          paidAt: "2026-12-04T03:00:00.000Z",
          isEntertain: false,
          refund: { amount: 25000 },
        },
      ],
      "Hari Ini"
    );

    assert.equal(summary.entertainOrdersCount, 1);
    assert.equal(summary.entertainTotal, 85000);
    assert.equal(summary.paidOrdersCount, 1);
    assert.equal(summary.grossSales, 100000);
    assert.equal(summary.totalRefund, 25000);
    assert.equal(summary.netSales, 75000);
  });

  it("menyaring catatan pembatalan/void sesuai pelaku atau pemroses pembayaran order", () => {
    const orderCashierMap = new Map<string, string | null>([
      ["ord-3", "kasir-1"],
      ["ord-4", "kasir-2"],
    ]);
    const voids = [
      { id: "v-1", orderId: "ord-3", actorUserId: "owner-1" },
      { id: "v-2", orderId: "ord-4", actorUserId: "kasir-2" },
    ];

    assert.equal(filterVoidRecordsByAccount(voids, "all", orderCashierMap).length, 2);
    assert.deepEqual(
      filterVoidRecordsByAccount(voids, "kasir-1", orderCashierMap).map(
        (v) => v.id
      ),
      ["v-1"]
    );
    assert.deepEqual(
      filterVoidRecordsByAccount(voids, "owner-1", orderCashierMap).map(
        (v) => v.id
      ),
      ["v-1"]
    );
  });

  it("hanya menyertakan akun milik outlet terpilih pada dropdown cocokan kasir", () => {
    const profiles = [
      {
        id: "k-a2",
        fullName: "Kasir Zeta",
        role: "cashier",
        outletId: "outlet-a",
        isActive: true,
        deletedAt: null,
      },
      {
        id: "k-a1",
        fullName: "Kasir Alpha",
        role: "cashier",
        outletId: "outlet-a",
        isActive: true,
        deletedAt: null,
      },
      {
        id: "w-a1",
        fullName: "Pelayan Outlet A",
        role: "waiter",
        outletId: "outlet-a",
        isActive: true,
        deletedAt: null,
      },
      {
        id: "k-inactive",
        fullName: "Kasir Nonaktif",
        role: "cashier",
        outletId: "outlet-a",
        isActive: false,
        deletedAt: null,
      },
      {
        id: "k-b1",
        fullName: "Kasir Outlet B",
        role: "cashier",
        outletId: "outlet-b",
        isActive: true,
        deletedAt: null,
      },
      {
        id: "owner-holding",
        fullName: "Fauzi Owner",
        role: "owner",
        outletId: null,
        isActive: true,
        deletedAt: null,
      },
    ];

    // Tanpa transaksi owner di Outlet A, dropdown Outlet A hanya berisi akun aktif Outlet A
    const outletAOnly = buildOutletAccountOptions({
      profiles,
      selectedOutletId: "outlet-a",
      transactionActorIds: new Set(["k-a1"]),
    });
    assert.deepEqual(
      outletAOnly.map((o) => o.id),
      ["k-a1", "k-a2", "w-a1"]
    );

    // Jika owner tercatat memproses order/void di Outlet A, owner ikut tampil agar bisa dicocokkan
    const outletAWithOwner = buildOutletAccountOptions({
      profiles,
      selectedOutletId: "outlet-a",
      transactionActorIds: new Set(["k-a1", "owner-holding"]),
    });
    assert.deepEqual(
      outletAWithOwner.map((o) => o.id),
      ["k-a1", "k-a2", "owner-holding", "w-a1"]
    );
  });

  it("mengkalkulasi Penjualan Berdasarkan Menu dari Total Bill tanpa selisih dan mengecualikan Entertain", () => {
    const breakdown = summarizeMenuSalesFromOrders([
      {
        status: "paid",
        isEntertain: false,
        total: 475000, // misal diskon bill 25.000 dari 500.000
        items: [
          {
            productName: "Katsu Dabu Rice (Sambal Pisah)",
            qty: 20,
            lineTotal: 500000,
          },
        ],
      },
      {
        status: "served",
        isEntertain: false,
        total: 275000, // 12 porsi Steak Barbeque total 275.000 -> avg 22.916
        items: [
          {
            productName: "Steak Barbeque",
            qty: 12,
            lineTotal: 300000,
          },
        ],
      },
      {
        status: "paid",
        isEntertain: false,
        total: 100000, // bill gabungan 2 item tidak habis dibagi 3
        items: [
          { productName: "Belanak Goreng", qty: 1, lineTotal: 33333 },
          { productName: "Ayam Bakar", qty: 1, lineTotal: 66667 },
        ],
      },
      {
        status: "paid",
        isEntertain: true,
        total: 80000,
        items: [{ productName: "Matcha Signature", qty: 2, lineTotal: 80000 }],
      },
    ]);

    assert.equal(breakdown.paidBillsCount, 3);
    assert.equal(breakdown.totalPayment, 850000);
    assert.equal(breakdown.entertainQty, 2);
    assert.equal(breakdown.entertainAmount, 80000);

    const sumMenuTotals = breakdown.items.reduce(
      (sum, row) => sum + row.totalBillAmount,
      0
    );
    assert.equal(sumMenuTotals, breakdown.totalPayment);

    const katsu = breakdown.items.find((i) =>
      i.productName.includes("Katsu Dabu Rice")
    );
    assert.equal(katsu?.avgUnitPrice, 23750);
    assert.equal(katsu?.totalBillAmount, 475000);

    const steak = breakdown.items.find((i) => i.productName === "Steak Barbeque");
    assert.equal(steak?.avgUnitPrice, 22916);
    assert.equal(steak?.totalBillAmount, 275000);
  });

  it("memetakan kategori menu sesuai sort_order dan menyaring penjualan per kategori secara akurat", () => {
    const lookup = buildMenuCategoryLookup({
      categories: [
        { id: "c-mkn", name: "Makanan", sort_order: 2, is_active: true, deleted_at: null },
        { id: "c-kopi", name: "Coffee", sort_order: 1, is_active: true, deleted_at: null },
        { id: "c-old", name: "Promo Lama", sort_order: 3, is_active: false, deleted_at: "2026-11-01T00:00:00Z" },
      ],
      products: [
        { id: "p-1", category_id: "c-kopi" },
        { id: "p-2", category_id: "c-mkn" },
        { id: "p-3", category_id: "c-old" },
        { id: "p-4", category_id: null },
      ],
    });

    assert.deepEqual(lookup.orderedCategoryNames, ["Coffee", "Makanan"]);
    assert.equal(lookup.categoryNameByProductId.get("p-1"), "Coffee");
    assert.equal(lookup.categoryNameByProductId.get("p-3"), "Promo Lama");
    assert.equal(lookup.categoryNameByProductId.get("p-4"), undefined);

    const summary = summarizeMenuSalesFromOrders(
      [
        {
          status: "paid",
          total: 50000,
          items: [
            {
              productName: "Applecano",
              categoryName: lookup.categoryNameByProductId.get("p-1"),
              qty: 1,
              lineTotal: 20000,
            },
            {
              productName: "Ayam Bakar",
              categoryName: lookup.categoryNameByProductId.get("p-2"),
              qty: 1,
              lineTotal: 30000,
            },
          ],
        },
        {
          status: "served",
          total: 15000,
          items: [
            {
              productName: "Kerupuk",
              categoryName: lookup.categoryNameByProductId.get("p-4") ?? null,
              qty: 3,
              lineTotal: 15000,
            },
          ],
        },
      ],
      { preferredCategoryOrder: lookup.orderedCategoryNames }
    );

    assert.deepEqual(summary.categories, [
      "Coffee",
      "Makanan",
      UNCATEGORIZED_MENU_LABEL,
    ]);

    const coffeeOnly = summary.items.filter((it) =>
      matchesMenuSalesFilter(it, { categoryName: "Coffee" })
    );
    assert.equal(coffeeOnly.length, 1);
    assert.equal(coffeeOnly[0]?.productName, "Applecano");
    assert.equal(coffeeOnly[0]?.totalBillAmount, 20000);

    const uncatOnly = summary.items.filter((it) =>
      matchesMenuSalesFilter(it, { categoryName: UNCATEGORIZED_MENU_LABEL })
    );
    assert.equal(uncatOnly.length, 1);
    assert.equal(uncatOnly[0]?.totalQty, 3);
    assert.equal(uncatOnly[0]?.totalBillAmount, 15000);
  });
});
