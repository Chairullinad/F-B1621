import { describe, it } from "node:test";
import assert from "node:assert/strict";
import ExcelJS from "exceljs";
import {
  buildCentralCatalogExcelBuffer,
  buildCentralImportTemplateExcelBuffer,
  buildCentralSupplierPoExcelBuffer,
  buildDistributionExcelBuffer,
  buildOpnameExcelBuffer,
  buildOutletMasterAndTransactionsExcelBuffer,
  buildStockCardExcelBuffer,
} from "../inventory-excel.ts";

describe("src/lib/inventory-excel.ts", () => {
  it("membentuk workbook Master Barang Gudang Umum lengkap dengan formula HPP (Beli-Diskon+Ongkir+PPN) & Margin Jual", async () => {
    const buf = await buildCentralCatalogExcelBuffer({
      ingredients: [
        {
          id: "ing-1",
          sku: "BRG-001",
          name: "Biji Kopi Arabika",
          category_id: "cat-1",
          category: "Bahan Bar & Minuman",
          unit: "kg",
          current_stock: 15,
          min_stock: 5,
          max_stock: 30,
          unit_cost: 127000,
          purchase_price: 120000,
          purchase_discount: 5000,
          shipping_cost: 2000,
          ppn_amount: 10000,
          selling_price: 160000,
          loss_tolerance_percent: 20,
          notes: null,
          is_active: true,
          created_by: "u1",
          created_by_name: "Budi",
          updated_by: "u1",
          created_at: "2026-12-19T01:00:00.000Z",
          updated_at: "2026-12-19T01:00:00.000Z",
          deleted_at: null,
        },
      ],
      mappings: [
        {
          central_ingredient_id: "ing-1",
          outlet_name: "Latte Space",
          outlet_stock: 5,
          mapped_by_name: "Budi",
          created_at: "2026-12-19T01:10:00.000Z",
        },
      ],
    });

    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(new Uint8Array(buf) as unknown as ExcelJS.Buffer);
    assert.equal(wb.worksheets.length, 2);
    const sheet = wb.getWorksheet("Master Barang & HPP");
    assert.ok(sheet);
    const row5 = sheet.getRow(5);
    assert.equal(row5.getCell(3).value, "Biji Kopi Arabika");
    assert.equal(row5.getCell(6).value, "Latte Space"); // Outlet Tujuan (1:1)
    assert.equal(row5.getCell(10).value, 120000); // Harga Beli
    assert.equal(row5.getCell(11).value, 5000); // Diskon
    assert.equal(row5.getCell(12).value, 2000); // Ongkir
    assert.equal(row5.getCell(13).value, 10000); // PPN
    const hppCell = row5.getCell(14).value as { formula?: string; result?: number };
    assert.equal(hppCell.formula, "MAX(0,J5-K5+L5+M5)");
    assert.equal(hppCell.result, 127000);
    assert.equal(row5.getCell(15).value, 160000); // Harga Jual
    const marginCell = row5.getCell(16).value as { formula?: string; result?: number };
    assert.equal(marginCell.formula, "O5-N5");
    assert.equal(marginCell.result, 33000);

    const tplBuf = await buildCentralImportTemplateExcelBuffer({
      categories: [{ name: "Bahan Bar & Minuman" }],
      outlets: [{ name: "LATTE SPACE" }],
    });
    const tplWb = new ExcelJS.Workbook();
    await tplWb.xlsx.load(new Uint8Array(tplBuf) as unknown as ExcelJS.Buffer);
    assert.equal(tplWb.worksheets.length, 2);
    const tplSheet = tplWb.getWorksheet("Template Import Barang");
    assert.ok(tplSheet);
    assert.equal(tplSheet.getRow(4).getCell(2).value, "Nama Barang *");
  });

  it("membentuk workbook Supplier/PO, Mutasi/Request, SO, Kartu Stok, dan Outlet Lengkap tanpa error", async () => {
    const supBuf = await buildCentralSupplierPoExcelBuffer({
      suppliers: [
        {
          id: "s1",
          name: "PT Roastery",
          category_id: "c1",
          category: "Bahan Bar & Minuman",
          contact: "0812",
          address: "Jakarta",
          bank_account: "BCA 123",
          payment_type: "Tempo",
          default_tempo_days: 14,
          tempo_due_notes: null,
          rating: 5,
          payable_balance: 1937000,
          is_active: true,
          created_by: "u1",
          created_by_name: "Budi",
          created_at: "2026-12-19T01:00:00.000Z",
          updated_at: "2026-12-19T01:00:00.000Z",
          deleted_at: null,
        },
      ],
      purchaseOrders: [
        {
          id: "po1",
          po_no: "PO-CTR-261219-1001",
          supplier_id: "s1",
          supplier_name_snapshot: "PT Roastery",
          order_date: "2026-12-19",
          payment_type: "Tempo",
          tempo_days: 14,
          due_date: "2027-01-02",
          status: "diterima",
          items_summary: "Biji Kopi (10 kg)",
          items_json: [],
          subtotal_amount: 1732000,
          discount_amount: 32000,
          shipping_cost: 50000,
          ppn_amount: 187000,
          total_amount: 1937000,
          paid_amount: 0,
          notes: null,
          created_by: "u1",
          created_by_name: "Budi",
          received_by: "u1",
          received_by_name: "Budi",
          received_at: "2026-12-19T02:00:00.000Z",
          paid_at: null,
          created_at: "2026-12-19T01:30:00.000Z",
          updated_at: "2026-12-19T02:00:00.000Z",
        },
      ],
    });
    assert.ok(supBuf.byteLength > 1000);

    const distBuf = await buildDistributionExcelBuffer({
      scopeLabel: "Gudang Umum",
      transfers: [
        {
          transfer_no: "TRF-001",
          transfer_date: "2026-12-19",
          source_label: "Gudang Umum",
          target_label: "Latte Space",
          status: "received",
          total_items: 1,
          total_qty: 5,
          total_value: 625000,
          created_by_name: "Budi",
          created_at: "2026-12-19T02:30:00.000Z",
          responded_by_name: "Sari",
          responded_at: "2026-12-19T03:00:00.000Z",
          rejection_reason: null,
          notes: null,
          items: [
            {
              item_name_snapshot: "Biji Kopi",
              qty: 5,
              unit: "kg",
              unit_cost: 125000,
              subtotal: 625000,
            },
          ],
        },
      ],
      requests: [],
    });
    assert.ok(distBuf.byteLength > 1000);

    const cardBuf = await buildStockCardExcelBuffer({
      title: "Kartu Stok Pusat",
      scope: "central",
      movements: [
        {
          created_at: "2026-12-19T02:30:00.000Z",
          ingredient_name: "Biji Kopi",
          category: "Bahan Bar & Minuman",
          movement_type: "transfer_out",
          reference_no: "TRF-001",
          stock_before: 20,
          qty_delta: -5,
          stock_after: 15,
          unit: "kg",
          total_cost: 625000,
          created_by_name: "Budi",
          notes: "Kirim ke Latte Space",
        },
      ],
    });
    assert.ok(cardBuf.byteLength > 1000);

    const opBuf = await buildOpnameExcelBuffer({
      title: "SO Gudang Umum",
      opnames: [],
    });
    assert.ok(opBuf.byteLength > 1000);

    const outletBuf = await buildOutletMasterAndTransactionsExcelBuffer({
      outletName: "Latte Space",
      ingredients: [
        {
          id: "o-ing-1",
          outlet_id: "out-1",
          name: "Biji Kopi",
          category: "Bahan Bar & Minuman",
          unit: "kg",
          current_stock: 5,
          min_stock: 2,
          unit_cost: 125000,
          purchase_price: 120000,
          purchase_discount: 5000,
          shipping_cost: 5000,
          ppn_amount: 5000,
          selling_price: 155000,
          storage_stock: { gudang: 3, dapur: 0, bar: 2 },
          is_active: true,
          created_at: "2026-12-19T01:00:00.000Z",
          updated_at: "2026-12-19T01:00:00.000Z",
          deleted_at: null,
        },
      ],
      recipes: [],
      products: [],
      movements: [],
      suppliers: [],
      purchaseOrders: [],
    });
    const wbOutlet = new ExcelJS.Workbook();
    await wbOutlet.xlsx.load(new Uint8Array(outletBuf) as unknown as ExcelJS.Buffer);
    assert.equal(wbOutlet.worksheets.length, 4);
  });
});
