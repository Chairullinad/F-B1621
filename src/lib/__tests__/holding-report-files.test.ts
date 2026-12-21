import { describe, it } from "node:test";
import assert from "node:assert/strict";
import ExcelJS from "exceljs";
import {
  buildDailyHoldingPdfBuffer,
  buildDailyHoldingWorkbookBuffer,
  buildSafeExcelSheetName,
  type BuildDailyHoldingFilesInput,
} from "../holding-report-files.ts";

function createSampleReportInput(): BuildDailyHoldingFilesInput {
  return {
    dateWib: "2026-12-16",
    generatedAtWib: "16 Des 2026, 15.05 WIB",
    sections: {
      sales: true,
      profit_loss: true,
      cash_flow: true,
      tax: true,
      journals: true,
      inventory: true,
      audit: true,
    },
    outlets: [
      {
        summary: {
          outletId: "outlet-1",
          outletName: "LATTE SPACE",
          dateWib: "2026-12-16",
          paidOrdersCount: 12,
          cancelledOrdersCount: 1,
          pendingOrdersCount: 0,
          grossSales: 850000,
          totalDiscount: 25000,
          totalRefund: 15000,
          netSales: 835000,
          qrisSales: 500000,
          cashSales: 350000,
          totalService: 0,
          totalTax: 0,
          cogsAmount: 270000,
          grossProfit: 565000,
          operatingExpenses: 100000,
          netProfit: 465000,
          cashInflow: 835000,
          cashOutflow: 100000,
          netCashFlow: 735000,
          journalCount: 2,
          inventoryAssetValue: 1250000,
          supplierPayable: 0,
          lowStockCount: 1,
          wasteAmount: 0,
          purchaseOrderAmount: 0,
          auditLogsCount: 1,
        },
        orders: [
          {
            orderNo: "KSR-001",
            createdAt: "2026-12-16T05:00:00.000Z",
            source: "cashier",
            orderType: "dine_in",
            paymentChoice: "qris",
            status: "paid",
            subtotal: 50000,
            discount: 0,
            serviceAmount: 0,
            taxAmount: 0,
            total: 50000,
            cogsAmount: 16000,
            cancelReason: "",
          },
        ],
        journals: [
          {
            journalNo: "JV-POS-001",
            entryDate: "2026-12-16",
            sourceType: "order_paid",
            description: "Penjualan Order #KSR-001",
            debitAccount: "Bank / Kas QRIS",
            creditAccount: "Pendapatan Penjualan",
            amount: 50000,
            createdAt: "2026-12-16T05:00:00.000Z",
          },
        ],
        ingredients: [
          {
            name: "Biji Kopi Arabica",
            category: "Kopi",
            unit: "gram",
            currentStock: 1000,
            minStock: 250,
            unitCost: 350,
          },
        ],
        audits: [
          {
            createdAt: "2026-12-16T05:00:00.000Z",
            role: "cashier",
            action: "order.paid",
            entity: "orders",
            entityId: "order-1",
            reason: "Pembayaran QRIS sesuai",
          },
        ],
      },
    ],
    totals: {
      paidOrdersCount: 12,
      cancelledOrdersCount: 1,
      grossSales: 850000,
      totalDiscount: 25000,
      totalRefund: 15000,
      netSales: 835000,
      qrisSales: 500000,
      cashSales: 350000,
      totalService: 0,
      totalTax: 0,
      cogsAmount: 270000,
      grossProfit: 565000,
      operatingExpenses: 100000,
      netProfit: 465000,
      cashInflow: 835000,
      cashOutflow: 100000,
      netCashFlow: 735000,
      journalCount: 2,
      inventoryAssetValue: 1250000,
      supplierPayable: 0,
      wasteAmount: 0,
      auditLogsCount: 1,
    },
  };
}

describe("src/lib/holding-report-files.ts", () => {
  it("membuat nama sheet Excel yang aman <= 31 karakter dan unik", () => {
    const used = new Set<string>();
    const first = buildSafeExcelSheetName(
      used,
      "OUTLET SANGAT PANJANG SEKALI [CABANG/1]",
      "Transaksi"
    );
    const second = buildSafeExcelSheetName(
      used,
      "OUTLET SANGAT PANJANG SEKALI [CABANG/1]",
      "Transaksi"
    );
    assert.ok(first.length <= 31);
    assert.ok(second.length <= 31);
    assert.notEqual(first, second);
    assert.equal(/[\\/?*[\]:]/.test(first), false);
  });

  it("menghasilkan file Excel .xlsx multi-sheet yang valid dan terbaca kembali", async () => {
    const input = createSampleReportInput();
    const xlsxBuf = await buildDailyHoldingWorkbookBuffer(input);

    // Header ZIP/OOXML dimulai dengan "PK"
    assert.equal(xlsxBuf.subarray(0, 2).toString("ascii"), "PK");

    const wb = new ExcelJS.Workbook();
    // Konversi ke ArrayBuffer standar untuk kompatibilitas tipe ExcelJS
    const ab = xlsxBuf.buffer.slice(
      xlsxBuf.byteOffset,
      xlsxBuf.byteOffset + xlsxBuf.byteLength
    ) as ArrayBuffer;
    await wb.xlsx.load(ab);

    const names = wb.worksheets.map((ws) => ws.name);
    assert.ok(names.includes("Ringkasan Konsolidasi"));
    assert.ok(names.some((n) => n.includes("LATTE SPACE") && n.includes("Ringkasan")));
    assert.ok(names.some((n) => n.includes("Transaksi")));
    assert.ok(names.some((n) => n.includes("Jurnal")));
    assert.ok(names.some((n) => n.includes("Stok")));
    assert.ok(names.some((n) => n.includes("Audit")));

    const mainSheet = wb.getWorksheet("Ringkasan Konsolidasi");
    assert.ok(mainSheet);
    // Baris 6 adalah TOTAL KONSOLIDASI (1 judul, 2 subjudul, 3 kosong, 4 header, 5 outlet, 6 total)
    assert.equal(mainSheet.getCell(6, 1).value, "TOTAL KONSOLIDASI");
    assert.equal(mainSheet.getCell(6, 9).value, 835000);
    assert.equal(mainSheet.getCell(6, 15).value, 465000);
  });

  it("menghasilkan dokumen PDF (.pdf) yang valid", () => {
    const input = createSampleReportInput();
    const pdfBuf = buildDailyHoldingPdfBuffer(input);

    assert.equal(pdfBuf.subarray(0, 5).toString("ascii"), "%PDF-");
    assert.ok(pdfBuf.length > 1500);
  });
});
