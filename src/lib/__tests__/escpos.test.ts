import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  buildBluetoothTestPrintEscPosBytes,
  buildMenuSalesReportEscPosBytes,
  buildOrderReceiptEscPosBytes,
  buildOrderReceiptPreviewLines,
  buildOrderReceiptTextLines,
  buildShiftClosingEscPosBytes,
  encodeEscPosBytesToBase64,
  formatEscPosColumns,
  getEscPosColumnWidth,
  getEscPosPrintAreaWidthCommand,
  sanitizeEscPosText,
} from "../escpos.ts";
import type { OrderReceiptDetail } from "../../server/cashier.ts";

const SAMPLE_RECEIPT: OrderReceiptDetail = {
  orderId: "00000000-0000-0000-0000-000000000001",
  orderNo: "20261126-0008",
  outletName: "Kopi 1621 — Cabang Utama",
  outletAddress: "Jl. Jend. Sudirman No. 16, Jakarta",
  receiptFooter: "Terima kasih • Follow @1621group!",
  orderType: "dine_in",
  tableName: "Meja 12",
  status: "paid",
  cashierName: "Budi Kasir",
  paymentMethod: "cash",
  subtotal: 65000,
  discount: 5000,
  discountReason: "Promo Member",
  serviceRate: 5,
  serviceAmount: 3000,
  taxRate: 10,
  taxAmount: 6300,
  priceIncludesTax: false,
  total: 69300,
  amountReceived: 100000,
  changeAmount: 30700,
  createdAt: "2026-11-26T02:15:00.000Z",
  paidAt: "2026-11-26T02:16:00.000Z",
  cancelledAt: null,
  cancelReason: null,
  isEntertain: false,
  entertainReason: null,
  refund: null,
  items: [
    {
      id: "item-1",
      productId: "prod-1",
      productName: "Es Kopi Susu Gula Aren Signature Jumbo",
      unitPrice: 25000,
      qty: 2,
      note: "Less sugar, extra shot",
      lineTotal: 50000,
    },
    {
      id: "item-2",
      productId: "prod-2",
      productName: "Croissant Butter",
      unitPrice: 15000,
      qty: 1,
      note: null,
      lineTotal: 15000,
    },
  ],
};

describe("src/lib/escpos.ts", () => {
  it("menetapkan lebar kolom standar thermal 32 karakter (58mm) dan 48 karakter (80mm)", () => {
    assert.equal(getEscPosColumnWidth("58mm"), 32);
    assert.equal(getEscPosColumnWidth("80mm"), 48);
  });

  it("membersihkan karakter non-ASCII dan menyusun kolom kanan-kiri sesuai lebar kertas", () => {
    assert.equal(sanitizeEscPosText("Kopi • Café — “Mantap”"), 'Kopi - Cafe - "Mantap"');

    const cols58 = formatEscPosColumns("TOTAL", "Rp 69.300", 32);
    assert.equal(cols58.length, 1);
    assert.equal(cols58[0]?.length, 32);
    assert.ok(cols58[0]?.startsWith("TOTAL"));
    assert.ok(cols58[0]?.endsWith("Rp 69.300"));
  });

  it("membentuk baris struk 58mm dan tiket kitchen tanpa melebihi batas 32 karakter", () => {
    const lines = buildOrderReceiptTextLines(SAMPLE_RECEIPT, {
      paperSize: "58mm",
      mode: "both",
    });

    for (const line of lines) {
      assert.ok(
        line.length <= 32,
        `Baris melebihi 32 karakter (${line.length}): "${line}"`
      );
    }

    const joined = lines.join("\n");
    assert.ok(joined.includes("#20261126-0008"));
    assert.ok(joined.includes("Meja 12"));
    assert.ok(joined.includes("Rp 69.300"));
    assert.ok(joined.includes("Rp 30.700"));
    assert.ok(joined.includes("TIKET ANTREAN KITCHEN"));
    assert.ok(joined.includes("[ ] 2x Es Kopi Susu Gula Aren"));
    assert.ok(joined.includes("CATATAN: Less sugar, extra shot"));
  });

  it("membentuk byte ESC/POS dengan header ESC @ dan perintah potong/feed serta base64 valid untuk RawBT", () => {
    const bytes = buildOrderReceiptEscPosBytes(SAMPLE_RECEIPT, {
      paperSize: "80mm",
      mode: "customer",
    });

    assert.equal(bytes[0], 0x1b);
    assert.equal(bytes[1], 0x40);
    assert.equal(bytes[bytes.length - 4], 0x1d);
    assert.equal(bytes[bytes.length - 3], 0x56);
    assert.equal(bytes[bytes.length - 2], 0x42);
    assert.equal(bytes[bytes.length - 1], 0x00);

    const decoded = Buffer.from(bytes).toString("ascii");
    assert.ok(decoded.includes("KOPI 1621 - CABANG UTAMA"));
    assert.ok(decoded.includes("Rp 69.300"));
    assert.ok(!decoded.includes("TIKET ANTREAN KITCHEN"));

    const testBytes = buildBluetoothTestPrintEscPosBytes("58mm", "RPP02N");
    const base64 = encodeEscPosBytesToBase64(testBytes);
    assert.deepEqual(new Uint8Array(Buffer.from(base64, "base64")), testBytes);
  });

  it("mencantumkan WiFi & Password pada struk pelanggan dan membentuk struk Tutupan Shift ESC/POS", () => {
    const receiptWithWifi: OrderReceiptDetail = {
      ...SAMPLE_RECEIPT,
      wifiName: "1621-Guest",
      wifiPassword: "kopienak1621",
    };

    const customerBytes = buildOrderReceiptEscPosBytes(receiptWithWifi, {
      paperSize: "58mm",
      mode: "customer",
    });
    const customerAscii = Buffer.from(customerBytes).toString("ascii");
    assert.ok(customerAscii.includes("WIFI PELANGGAN"));
    assert.ok(customerAscii.includes("1621-Guest"));
    assert.ok(customerAscii.includes("kopienak1621"));

    const kitchenBytes = buildOrderReceiptEscPosBytes(receiptWithWifi, {
      paperSize: "58mm",
      mode: "kitchen",
    });
    const kitchenAscii = Buffer.from(kitchenBytes).toString("ascii");
    assert.ok(!kitchenAscii.includes("kopienak1621"));
    // Pastikan tiket kitchen tidak memakai ukuran raksasa ganda (GS ! 0x11) agar teks muat proporsional 32 kolom,
    // serta memakai tinggi ganda (GS ! 0x01) pada judul tujuan meja dan daftar menu item lalu kembali ke normal (GS ! 0x00).
    const doubleBothSeq = Buffer.from([0x1d, 0x21, 0x11]);
    const doubleHeightSeq = Buffer.from([0x1d, 0x21, 0x01]);
    const normalSeq = Buffer.from([0x1d, 0x21, 0x00]);
    const bufKitchen = Buffer.from(kitchenBytes);
    assert.equal(bufKitchen.includes(doubleBothSeq), false);
    const headerMarkerIdx = bufKitchen.indexOf(doubleHeightSeq);
    assert.ok(headerMarkerIdx !== -1);
    const itemIdx = bufKitchen.indexOf("Es Kopi Susu Gula Aren", headerMarkerIdx);
    assert.ok(itemIdx > headerMarkerIdx);
    const itemSizeIdx = bufKitchen.lastIndexOf(doubleHeightSeq, itemIdx);
    assert.ok(itemSizeIdx > headerMarkerIdx);
    assert.ok(bufKitchen.indexOf(normalSeq, itemIdx) > itemIdx);

    const shiftBytes = buildShiftClosingEscPosBytes({
      paperSize: "58mm",
      reportNo: "SHIFT-20261126-1001",
      outletName: "LATTESPACE",
      outletAddress: "Jl. Merdeka No. 16",
      shiftInCashierName: "Kasir A",
      shiftOutCashierName: "Kasir B",
      shiftStartIso: "2026-11-26T00:00:00.000Z",
      shiftEndIso: "2026-11-26T08:00:00.000Z",
      openingCash: 200000,
      cashRevenue: 300000,
      qrisRevenue: 150000,
      cashRefundTotal: 0,
      totalIncomes: 50000,
      totalExpenses: 20000,
      expectedClosingCash: 530000,
      actualClosingCash: 530000,
      cashDifference: 0,
      paidOrdersCount: 12,
      netSales: 450000,
      incomes: [
        { id: "inc-1", itemName: "Modal Receh", qtyLabel: "1x", amount: 50000 },
      ],
      expenses: [
        {
          id: "exp-1",
          category: "Operasional Bahan Bar",
          itemName: "Es Batu",
          qtyLabel: "2 bar",
          amount: 20000,
        },
      ],
      closingNotes: "Laci aman",
    });
    const shiftAscii = Buffer.from(shiftBytes).toString("ascii");
    assert.ok(shiftAscii.includes("STRUK LAPORAN TUTUPAN SHIFT"));
    assert.ok(shiftAscii.includes("Rp 530.000"));
    assert.ok(shiftAscii.includes("Modal Receh"));
    assert.ok(shiftAscii.includes("[Operasional Bahan Bar]"));
    assert.ok(shiftAscii.includes("Rekap Kategori:"));
  });

  it("mendukung header station khusus (Dapur/Checker) dan template ringkas (compact) sesuai lebar kertas", () => {
    const compactKitchenLines = buildOrderReceiptTextLines(SAMPLE_RECEIPT, {
      paperSize: "58mm",
      mode: "kitchen",
      stationName: "Ramen Belakang",
      stationRole: "kitchen",
      printTemplate: "compact",
    });
    for (const line of compactKitchenLines) {
      assert.ok(line.length <= 32);
    }
    const compactText = compactKitchenLines.join("\n");
    assert.ok(compactText.includes("DAPUR: RAMEN BELAKANG"));
    assert.ok(!compactText.includes("CEK KESESUAIAN PESANAN"));

    const checkerBytes = buildOrderReceiptEscPosBytes(SAMPLE_RECEIPT, {
      paperSize: "80mm",
      mode: "kitchen",
      stationName: "Checker Utama",
      stationRole: "checker",
      printTemplate: "standard",
    });
    const checkerAscii = Buffer.from(checkerBytes).toString("ascii");
    assert.ok(checkerAscii.includes("CHECKER: CHECKER UTAMA"));
    assert.ok(checkerAscii.includes("VERIFIKASI ITEM MEJA SEBELUM ANTAR"));
  });

  it("mencantumkan label ENTERTAIN dan alasannya pada struk pelanggan tanpa menghapus nominal tagihan", () => {
    const entertainReceipt: OrderReceiptDetail = {
      ...SAMPLE_RECEIPT,
      isEntertain: true,
      entertainReason: "Tamu VIP Owner",
    };

    const lines = buildOrderReceiptTextLines(entertainReceipt, {
      paperSize: "58mm",
      mode: "customer",
    });
    const text = lines.join("\n");
    assert.ok(text.includes("ENTERTAIN"));
    assert.ok(text.includes("Tamu VIP Owner"));
    assert.ok(text.includes("Rp 69.300"));
  });

  it("mendukung slip station Bar/Checker dan filter batch tambahan untuk Open Bill", () => {
    const openBillReceipt: OrderReceiptDetail = {
      ...SAMPLE_RECEIPT,
      status: "pending",
      isOpenBill: true,
      currentKitchenBatch: 2,
      items: [
        {
          id: "item-old",
          productId: "prod-1",
          productName: "Matcha Signature",
          unitPrice: 25000,
          qty: 1,
          note: "Ice",
          lineTotal: 25000,
          kitchenBatch: 1,
        },
        {
          id: "item-new",
          productId: "prod-2",
          productName: "Latte Klasik",
          unitPrice: 22000,
          qty: 2,
          note: "Hot",
          lineTotal: 44000,
          kitchenBatch: 2,
        },
      ],
    };

    const barBatchLines = buildOrderReceiptTextLines(openBillReceipt, {
      paperSize: "58mm",
      mode: "bar",
      stationName: "Bar Depan",
      stationRole: "bar",
      onlyLatestKitchenBatch: true,
    });
    const barText = barBatchLines.join("\n");
    assert.ok(barText.includes("BAR: BAR DEPAN"));
    assert.ok(barText.includes("TAMBAHAN BATCH #2"));
    assert.ok(barText.includes("2x Latte Klasik"));
    assert.ok(!barText.includes("Matcha Signature"));

    const kitchenPreview = buildOrderReceiptPreviewLines(openBillReceipt, {
      paperSize: "58mm",
      mode: "kitchen",
    });
    assert.deepEqual(
      kitchenPreview.map((entry) => entry.text),
      buildOrderReceiptTextLines(openBillReceipt, {
        paperSize: "58mm",
        mode: "kitchen",
      })
    );
    assert.ok(
      kitchenPreview.some(
        (entry) =>
          entry.kind === "kitchen_item" &&
          entry.text.includes("2x Latte Klasik")
      )
    );
    assert.ok(
      kitchenPreview.some(
        (entry) =>
          entry.kind === "kitchen_note" && entry.text.includes("CATATAN: Hot")
      )
    );

    const customerBillText = buildOrderReceiptTextLines(openBillReceipt, {
      paperSize: "58mm",
      mode: "customer",
    }).join("\n");
    assert.ok(customerBillText.includes("OPEN BILL (BELUM DIBAYAR)"));
    assert.ok(customerBillText.includes("Matcha Signature"));
    assert.ok(customerBillText.includes("Latte Klasik"));

    const menuReportBytes = buildMenuSalesReportEscPosBytes({
      paperSize: "58mm",
      outletName: "Latte Space",
      periodLabel: "2026-12-01 s/d 2026-12-14",
      items: [
        {
          productName: "Belanak Goreng",
          avgUnitPrice: 20000,
          totalQty: 3,
          totalBillAmount: 60000,
        },
      ],
      totalQty: 3,
      totalPayment: 60000,
      paidBillsCount: 1,
    });
    const menuReportAscii = Buffer.from(menuReportBytes).toString("ascii");
    assert.ok(menuReportAscii.includes("PENJUALAN BERDASARKAN MENU"));
    assert.ok(menuReportAscii.includes("TOTAL PEMBAYARAN"));
    assert.ok(menuReportAscii.includes("Rp 60.000"));
  });

  it("mengirim perintah ESC/POS lebar area cetak penuh 576 dot (80mm / 48 kolom) vs 384 dot (58mm / 32 kolom)", () => {
    assert.deepEqual(
      getEscPosPrintAreaWidthCommand("58mm"),
      [0x1d, 0x57, 0x80, 0x01]
    );
    assert.deepEqual(
      getEscPosPrintAreaWidthCommand("80mm"),
      [0x1d, 0x57, 0x40, 0x02]
    );

    const bytes80 = buildOrderReceiptEscPosBytes(SAMPLE_RECEIPT, {
      paperSize: "80mm",
      mode: "customer",
    });
    const buf80 = Buffer.from(bytes80);
    assert.ok(buf80.includes(Buffer.from([0x1b, 0x4d, 0x00]))); // Font A
    assert.ok(buf80.includes(Buffer.from([0x1d, 0x4c, 0x00, 0x00]))); // GS L 0 0
    assert.ok(buf80.includes(Buffer.from([0x1d, 0x57, 0x40, 0x02]))); // GS W 576 dots

    const ascii80 = buf80.toString("ascii");
    assert.ok(ascii80.includes("=".repeat(48)));
    assert.ok(ascii80.includes("-".repeat(48)));

    const lines80 = buildOrderReceiptTextLines(SAMPLE_RECEIPT, {
      paperSize: "80mm",
      mode: "both",
    });
    assert.ok(lines80.some((line) => line.length === 48));

    const test80 = Buffer.from(
      buildBluetoothTestPrintEscPosBytes("80mm", "EPSON-TM82")
    );
    assert.ok(test80.includes(Buffer.from([0x1d, 0x57, 0x40, 0x02])));
    assert.ok(test80.toString("ascii").includes("80mm (48 col)"));
    assert.ok(
      test80
        .toString("ascii")
        .includes("123456789012345678901234567890123456789012345678")
    );
  });
});
