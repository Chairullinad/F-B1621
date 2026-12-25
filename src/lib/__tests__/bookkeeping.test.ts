import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  buildLegacyTransferToCashUpdates,
  computeFinancialStatements,
  formatBookkeepingDescription,
  groupBookkeepingEntriesByDate,
  isEditableManualJournal,
  mapBookkeepingEntryToAccounting,
  parseBookkeepingDescription,
  type BookkeepingEntryView,
} from "../bookkeeping.ts";

describe("src/lib/bookkeeping.ts", () => {
  it("memetakan pembukuan 2 arah (Uang Masuk, Uang Keluar, Modal) ke akun & source_type yang benar", () => {
    const inc = mapBookkeepingEntryToAccounting({
      direction: "income",
      method: "transfer",
      category: "Reservasi / Event",
    });
    assert.equal(inc.sourceType, "other_income");
    assert.equal(inc.debitAccount, "Bank / Transfer");
    assert.equal(inc.creditAccount, "Pendapatan Lain-Lain");

    const exp = mapBookkeepingEntryToAccounting({
      direction: "expense",
      method: "cash",
      category: "Listrik, Air & Gas",
    });
    assert.equal(exp.sourceType, "expense_utility");
    assert.equal(exp.debitAccount, "Beban Listrik, Air & Gas");
    assert.equal(exp.creditAccount, "Kas Tunai");

    const cap = mapBookkeepingEntryToAccounting({
      direction: "capital",
      method: "transfer",
      category: "Setoran Modal Pemilik",
    });
    assert.equal(cap.sourceType, "owner_capital");
    assert.equal(cap.debitAccount, "Bank / Transfer");
    assert.equal(cap.creditAccount, "Modal Pemilik");
  });

  it("memformat & mem-parse deskripsi pembukuan terpadu maupun format [TF - ...] lama", () => {
    const formatted = formatBookkeepingDescription({
      direction: "income",
      method: "transfer",
      category: "Reservasi / Event",
      description: "Reservasi Wedding a.n Budi",
    });
    const parsed = parseBookkeepingDescription({
      rawDescription: formatted,
      sourceType: "other_income",
      debitAccount: "Bank / Transfer",
      creditAccount: "Pendapatan Lain-Lain",
    });
    assert.equal(parsed.direction, "income");
    assert.equal(parsed.method, "transfer");
    assert.equal(parsed.category, "Reservasi / Event");
    assert.equal(parsed.description, "Reservasi Wedding a.n Budi");

    const parsedLegacy = parseBookkeepingDescription({
      rawDescription: "[TF - Gaji Staff] Gaji barista minggu 1",
      sourceType: "expense_salary",
      debitAccount: "Beban Gaji Karyawan (TF)",
      creditAccount: "Bank / Transfer",
    });
    assert.equal(parsedLegacy.direction, "expense");
    assert.equal(parsedLegacy.method, "transfer");
    assert.equal(parsedLegacy.category, "Gaji Staff");
    assert.equal(parsedLegacy.description, "Gaji barista minggu 1");
  });

  it("melindungi jurnal otomatis sistem dari edit/hapus manual", () => {
    assert.equal(
      isEditableManualJournal({
        journal_no: "JV-POS-261211-751",
        source_type: "order_paid",
      }),
      false
    );
    assert.equal(
      isEditableManualJournal({
        journal_no: "JV-STK-261211-123",
        source_type: "stock_in",
      }),
      false
    );
    assert.equal(
      isEditableManualJournal({
        journal_no: "JV-SHF-123456-1",
        source_type: "expense_other",
      }),
      false
    );
    assert.equal(
      isEditableManualJournal({
        journal_no: "JV-IN-20261211-4421",
        source_type: "other_income",
      }),
      true
    );
  });

  it("mengelompokkan pembukuan per hari WIB dengan Sub Total Masuk, Keluar & Selisih", () => {
    const entries: BookkeepingEntryView[] = [
      {
        id: "1",
        journalNo: "JV-IN-1",
        entryDate: "2026-12-11",
        direction: "income",
        method: "transfer",
        category: "Reservasi / Event",
        description: "Reservasi Wedding",
        amount: 8750000,
        sourceType: "other_income",
        createdAt: "2026-12-11T08:00:00.000Z",
        actorName: "Owner",
        editable: true,
      },
      {
        id: "2",
        journalNo: "JV-TF-2",
        entryDate: "2026-12-11",
        direction: "expense",
        method: "transfer",
        category: "Operasional Lainnya",
        description: "Bayar catering",
        amount: 1500000,
        sourceType: "expense_other",
        createdAt: "2026-12-11T09:00:00.000Z",
        actorName: "Kasir",
        editable: true,
      },
      {
        id: "3",
        journalNo: "JV-CAP-3",
        entryDate: "2026-12-11",
        direction: "capital",
        method: "transfer",
        category: "Setoran Modal Pemilik",
        description: "Modal tambahan",
        amount: 2000000,
        sourceType: "owner_capital",
        createdAt: "2026-12-11T10:00:00.000Z",
        actorName: "Owner",
        editable: true,
      },
    ];

    const grouped = groupBookkeepingEntriesByDate(entries);
    assert.equal(grouped.grandTotalIncome, 8750000);
    assert.equal(grouped.grandTotalExpense, 1500000);
    assert.equal(grouped.grandTotalCapital, 2000000);
    assert.equal(grouped.grandNet, 7250000);
    assert.equal(grouped.dailyGroups.length, 1);
    assert.equal(grouped.dailyGroups[0]?.dailyNet, 7250000);
  });

  it("mensinkronkan other_income, stock_in, stock_out, & owner_capital ke Laporan Keuangan tanpa ganda hitung", () => {
    const out = computeFinancialStatements({
      journals: [
        {
          source_type: "other_income",
          debit_account: "Bank / Transfer",
          credit_account: "Pendapatan Lain-Lain",
          amount: 8750000,
          reference_id: "BOOKKEEPING-2WAY",
        },
        {
          source_type: "order_cogs",
          debit_account: "HPP Bahan Baku",
          credit_account: "Persediaan Bahan Baku",
          amount: 30080,
          reference_id: "KSR-1",
        },
        {
          source_type: "stock_in",
          debit_account: "Persediaan Bahan Baku",
          credit_account: "Kas Tunai",
          amount: 150000,
          reference_id: "STK-IN-1",
        },
        {
          source_type: "stock_out",
          debit_account: "Beban Pemakaian (R&D / Tester)",
          credit_account: "Persediaan Bahan Baku",
          amount: 50000,
          reference_id: "STK-OUT-1",
        },
        {
          source_type: "expense_other",
          debit_account: "Beban Operasional Lainnya",
          credit_account: "Kas & Bank",
          amount: 1000000,
          reference_id: null,
        },
        {
          source_type: "owner_capital",
          debit_account: "Bank / Transfer",
          credit_account: "Modal Pemilik",
          amount: 5000000,
          reference_id: null,
        },
      ],
      paidOrders: [
        {
          source: "cashier_manual",
          order_type: "dine_in",
          total: 94000,
          tax_amount: 0,
          is_entertain: false,
        },
      ],
      refundAmount: 0,
      ingredients: [{ current_stock: 10, unit_cost: 20000 }],
      suppliers: [{ payable_balance: 0 }],
      purchaseOrders: [{ paid_amount: 0 }],
      wasteLogs: [],
      periodLabel: "Hari Ini (WIB)",
    });

    assert.equal(out.kpi.posRevenue, 94000);
    assert.equal(out.kpi.otherIncome, 8750000);
    assert.equal(out.kpi.totalRevenue, 8844000);
    assert.equal(out.incomeStatement.cogsAmount, 30080);
    assert.equal(out.incomeStatement.stockOutExpense, 50000);
    assert.equal(out.incomeStatement.totalOperatingExpenses, 1050000);
    assert.equal(out.incomeStatement.netProfit, 8844000 - 30080 - 1050000);
    assert.equal(out.cashFlow.cashToSuppliers, 150000);
    assert.equal(out.cashFlow.ownerCapitalInflow, 5000000);
    assert.equal(
      out.cashFlow.netCashIncrease,
      8844000 - 150000 - 1000000 + 5000000
    );
    assert.equal(out.taxSummary.ppnOutput, 0);
  });

  it("menghitung central_opname, PPN Masukan PO, pelunasan central_po_paid, dan Neraca kumulatif", () => {
    const out = computeFinancialStatements({
      journals: [
        {
          source_type: "central_opname",
          debit_account: "Beban Selisih Opname Gudang Umum",
          credit_account: "Persediaan Gudang Umum",
          amount: 120000,
          reference_id: "OPN-CTR-1",
        },
        {
          source_type: "central_opname",
          debit_account: "Persediaan Gudang Umum",
          credit_account: "Pendapatan Selisih Opname Gudang Umum",
          amount: 45000,
          reference_id: "OPN-CTR-2",
        },
        {
          source_type: "central_po_paid",
          debit_account: "Hutang Usaha Supplier Pusat",
          credit_account: "Bank / Transfer",
          amount: 750000,
          reference_id: "PO-CTR-1",
        },
        {
          source_type: "order_cogs",
          debit_account: "HPP Bahan Baku",
          credit_account: "Persediaan Bahan Baku",
          amount: 320000,
          reference_id: "KSR-10",
        },
      ],
      paidOrders: [
        {
          source: "cashier_manual",
          order_type: "dine_in",
          total: 1100000,
          tax_amount: 100000,
          is_entertain: false,
        },
      ],
      refundAmount: 0,
      ingredients: [{ current_stock: 10, unit_cost: 50000 }],
      suppliers: [{ payable_balance: 0 }],
      purchaseOrders: [{ paid_amount: 250000 }],
      wasteLogs: [],
      periodLabel: "Hari Ini (WIB)",
      poPpnInputAmount: 55000,
      cumulativeBalanceSheet: {
        journalsUpToEnd: [
          {
            source_type: "owner_capital",
            debit_account: "Bank / Transfer",
            credit_account: "Modal Pemilik",
            amount: 20000000,
            reference_id: null,
          },
          {
            source_type: "asset_purchase",
            debit_account: "Peralatan Dapur & Mesin",
            credit_account: "Bank / Transfer",
            amount: 5000000,
            reference_id: null,
          },
          {
            source_type: "central_po_paid",
            debit_account: "Hutang Usaha Supplier Pusat",
            credit_account: "Bank / Transfer",
            amount: 750000,
            reference_id: "PO-CTR-1",
          },
        ],
        paidOrdersUpToEndTotal: 1100000,
        refundsUpToEndTotal: 0,
        poPaidUpToEndTotal: 250000,
      },
    });

    assert.equal(out.incomeStatement.opnameExpense, 120000);
    assert.equal(out.incomeStatement.otherIncome, 45000);
    assert.equal(out.incomeStatement.totalRevenue, 1145000);
    assert.equal(out.taxSummary.ppnOutput, 100000);
    assert.equal(out.taxSummary.ppnInput, 55000);
    assert.equal(out.taxSummary.ppnPayable, 45000);
    assert.equal(out.cashFlow.cashToSuppliers, 1000000);
    // Neraca kumulatif tetap menyimpan modal & peralatan historis walaupun periode Hari Ini
    assert.equal(out.balanceSheet.ownerCapital, 20000000);
    assert.equal(out.balanceSheet.kitchenEquipment, 5000000);
    assert.equal(out.balanceSheet.accumulatedDepreciation, 500000);
    assert.equal(out.balanceSheet.totalFixedAssets, 4500000);
    assert.equal(
      out.balanceSheet.totalAssets,
      out.balanceSheet.totalLiabilitiesAndEquity
    );
  });

  it("mengonversi entri Pembukuan Transfer lama sebelum cut-off menjadi Kas Tunai tanpa menyentuh jurnal sistem atau entri baru", () => {
    const cutoffIso = "2026-12-25T02:00:00.000Z";
    const updates = buildLegacyTransferToCashUpdates(
      [
        {
          id: "j-in",
          journal_no: "JV-IN-20261225-6108",
          description: "[MASUK | Transfer | Reservasi / Event] fsgfh",
          debit_account: "Bank / Transfer",
          credit_account: "Pendapatan Lain-Lain",
          source_type: "other_income",
          created_at: "2026-12-25T00:55:00.000Z",
        },
        {
          id: "j-out",
          journal_no: "JV-TF-20261225-6719",
          description: "[KELUAR | Transfer | Operasional Bahan Bar] jfsdfh",
          debit_account: "Beban Operasional Bahan Bar",
          credit_account: "Bank / Transfer",
          source_type: "expense_other",
          created_at: "2026-12-25T00:58:00.000Z",
        },
        {
          id: "j-legacy",
          journal_no: "JV-TF-20261202-5935",
          description: "[TF - Operasional Bahan Bar] beli buku",
          debit_account: "Beban Operasional Bahan Bar",
          credit_account: "Bank / Transfer",
          source_type: "expense_other",
          created_at: "2026-12-02T10:00:00.000Z",
        },
        {
          id: "j-already-cash",
          journal_no: "JV-OUT-20261224-9608",
          description: "[KELUAR | Tunai | Operasional Bahan Bar] Es batu",
          debit_account: "Beban Operasional Bahan Bar",
          credit_account: "Kas Tunai",
          source_type: "expense_other",
          created_at: "2026-12-24T07:16:00.000Z",
        },
        {
          id: "j-system",
          journal_no: "JV-POS-20261224-0001",
          description: "Penjualan POS QRIS",
          debit_account: "Bank / QRIS",
          credit_account: "Penjualan",
          source_type: "order_paid",
          created_at: "2026-12-24T07:16:00.000Z",
        },
        {
          id: "j-future-tf",
          journal_no: "JV-TF-20261225-9999",
          description: "[KELUAR | Transfer | Belanja Bahan] Transfer Supplier Baru",
          debit_account: "Beban Belanja Bahan",
          credit_account: "Bank / Transfer",
          source_type: "expense_other",
          created_at: "2026-12-25T03:00:00.000Z",
        },
      ],
      cutoffIso
    );

    assert.equal(updates.length, 3);
    assert.deepEqual(updates[0], {
      id: "j-in",
      journalNo: "JV-IN-20261225-6108",
      description: "[MASUK | Tunai | Reservasi / Event] fsgfh",
      debitAccount: "Kas Tunai",
      creditAccount: "Pendapatan Lain-Lain",
    });
    assert.deepEqual(updates[1], {
      id: "j-out",
      journalNo: "JV-TF-20261225-6719",
      description: "[KELUAR | Tunai | Operasional Bahan Bar] jfsdfh",
      debitAccount: "Beban Operasional Bahan Bar",
      creditAccount: "Kas Tunai",
    });
    assert.deepEqual(updates[2], {
      id: "j-legacy",
      journalNo: "JV-TF-20261202-5935",
      description: "[KELUAR | Tunai | Operasional Bahan Bar] beli buku",
      debitAccount: "Beban Operasional Bahan Bar",
      creditAccount: "Kas Tunai",
    });
  });
});
