import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  SHIFT_EXPENSE_CATEGORIES,
  buildDefaultShiftDraft,
  buildDefaultShiftExpenseCategoryOptions,
  buildShiftClosingEscPosInputData,
  buildShiftClosingJournalRows,
  calculateShiftCashSummary,
  computeMissingHistoricalShiftJournals,
  filterBookkeepingEntriesForShiftWindow,
  formatTransferBookkeepingDescription,
  getDefaultMonthToDateRangeWIB,
  getDefaultTodayRangeWIB,
  groupShiftCashAdjustmentsByDate,
  groupTransferBookkeepingByDate,
  isValidExpenseCategoryName,
  isValidShiftExpenseCategory,
  mapShiftExpenseCategoryToAccounting,
  mergeShiftCashAdjustments,
  normalizeShiftDraftRow,
  parseTransferBookkeepingDescription,
  pickCashierPrinterStation,
  reconcileClosedShiftReportsWithBookkeeping,
  reconcileClosedShiftReportsWithOrders,
  summarizeShiftBookkeepingEntries,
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

  it("mengecualikan bill QRIS yang di-void dari hitung QRIS (EDC) dan tidak memotong kas laci tunai", () => {
    const metrics = summarizeShiftOrderFinancials([
      {
        status: "cancelled",
        source: "cashier",
        paidAt: "2026-12-28T01:00:00.000Z",
        hasRecordedPayment: true,
        paymentMethod: "qris",
        subtotal: 308000,
        discount: 0,
        serviceAmount: 0,
        taxAmount: 0,
        total: 308000,
        refundAmount: 308000,
      },
      {
        status: "paid",
        source: "cashier",
        paidAt: "2026-12-28T01:10:00.000Z",
        hasRecordedPayment: true,
        paymentMethod: "qris",
        subtotal: 244000,
        discount: 0,
        serviceAmount: 0,
        taxAmount: 0,
        total: 244000,
        refundAmount: 0,
      },
      {
        status: "paid",
        source: "customer_qr",
        paidAt: "2026-12-28T01:15:00.000Z",
        hasRecordedPayment: true,
        paymentMethod: "qris",
        subtotal: 75000, // awal 100rb, void 1 item 25rb
        discount: 0,
        serviceAmount: 0,
        taxAmount: 0,
        total: 75000,
        refundAmount: 25000,
      },
      {
        status: "cancelled",
        source: "cashier",
        paidAt: "2026-12-28T01:20:00.000Z",
        hasRecordedPayment: true,
        paymentMethod: "split",
        splitCashAmount: 50000,
        splitQrisAmount: 100000,
        subtotal: 150000,
        discount: 0,
        serviceAmount: 0,
        taxAmount: 0,
        total: 150000,
        refundAmount: 150000,
      },
    ]);

    // Bill void 308rb & porsi QRIS split void 100rb TIDAK boleh masuk hitungan QRIS -> 244rb + 75rb = 319rb (2 order)
    assert.equal(metrics.qrisRevenue, 319000);
    assert.equal(metrics.qrisOrderCount, 2);
    // Hanya porsi tunai split void (50rb) yang masuk & direfund di laci (neto 0), void QRIS tidak memotong kas laci
    assert.equal(metrics.cashRevenue, 50000);
    assert.equal(metrics.cashRefundTotal, 50000);
    assert.equal(metrics.netSales, 319000);

    const closing = calculateShiftCashSummary({
      openingCash: 500000,
      cashRevenue: metrics.cashRevenue,
      cashRefundTotal: metrics.cashRefundTotal,
      incomes: [],
      expenses: [],
    });
    assert.equal(closing.expectedClosingCash, 500000);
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

  it("membentuk default draft kas awal 0 dan menormalisasi draft tersimpan tanpa item rusak", () => {
    const def = buildDefaultShiftDraft({
      defaultInCashierName: "Kasir Pagi",
      defaultOutCashierName: "Kasir Sore",
      defaultStartIso: "2026-12-02T00:00:00.000Z",
    });
    assert.equal(def.openingCash, 0);
    assert.equal(def.actualClosingCash, null);
    assert.deepEqual(def.incomes, []);
    assert.deepEqual(def.expenses, []);

    const normalized = normalizeShiftDraftRow(
      {
        shift_in_cashier_name: "Budi",
        opening_cash: 150000,
        actual_closing_cash: null,
        incomes: [
          { id: "i1", itemName: "Modal Receh", qtyLabel: "1x", amount: 50000 },
          { id: "bad", itemName: "", amount: -10 },
        ],
        expenses: [
          {
            id: "e1",
            category: "Operasional Bahan Bar",
            itemName: "Es Batu",
            qtyLabel: "2 bar",
            amount: 20000,
          },
          {
            id: "e-custom",
            category: "Listrik & Air",
            itemName: "Token PLN",
            qtyLabel: "1x",
            amount: 100000,
          },
          {
            id: "bad-cat",
            category: "",
            itemName: "Salah",
            qtyLabel: "1x",
            amount: 5000,
          },
        ],
        updated_at: "2026-12-02T03:00:00.000Z",
      },
      def,
      "Budi"
    );

    assert.equal(normalized.shiftInCashierName, "Budi");
    assert.equal(normalized.openingCash, 150000);
    assert.equal(normalized.actualClosingCash, null);
    assert.equal(normalized.incomes.length, 1);
    assert.equal(normalized.expenses.length, 2);
    assert.equal(normalized.expenses[1]?.category, "Listrik & Air");
    assert.equal(normalized.updatedByName, "Budi");
  });

  it("mendukung kategori pengeluaran dinamis kustom per cabang termasuk TF", () => {
    const defaults = buildDefaultShiftExpenseCategoryOptions();
    assert.equal(defaults.length, 7);
    assert.equal(isValidExpenseCategoryName("Listrik & Air"), true);
    assert.equal(isValidExpenseCategoryName("   "), false);

    const parsedCustomTf = parseTransferBookkeepingDescription(
      "[TF - Listrik & Air] Tagihan listrik bulan Desember"
    );
    assert.deepEqual(parsedCustomTf, {
      category: "Listrik & Air",
      description: "Tagihan listrik bulan Desember",
    });

    const summary = summarizeShiftExpensesByCategory(
      [
        { category: "Listrik & Air", amount: 250000 },
        { category: "Bahan Packaging", amount: 50000 },
      ],
      ["Bahan Packaging", "Listrik & Air"]
    );
    assert.deepEqual(summary, [
      { category: "Bahan Packaging", count: 1, totalAmount: 50000 },
      { category: "Listrik & Air", count: 1, totalAmount: 250000 },
    ]);
  });

  it("mengecualikan order Entertain dari kas laci dan menghitung refund per item dengan akurat", () => {
    const metrics = summarizeShiftOrderFinancials([
      {
        status: "paid",
        source: "cashier",
        paidAt: "2026-12-04T02:00:00.000Z",
        hasRecordedPayment: false,
        paymentMethod: "cash",
        isEntertain: true,
        subtotal: 80000,
        discount: 0,
        serviceAmount: 0,
        taxAmount: 0,
        total: 80000,
        refundAmount: 0,
      },
      {
        status: "paid",
        source: "cashier",
        paidAt: "2026-12-04T03:00:00.000Z",
        hasRecordedPayment: true,
        paymentMethod: "cash",
        isEntertain: false,
        subtotal: 75000,
        discount: 0,
        serviceAmount: 0,
        taxAmount: 0,
        total: 75000,
        refundAmount: 25000,
      },
    ]);

    assert.equal(metrics.entertainCount, 1);
    assert.equal(metrics.entertainTotal, 80000);
    assert.equal(metrics.cashRevenue, 100000);
    assert.equal(metrics.cashRefundTotal, 25000);
    assert.equal(metrics.netSales, 75000);
  });

  it("mengelompokkan pembukuan TF per hari dengan Sub Total harian & Grand Total akumulasi bertahap", () => {
    const mtd = getDefaultMonthToDateRangeWIB(new Date("2026-12-14T10:00:00+07:00"));
    assert.deepEqual(mtd, {
      startDate: "2026-12-01",
      endDate: "2026-12-14",
    });

    const summary = groupTransferBookkeepingByDate([
      {
        id: "tf-1",
        journalNo: "JV-TF-20261201-0001",
        entryDate: "2026-12-01",
        category: "Operasional Bahan Kitchen",
        description: "Beras 25kg",
        amount: 350000,
        createdAt: "2026-12-01T04:00:00Z",
        actorName: "Kasir A",
      },
      {
        id: "tf-2",
        journalNo: "JV-TF-20261214-0001",
        entryDate: "2026-12-14",
        category: "Operasional Bahan Bar",
        description: "Susu UHT",
        amount: 240000,
        createdAt: "2026-12-14T05:00:00Z",
        actorName: "Kasir B",
      },
      {
        id: "tf-3",
        journalNo: "JV-TF-20261214-0002",
        entryDate: "2026-12-14",
        category: "Listrik & Air",
        description: "Token Listrik",
        amount: 200000,
        createdAt: "2026-12-14T06:00:00Z",
        actorName: "Kasir B",
      },
    ]);

    assert.equal(summary.daysCount, 2);
    assert.equal(summary.totalCount, 3);
    assert.equal(summary.grandTotal, 790000);
    assert.equal(summary.dailyGroups[0]?.entryDate, "2026-12-14");
    assert.equal(summary.dailyGroups[0]?.dailySubtotal, 440000);
    assert.equal(summary.dailyGroups[1]?.entryDate, "2026-12-01");
    assert.equal(summary.dailyGroups[1]?.dailySubtotal, 350000);
  });

  it("memilih station printer kasir aktif dan menyusun input ESC/POS Closing Shift dari laporan tersimpan", () => {
    const picked = pickCashierPrinterStation([
      { id: "st-bar", stationRole: "bar", isActive: true, deletedAt: null },
      { id: "st-old", stationRole: "cashier", isActive: true, deletedAt: "2026-12-01T00:00:00Z" },
      { id: "st-kasir", stationRole: "cashier", isActive: true, deletedAt: null },
    ]);
    assert.equal(picked?.id, "st-kasir");

    const escPosInput = buildShiftClosingEscPosInputData(
      {
        reportNo: "SHIFT-20261204-7569",
        outletName: "LATTE SPACE",
        outletAddress: null,
        shiftInCashierName: "Fauzi Adiadi",
        shiftOutCashierName: "Fauzi Adiadi",
        shiftStartIso: "2026-12-04T00:00:00.000Z",
        shiftEndIso: "2026-12-04T15:47:00.000Z",
        openingCash: 6000,
        actualClosingCash: 2329000,
        cashDifference: 0,
        closingNotes: "Laci kasir diserahkan dalam kondisi baik.",
        incomes: [],
        expenses: [
          {
            id: "e-1",
            category: "Operasional Floor/Kasir",
            itemName: "Es Batu",
            qtyLabel: "3 bal",
            amount: 95000,
          },
        ],
        metrics: {
          shiftStartIso: "2026-12-04T00:00:00.000Z",
          shiftEndIso: "2026-12-04T15:47:00.000Z",
          cashRevenue: 2429000,
          qrisRevenue: 0,
          cashRefundTotal: 11000,
          netSales: 2418000,
          paidOrders: new Array(35).fill({}),
        },
      },
      "58mm"
    );

    assert.equal(escPosInput.reportNo, "SHIFT-20261204-7569");
    assert.equal(escPosInput.paperSize, "58mm");
    assert.equal(escPosInput.paidOrdersCount, 35);
    assert.equal(escPosInput.totalExpenses, 95000);
    assert.equal(escPosInput.expectedClosingCash, 2329000);
  });

  it("mengembalikan rentang tanggal Hari Ini WIB dan mengelompokkan riwayat pemasukan & pengeluaran shift per tanggal", () => {
    const sampleDate = new Date("2026-12-14T20:00:00+07:00");
    assert.deepEqual(getDefaultTodayRangeWIB(sampleDate), {
      startDate: "2026-12-14",
      endDate: "2026-12-14",
    });

    const closedShifts = [
      {
        reportNo: "SHIFT-20261214-0001",
        shiftStartIso: "2026-12-14T01:00:00.000Z", // 08:00 WIB
        shiftEndIso: "2026-12-14T08:00:00.000Z", // 15:00 WIB (2026-12-14)
        closedAtIso: "2026-12-14T08:05:00.000Z",
        shiftInCashierName: "Kasir Pagi",
        shiftOutCashierName: "Kasir Pagi",
        incomes: [
          {
            id: "inc-closed-14",
            itemName: "Tambah Modal Receh",
            qtyLabel: "1x",
            amount: 50000,
          },
        ],
        expenses: [
          {
            id: "exp-closed-14",
            category: "Operasional Floor/Kasir",
            itemName: "Es Batu",
            qtyLabel: "2 bal",
            amount: 30000,
          },
        ],
      },
      {
        reportNo: "SHIFT-20261213-0002",
        shiftStartIso: "2026-12-13T09:00:00.000Z",
        shiftEndIso: "2026-12-13T15:00:00.000Z", // 22:00 WIB (2026-12-13)
        closedAtIso: "2026-12-13T15:05:00.000Z",
        shiftInCashierName: "Kasir Sore",
        shiftOutCashierName: "Kasir Malam",
        incomes: [
          {
            id: "inc-closed-13",
            itemName: "Setoran Tunai Titipan",
            qtyLabel: "1x",
            amount: 100000,
          },
        ],
        expenses: [
          {
            id: "exp-closed-13",
            category: "Operasional Bahan Kitchen",
            itemName: "Gas LPG 3kg",
            qtyLabel: "1 tabung",
            amount: 22000,
          },
        ],
      },
    ];

    const activeDraft = {
      shiftStartIso: "2026-12-14T08:30:00.000Z",
      shiftEndIso: null,
      updatedAt: "2026-12-14T11:00:00.000Z", // 18:00 WIB (2026-12-14)
      shiftInCashierName: "Kasir Sore",
      shiftOutCashierName: "Kasir Sore",
      incomes: [
        {
          id: "inc-draft-14",
          itemName: "Selisih Tukar Uang",
          qtyLabel: "1x",
          amount: 25000,
        },
      ],
      expenses: [
        {
          id: "exp-draft-14",
          category: "Operasional Bahan Kitchen",
          itemName: "Sayur Segar",
          qtyLabel: "2 ikat",
          amount: 18000,
        },
      ],
    };

    // Filter hanya Hari Ini (2026-12-14)
    const todayIncomes = groupShiftCashAdjustmentsByDate({
      kind: "income",
      closedShifts,
      activeDraft,
      startDate: "2026-12-14",
      endDate: "2026-12-14",
    });
    assert.equal(todayIncomes.daysCount, 1);
    assert.equal(todayIncomes.totalCount, 2);
    assert.equal(todayIncomes.draftTotal, 25000);
    assert.equal(todayIncomes.closedTotal, 50000);
    assert.equal(todayIncomes.grandTotal, 75000);
    assert.equal(todayIncomes.dailyGroups[0]?.entries[0]?.sourceStatus, "draft");

    // Filter rentang multi-hari (2026-12-13 s/d 2026-12-14) untuk pengeluaran
    const multiExpenses = groupShiftCashAdjustmentsByDate({
      kind: "expense",
      closedShifts,
      activeDraft,
      startDate: "2026-12-13",
      endDate: "2026-12-14",
    });
    assert.equal(multiExpenses.daysCount, 2);
    assert.equal(multiExpenses.totalCount, 3);
    assert.equal(multiExpenses.grandTotal, 70000);
    assert.equal(multiExpenses.dailyGroups[0]?.entryDate, "2026-12-14");
    assert.equal(multiExpenses.dailyGroups[0]?.dailySubtotal, 48000);
    assert.equal(multiExpenses.dailyGroups[1]?.entryDate, "2026-12-13");
    assert.equal(multiExpenses.dailyGroups[1]?.dailySubtotal, 22000);
    assert.equal(multiExpenses.categorySummary.length, 2);
  });

  it("memisahkan pembukuan tunai vs transfer serta menyinkronkannya ke ekspektasi kas laci", () => {
    const breakdown = summarizeShiftBookkeepingEntries([
      {
        id: "bk-1",
        journalNo: "JV-IN-1",
        entryDate: "2026-12-23",
        direction: "income",
        method: "cash",
        category: "Reservasi / Event",
        description: "DP Event Tunai",
        amount: 150000,
        createdAt: "2026-12-23T04:00:00.000Z",
        actorName: "Kasir A",
      },
      {
        id: "bk-2",
        journalNo: "JV-IN-2",
        entryDate: "2026-12-23",
        direction: "income",
        method: "transfer",
        category: "Reservasi / Event",
        description: "Pelunasan Event TF",
        amount: 350000,
        createdAt: "2026-12-23T04:30:00.000Z",
        actorName: "Kasir A",
      },
      {
        id: "bk-3",
        journalNo: "JV-OUT-1",
        entryDate: "2026-12-23",
        direction: "expense",
        method: "cash",
        category: "Operasional Floor/Kasir",
        description: "Galon Air",
        amount: 20000,
        createdAt: "2026-12-23T05:00:00.000Z",
        actorName: "Kasir A",
      },
      {
        id: "bk-4",
        journalNo: "JV-TF-1",
        entryDate: "2026-12-23",
        direction: "expense",
        method: "transfer",
        category: "Listrik, Air & Gas",
        description: "Token Listrik",
        amount: 200000,
        createdAt: "2026-12-23T06:00:00.000Z",
        actorName: "Owner",
      },
    ]);

    assert.equal(breakdown.totalCashIncome, 150000);
    assert.equal(breakdown.totalTransferIncome, 350000);
    assert.equal(breakdown.totalCashExpense, 20000);
    assert.equal(breakdown.totalTransferExpense, 200000);

    const summary = calculateShiftCashSummary({
      openingCash: 100000,
      cashRevenue: 500000,
      cashRefundTotal: 0,
      incomes: [],
      expenses: [],
      bookkeepingCashInTotal: breakdown.totalCashIncome,
      bookkeepingCashOutTotal: breakdown.totalCashExpense,
    });

    // 100.000 + 500.000 + 150.000 - 20.000 = 730.000 (TF non-laci tidak mengubah laci)
    assert.equal(summary.expectedClosingCash, 730000);
    assert.equal(summary.cashDifference, 0);
  });

  it("membangun jurnal pengeluaran (JV-SHF) & pemasukan (JV-SHF-IN) serta backfill shift lama secara idempoten", () => {
    const built = buildShiftClosingJournalRows({
      outletId: "outlet-1",
      reportNo: "SHIFT-20261224-1234",
      entryDateWib: "2026-12-24",
      createdBy: "user-kasir",
      incomes: [
        { id: "in-1", itemName: "Titipan Dana Event", qtyLabel: "1x", amount: 120000 },
      ],
      expenses: [
        {
          id: "ex-1",
          category: "Operasional Bahan Kitchen",
          itemName: "Minyak Goreng",
          qtyLabel: "2 ltr",
          amount: 40000,
        },
        {
          id: "ex-2",
          category: "Gaji Staff",
          itemName: "Upah Part Time",
          qtyLabel: "1 hari",
          amount: 85000,
        },
      ],
    });

    assert.equal(built.length, 3);
    assert.equal(built[0]?.journal_no, "JV-SHF-224-1234-1");
    assert.equal(built[0]?.credit_account, "Kas Tunai (Laci Shift)");
    assert.equal(built[1]?.source_type, "expense_salary");
    assert.equal(built[2]?.journal_no, "JV-SHF-IN-224-1234-1");
    assert.equal(built[2]?.debit_account, "Kas Tunai (Laci Shift)");
    assert.equal(built[2]?.source_type, "other_income");
    assert.equal(built[2]?.amount, 120000);

    const missing = computeMissingHistoricalShiftJournals({
      reports: [
        {
          outletId: "outlet-1",
          reportNo: "SHIFT-20261220-0001",
          closedAtIso: "2026-12-20T15:00:00.000Z",
          closedByUserId: "user-1",
          incomes: [{ id: "i1", itemName: "Tambah Modal Laci", qtyLabel: "1x", amount: 50000 }],
          expenses: [{ id: "e1", category: "Transportasi", itemName: "Bensin Kurir", qtyLabel: "1x", amount: 30000 }],
        },
        {
          outletId: "outlet-1",
          reportNo: "SHIFT-20261222-0002",
          closedAtIso: "2026-12-22T14:00:00.000Z",
          closedByUserId: "user-1",
          incomes: [{ id: "i2", itemName: "Uang Masuk Lainnya", qtyLabel: "1x", amount: 75000 }],
          expenses: [{ id: "e2", category: "Operasional Floor/Kasir", itemName: "Kertas Struk", qtyLabel: "2x", amount: 25000 }],
        },
      ],
      existingJournals: [
        // Shift 20261222-0002 pengeluarannya sudah ada, tinggal pemasukannya yang belum
        {
          outlet_id: "outlet-1",
          journal_no: "JV-SHF-222-0002-1",
          reference_id: "SHIFT-20261222-0002",
        },
      ],
      fallbackUserId: "owner-1",
    });

    // Shift 0001: 1 expense + 1 income; Shift 0002: hanya 1 income (expense tidak ganda)
    assert.equal(missing.length, 3);
    assert.equal(missing.filter((r) => r.reference_id === "SHIFT-20261222-0002").length, 1);
    assert.equal(
      missing.find((r) => r.reference_id === "SHIFT-20261222-0002")?.journal_no,
      "JV-SHF-IN-222-0002-1"
    );

    // Pastikan eksekusi ulang setelah disisipkan menghasilkan 0 baris (idempoten)
    const rerun = computeMissingHistoricalShiftJournals({
      reports: [
        {
          outletId: "outlet-1",
          reportNo: "SHIFT-20261220-0001",
          closedAtIso: "2026-12-20T15:00:00.000Z",
          closedByUserId: "user-1",
          incomes: [{ id: "i1", itemName: "Tambah Modal Laci", qtyLabel: "1x", amount: 50000 }],
          expenses: [{ id: "e1", category: "Transportasi", itemName: "Bensin Kurir", qtyLabel: "1x", amount: 30000 }],
        },
      ],
      existingJournals: missing.map((m) => ({
        outlet_id: m.outlet_id,
        journal_no: m.journal_no,
        reference_id: m.reference_id,
      })),
      fallbackUserId: "owner-1",
    });
    assert.equal(rerun.length, 0);

    // Pastikan tidak bentrok journal_no global jika outlet berbeda punya suffix reportNo yang sama
    const crossOutlet = computeMissingHistoricalShiftJournals({
      reports: [
        {
          outletId: "aaaa1111-0000-0000-0000-000000000001",
          reportNo: "SHIFT-20261224-9999",
          closedAtIso: "2026-12-24T15:00:00.000Z",
          closedByUserId: "user-1",
          expenses: [
            {
              id: "ex-o1",
              category: "Transportasi",
              itemName: "Ongkir Cabang A",
              qtyLabel: "1x",
              amount: 15000,
            },
          ],
        },
        {
          outletId: "bbbb2222-0000-0000-0000-000000000002",
          reportNo: "SHIFT-20261224-9999",
          closedAtIso: "2026-12-24T16:00:00.000Z",
          closedByUserId: "user-2",
          expenses: [
            {
              id: "ex-o2",
              category: "Transportasi",
              itemName: "Ongkir Cabang B",
              qtyLabel: "1x",
              amount: 20000,
            },
          ],
        },
      ],
      existingJournals: [],
      fallbackUserId: "owner-1",
    });
    assert.equal(crossOutlet.length, 2);
    assert.notEqual(crossOutlet[0]?.journal_no, crossOutlet[1]?.journal_no);
    assert.equal(crossOutlet[1]?.journal_no, "JV-SHF-224-9999-1-BBBB");
  });

  it("menyertakan pembukuan inputan lampau berdasarkan entryDate WIB ke jendela shift dan merekonsiliasi riwayat laporan", () => {
    const entries = [
      {
        id: "bk-lampau-1",
        journalNo: "JV-OUT-20261224-001",
        entryDate: "2026-12-24",
        direction: "expense" as const,
        method: "cash" as const,
        category: "Operasional Cafe",
        description: "Pel lantai (input susulan)",
        amount: 15000,
        createdAt: "2026-12-25T00:35:00.000Z",
        actorName: "Kasir Latte",
      },
      {
        id: "bk-live-1",
        journalNo: "JV-OUT-20261224-002",
        entryDate: "2026-12-24",
        direction: "expense" as const,
        method: "cash" as const,
        category: "Operasional Bahan Bar",
        description: "Es batu",
        amount: 22000,
        createdAt: "2026-12-24T07:16:00.000Z",
        actorName: "Kasir Latte",
      },
      {
        id: "bk-other-day",
        journalNo: "JV-OUT-20261222-001",
        entryDate: "2026-12-22",
        direction: "expense" as const,
        method: "cash" as const,
        category: "Transportasi",
        description: "Ongkir 22 Des",
        amount: 50000,
        createdAt: "2026-12-22T08:00:00.000Z",
        actorName: "Kasir Latte",
      },
    ];

    // Jendela shift 24 Des WIB (00:00 - 22:56 WIB = 2026-12-23T17:00:00Z s/d 2026-12-24T15:56:00Z)
    const scoped = filterBookkeepingEntriesForShiftWindow(
      entries,
      "2026-12-23T17:00:00.000Z",
      "2026-12-24T15:56:00.000Z"
    );
    assert.deepEqual(
      scoped.map((e) => e.id),
      ["bk-lampau-1", "bk-live-1"]
    );

    const reports = [
      {
        reportNo: "SHIFT-20261224-8023",
        shiftStartIso: "2026-12-23T17:00:00.000Z",
        shiftEndIso: "2026-12-24T15:56:00.000Z",
        closedAtIso: "2026-12-24T15:56:00.000Z",
        openingCash: 71000,
        actualClosingCash: 2704000,
        expectedClosingCash: 2741000,
        cashDifference: -37000,
        incomes: [],
        expenses: [],
        totalBookkeepingCashIn: 0,
        totalBookkeepingCashOut: 0,
        bookkeepingCashInEntries: [],
        bookkeepingCashOutEntries: [],
        transferIncomeEntries: [],
        transferBookkeepingEntries: [],
        metrics: {
          cashRevenue: 2670000,
          cashRefundTotal: 0,
        },
      },
    ];

    const reconciled = reconcileClosedShiftReportsWithBookkeeping(
      reports,
      entries
    );
    assert.equal(reconciled[0]?.totalBookkeepingCashOut, 37000);
    // 71.000 + 2.670.000 - 37.000 = 2.704.000 -> pas!
    assert.equal(reconciled[0]?.expectedClosingCash, 2704000);
    assert.equal(reconciled[0]?.cashDifference, 0);
    assert.equal(reconciled[0]?.bookkeepingCashOutEntries?.length, 2);

    // Jalankan rekonsiliasi ulang dengan data yang sama -> tidak boleh terduplikasi
    const twice = reconcileClosedShiftReportsWithBookkeeping(reconciled, entries);
    assert.equal(twice[0]?.totalBookkeepingCashOut, 37000);
    assert.equal(twice[0]?.bookkeepingCashOutEntries?.length, 2);

    // Pastikan pembukuan Tunai digabung rapi ke Pemasukan Shift & Pengeluaran Shift
    const merged = mergeShiftCashAdjustments({
      incomes: [{ id: "in-1", itemName: "Modal Receh", qtyLabel: "1x", amount: 50000 }],
      expenses: [
        {
          id: "ex-1",
          category: "Operasional Floor/Kasir",
          itemName: "Plastik",
          qtyLabel: "1 pack",
          amount: 15000,
        },
      ],
      bookkeepingCashInEntries: [
        {
          id: "bk-in-1",
          journalNo: "JV-IN-001",
          category: "Reservasi / Event",
          description: "DP Meja",
          amount: 100000,
        },
      ],
      bookkeepingCashOutEntries: [
        {
          id: "bk-out-1",
          journalNo: "JV-OUT-001",
          category: "Operasional Cafe",
          description: "Pel Lantai",
          amount: 25000,
        },
      ],
    });
    assert.equal(merged.combinedIncomeCount, 2);
    assert.equal(merged.combinedIncomeTotal, 150000);
    assert.equal(merged.combinedExpenseCount, 2);
    assert.equal(merged.combinedExpenseTotal, 40000);
    assert.equal(merged.combinedExpenseCategorySummary.length, 2);
  });

  it("memindahkan snapshot Transfer lama pada riwayat laporan tertutup ke Kas Tunai saat jurnal sudah terkonversi", () => {
    const oldReport = {
      reportNo: "SHIFT-20261224-8023",
      shiftStartIso: "2026-12-23T17:00:00.000Z",
      shiftEndIso: "2026-12-24T15:56:00.000Z",
      closedAtIso: "2026-12-24T15:56:00.000Z",
      openingCash: 100000,
      actualClosingCash: 500000,
      expectedClosingCash: 500000,
      cashDifference: 0,
      incomes: [],
      expenses: [],
      totalBookkeepingCashIn: 0,
      totalBookkeepingCashOut: 0,
      bookkeepingCashInEntries: [],
      bookkeepingCashOutEntries: [],
      transferIncomeEntries: [],
      transferBookkeepingEntries: [
        {
          id: "tf-old-1",
          journalNo: "JV-TF-20261224-5935",
          entryDate: "2026-12-24",
          category: "Operasional Bahan Bar",
          description: "beli buku",
          amount: 100000,
          createdAt: "2026-12-24T08:00:00.000Z",
          actorName: "Kasir Latte",
        },
      ],
      metrics: {
        cashRevenue: 400000,
        cashRefundTotal: 0,
      },
    };

    const reconciled = reconcileClosedShiftReportsWithBookkeeping(
      [oldReport],
      [
        {
          id: "tf-old-1",
          journalNo: "JV-TF-20261224-5935",
          entryDate: "2026-12-24",
          direction: "expense",
          method: "cash",
          category: "Operasional Bahan Bar",
          description: "beli buku",
          amount: 100000,
          createdAt: "2026-12-24T08:00:00.000Z",
          actorName: "Kasir Latte",
        },
      ]
    );

    assert.equal(reconciled[0]?.transferBookkeepingEntries?.length, 0);
    assert.equal(reconciled[0]?.bookkeepingCashOutEntries?.length, 1);
    assert.equal(reconciled[0]?.totalBookkeepingCashOut, 100000);
    // 100.000 + 400.000 - 100.000 = 400.000
    assert.equal(reconciled[0]?.expectedClosingCash, 400000);
    assert.equal(reconciled[0]?.cashDifference, 100000);
  });

  it("merekonsiliasi otomatis snapshot Riwayat Closing Shift lama saat void QRIS dikoreksi tanpa mengubah audit_logs", () => {
    const oldSavedReport = {
      reportNo: "SHIFT-20261227-9001",
      shiftStartIso: "2026-12-27T00:00:00+07:00",
      shiftEndIso: "2026-12-27T22:00:00+07:00",
      closedAtIso: "2026-12-27T22:00:00+07:00",
      openingCash: 500000,
      cashRevenue: 200000,
      qrisRevenue: 552000, // snapshot lama masih mengikutkan void 308rb
      cashRefundTotal: 308000, // snapshot lama keliru memotong laci dari void QRIS
      expectedClosingCash: 392000, // 500rb + 200rb - 308rb
      actualClosingCash: 700000,
      cashDifference: 308000,
      incomes: [],
      expenses: [],
      totalBookkeepingCashIn: 0,
      totalBookkeepingCashOut: 0,
      metrics: {
        cashRevenue: 200000,
        qrisRevenue: 552000,
        cashRefundTotal: 308000,
        paidOrders: [{ id: "o1" }, { id: "o2" }],
        cancelledOrders: [{ id: "o0" }],
      },
    };

    const recalculated = new Map([
      [
        "SHIFT-20261227-9001",
        {
          matchingOrdersCount: 3,
          metrics: {
            cashRevenue: 200000,
            qrisRevenue: 244000,
            cashRefundTotal: 0,
            paidOrders: [{ id: "o1" }, { id: "o2" }],
            cancelledOrders: [{ id: "o0" }],
          },
        },
      ],
    ]);

    const res = reconcileClosedShiftReportsWithOrders(
      [oldSavedReport],
      recalculated
    );

    assert.equal(res[0]?.qrisRevenue, 244000);
    assert.equal(res[0]?.cashRefundTotal, 0);
    assert.equal(res[0]?.metrics.qrisRevenue, 244000);
    // 500.000 + 200.000 - 0 = 700.000 -> cocok dengan fisik 700.000 (Selisih Pas!)
    assert.equal(res[0]?.expectedClosingCash, 700000);
    assert.equal(res[0]?.cashDifference, 0);
  });
});
