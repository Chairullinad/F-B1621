import ExcelJS from "exceljs";
import {
  calculateEffectiveUnitHpp,
  calculateItemMargin,
  calculatePurchaseOrderTotals,
  CENTRAL_MOVEMENT_LABELS,
  OUTLET_MOVEMENT_LABELS,
  OUTLET_REQUEST_STATUS_LABELS,
  WAREHOUSE_TRANSFER_STATUS_LABELS,
} from "./central-warehouse.ts";
import { formatDateTimeWIB } from "./datetime.ts";
import type {
  CentralIngredientRow,
  CentralStockOpnameRow,
  CentralSupplierRow,
  CentralPurchaseOrderRow,
  IngredientRow,
  ProductRecipeRow,
  ProductRow,
  PurchaseOrderRow,
  StockMovementRow,
  StockOpnameRow,
  SupplierRow,
} from "./types/database.ts";

const RUPIAH_FMT = '"Rp" #,##0;("Rp" #,##0);"Rp" 0';
const QTY_FMT = "#,##0.###";
const PCT_FMT = "0.0%";

function createStyledWorkbook(creator = "f&b1621 Inventory"): ExcelJS.Workbook {
  const wb = new ExcelJS.Workbook();
  wb.creator = creator;
  wb.created = new Date();
  return wb;
}

function addBannerAndHeader(
  sheet: ExcelJS.Worksheet,
  title: string,
  subtitle: string,
  headers: ReadonlyArray<string>
): number {
  const colCount = Math.max(1, headers.length);
  const r1 = sheet.addRow([title]);
  r1.height = 24;
  r1.getCell(1).font = { bold: true, size: 13, color: { argb: "FF0F172A" } };
  if (colCount > 1) sheet.mergeCells(1, 1, 1, colCount);

  const r2 = sheet.addRow([subtitle]);
  r2.height = 18;
  r2.getCell(1).font = { size: 9, color: { argb: "FF475569" } };
  if (colCount > 1) sheet.mergeCells(2, 1, 2, colCount);

  sheet.addRow([]);

  const headerRow = sheet.addRow([...headers]);
  headerRow.height = 26;
  headerRow.eachCell((cell) => {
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

  sheet.views = [{ state: "frozen", ySplit: 4 }];
  return 4;
}

function formatDataRow(
  row: ExcelJS.Row,
  options?: {
    currencyCols?: ReadonlyArray<number>;
    qtyCols?: ReadonlyArray<number>;
    pctCols?: ReadonlyArray<number>;
  }
): void {
  for (const c of options?.currencyCols ?? []) {
    const cell = row.getCell(c);
    cell.numFmt = RUPIAH_FMT;
    cell.alignment = { vertical: "middle", horizontal: "right" };
  }
  for (const c of options?.qtyCols ?? []) {
    const cell = row.getCell(c);
    cell.numFmt = QTY_FMT;
    cell.alignment = { vertical: "middle", horizontal: "right" };
  }
  for (const c of options?.pctCols ?? []) {
    const cell = row.getCell(c);
    cell.numFmt = PCT_FMT;
    cell.alignment = { vertical: "middle", horizontal: "right" };
  }
  row.eachCell((cell) => {
    cell.border = {
      top: { style: "thin", color: { argb: "FFE2E8F0" } },
      bottom: { style: "thin", color: { argb: "FFE2E8F0" } },
      left: { style: "thin", color: { argb: "FFE2E8F0" } },
      right: { style: "thin", color: { argb: "FFE2E8F0" } },
    };
    if (!cell.alignment) {
      cell.alignment = { vertical: "middle" };
    }
  });
}

function autoFitSheet(sheet: ExcelJS.Worksheet, headerRow = 4): void {
  sheet.columns.forEach((col, idx) => {
    let maxLen = 12;
    col.eachCell?.({ includeEmpty: false }, (cell, rowNum) => {
      if (rowNum < headerRow) return;
      const val = cell.value;
      const text =
        val && typeof val === "object" && "result" in val
          ? String(val.result ?? "")
          : typeof val === "number"
            ? val.toLocaleString("id-ID")
            : String(val ?? "");
      maxLen = Math.max(maxLen, Math.min(44, text.length + 5));
    });
    sheet.getColumn(idx + 1).width = maxLen;
  });
}

export async function buildCentralCatalogExcelBuffer(params: {
  ingredients: CentralIngredientRow[];
  mappings: Array<{
    central_ingredient_id: string;
    outlet_name: string;
    outlet_stock: number;
    mapped_by_name: string | null;
    created_at: string;
  }>;
}): Promise<Buffer> {
  const wb = createStyledWorkbook();
  const s1 = wb.addWorksheet("Master Barang & HPP");
  addBannerAndHeader(
    s1,
    "MASTER BARANG GUDANG UMUM — DATA BARANG, OUTLET & HPP",
    `Diekspor pada ${formatDateTimeWIB(new Date().toISOString())} (Aturan 1 Baris = 1 Outlet | Formula HPP = Harga Beli - Diskon + Ongkir + PPN)`,
    [
      "No",
      "SKU",
      "Nama Barang",
      "Kategori Umum",
      "Satuan",
      "Outlet Tujuan",
      "Stok Pusat",
      "Min Stok",
      "Max Stok",
      "Harga Beli (Rp)",
      "Diskon (Rp)",
      "Ongkir (Rp)",
      "PPN (Rp)",
      "HPP Modal (Rp)",
      "Harga Jual (Rp)",
      "Margin (Rp)",
      "Margin (%)",
      "Toleransi Untung (%)",
      "Nilai Aset Stok (Rp)",
      "Catatan",
      "User Input",
      "Waktu Input (WIB)",
    ]
  );

  const outletNameByCentral = new Map<string, string>();
  for (const m of params.mappings) {
    if (!outletNameByCentral.has(m.central_ingredient_id)) {
      outletNameByCentral.set(m.central_ingredient_id, m.outlet_name);
    }
  }

  params.ingredients.forEach((item, idx) => {
    const rNum = 5 + idx;
    const buyPrice = Number(item.purchase_price ?? item.unit_cost ?? 0);
    const disc = Number(item.purchase_discount ?? 0);
    const ship = Number(item.shipping_cost ?? 0);
    const ppn = Number(item.ppn_amount ?? 0);
    const hpp =
      item.purchase_price !== undefined
        ? calculateEffectiveUnitHpp({
            purchasePrice: buyPrice,
            purchaseDiscount: disc,
            shippingCost: ship,
            ppnAmount: ppn,
          })
        : Number(item.unit_cost ?? 0);
    const sellPrice = Number(item.selling_price ?? 0);
    const margin = calculateItemMargin({ hppUnitCost: hpp, sellingPrice: sellPrice });
    const assetVal = Math.round(Math.max(0, item.current_stock) * hpp);

    const row = s1.addRow([
      idx + 1,
      item.sku ?? "-",
      item.name,
      item.category,
      item.unit,
      outletNameByCentral.get(item.id) ?? "Belum Dipetakan",
      Number(item.current_stock),
      Number(item.min_stock),
      Number(item.max_stock ?? 0),
      buyPrice,
      disc,
      ship,
      ppn,
      { formula: `MAX(0,J${rNum}-K${rNum}+L${rNum}+M${rNum})`, result: hpp },
      sellPrice,
      { formula: `O${rNum}-N${rNum}`, result: margin.marginAmount },
      {
        formula: `IF(O${rNum}>0,(O${rNum}-N${rNum})/O${rNum},0)`,
        result: margin.sellingPrice > 0 ? margin.marginPercent / 100 : 0,
      },
      Number(item.loss_tolerance_percent ?? 0) / 100,
      { formula: `G${rNum}*N${rNum}`, result: assetVal },
      item.notes ?? "-",
      item.created_by_name ?? "Owner / Gudang",
      formatDateTimeWIB(item.created_at),
    ]);

    formatDataRow(row, {
      qtyCols: [7, 8, 9],
      currencyCols: [10, 11, 12, 13, 14, 15, 16, 19],
      pctCols: [17, 18],
    });
  });
  autoFitSheet(s1);

  const s2 = wb.addWorksheet("Pemetaan Outlet");
  addBannerAndHeader(
    s2,
    "PEMETAAN BARANG GUDANG UMUM KE OUTLET",
    `Total ${params.mappings.length} relasi aktif (1 Barang = 1 Outlet)`,
    ["No", "Nama Barang Pusat", "Satuan", "Outlet Tujuan", "Stok di Outlet", "Dipetakan Oleh", "Waktu (WIB)"]
  );
  const centralNameMap = new Map(
    params.ingredients.map((i) => [i.id, { name: i.name, unit: i.unit }])
  );
  params.mappings.forEach((m, idx) => {
    const meta = centralNameMap.get(m.central_ingredient_id);
    const row = s2.addRow([
      idx + 1,
      meta?.name ?? "-",
      meta?.unit ?? "-",
      m.outlet_name,
      Number(m.outlet_stock ?? 0),
      m.mapped_by_name ?? "Owner / Gudang",
      formatDateTimeWIB(m.created_at),
    ]);
    formatDataRow(row, { qtyCols: [5] });
  });
  autoFitSheet(s2);

  return Buffer.from(await wb.xlsx.writeBuffer());
}

export async function buildCentralImportTemplateExcelBuffer(params: {
  categories: ReadonlyArray<{ name: string }>;
  outlets: ReadonlyArray<{ name: string }>;
}): Promise<Buffer> {
  const wb = createStyledWorkbook();
  const sheet = wb.addWorksheet("Template Import Barang");
  const sampleCategory = params.categories[0]?.name ?? "Bahan Umum";
  const sampleOutlet = params.outlets[0]?.name ?? "";

  addBannerAndHeader(
    sheet,
    "TEMPLATE IMPORT MASTER BARANG GUDANG UMUM (1 BARIS = 1 OUTLET)",
    "Isi mulai baris ke-5. Kolom bertanda * wajib diisi. Hapus atau timpa 2 baris contoh di bawah sebelum mengunggah file.",
    [
      "SKU",
      "Nama Barang *",
      "Kategori Umum *",
      "Satuan *",
      "Outlet Tujuan (1 Barang = 1 Outlet)",
      "Stok Pusat",
      "Min Stok",
      "Max Stok",
      "Harga Beli (Rp)",
      "Diskon (Rp)",
      "Ongkir (Rp)",
      "PPN (Rp)",
      "Harga Jual (Rp)",
      "Toleransi Untung (%)",
      "Catatan",
    ]
  );

  const example1 = sheet.addRow([
    "BRG-001",
    "Contoh Susu UHT Full Cream",
    sampleCategory,
    "liter",
    sampleOutlet,
    20,
    5,
    50,
    18000,
    0,
    0,
    0,
    25000,
    20,
    "Contoh baris 1 - silakan ubah atau hapus",
  ]);
  formatDataRow(example1, {
    qtyCols: [6, 7, 8],
    currencyCols: [9, 10, 11, 12, 13],
  });

  const example2 = sheet.addRow([
    "",
    "Contoh Gula Aren Cair",
    sampleCategory,
    "kg",
    "",
    10,
    3,
    30,
    32000,
    0,
    0,
    0,
    45000,
    25,
    "Contoh baris 2 tanpa outlet - silakan ubah atau hapus",
  ]);
  formatDataRow(example2, {
    qtyCols: [6, 7, 8],
    currencyCols: [9, 10, 11, 12, 13],
  });

  autoFitSheet(sheet);

  const refSheet = wb.addWorksheet("Referensi Kategori & Outlet");
  addBannerAndHeader(
    refSheet,
    "REFERENSI NILAI VALID UNTUK IMPORT MASTER BARANG",
    "Gunakan penulisan persis dari kolom di bawah saat mengisi Template Import Barang.",
    ["Kategori Umum Tersedia", "Satuan Valid", "Nama Outlet Aktif"]
  );
  const units = ["kg", "gram", "liter", "ml", "pcs", "porsi", "pack", "dus", "botol", "kaleng"];
  const maxRows = Math.max(params.categories.length, units.length, params.outlets.length);
  for (let i = 0; i < maxRows; i += 1) {
    const r = refSheet.addRow([
      params.categories[i]?.name ?? "",
      units[i] ?? "",
      params.outlets[i]?.name ?? "",
    ]);
    formatDataRow(r);
  }
  autoFitSheet(refSheet);

  return Buffer.from(await wb.xlsx.writeBuffer());
}

export async function buildCentralSupplierPoExcelBuffer(params: {
  suppliers: CentralSupplierRow[];
  purchaseOrders: CentralPurchaseOrderRow[];
}): Promise<Buffer> {
  const wb = createStyledWorkbook();

  const s1 = wb.addWorksheet("Master Supplier Umum");
  addBannerAndHeader(
    s1,
    "MASTER SUPPLIER GUDANG UMUM",
    `Diekspor pada ${formatDateTimeWIB(new Date().toISOString())}`,
    [
      "No",
      "Nama Supplier",
      "Kategori Umum",
      "Kontak",
      "Alamat",
      "No. Rekening",
      "Jenis Pembayaran",
      "Tempo (Hari)",
      "Catatan Tempo",
      "User Input",
      "Waktu Input (WIB)",
    ]
  );
  params.suppliers.forEach((sup, idx) => {
    const row = s1.addRow([
      idx + 1,
      sup.name,
      sup.category,
      sup.contact,
      sup.address,
      sup.bank_account ?? "-",
      sup.payment_type,
      sup.default_tempo_days,
      sup.tempo_due_notes ?? "-",
      sup.created_by_name ?? "Owner",
      formatDateTimeWIB(sup.created_at),
    ]);
    formatDataRow(row, { qtyCols: [8] });
  });
  autoFitSheet(s1);

  const s2 = wb.addWorksheet("Purchase Order Pusat");
  addBannerAndHeader(
    s2,
    "DAFTAR PURCHASE ORDER (PO) GUDANG UMUM",
    "Total PO dihitung: Subtotal - Diskon + Ongkir + PPN",
    [
      "No",
      "No. PO",
      "Tgl Order",
      "Supplier",
      "Jenis Bayar",
      "Tempo (Hari)",
      "Jatuh Tempo",
      "Rincian Barang",
      "Subtotal (Rp)",
      "Diskon (Rp)",
      "Ongkir (Rp)",
      "PPN (Rp)",
      "Total Tagihan (Rp)",
      "Dibayar (Rp)",
      "Status",
      "Pembuat",
      "Penerima",
    ]
  );
  params.purchaseOrders.forEach((po, idx) => {
    const rNum = 5 + idx;
    const pricing = calculatePurchaseOrderTotals({
      subtotalAmount: Number(po.subtotal_amount ?? po.total_amount ?? 0),
      discountAmount: Number(po.discount_amount ?? 0),
      shippingCost: Number(po.shipping_cost ?? 0),
      ppnAmount: Number(po.ppn_amount ?? 0),
    });
    const row = s2.addRow([
      idx + 1,
      po.po_no,
      po.order_date,
      po.supplier_name_snapshot,
      po.payment_type,
      po.tempo_days,
      po.due_date ?? "-",
      po.items_summary,
      pricing.subtotalAmount,
      pricing.discountAmount,
      pricing.shippingCost,
      pricing.ppnAmount,
      {
        formula: `MAX(0,I${rNum}-J${rNum}+K${rNum}+L${rNum})`,
        result: Number(po.total_amount ?? pricing.totalAmount),
      },
      Number(po.paid_amount ?? 0),
      po.status.toUpperCase(),
      `${po.created_by_name} (${formatDateTimeWIB(po.created_at)})`,
      po.received_by_name && po.received_at
        ? `${po.received_by_name} (${formatDateTimeWIB(po.received_at)})`
        : "-",
    ]);
    formatDataRow(row, {
      qtyCols: [6],
      currencyCols: [9, 10, 11, 12, 13, 14],
    });
  });
  autoFitSheet(s2);

  return Buffer.from(await wb.xlsx.writeBuffer());
}

export async function buildDistributionExcelBuffer(params: {
  scopeLabel: string;
  transfers: Array<{
    transfer_no: string;
    transfer_date: string;
    source_label: string;
    target_label: string;
    status: keyof typeof WAREHOUSE_TRANSFER_STATUS_LABELS;
    total_items: number;
    total_qty: number;
    total_value: number;
    created_by_name: string;
    created_at: string;
    responded_by_name: string | null;
    responded_at: string | null;
    rejection_reason: string | null;
    notes: string | null;
    items: Array<{
      item_name_snapshot: string;
      qty: number;
      unit: string;
      unit_cost: number;
      subtotal: number;
    }>;
  }>;
  requests: Array<{
    request_no: string;
    outlet_name_snapshot: string;
    priority: string;
    status: keyof typeof OUTLET_REQUEST_STATUS_LABELS;
    requested_by_name: string;
    created_at: string;
    processed_by_name: string | null;
    processed_at: string | null;
    rejection_reason: string | null;
    items: Array<{
      item_name_snapshot: string;
      qty_requested: number;
      unit: string;
    }>;
  }>;
}): Promise<Buffer> {
  const wb = createStyledWorkbook();

  const s1 = wb.addWorksheet("Mutasi Antar Gudang");
  addBannerAndHeader(
    s1,
    `TRANSAKSI MUTASI ANTAR GUDANG & OUTLET (${params.scopeLabel})`,
    `Diekspor pada ${formatDateTimeWIB(new Date().toISOString())}`,
    [
      "No",
      "No. Mutasi",
      "Tgl Mutasi",
      "Asal",
      "Tujuan",
      "Jml Item",
      "Total Qty",
      "Total Nilai (Rp)",
      "Status",
      "User Pengirim",
      "Waktu Kirim (WIB)",
      "User Penerima / Penolak",
      "Waktu Konfirmasi (WIB)",
      "Alasan Tolak",
      "Catatan",
    ]
  );
  params.transfers.forEach((trf, idx) => {
    const row = s1.addRow([
      idx + 1,
      trf.transfer_no,
      trf.transfer_date,
      trf.source_label,
      trf.target_label,
      trf.total_items,
      trf.total_qty,
      trf.total_value,
      WAREHOUSE_TRANSFER_STATUS_LABELS[trf.status] ?? trf.status,
      trf.created_by_name,
      formatDateTimeWIB(trf.created_at),
      trf.responded_by_name ?? "-",
      trf.responded_at ? formatDateTimeWIB(trf.responded_at) : "-",
      trf.rejection_reason ?? "-",
      trf.notes ?? "-",
    ]);
    formatDataRow(row, { qtyCols: [6, 7], currencyCols: [8] });
  });
  autoFitSheet(s1);

  const s2 = wb.addWorksheet("Detail Item Mutasi");
  addBannerAndHeader(
    s2,
    "RINCIAN ITEM SETIAP DOKUMEN MUTASI",
    `Total ${params.transfers.length} dokumen mutasi`,
    ["No", "No. Mutasi", "Asal -> Tujuan", "Barang", "Qty", "Satuan", "HPP/Unit (Rp)", "Subtotal (Rp)", "Status"]
  );
  let detailIdx = 1;
  for (const trf of params.transfers) {
    for (const item of trf.items) {
      const rNum = 4 + detailIdx;
      const row = s2.addRow([
        detailIdx,
        trf.transfer_no,
        `${trf.source_label} -> ${trf.target_label}`,
        item.item_name_snapshot,
        item.qty,
        item.unit,
        item.unit_cost,
        { formula: `E${rNum}*G${rNum}`, result: item.subtotal },
        WAREHOUSE_TRANSFER_STATUS_LABELS[trf.status] ?? trf.status,
      ]);
      formatDataRow(row, { qtyCols: [5], currencyCols: [7, 8] });
      detailIdx += 1;
    }
  }
  autoFitSheet(s2);

  const s3 = wb.addWorksheet("Request Barang Outlet");
  addBannerAndHeader(
    s3,
    "DAFTAR REQUEST BARANG OUTLET KE GUDANG UMUM",
    `Total ${params.requests.length} permintaan`,
    [
      "No",
      "No. Request",
      "Outlet Pemohon",
      "Prioritas",
      "Daftar Barang Diminta",
      "Status",
      "User Pemohon",
      "Waktu Request (WIB)",
      "Diproses Oleh",
      "Waktu Proses (WIB)",
      "Alasan Tolak",
    ]
  );
  params.requests.forEach((req, idx) => {
    const row = s3.addRow([
      idx + 1,
      req.request_no,
      req.outlet_name_snapshot,
      req.priority.toUpperCase(),
      req.items
        .map((i) => `${i.item_name_snapshot} (${i.qty_requested} ${i.unit})`)
        .join(", "),
      OUTLET_REQUEST_STATUS_LABELS[req.status] ?? req.status,
      req.requested_by_name,
      formatDateTimeWIB(req.created_at),
      req.processed_by_name ?? "-",
      req.processed_at ? formatDateTimeWIB(req.processed_at) : "-",
      req.rejection_reason ?? "-",
    ]);
    formatDataRow(row);
  });
  autoFitSheet(s3);

  return Buffer.from(await wb.xlsx.writeBuffer());
}

export async function buildStockCardExcelBuffer(params: {
  title: string;
  scope: "central" | "outlet";
  movements: Array<{
    created_at: string;
    ingredient_name: string;
    category: string;
    movement_type: string;
    reference_no?: string | null;
    reference_id?: string | null;
    stock_before: number;
    qty_delta: number;
    stock_after: number;
    unit: string;
    total_cost: number;
    created_by_name?: string | null;
    notes?: string | null;
  }>;
}): Promise<Buffer> {
  const wb = createStyledWorkbook();
  const s1 = wb.addWorksheet("Kartu Stok");
  const labelMap: Record<string, string> =
    params.scope === "central"
      ? CENTRAL_MOVEMENT_LABELS
      : OUTLET_MOVEMENT_LABELS;

  addBannerAndHeader(
    s1,
    params.title.toUpperCase(),
    `Diekspor pada ${formatDateTimeWIB(new Date().toISOString())} — Total ${params.movements.length} transaksi`,
    [
      "No",
      "Datetime (WIB)",
      "Nama Barang",
      "Kategori",
      "Jenis Transaksi",
      "No. Referensi",
      "Stok Awal",
      "Masuk / Keluar",
      "Stok Akhir",
      "Satuan",
      "Nilai Biaya (Rp)",
      "User Pelaku",
      "Catatan",
    ]
  );

  params.movements.forEach((m, idx) => {
    const rNum = 5 + idx;
    const row = s1.addRow([
      idx + 1,
      formatDateTimeWIB(m.created_at),
      m.ingredient_name,
      m.category,
      labelMap[m.movement_type] ?? m.movement_type,
      m.reference_no ?? m.reference_id ?? "-",
      Number(m.stock_before ?? 0),
      Number(m.qty_delta ?? 0),
      { formula: `G${rNum}+H${rNum}`, result: Number(m.stock_after ?? 0) },
      m.unit,
      Number(m.total_cost ?? 0),
      m.created_by_name ?? "Sistem",
      m.notes ?? "-",
    ]);
    formatDataRow(row, { qtyCols: [7, 8, 9], currencyCols: [11] });
  });
  autoFitSheet(s1);

  return Buffer.from(await wb.xlsx.writeBuffer());
}

export async function buildOpnameExcelBuffer(params: {
  title: string;
  opnames: Array<CentralStockOpnameRow | StockOpnameRow>;
}): Promise<Buffer> {
  const wb = createStyledWorkbook();
  const s1 = wb.addWorksheet("Ringkasan Stock Opname");
  addBannerAndHeader(
    s1,
    params.title.toUpperCase(),
    `Diekspor pada ${formatDateTimeWIB(new Date().toISOString())}`,
    [
      "No",
      "No. SO",
      "Tanggal SO",
      "Status",
      "Jml Item",
      "Total Selisih (Rp)",
      "Dihitung Oleh",
      "Waktu Submit (WIB)",
      "Waktu Approval (WIB)",
      "Catatan",
    ]
  );

  const s2 = wb.addWorksheet("Detail Selisih Item");
  addBannerAndHeader(
    s2,
    "RINCIAN HITUNG FISIK & SELISIH STOCK OPNAME",
    "Selisih = Hitung Fisik - Stok Sistem",
    [
      "No",
      "No. SO",
      "Nama Barang",
      "Satuan",
      "Stok Sistem",
      "Hitung Fisik",
      "Selisih Qty",
      "HPP/Unit (Rp)",
      "Nilai Selisih (Rp)",
    ]
  );

  let detailNo = 1;
  params.opnames.forEach((op, idx) => {
    const row = s1.addRow([
      idx + 1,
      op.opname_no,
      op.opname_date,
      op.status.toUpperCase(),
      op.items_json.length,
      Number(op.total_variance_amount ?? 0),
      op.submitted_by_name,
      formatDateTimeWIB(op.created_at),
      op.approved_at ? formatDateTimeWIB(op.approved_at) : "-",
      op.notes ?? "-",
    ]);
    formatDataRow(row, { qtyCols: [5], currencyCols: [6] });

    for (const item of op.items_json) {
      const rNum = 4 + detailNo;
      const dRow = s2.addRow([
        detailNo,
        op.opname_no,
        item.ingredient_name,
        item.unit,
        Number(item.system_qty ?? 0),
        Number(item.physical_qty ?? 0),
        { formula: `F${rNum}-E${rNum}`, result: Number(item.variance_qty ?? 0) },
        Number(item.unit_cost ?? 0),
        {
          formula: `G${rNum}*H${rNum}`,
          result: Number(item.variance_amount ?? 0),
        },
      ]);
      formatDataRow(dRow, { qtyCols: [5, 6, 7], currencyCols: [8, 9] });
      detailNo += 1;
    }
  });

  autoFitSheet(s1);
  autoFitSheet(s2);
  return Buffer.from(await wb.xlsx.writeBuffer());
}

export async function buildOutletMasterAndTransactionsExcelBuffer(params: {
  outletName: string;
  ingredients: IngredientRow[];
  recipes: Array<
    ProductRecipeRow & {
      ingredient_name: string;
      unit: string;
      unit_cost: number;
    }
  >;
  products: ProductRow[];
  movements: Array<
    StockMovementRow & {
      ingredient_name: string;
      unit: string;
    }
  >;
  suppliers: SupplierRow[];
  purchaseOrders: PurchaseOrderRow[];
}): Promise<Buffer> {
  const wb = createStyledWorkbook();

  // Sheet 1: Master Bahan Baku + Rincian HPP & Margin
  const s1 = wb.addWorksheet("Master Bahan & HPP Margin");
  addBannerAndHeader(
    s1,
    `MASTER BAHAN BAKU OUTLET — ${params.outletName.toUpperCase()}`,
    `Diekspor pada ${formatDateTimeWIB(new Date().toISOString())} (Formula HPP = Harga Beli - Diskon + Ongkir + PPN)`,
    [
      "No",
      "Nama Bahan",
      "Kategori",
      "Satuan",
      "Gudang Utama",
      "Dapur Utama",
      "Bar Minuman",
      "Total Stok",
      "Min Stok",
      "Harga Beli (Rp)",
      "Diskon (Rp)",
      "Ongkir (Rp)",
      "PPN (Rp)",
      "HPP Modal (Rp)",
      "Harga Jual (Rp)",
      "Margin (Rp)",
      "Margin (%)",
      "Nilai Aset Stok (Rp)",
    ]
  );

  params.ingredients.forEach((ing, idx) => {
    const rNum = 5 + idx;
    const buyPrice = Number(ing.purchase_price ?? ing.unit_cost ?? 0);
    const disc = Number(ing.purchase_discount ?? 0);
    const ship = Number(ing.shipping_cost ?? 0);
    const ppn = Number(ing.ppn_amount ?? 0);
    const hpp =
      ing.purchase_price !== undefined
        ? calculateEffectiveUnitHpp({
            purchasePrice: buyPrice,
            purchaseDiscount: disc,
            shippingCost: ship,
            ppnAmount: ppn,
          })
        : Number(ing.unit_cost ?? 0);
    const sellPrice = Number(ing.selling_price ?? 0);
    const margin = calculateItemMargin({ hppUnitCost: hpp, sellingPrice: sellPrice });

    const row = s1.addRow([
      idx + 1,
      ing.name,
      ing.category,
      ing.unit,
      Number(ing.storage_stock?.gudang ?? 0),
      Number(ing.storage_stock?.dapur ?? 0),
      Number(ing.storage_stock?.bar ?? 0),
      Number(ing.current_stock ?? 0),
      Number(ing.min_stock ?? 0),
      buyPrice,
      disc,
      ship,
      ppn,
      { formula: `MAX(0,J${rNum}-K${rNum}+L${rNum}+M${rNum})`, result: hpp },
      sellPrice,
      { formula: `O${rNum}-N${rNum}`, result: margin.marginAmount },
      {
        formula: `IF(O${rNum}>0,(O${rNum}-N${rNum})/O${rNum},0)`,
        result: margin.sellingPrice > 0 ? margin.marginPercent / 100 : 0,
      },
      {
        formula: `H${rNum}*N${rNum}`,
        result: Math.round(Math.max(0, ing.current_stock) * hpp),
      },
    ]);
    formatDataRow(row, {
      qtyCols: [5, 6, 7, 8, 9],
      currencyCols: [10, 11, 12, 13, 14, 15, 16, 18],
      pctCols: [17],
    });
  });
  autoFitSheet(s1);

  // Sheet 2: Resep Menu (BOM) & Margin Menu
  const s2 = wb.addWorksheet("Resep Menu (BOM)");
  addBannerAndHeader(
    s2,
    `RESEP MENU (BOM) & MARGIN MENU — ${params.outletName.toUpperCase()}`,
    `Total ${params.recipes.length} baris komposisi resep`,
    [
      "No",
      "Nama Menu",
      "Harga Jual Menu (Rp)",
      "Bahan Baku",
      "Takaran / Porsi",
      "Satuan",
      "HPP Bahan / Unit (Rp)",
      "Biaya Bahan / Porsi (Rp)",
    ]
  );
  const prodMap = new Map(params.products.map((p) => [p.id, p]));
  params.recipes.forEach((rec, idx) => {
    const prod = prodMap.get(rec.product_id);
    const rNum = 5 + idx;
    const costPerPortion = Math.round(rec.qty_per_portion * rec.unit_cost);
    const row = s2.addRow([
      idx + 1,
      prod?.name ?? "Menu",
      Number(prod?.price ?? 0),
      rec.ingredient_name,
      Number(rec.qty_per_portion),
      rec.unit,
      Number(rec.unit_cost),
      { formula: `ROUND(E${rNum}*G${rNum},0)`, result: costPerPortion },
    ]);
    formatDataRow(row, { qtyCols: [5], currencyCols: [3, 7, 8] });
  });
  autoFitSheet(s2);

  // Sheet 3: Kartu Stok Outlet
  const s3 = wb.addWorksheet("Kartu Stok Outlet");
  addBannerAndHeader(
    s3,
    `KARTU STOK OUTLET — ${params.outletName.toUpperCase()}`,
    `${params.movements.length} mutasi terakhir`,
    [
      "No",
      "Datetime (WIB)",
      "Nama Bahan",
      "Lokasi",
      "Jenis Transaksi",
      "No. Referensi",
      "Stok Awal",
      "Masuk / Keluar",
      "Stok Akhir",
      "Satuan",
      "Nilai Biaya (Rp)",
      "User Pelaku",
      "Catatan",
    ]
  );
  params.movements.forEach((m, idx) => {
    const rNum = 5 + idx;
    const row = s3.addRow([
      idx + 1,
      formatDateTimeWIB(m.created_at),
      m.ingredient_name,
      m.location ?? "-",
      OUTLET_MOVEMENT_LABELS[m.movement_type] ?? m.movement_type,
      m.reference_no ?? m.reference_id ?? "-",
      Number(m.stock_before ?? 0),
      Number(m.qty_delta ?? 0),
      { formula: `G${rNum}+H${rNum}`, result: Number(m.stock_after ?? 0) },
      m.unit,
      Number(m.total_cost ?? 0),
      m.created_by_name ?? "Sistem / POS",
      m.notes ?? "-",
    ]);
    formatDataRow(row, { qtyCols: [7, 8, 9], currencyCols: [11] });
  });
  autoFitSheet(s3);

  // Sheet 4: Supplier & PO Outlet
  const s4 = wb.addWorksheet("Supplier & PO Outlet");
  addBannerAndHeader(
    s4,
    `PURCHASE ORDER & SUPPLIER — ${params.outletName.toUpperCase()}`,
    `${params.purchaseOrders.length} dokumen PO`,
    [
      "No",
      "No. PO",
      "Tanggal",
      "Supplier",
      "Jenis Bayar",
      "Jatuh Tempo",
      "Ringkasan Item",
      "Subtotal (Rp)",
      "Diskon (Rp)",
      "Ongkir (Rp)",
      "PPN (Rp)",
      "Total (Rp)",
      "Status",
    ]
  );
  params.purchaseOrders.forEach((po, idx) => {
    const rNum = 5 + idx;
    const row = s4.addRow([
      idx + 1,
      po.po_no,
      po.order_date,
      po.supplier_name_snapshot,
      po.payment_type,
      po.due_date ?? "-",
      po.items_summary,
      Number(po.subtotal_amount ?? po.total_amount ?? 0),
      Number(po.discount_amount ?? 0),
      Number(po.shipping_cost ?? 0),
      Number(po.ppn_amount ?? 0),
      {
        formula: `MAX(0,H${rNum}-I${rNum}+J${rNum}+K${rNum})`,
        result: Number(po.total_amount ?? 0),
      },
      po.status.toUpperCase(),
    ]);
    formatDataRow(row, { currencyCols: [8, 9, 10, 11, 12] });
  });
  autoFitSheet(s4);

  return Buffer.from(await wb.xlsx.writeBuffer());
}
