import ExcelJS from "exceljs";
import { jsPDF } from "jspdf";
import autoTable from "jspdf-autotable";
import { formatDateTimeWIB } from "./datetime.ts";
import { formatRupiah, roundRupiah } from "./money.ts";
import type { DailyReportSections } from "./types/database.ts";

export interface HoldingReportOutletSummary {
  outletId: string;
  outletName: string;
  dateWib: string;
  paidOrdersCount: number;
  cancelledOrdersCount: number;
  pendingOrdersCount: number;
  grossSales: number;
  totalDiscount: number;
  totalRefund: number;
  netSales: number;
  qrisSales: number;
  cashSales: number;
  totalService: number;
  totalTax: number;
  cogsAmount: number;
  grossProfit: number;
  operatingExpenses: number;
  netProfit: number;
  cashInflow: number;
  cashOutflow: number;
  netCashFlow: number;
  journalCount: number;
  inventoryAssetValue: number;
  supplierPayable: number;
  lowStockCount: number;
  wasteAmount: number;
  purchaseOrderAmount: number;
  auditLogsCount: number;
}

export interface HoldingReportTotals {
  paidOrdersCount: number;
  cancelledOrdersCount: number;
  grossSales: number;
  totalDiscount: number;
  totalRefund: number;
  netSales: number;
  qrisSales: number;
  cashSales: number;
  totalService: number;
  totalTax: number;
  cogsAmount: number;
  grossProfit: number;
  operatingExpenses: number;
  netProfit: number;
  cashInflow: number;
  cashOutflow: number;
  netCashFlow: number;
  journalCount: number;
  inventoryAssetValue: number;
  supplierPayable: number;
  wasteAmount: number;
  auditLogsCount: number;
}

export interface HoldingReportOrderRow {
  orderNo: string;
  createdAt: string;
  source: string;
  orderType: string;
  paymentChoice: string;
  status: string;
  subtotal: number;
  discount: number;
  serviceAmount: number;
  taxAmount: number;
  total: number;
  cogsAmount: number;
  cancelReason: string;
}

export interface HoldingReportJournalRow {
  journalNo: string;
  entryDate: string;
  sourceType: string;
  description: string;
  debitAccount: string;
  creditAccount: string;
  amount: number;
  createdAt: string;
}

export interface HoldingReportIngredientRow {
  name: string;
  category: string;
  unit: string;
  currentStock: number;
  minStock: number;
  unitCost: number;
}

export interface HoldingReportAuditRow {
  createdAt: string;
  role: string;
  action: string;
  entity: string;
  entityId: string;
  reason: string;
}

export interface HoldingOutletReportDetail {
  summary: HoldingReportOutletSummary;
  orders: ReadonlyArray<HoldingReportOrderRow>;
  journals: ReadonlyArray<HoldingReportJournalRow>;
  ingredients: ReadonlyArray<HoldingReportIngredientRow>;
  audits: ReadonlyArray<HoldingReportAuditRow>;
}

export interface BuildDailyHoldingFilesInput {
  dateWib: string;
  generatedAtWib: string;
  sections: DailyReportSections;
  outlets: ReadonlyArray<HoldingOutletReportDetail>;
  totals: HoldingReportTotals;
}

const EXCEL_CURRENCY_FORMAT = '"Rp "#,##0;("Rp "#,##0);"Rp "0';
const EXCEL_INT_FORMAT = "#,##0";

export function buildSafeExcelSheetName(
  usedNames: Set<string>,
  prefix: string,
  suffix: string
): string {
  const cleanPrefix =
    prefix.replace(/[\\/?*[\]:]/g, " ").replace(/\s+/g, " ").trim() || "Outlet";
  const cleanSuffix = suffix
    .replace(/[\\/?*[\]:]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  const maxPrefixLen = Math.max(4, 31 - (cleanSuffix.length > 0 ? cleanSuffix.length + 3 : 0));
  const baseName = cleanSuffix
    ? `${cleanPrefix.slice(0, maxPrefixLen)} - ${cleanSuffix}`
    : cleanPrefix.slice(0, 31);

  let candidate = baseName.slice(0, 31);
  let counter = 2;
  while (usedNames.has(candidate.toLowerCase())) {
    const tag = ` (${counter})`;
    candidate = `${baseName.slice(0, 31 - tag.length)}${tag}`;
    counter += 1;
  }
  usedNames.add(candidate.toLowerCase());
  return candidate;
}

function styleTableHeaderRow(row: ExcelJS.Row): void {
  row.height = 24;
  row.eachCell((cell) => {
    cell.font = { bold: true, color: { argb: "FFFFFFFF" }, size: 10 };
    cell.fill = {
      type: "pattern",
      pattern: "solid",
      fgColor: { argb: "FF0F172A" },
    };
    cell.alignment = { vertical: "middle", horizontal: "center", wrapText: true };
    cell.border = {
      top: { style: "thin", color: { argb: "FF334155" } },
      bottom: { style: "thin", color: { argb: "FF334155" } },
      left: { style: "thin", color: { argb: "FF334155" } },
      right: { style: "thin", color: { argb: "FF334155" } },
    };
  });
}

function applySheetTitle(
  sheet: ExcelJS.Worksheet,
  title: string,
  subtitle: string,
  columnCount: number
): void {
  const titleRow = sheet.addRow([title]);
  titleRow.height = 24;
  titleRow.getCell(1).font = { bold: true, size: 13, color: { argb: "FF0F172A" } };
  if (columnCount > 1) {
    sheet.mergeCells(1, 1, 1, columnCount);
  }

  const subRow = sheet.addRow([subtitle]);
  subRow.height = 18;
  subRow.getCell(1).font = { size: 9, color: { argb: "FF475569" } };
  if (columnCount > 1) {
    sheet.mergeCells(2, 1, 2, columnCount);
  }

  sheet.addRow([]);
}

function autoFitColumns(
  sheet: ExcelJS.Worksheet,
  minWidth = 12,
  maxWidth = 42,
  headerRowNumber = 4
): void {
  sheet.columns.forEach((col, colIndex) => {
    let widest = minWidth;
    col.eachCell?.({ includeEmpty: false }, (cell, rowNumber) => {
      if (rowNumber < headerRowNumber) return;
      const text =
        typeof cell.value === "number"
          ? `Rp ${cell.value.toLocaleString("id-ID")}`
          : String(cell.value ?? "");
      widest = Math.max(widest, Math.min(maxWidth, text.length + 4));
    });
    sheet.getColumn(colIndex + 1).width = widest;
  });
}

function applyCurrencyOrIntCells(
  row: ExcelJS.Row,
  currencyCols: ReadonlyArray<number>,
  intCols: ReadonlyArray<number> = []
): void {
  for (const col of currencyCols) {
    const cell = row.getCell(col);
    cell.numFmt = EXCEL_CURRENCY_FORMAT;
    cell.alignment = { vertical: "middle", horizontal: "right" };
  }
  for (const col of intCols) {
    const cell = row.getCell(col);
    cell.numFmt = EXCEL_INT_FORMAT;
    cell.alignment = { vertical: "middle", horizontal: "right" };
  }
  row.eachCell((cell) => {
    cell.border = {
      top: { style: "thin", color: { argb: "FFE2E8F0" } },
      bottom: { style: "thin", color: { argb: "FFE2E8F0" } },
      left: { style: "thin", color: { argb: "FFE2E8F0" } },
      right: { style: "thin", color: { argb: "FFE2E8F0" } },
    };
  });
}

function addConsolidationSheet(
  workbook: ExcelJS.Workbook,
  usedNames: Set<string>,
  input: BuildDailyHoldingFilesInput
): void {
  const sheetName = buildSafeExcelSheetName(usedNames, "Ringkasan Konsolidasi", "");
  const sheet = workbook.addWorksheet(sheetName);

  const headers = [
    "Outlet",
    "Transaksi Lunas",
    "Batal",
    "Penjualan Kotor",
    "QRIS",
    "Tunai",
    "Diskon",
    "Refund",
    "Penjualan Bersih",
    "Service",
    "Pajak",
    "HPP",
    "Laba Kotor",
    "Beban Ops",
    "Laba Bersih",
    "Kas Masuk",
    "Kas Keluar",
    "Arus Kas Bersih",
    "Jurnal",
    "Nilai Stok",
    "Hutang Supplier",
    "Audit Log",
  ];

  applySheetTitle(
    sheet,
    `Laporan Keuangan & Akuntansi Harian — f&b1621 (${input.dateWib})`,
    `Dicetak pada ${input.generatedAtWib} • Total ${input.outlets.length} Outlet`,
    headers.length
  );

  const headerRow = sheet.addRow(headers);
  styleTableHeaderRow(headerRow);
  sheet.views = [{ state: "frozen", ySplit: 4 }];

  const currencyCols = [4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 20, 21];
  const intCols = [2, 3, 19, 22];

  for (const detail of input.outlets) {
    const s = detail.summary;
    const row = sheet.addRow([
      s.outletName,
      s.paidOrdersCount,
      s.cancelledOrdersCount,
      s.grossSales,
      s.qrisSales,
      s.cashSales,
      s.totalDiscount,
      s.totalRefund,
      s.netSales,
      s.totalService,
      s.totalTax,
      s.cogsAmount,
      s.grossProfit,
      s.operatingExpenses,
      s.netProfit,
      s.cashInflow,
      s.cashOutflow,
      s.netCashFlow,
      s.journalCount,
      s.inventoryAssetValue,
      s.supplierPayable,
      s.auditLogsCount,
    ]);
    applyCurrencyOrIntCells(row, currencyCols, intCols);
  }

  const t = input.totals;
  const totalRow = sheet.addRow([
    "TOTAL KONSOLIDASI",
    t.paidOrdersCount,
    t.cancelledOrdersCount,
    t.grossSales,
    t.qrisSales,
    t.cashSales,
    t.totalDiscount,
    t.totalRefund,
    t.netSales,
    t.totalService,
    t.totalTax,
    t.cogsAmount,
    t.grossProfit,
    t.operatingExpenses,
    t.netProfit,
    t.cashInflow,
    t.cashOutflow,
    t.netCashFlow,
    t.journalCount,
    t.inventoryAssetValue,
    t.supplierPayable,
    t.auditLogsCount,
  ]);
  applyCurrencyOrIntCells(totalRow, currencyCols, intCols);
  totalRow.eachCell((cell) => {
    cell.font = { bold: true, color: { argb: "FF0F172A" } };
    cell.fill = {
      type: "pattern",
      pattern: "solid",
      fgColor: { argb: "FFF1F5F9" },
    };
  });

  autoFitColumns(sheet);
}

function buildOutletMetricRows(
  s: HoldingReportOutletSummary,
  sections: DailyReportSections
): Array<[string, string | number, "text" | "currency" | "int"]> {
  const rows: Array<[string, string | number, "text" | "currency" | "int"]> = [
    ["Nama Outlet", s.outletName, "text"],
    ["Tanggal Laporan (WIB)", s.dateWib, "text"],
    ["Transaksi Lunas", s.paidOrdersCount, "int"],
    ["Order Dibatalkan", s.cancelledOrdersCount, "int"],
    ["Order Pending", s.pendingOrdersCount, "int"],
  ];

  if (sections.sales) {
    rows.push(
      ["Penjualan Kotor (Gross Sales)", s.grossSales, "currency"],
      ["Penjualan QRIS", s.qrisSales, "currency"],
      ["Penjualan Tunai", s.cashSales, "currency"],
      ["Total Diskon", s.totalDiscount, "currency"],
      ["Total Refund", s.totalRefund, "currency"],
      ["Penjualan Bersih (Net Sales)", s.netSales, "currency"]
    );
  }
  if (sections.tax) {
    rows.push(
      ["Service Charge Terkumpul", s.totalService, "currency"],
      ["Pajak (PPN/PB1) Terkumpul", s.totalTax, "currency"]
    );
  }
  if (sections.profit_loss) {
    rows.push(
      ["HPP Bahan Baku (BOM)", s.cogsAmount, "currency"],
      ["Laba Kotor (Gross Profit)", s.grossProfit, "currency"],
      ["Beban Operasional & Waste", s.operatingExpenses, "currency"],
      ["Laba Bersih Harian (Net Profit)", s.netProfit, "currency"]
    );
  }
  if (sections.cash_flow) {
    rows.push(
      ["Kas Masuk Harian", s.cashInflow, "currency"],
      ["Kas Keluar Harian", s.cashOutflow, "currency"],
      ["Arus Kas Bersih Harian", s.netCashFlow, "currency"]
    );
  }
  if (sections.inventory) {
    rows.push(
      ["Nilai Aset Stok Bahan Baku", s.inventoryAssetValue, "currency"],
      ["Item Stok Menipis / Habis", s.lowStockCount, "int"],
      ["Total Hutang Supplier", s.supplierPayable, "currency"],
      ["Total Nilai Waste Hari Ini", s.wasteAmount, "currency"],
      ["Total Nilai Purchase Order Hari Ini", s.purchaseOrderAmount, "currency"]
    );
  }
  if (sections.journals) {
    rows.push(["Jumlah Entri Jurnal Umum Hari Ini", s.journalCount, "int"]);
  }
  if (sections.audit) {
    rows.push(["Jumlah Aktivitas Jejak Audit Hari Ini", s.auditLogsCount, "int"]);
  }

  return rows;
}

function addOutletSheets(
  workbook: ExcelJS.Workbook,
  usedNames: Set<string>,
  detail: HoldingOutletReportDetail,
  input: BuildDailyHoldingFilesInput
): void {
  const s = detail.summary;

  // 1. Ringkasan Keuangan Outlet
  const summarySheet = workbook.addWorksheet(
    buildSafeExcelSheetName(usedNames, s.outletName, "Ringkasan")
  );
  applySheetTitle(
    summarySheet,
    `Ringkasan Keuangan — ${s.outletName} (${input.dateWib})`,
    `Dicetak pada ${input.generatedAtWib}`,
    2
  );
  styleTableHeaderRow(summarySheet.addRow(["Komponen Laporan", "Nilai"]));
  summarySheet.views = [{ state: "frozen", ySplit: 4 }];

  for (const [label, value, kind] of buildOutletMetricRows(s, input.sections)) {
    const row = summarySheet.addRow([label, value]);
    applyCurrencyOrIntCells(
      row,
      kind === "currency" ? [2] : [],
      kind === "int" ? [2] : []
    );
  }
  autoFitColumns(summarySheet, 18, 48);

  // 2. Transaksi & Refund
  if (input.sections.sales) {
    const txSheet = workbook.addWorksheet(
      buildSafeExcelSheetName(usedNames, s.outletName, "Transaksi")
    );
    const headers = [
      "No. Order",
      "Waktu Buat (WIB)",
      "Sumber",
      "Tipe",
      "Metode Bayar",
      "Status",
      "Subtotal",
      "Diskon",
      "Service",
      "Pajak",
      "Total",
      "HPP",
      "Alasan Batal",
    ];
    applySheetTitle(
      txSheet,
      `Daftar Transaksi — ${s.outletName} (${input.dateWib})`,
      `Total ${detail.orders.length} transaksi tercatat`,
      headers.length
    );
    styleTableHeaderRow(txSheet.addRow(headers));
    txSheet.views = [{ state: "frozen", ySplit: 4 }];

    for (const o of detail.orders) {
      const row = txSheet.addRow([
        o.orderNo,
        formatDateTimeWIB(o.createdAt),
        o.source,
        o.orderType,
        o.paymentChoice,
        o.status,
        o.subtotal,
        o.discount,
        o.serviceAmount,
        o.taxAmount,
        o.total,
        o.cogsAmount,
        o.cancelReason,
      ]);
      applyCurrencyOrIntCells(row, [7, 8, 9, 10, 11, 12]);
    }
    autoFitColumns(txSheet);
  }

  // 3. Jurnal Umum
  if (input.sections.journals) {
    const jSheet = workbook.addWorksheet(
      buildSafeExcelSheetName(usedNames, s.outletName, "Jurnal")
    );
    const headers = [
      "No. Jurnal",
      "Tanggal",
      "Sumber",
      "Keterangan",
      "Akun Debit",
      "Akun Kredit",
      "Nominal (Rp)",
      "Waktu Catat (WIB)",
    ];
    applySheetTitle(
      jSheet,
      `Buku Jurnal Umum — ${s.outletName} (${input.dateWib})`,
      `Total ${detail.journals.length} entri jurnal`,
      headers.length
    );
    styleTableHeaderRow(jSheet.addRow(headers));
    jSheet.views = [{ state: "frozen", ySplit: 4 }];

    for (const j of detail.journals) {
      const row = jSheet.addRow([
        j.journalNo,
        j.entryDate,
        j.sourceType,
        j.description,
        j.debitAccount,
        j.creditAccount,
        j.amount,
        formatDateTimeWIB(j.createdAt),
      ]);
      applyCurrencyOrIntCells(row, [7]);
    }
    autoFitColumns(jSheet);
  }

  // 4. Posisi Stok Bahan
  if (input.sections.inventory) {
    const invSheet = workbook.addWorksheet(
      buildSafeExcelSheetName(usedNames, s.outletName, "Stok")
    );
    const headers = [
      "Nama Bahan",
      "Kategori",
      "Satuan",
      "Stok Saat Ini",
      "Stok Minimum",
      "Harga Satuan (Rp)",
      "Nilai Aset (Rp)",
    ];
    applySheetTitle(
      invSheet,
      `Posisi Stok Bahan Baku — ${s.outletName} (${input.dateWib})`,
      `Total ${detail.ingredients.length} bahan baku`,
      headers.length
    );
    styleTableHeaderRow(invSheet.addRow(headers));
    invSheet.views = [{ state: "frozen", ySplit: 4 }];

    for (const ing of detail.ingredients) {
      const assetVal = roundRupiah(ing.currentStock * ing.unitCost);
      const row = invSheet.addRow([
        ing.name,
        ing.category,
        ing.unit,
        ing.currentStock,
        ing.minStock,
        ing.unitCost,
        assetVal,
      ]);
      applyCurrencyOrIntCells(row, [6, 7]);
    }
    autoFitColumns(invSheet);
  }

  // 5. Jejak Audit
  if (input.sections.audit) {
    const auditSheet = workbook.addWorksheet(
      buildSafeExcelSheetName(usedNames, s.outletName, "Audit")
    );
    const headers = [
      "Waktu (WIB)",
      "Role",
      "Aksi",
      "Entitas",
      "ID Entitas",
      "Alasan",
    ];
    applySheetTitle(
      auditSheet,
      `Log Jejak Audit — ${s.outletName} (${input.dateWib})`,
      `Total ${detail.audits.length} log aktivitas`,
      headers.length
    );
    styleTableHeaderRow(auditSheet.addRow(headers));
    auditSheet.views = [{ state: "frozen", ySplit: 4 }];

    for (const a of detail.audits) {
      const row = auditSheet.addRow([
        formatDateTimeWIB(a.createdAt),
        a.role,
        a.action,
        a.entity,
        a.entityId,
        a.reason,
      ]);
      applyCurrencyOrIntCells(row, []);
    }
    autoFitColumns(auditSheet);
  }
}

/**
 * Menghasilkan workbook Excel (.xlsx) multi-sheet lengkap untuk backup harian Owner.
 */
export async function buildDailyHoldingWorkbookBuffer(
  input: BuildDailyHoldingFilesInput
): Promise<Buffer> {
  const workbook = new ExcelJS.Workbook();
  workbook.creator = "f&b1621 POS & Accounting";
  workbook.created = new Date();

  const usedNames = new Set<string>();
  addConsolidationSheet(workbook, usedNames, input);

  for (const outletDetail of input.outlets) {
    addOutletSheets(workbook, usedNames, outletDetail, input);
  }

  const arrayBuffer = await workbook.xlsx.writeBuffer();
  return Buffer.from(arrayBuffer);
}

type JsPdfWithAutoTable = jsPDF & {
  lastAutoTable?: { finalY?: number };
};

function getNextTableY(doc: jsPDF, fallbackY: number): number {
  const withTable = doc as JsPdfWithAutoTable;
  const finalY = withTable.lastAutoTable?.finalY;
  return typeof finalY === "number" ? finalY + 8 : fallbackY;
}

/**
 * Menghasilkan laporan eksekutif PDF (.pdf) landscape siap baca & cetak untuk Owner.
 */
export function buildDailyHoldingPdfBuffer(
  input: BuildDailyHoldingFilesInput
): Buffer {
  const doc = new jsPDF({
    orientation: "landscape",
    unit: "mm",
    format: "a4",
  });

  doc.setFont("helvetica", "bold");
  doc.setFontSize(15);
  doc.setTextColor(15, 23, 42);
  doc.text(
    `f&b1621 — Laporan Keuangan & Akuntansi Harian (${input.dateWib})`,
    14,
    15
  );

  doc.setFont("helvetica", "normal");
  doc.setFontSize(9);
  doc.setTextColor(71, 85, 105);
  doc.text(
    `Dicetak: ${input.generatedAtWib}  |  Cakupan: ${input.outlets.length} Outlet`,
    14,
    21
  );

  const t = input.totals;
  autoTable(doc, {
    startY: 26,
    head: [
      [
        "Outlet",
        "Bill",
        "Penj. Kotor",
        "QRIS",
        "Tunai",
        "Diskon + Rfd",
        "Penj. Bersih",
        "HPP",
        "Laba Bersih",
        "Arus Kas",
        "Nilai Stok",
      ],
    ],
    body: [
      ...input.outlets.map(({ summary: s }) => [
        s.outletName,
        String(s.paidOrdersCount),
        formatRupiah(s.grossSales),
        formatRupiah(s.qrisSales),
        formatRupiah(s.cashSales),
        formatRupiah(s.totalDiscount + s.totalRefund),
        formatRupiah(s.netSales),
        formatRupiah(s.cogsAmount),
        formatRupiah(s.netProfit),
        formatRupiah(s.netCashFlow),
        formatRupiah(s.inventoryAssetValue),
      ]),
      [
        "TOTAL KONSOLIDASI",
        String(t.paidOrdersCount),
        formatRupiah(t.grossSales),
        formatRupiah(t.qrisSales),
        formatRupiah(t.cashSales),
        formatRupiah(t.totalDiscount + t.totalRefund),
        formatRupiah(t.netSales),
        formatRupiah(t.cogsAmount),
        formatRupiah(t.netProfit),
        formatRupiah(t.netCashFlow),
        formatRupiah(t.inventoryAssetValue),
      ],
    ],
    theme: "grid",
    styles: {
      fontSize: 8,
      cellPadding: 2.2,
      textColor: [15, 23, 42],
      lineColor: [226, 232, 240],
      lineWidth: 0.2,
    },
    headStyles: {
      fillColor: [15, 23, 42],
      textColor: [255, 255, 255],
      fontStyle: "bold",
    },
    columnStyles: {
      0: { cellWidth: 36, fontStyle: "bold" },
      1: { halign: "right", cellWidth: 12 },
      2: { halign: "right" },
      3: { halign: "right" },
      4: { halign: "right" },
      5: { halign: "right" },
      6: { halign: "right", fontStyle: "bold" },
      7: { halign: "right" },
      8: { halign: "right", fontStyle: "bold" },
      9: { halign: "right" },
      10: { halign: "right" },
    },
    didParseCell(data) {
      if (data.section === "body" && data.row.index === input.outlets.length) {
        data.cell.styles.fillColor = [241, 245, 249];
        data.cell.styles.fontStyle = "bold";
      }
    },
  });

  // Rincian KPI & Jurnal Ringkas per Outlet
  for (const detail of input.outlets) {
    const s = detail.summary;
    let nextY = getNextTableY(doc, 70);
    if (nextY > 170) {
      doc.addPage();
      nextY = 16;
    }

    doc.setFont("helvetica", "bold");
    doc.setFontSize(11);
    doc.setTextColor(15, 23, 42);
    doc.text(`Rincian Outlet: ${s.outletName}`, 14, nextY);

    const metricRows = buildOutletMetricRows(s, input.sections).map(
      ([label, value, kind]) => [
        label,
        kind === "currency" ? formatRupiah(Number(value)) : String(value),
      ]
    );

    autoTable(doc, {
      startY: nextY + 3,
      head: [["Pos Laporan Keuangan & Operasional", "Nilai"]],
      body: metricRows,
      theme: "striped",
      styles: {
        fontSize: 8,
        cellPadding: 2,
        textColor: [15, 23, 42],
      },
      headStyles: {
        fillColor: [30, 136, 229],
        textColor: [255, 255, 255],
        fontStyle: "bold",
      },
      columnStyles: {
        0: { cellWidth: 120 },
        1: { halign: "right", fontStyle: "bold" },
      },
    });

    if (input.sections.journals && detail.journals.length > 0) {
      let journalY = getNextTableY(doc, 90);
      if (journalY > 175) {
        doc.addPage();
        journalY = 16;
      }

      autoTable(doc, {
        startY: journalY,
        head: [
          [
            `Jurnal Umum (${s.outletName})`,
            "Tanggal",
            "Sumber",
            "Keterangan",
            "Debit",
            "Kredit",
            "Nominal",
          ],
        ],
        body: detail.journals.slice(0, 60).map((j) => [
          j.journalNo,
          j.entryDate,
          j.sourceType,
          j.description,
          j.debitAccount,
          j.creditAccount,
          formatRupiah(j.amount),
        ]),
        theme: "grid",
        styles: { fontSize: 7.5, cellPadding: 1.8, textColor: [15, 23, 42] },
        headStyles: {
          fillColor: [51, 65, 85],
          textColor: [255, 255, 255],
          fontStyle: "bold",
        },
        columnStyles: {
          0: { cellWidth: 28 },
          1: { cellWidth: 22 },
          2: { cellWidth: 24 },
          6: { halign: "right", fontStyle: "bold", cellWidth: 28 },
        },
      });
    }
  }

  const totalPages = doc.getNumberOfPages();
  for (let p = 1; p <= totalPages; p += 1) {
    doc.setPage(p);
    doc.setFont("helvetica", "normal");
    doc.setFontSize(8);
    doc.setTextColor(100, 116, 139);
    doc.text(
      `Halaman ${p} dari ${totalPages} — f&b1621 POS & Akuntansi`,
      14,
      doc.internal.pageSize.getHeight() - 7
    );
  }

  return Buffer.from(doc.output("arraybuffer"));
}
