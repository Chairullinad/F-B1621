import { formatDateTimeWIB } from "./datetime.ts";
import { formatRupiah } from "./money.ts";
import {
  summarizeShiftExpensesByCategory,
  type ShiftCashAdjustmentItem,
} from "./shift-closing.ts";
import type {
  PrinterPrintTemplate,
  PrinterStationRole,
} from "./types/database.ts";
import type { OrderReceiptDetail } from "../server/cashier.ts";

export type ReceiptPaperSize = "58mm" | "80mm";
export type ReceiptPrintMode =
  | "both"
  | "customer"
  | "bar"
  | "checker"
  | "kitchen";

export const ESC_POS_COLUMN_WIDTHS: Record<ReceiptPaperSize, number> = {
  "58mm": 32,
  "80mm": 48,
};

const CMD_INIT = [0x1b, 0x40] as const;
const CMD_ALIGN_LEFT = [0x1b, 0x61, 0x00] as const;
const CMD_ALIGN_CENTER = [0x1b, 0x61, 0x01] as const;
const CMD_BOLD_ON = [0x1b, 0x45, 0x01] as const;
const CMD_BOLD_OFF = [0x1b, 0x45, 0x00] as const;
const CMD_SIZE_NORMAL = [0x1d, 0x21, 0x00] as const;
const CMD_SIZE_DOUBLE_HEIGHT = [0x1d, 0x21, 0x01] as const;
const CMD_FEED_AND_CUT = [
  0x1b, 0x64, 0x03, // ESC d 3 (feed 3 baris aman untuk printer non-cutter)
  0x1d, 0x56, 0x42, 0x00, // GS V B 0 (cut bila didukung printer)
] as const;
const CMD_NEWLINE = [0x0a] as const;

export function getEscPosColumnWidth(paperSize: ReceiptPaperSize): number {
  return ESC_POS_COLUMN_WIDTHS[paperSize];
}

/**
 * Membersihkan karakter agar aman dicetak oleh mayoritas printer thermal ESC/POS (ASCII printable).
 */
export function sanitizeEscPosText(value: string): string {
  return value
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[•·]/g, "-")
    .replace(/[—–−]/g, "-")
    .replace(/[×]/g, "x")
    .replace(/[“”]/g, '"')
    .replace(/[‘’]/g, "'")
    .replace(/[^\x20-\x7E]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

/**
 * Membungkus teks panjang agar tidak melebihi jumlah kolom kertas thermal.
 */
export function wrapEscPosText(text: string, maxWidth: number): string[] {
  const clean = sanitizeEscPosText(text);
  if (!clean) return [];
  if (maxWidth <= 0) return [clean];

  const words = clean.split(" ");
  const lines: string[] = [];
  let current = "";

  for (const word of words) {
    if (word.length > maxWidth) {
      if (current) {
        lines.push(current);
        current = "";
      }
      for (let i = 0; i < word.length; i += maxWidth) {
        lines.push(word.slice(i, i + maxWidth));
      }
      continue;
    }

    if (!current) {
      current = word;
    } else if (current.length + 1 + word.length <= maxWidth) {
      current = `${current} ${word}`;
    } else {
      lines.push(current);
      current = word;
    }
  }

  if (current) {
    lines.push(current);
  }

  return lines;
}

/**
 * Memformat pasangan label kiri dan nilai kanan agar sejajar di lebar kertas thermal.
 */
export function formatEscPosColumns(
  leftRaw: string,
  rightRaw: string,
  width: number
): string[] {
  const left = sanitizeEscPosText(leftRaw);
  const right = sanitizeEscPosText(rightRaw);

  if (!right) {
    return wrapEscPosText(left, width);
  }

  if (left.length + 1 + right.length <= width) {
    const spaces = " ".repeat(width - left.length - right.length);
    return [`${left}${spaces}${right}`];
  }

  const wrappedLeft = wrapEscPosText(left, width);
  if (wrappedLeft.length === 0) {
    return [right.padStart(width, " ")];
  }

  const lastIdx = wrappedLeft.length - 1;
  const lastLine = wrappedLeft[lastIdx] ?? "";
  if (lastLine.length + 1 + right.length <= width) {
    wrappedLeft[lastIdx] = `${lastLine}${" ".repeat(
      width - lastLine.length - right.length
    )}${right}`;
    return wrappedLeft;
  }

  wrappedLeft.push(
    right.length >= width ? right.slice(0, width) : right.padStart(width, " ")
  );
  return wrappedLeft;
}

function formatDivider(char: "-" | "=", width: number): string {
  return char.repeat(width);
}

function centerText(text: string, width: number): string[] {
  return wrapEscPosText(text, width);
}

class EscPosBufferBuilder {
  private readonly chunks: number[] = [];

  appendBytes(bytes: readonly number[]): this {
    for (const b of bytes) {
      this.chunks.push(b & 0xff);
    }
    return this;
  }

  appendAsciiLine(line: string): this {
    for (let i = 0; i < line.length; i++) {
      const code = line.charCodeAt(i);
      this.chunks.push(code >= 0x20 && code <= 0x7e ? code : 0x20);
    }
    this.appendBytes(CMD_NEWLINE);
    return this;
  }

  appendWrappedLines(
    text: string,
    width: number,
    options?: { align?: "left" | "center"; bold?: boolean }
  ): this {
    if (options?.align === "center") {
      this.appendBytes(CMD_ALIGN_CENTER);
    } else {
      this.appendBytes(CMD_ALIGN_LEFT);
    }
    if (options?.bold) {
      this.appendBytes(CMD_BOLD_ON);
    }

    for (const line of wrapEscPosText(text, width)) {
      this.appendAsciiLine(line);
    }

    if (options?.bold) {
      this.appendBytes(CMD_BOLD_OFF);
    }
    return this;
  }

  appendColumns(
    left: string,
    right: string,
    width: number,
    options?: { bold?: boolean }
  ): this {
    this.appendBytes(CMD_ALIGN_LEFT);
    if (options?.bold) {
      this.appendBytes(CMD_BOLD_ON);
    }
    for (const line of formatEscPosColumns(left, right, width)) {
      this.appendAsciiLine(line);
    }
    if (options?.bold) {
      this.appendBytes(CMD_BOLD_OFF);
    }
    return this;
  }

  appendDivider(char: "-" | "=", width: number): this {
    this.appendBytes(CMD_ALIGN_LEFT);
    this.appendAsciiLine(formatDivider(char, width));
    return this;
  }

  toUint8Array(): Uint8Array {
    return new Uint8Array(this.chunks);
  }
}

export interface BuildEscPosReceiptOptions {
  paperSize: ReceiptPaperSize;
  mode: ReceiptPrintMode;
  stationName?: string;
  stationRole?: PrinterStationRole;
  printTemplate?: PrinterPrintTemplate;
  onlyLatestKitchenBatch?: boolean;
}

function resolveEffectiveTicketRole(
  options: BuildEscPosReceiptOptions
): "bar" | "checker" | "kitchen" {
  if (options.mode === "checker" || options.stationRole === "cashier") {
    return "checker";
  }
  if (options.mode === "bar" || options.stationRole === "bar") {
    return "bar";
  }
  if (options.stationRole === "checker") {
    return "checker";
  }
  return "kitchen";
}

function resolveKitchenHeaderLabel(options: BuildEscPosReceiptOptions): string {
  const custom = options.stationName
    ? sanitizeEscPosText(options.stationName).toUpperCase()
    : "";
  const effectiveRole = resolveEffectiveTicketRole(options);

  if (effectiveRole === "checker") {
    return custom && custom !== "CHECKER"
      ? `*** CHECKER: ${custom} ***`
      : "*** TIKET CHECKER MEJA ***";
  }
  if (effectiveRole === "bar") {
    return custom && custom !== "BAR"
      ? `*** BAR: ${custom} ***`
      : "*** DAFTAR MENU BAR ***";
  }
  return custom && custom !== "DAPUR"
    ? `*** DAPUR: ${custom} ***`
    : "*** TIKET ANTREAN KITCHEN ***";
}

function resolveKitchenFooterLabel(options: BuildEscPosReceiptOptions): string {
  const effectiveRole = resolveEffectiveTicketRole(options);

  if (effectiveRole === "checker") {
    return "VERIFIKASI ITEM MEJA SEBELUM ANTAR";
  }
  if (effectiveRole === "bar") {
    return "SIAPKAN MINUMAN SESUAI ANTREAN BAR";
  }
  return "CEK KESESUAIAN PESANAN SEBELUM DIANTAR";
}

function resolveTicketItemsForReceipt(
  receipt: OrderReceiptDetail,
  onlyLatestBatch: boolean
): OrderReceiptDetail["items"] {
  const currentBatch = receipt.currentKitchenBatch ?? 1;
  if (!onlyLatestBatch || currentBatch <= 1) {
    return receipt.items;
  }
  const latest = receipt.items.filter(
    (item) => (item.kitchenBatch ?? 1) >= currentBatch
  );
  return latest.length > 0 ? latest : receipt.items;
}

export type EscPosPreviewLineKind =
  | "normal"
  | "bold"
  | "divider"
  | "center_bold"
  | "outlet_header"
  | "kitchen_banner"
  | "kitchen_item"
  | "kitchen_note"
  | "blank";

export interface EscPosPreviewLine {
  text: string;
  kind: EscPosPreviewLineKind;
}

/**
 * Menghasilkan representasi baris terstruktur dari struk untuk pratinjau visual (beserta penanda gaya cetak).
 */
export function buildOrderReceiptPreviewLines(
  receipt: OrderReceiptDetail,
  options: BuildEscPosReceiptOptions
): EscPosPreviewLine[] {
  const width = getEscPosColumnWidth(options.paperSize);
  const lines: EscPosPreviewLine[] = [];
  const waktuWib = formatDateTimeWIB(receipt.paidAt ?? receipt.createdAt);
  const tableOrType =
    receipt.orderType === "takeaway" ? "Takeaway / Bungkus" : receipt.tableName;
  const paymentLabel =
    receipt.paymentMethod === "split"
      ? "SPLIT (TUNAI+QRIS)"
      : receipt.paymentMethod === "qris"
        ? "QRIS"
        : "TUNAI";
  const isCompact = options.printTemplate === "compact";

  const pushLines = (items: string[], kind: EscPosPreviewLineKind) => {
    for (const text of items) {
      lines.push({ text, kind });
    }
  };

  if (options.mode === "both" || options.mode === "customer") {
    pushLines(centerText(receipt.outletName.toUpperCase(), width), "outlet_header");
    if (!isCompact && receipt.outletAddress) {
      pushLines(centerText(receipt.outletAddress, width), "center_bold");
    }
    lines.push({ text: formatDivider("-", width), kind: "divider" });

    pushLines(
      formatEscPosColumns("No. Order", `#${receipt.orderNo}`, width),
      "bold"
    );
    pushLines(formatEscPosColumns("Waktu", waktuWib, width), "normal");
    pushLines(formatEscPosColumns("Kasir", receipt.cashierName, width), "normal");
    pushLines(
      formatEscPosColumns("Meja / Tipe", tableOrType, width),
      "bold"
    );
    pushLines(
      formatEscPosColumns("Metode Bayar", paymentLabel, width),
      "bold"
    );
    lines.push({ text: formatDivider("-", width), kind: "divider" });

    for (const item of receipt.items) {
      pushLines(wrapEscPosText(item.productName, width), "bold");
      pushLines(
        formatEscPosColumns(
          `${item.qty} x ${formatRupiah(item.unitPrice)}`,
          formatRupiah(item.lineTotal),
          width
        ),
        "normal"
      );
      if (item.note) {
        pushLines(wrapEscPosText(`* Catatan: ${item.note}`, width), "normal");
      }
    }

    lines.push({ text: formatDivider("-", width), kind: "divider" });
    pushLines(
      formatEscPosColumns("Subtotal", formatRupiah(receipt.subtotal), width),
      "normal"
    );

    if (receipt.discount > 0) {
      const discountLabel = receipt.discountReason
        ? `Diskon (${receipt.discountReason})`
        : "Diskon";
      pushLines(
        formatEscPosColumns(
          discountLabel,
          `- ${formatRupiah(receipt.discount)}`,
          width
        ),
        "normal"
      );
    }

    if (receipt.serviceAmount > 0) {
      const serviceLabel =
        receipt.serviceRate !== null
          ? `Service (${receipt.serviceRate}%)`
          : "Biaya Pelayanan";
      pushLines(
        formatEscPosColumns(
          serviceLabel,
          formatRupiah(receipt.serviceAmount),
          width
        ),
        "normal"
      );
    }

    if (receipt.taxAmount > 0 && receipt.taxRate !== null) {
      const taxLabel = `Pajak (${receipt.taxRate}%${
        receipt.priceIncludesTax ? " Termasuk" : ""
      })`;
      pushLines(
        formatEscPosColumns(taxLabel, formatRupiah(receipt.taxAmount), width),
        "normal"
      );
    }

    lines.push({ text: formatDivider("=", width), kind: "divider" });
    pushLines(
      formatEscPosColumns("TOTAL", formatRupiah(receipt.total), width),
      "bold"
    );
    if (receipt.isEntertain) {
      lines.push({ text: formatDivider("-", width), kind: "divider" });
      pushLines(centerText("*** ENTERTAIN (MENU GRATIS) ***", width), "center_bold");
      if (receipt.entertainReason) {
        pushLines(
          wrapEscPosText(`Catatan: ${receipt.entertainReason}`, width),
          "normal"
        );
      }
      pushLines(
        centerText("Non-Kas (Tidak Ditagih ke Kasir)", width),
        "center_bold"
      );
    } else if (receipt.isOpenBill && receipt.status === "pending") {
      lines.push({ text: formatDivider("-", width), kind: "divider" });
      pushLines(centerText("*** OPEN BILL (BELUM DIBAYAR) ***", width), "center_bold");
      pushLines(centerText("Tagihan Sementara Meja", width), "center_bold");
    } else {
      pushLines(
        formatEscPosColumns(
          `Bayar (${
            receipt.paymentMethod === "split"
              ? "Split Tunai+QRIS"
              : receipt.paymentMethod === "qris"
                ? "QRIS"
                : "Tunai"
          })`,
          formatRupiah(receipt.amountReceived),
          width
        ),
        "normal"
      );
      pushLines(
        formatEscPosColumns("Kembali", formatRupiah(receipt.changeAmount), width),
        "bold"
      );
    }

    if (receipt.refund) {
      lines.push({ text: formatDivider("-", width), kind: "divider" });
      pushLines(
        centerText(
          `*** DIBATALKAN / REFUND ${formatRupiah(receipt.refund.amount)} ***`,
          width
        ),
        "center_bold"
      );
      pushLines(
        wrapEscPosText(`Alasan: ${receipt.refund.reason}`, width),
        "normal"
      );
    }

    if (!isCompact && (receipt.wifiName || receipt.wifiPassword)) {
      lines.push({ text: formatDivider("-", width), kind: "divider" });
      pushLines(centerText("WIFI PELANGGAN", width), "center_bold");
      if (receipt.wifiName) {
        pushLines(formatEscPosColumns("WiFi", receipt.wifiName, width), "normal");
      }
      if (receipt.wifiPassword) {
        pushLines(
          formatEscPosColumns("Password", receipt.wifiPassword, width),
          "normal"
        );
      }
    }

    if (!isCompact) {
      lines.push({ text: formatDivider("-", width), kind: "divider" });
      pushLines(
        centerText(
          receipt.receiptFooter ?? "Terima kasih atas kunjungan Anda di 1621 Group!",
          width
        ),
        "center_bold"
      );
    }
  }

  if (options.mode === "both") {
    lines.push({ text: "", kind: "blank" });
    pushLines(
      centerText(
        resolveEffectiveTicketRole(options) === "checker"
          ? "--- POTONG UNTUK CHECKER ---"
          : "--- POTONG UNTUK KITCHEN ---",
        width
      ),
      "center_bold"
    );
    lines.push({ text: "", kind: "blank" });
  }

  if (
    options.mode === "both" ||
    options.mode === "kitchen" ||
    options.mode === "bar" ||
    options.mode === "checker"
  ) {
    const ticketItems = resolveTicketItemsForReceipt(
      receipt,
      Boolean(options.onlyLatestKitchenBatch)
    );
    const totalQty = ticketItems.reduce((acc, item) => acc + item.qty, 0);
    pushLines(centerText(resolveKitchenHeaderLabel(options), width), "center_bold");
    if (!isCompact) {
      pushLines(centerText(receipt.outletName.toUpperCase(), width), "center_bold");
    }
    if (receipt.isOpenBill) {
      const batchNo = receipt.currentKitchenBatch ?? 1;
      pushLines(
        centerText(
          batchNo > 1
            ? `OPEN BILL • TAMBAHAN BATCH #${batchNo}`
            : "OPEN BILL • BAYAR NANTI",
          width
        ),
        "center_bold"
      );
    }
    if (receipt.isEntertain) {
      pushLines(centerText("ENTERTAIN (MENU GRATIS)", width), "center_bold");
    }
    pushLines(
      centerText(
        receipt.orderType === "takeaway"
          ? "TAKEAWAY / BUNGKUS"
          : receipt.tableName.toUpperCase(),
        width
      ),
      "kitchen_banner"
    );
    pushLines(centerText(`ANTREAN #${receipt.orderNo}`, width), "center_bold");
    lines.push({ text: formatDivider("-", width), kind: "divider" });
    pushLines(formatEscPosColumns("Jam Masuk", waktuWib, width), "normal");
    pushLines(formatEscPosColumns("Kasir", receipt.cashierName, width), "normal");
    pushLines(
      formatEscPosColumns("Total Porsi", `${totalQty} item`, width),
      "bold"
    );
    lines.push({ text: formatDivider("=", width), kind: "divider" });

    for (let itemIndex = 0; itemIndex < ticketItems.length; itemIndex++) {
      const item = ticketItems[itemIndex]!;
      pushLines(
        wrapEscPosText(`[ ] ${item.qty}x ${item.productName}`, width),
        "kitchen_item"
      );
      if (item.note) {
        pushLines(
          wrapEscPosText(`  CATATAN: ${item.note}`, width),
          "kitchen_note"
        );
      }
      if (itemIndex < ticketItems.length - 1) {
        lines.push({ text: "", kind: "blank" });
      }
    }

    if (!isCompact) {
      lines.push({ text: formatDivider("=", width), kind: "divider" });
      pushLines(centerText(resolveKitchenFooterLabel(options), width), "center_bold");
    }
  }

  return lines;
}

/**
 * Menghasilkan representasi baris teks ASCII dari struk (bermanfaat untuk preview/unit test).
 */
export function buildOrderReceiptTextLines(
  receipt: OrderReceiptDetail,
  options: BuildEscPosReceiptOptions
): string[] {
  return buildOrderReceiptPreviewLines(receipt, options).map(
    (entry) => entry.text
  );
}

/**
 * Mengonversi OrderReceiptDetail menjadi perintah byte ESC/POS siap kirim ke printer thermal Bluetooth.
 */
export function buildOrderReceiptEscPosBytes(
  receipt: OrderReceiptDetail,
  options: BuildEscPosReceiptOptions
): Uint8Array {
  const width = getEscPosColumnWidth(options.paperSize);
  const builder = new EscPosBufferBuilder();
  const waktuWib = formatDateTimeWIB(receipt.paidAt ?? receipt.createdAt);
  const tableOrType =
    receipt.orderType === "takeaway" ? "Takeaway / Bungkus" : receipt.tableName;
  const paymentLabel =
    receipt.paymentMethod === "split"
      ? "SPLIT (TUNAI+QRIS)"
      : receipt.paymentMethod === "qris"
        ? "QRIS"
        : "TUNAI";
  const isCompact = options.printTemplate === "compact";

  builder.appendBytes(CMD_INIT).appendBytes(CMD_SIZE_NORMAL);

  if (options.mode === "both" || options.mode === "customer") {
    builder
      .appendBytes(CMD_ALIGN_CENTER)
      .appendBytes(CMD_BOLD_ON)
      .appendBytes(CMD_SIZE_DOUBLE_HEIGHT);
    for (const line of wrapEscPosText(receipt.outletName.toUpperCase(), width)) {
      builder.appendAsciiLine(line);
    }
    builder.appendBytes(CMD_SIZE_NORMAL).appendBytes(CMD_BOLD_OFF);

    if (!isCompact && receipt.outletAddress) {
      builder.appendWrappedLines(receipt.outletAddress, width, {
        align: "center",
      });
    }

    builder.appendDivider("-", width);
    builder.appendColumns("No. Order", `#${receipt.orderNo}`, width, {
      bold: true,
    });
    builder.appendColumns("Waktu", waktuWib, width);
    builder.appendColumns("Kasir", receipt.cashierName, width);
    builder.appendColumns("Meja / Tipe", tableOrType, width, { bold: true });
    builder.appendColumns("Metode Bayar", paymentLabel, width, { bold: true });
    builder.appendDivider("-", width);

    for (const item of receipt.items) {
      builder.appendWrappedLines(item.productName, width, { bold: true });
      builder.appendColumns(
        `${item.qty} x ${formatRupiah(item.unitPrice)}`,
        formatRupiah(item.lineTotal),
        width
      );
      if (item.note) {
        builder.appendWrappedLines(`* Catatan: ${item.note}`, width);
      }
    }

    builder.appendDivider("-", width);
    builder.appendColumns("Subtotal", formatRupiah(receipt.subtotal), width);

    if (receipt.discount > 0) {
      const discountLabel = receipt.discountReason
        ? `Diskon (${receipt.discountReason})`
        : "Diskon";
      builder.appendColumns(
        discountLabel,
        `- ${formatRupiah(receipt.discount)}`,
        width
      );
    }

    if (receipt.serviceAmount > 0) {
      const serviceLabel =
        receipt.serviceRate !== null
          ? `Service (${receipt.serviceRate}%)`
          : "Biaya Pelayanan";
      builder.appendColumns(
        serviceLabel,
        formatRupiah(receipt.serviceAmount),
        width
      );
    }

    if (receipt.taxAmount > 0 && receipt.taxRate !== null) {
      const taxLabel = `Pajak (${receipt.taxRate}%${
        receipt.priceIncludesTax ? " Termasuk" : ""
      })`;
      builder.appendColumns(taxLabel, formatRupiah(receipt.taxAmount), width);
    }

    builder.appendDivider("=", width);
    builder.appendColumns("TOTAL", formatRupiah(receipt.total), width, {
      bold: true,
    });
    if (receipt.isEntertain) {
      builder.appendDivider("-", width);
      builder.appendWrappedLines("*** ENTERTAIN (MENU GRATIS) ***", width, {
        align: "center",
        bold: true,
      });
      if (receipt.entertainReason) {
        builder.appendWrappedLines(`Catatan: ${receipt.entertainReason}`, width, {
          align: "center",
        });
      }
      builder.appendWrappedLines("Non-Kas (Tidak Ditagih ke Kasir)", width, {
        align: "center",
      });
    } else if (receipt.isOpenBill && receipt.status === "pending") {
      builder.appendDivider("-", width);
      builder.appendWrappedLines("*** OPEN BILL (BELUM DIBAYAR) ***", width, {
        align: "center",
        bold: true,
      });
      builder.appendWrappedLines("Tagihan Sementara Meja", width, {
        align: "center",
      });
    } else {
      builder.appendColumns(
        `Bayar (${
          receipt.paymentMethod === "split"
            ? "Split Tunai+QRIS"
            : receipt.paymentMethod === "qris"
              ? "QRIS"
              : "Tunai"
        })`,
        formatRupiah(receipt.amountReceived),
        width
      );
      builder.appendColumns("Kembali", formatRupiah(receipt.changeAmount), width, {
        bold: true,
      });
    }

    if (receipt.refund) {
      builder.appendDivider("-", width);
      builder.appendWrappedLines(
        `*** DIBATALKAN / REFUND ${formatRupiah(receipt.refund.amount)} ***`,
        width,
        { align: "center", bold: true }
      );
      builder.appendWrappedLines(`Alasan: ${receipt.refund.reason}`, width, {
        align: "center",
      });
    }

    if (!isCompact && (receipt.wifiName || receipt.wifiPassword)) {
      builder.appendDivider("-", width);
      builder.appendWrappedLines("WIFI PELANGGAN", width, {
        align: "center",
        bold: true,
      });
      if (receipt.wifiName) {
        builder.appendColumns("WiFi", receipt.wifiName, width);
      }
      if (receipt.wifiPassword) {
        builder.appendColumns("Password", receipt.wifiPassword, width);
      }
    }

    if (!isCompact) {
      builder.appendDivider("-", width);
      builder.appendWrappedLines(
        receipt.receiptFooter ?? "Terima kasih atas kunjungan Anda di 1621 Group!",
        width,
        { align: "center" }
      );
    }
  }

  if (options.mode === "both") {
    builder
      .appendBytes(CMD_NEWLINE)
      .appendWrappedLines(
        resolveEffectiveTicketRole(options) === "checker"
          ? "--- POTONG UNTUK CHECKER ---"
          : "--- POTONG UNTUK KITCHEN ---",
        width,
        {
          align: "center",
          bold: true,
        }
      )
      .appendBytes(CMD_NEWLINE);
  }

  if (
    options.mode === "both" ||
    options.mode === "kitchen" ||
    options.mode === "bar" ||
    options.mode === "checker"
  ) {
    const ticketItems = resolveTicketItemsForReceipt(
      receipt,
      Boolean(options.onlyLatestKitchenBatch)
    );
    const totalQty = ticketItems.reduce((acc, item) => acc + item.qty, 0);
    builder.appendWrappedLines(resolveKitchenHeaderLabel(options), width, {
      align: "center",
      bold: true,
    });
    if (!isCompact) {
      builder.appendWrappedLines(receipt.outletName.toUpperCase(), width, {
        align: "center",
        bold: true,
      });
    }
    if (receipt.isOpenBill) {
      const batchNo = receipt.currentKitchenBatch ?? 1;
      builder.appendWrappedLines(
        batchNo > 1
          ? `OPEN BILL • TAMBAHAN BATCH #${batchNo}`
          : "OPEN BILL • BAYAR NANTI",
        width,
        { align: "center", bold: true }
      );
    }
    if (receipt.isEntertain) {
      builder.appendWrappedLines("ENTERTAIN (MENU GRATIS)", width, {
        align: "center",
        bold: true,
      });
    }

    builder
      .appendBytes(CMD_ALIGN_CENTER)
      .appendBytes(CMD_BOLD_ON)
      .appendBytes(CMD_SIZE_DOUBLE_HEIGHT);
    const tableBanner =
      receipt.orderType === "takeaway"
        ? "TAKEAWAY"
        : receipt.tableName.toUpperCase();
    for (const line of wrapEscPosText(tableBanner, width)) {
      builder.appendAsciiLine(line);
    }
    builder.appendBytes(CMD_SIZE_NORMAL);
    builder.appendWrappedLines(`ANTREAN #${receipt.orderNo}`, width, {
      align: "center",
      bold: true,
    });

    builder.appendDivider("-", width);
    builder.appendColumns("Jam Masuk", waktuWib, width);
    builder.appendColumns("Kasir", receipt.cashierName, width);
    builder.appendColumns("Total Porsi", `${totalQty} item`, width, {
      bold: true,
    });
    builder.appendDivider("=", width);

    for (let itemIndex = 0; itemIndex < ticketItems.length; itemIndex++) {
      const item = ticketItems[itemIndex]!;
      builder
        .appendBytes(CMD_ALIGN_LEFT)
        .appendBytes(CMD_BOLD_ON)
        .appendBytes(CMD_SIZE_DOUBLE_HEIGHT);
      for (const line of wrapEscPosText(
        `[ ] ${item.qty}x ${item.productName}`,
        width
      )) {
        builder.appendAsciiLine(line);
      }
      if (item.note) {
        builder.appendBytes(CMD_BOLD_OFF).appendBytes(CMD_SIZE_NORMAL);
        for (const noteLine of wrapEscPosText(
          `  CATATAN: ${item.note}`,
          width
        )) {
          builder.appendAsciiLine(noteLine);
        }
      }
      builder.appendBytes(CMD_SIZE_NORMAL).appendBytes(CMD_BOLD_OFF);
      if (itemIndex < ticketItems.length - 1) {
        builder.appendBytes(CMD_NEWLINE);
      }
    }

    if (!isCompact) {
      builder.appendDivider("=", width);
      builder.appendWrappedLines(resolveKitchenFooterLabel(options), width, {
        align: "center",
        bold: true,
      });
    }
  }

  builder.appendBytes(CMD_FEED_AND_CUT);
  return builder.toUint8Array();
}

/**
 * Membuat payload Test Print Bluetooth ESC/POS untuk mengecek lebar kertas dan koneksi printer.
 */
export function buildBluetoothTestPrintEscPosBytes(
  paperSize: ReceiptPaperSize,
  printerName?: string
): Uint8Array {
  const width = getEscPosColumnWidth(paperSize);
  const builder = new EscPosBufferBuilder();

  builder
    .appendBytes(CMD_INIT)
    .appendBytes(CMD_SIZE_NORMAL)
    .appendWrappedLines("f&b1621 POS", width, { align: "center", bold: true })
    .appendWrappedLines("TES CETAK PRINTER BLUETOOTH", width, {
      align: "center",
      bold: true,
    })
    .appendDivider("=", width)
    .appendColumns("Ukuran Kertas", `${paperSize} (${width} col)`, width)
    .appendColumns(
      "Printer",
      printerName ? sanitizeEscPosText(printerName) : "Thermal Bluetooth",
      width
    )
    .appendColumns("Waktu WIB", formatDateTimeWIB(new Date()), width)
    .appendDivider("-", width)
    .appendWrappedLines(
      "123456789012345678901234567890123456789012345678".slice(0, width),
      width
    )
    .appendWrappedLines("Koneksi printer thermal siap digunakan!", width, {
      align: "center",
      bold: true,
    })
    .appendBytes(CMD_FEED_AND_CUT);

  return builder.toUint8Array();
}

export interface ShiftClosingEscPosInput {
  paperSize: ReceiptPaperSize;
  reportNo: string;
  outletName: string;
  outletAddress: string | null;
  shiftInCashierName: string;
  shiftOutCashierName: string;
  shiftStartIso: string;
  shiftEndIso: string;
  openingCash: number;
  cashRevenue: number;
  qrisRevenue: number;
  cashRefundTotal: number;
  totalIncomes: number;
  totalExpenses: number;
  totalBookkeepingCashIn?: number;
  totalBookkeepingCashOut?: number;
  expectedClosingCash: number;
  actualClosingCash: number;
  cashDifference: number;
  paidOrdersCount: number;
  netSales: number;
  entertainCount?: number;
  entertainTotal?: number;
  incomes: ReadonlyArray<ShiftCashAdjustmentItem>;
  expenses: ReadonlyArray<ShiftCashAdjustmentItem>;
  bookkeepingCashInEntries?: ReadonlyArray<{
    category: string;
    description: string;
    amount: number;
  }>;
  bookkeepingCashOutEntries?: ReadonlyArray<{
    category: string;
    description: string;
    amount: number;
  }>;
  transferIncomeEntries?: ReadonlyArray<{
    category: string;
    description: string;
    amount: number;
  }>;
  transferBookkeepingEntries?: ReadonlyArray<{
    category: string;
    description: string;
    amount: number;
  }>;
  closingNotes: string;
}

/**
 * Mengonversi laporan Tutupan Shift Kasir menjadi byte ESC/POS untuk printer thermal Bluetooth.
 */
export function buildShiftClosingEscPosBytes(
  input: ShiftClosingEscPosInput
): Uint8Array {
  const width = getEscPosColumnWidth(input.paperSize);
  const builder = new EscPosBufferBuilder();

  builder
    .appendBytes(CMD_INIT)
    .appendBytes(CMD_SIZE_NORMAL)
    .appendWrappedLines(input.outletName.toUpperCase(), width, {
      align: "center",
      bold: true,
    });
  if (input.outletAddress) {
    builder.appendWrappedLines(input.outletAddress, width, {
      align: "center",
    });
  }
  builder
    .appendWrappedLines("STRUK LAPORAN TUTUPAN SHIFT", width, {
      align: "center",
      bold: true,
    })
    .appendWrappedLines(`No: #${input.reportNo}`, width, { align: "center" })
    .appendDivider("=", width)
    .appendColumns("Shift In", input.shiftInCashierName || "-", width)
    .appendColumns("Shift Out", input.shiftOutCashierName || "-", width)
    .appendColumns("Mulai", formatDateTimeWIB(input.shiftStartIso), width)
    .appendColumns("Tutup", formatDateTimeWIB(input.shiftEndIso), width)
    .appendDivider("-", width)
    .appendWrappedLines("PERHITUNGAN KAS LACI", width, { bold: true })
    .appendColumns("Kas Awal", formatRupiah(input.openingCash), width)
    .appendColumns("(+) Tunai Order", formatRupiah(input.cashRevenue), width)
    .appendColumns(
      `(+) Kas Masuk (${input.incomes.length}x)`,
      formatRupiah(input.totalIncomes),
      width
    );

  const bkCashInEntries = input.bookkeepingCashInEntries ?? [];
  const totalBkCashIn =
    input.totalBookkeepingCashIn ??
    bkCashInEntries.reduce((sum, entry) => sum + entry.amount, 0);
  if (totalBkCashIn > 0 || bkCashInEntries.length > 0) {
    builder.appendColumns(
      `(+) Pembukuan Tunai (${bkCashInEntries.length}x)`,
      formatRupiah(totalBkCashIn),
      width
    );
  }

  builder.appendColumns(
    "(i) QRIS (Non-Laci)",
    formatRupiah(input.qrisRevenue),
    width
  );

  const escPosTfInEntries = input.transferIncomeEntries ?? [];
  if (escPosTfInEntries.length > 0) {
    const escPosTfInTotal = escPosTfInEntries.reduce(
      (sum, entry) => sum + entry.amount,
      0
    );
    builder.appendColumns(
      `(i) Masuk TF (${escPosTfInEntries.length}x Non-Laci)`,
      formatRupiah(escPosTfInTotal),
      width
    );
  }

  if (input.cashRefundTotal > 0) {
    builder.appendColumns(
      "(-) Refund Tunai",
      `-${formatRupiah(input.cashRefundTotal)}`,
      width
    );
  }

  builder.appendColumns(
    `(-) Pengeluaran (${input.expenses.length}x)`,
    `-${formatRupiah(input.totalExpenses)}`,
    width
  );

  const bkCashOutEntries = input.bookkeepingCashOutEntries ?? [];
  const totalBkCashOut =
    input.totalBookkeepingCashOut ??
    bkCashOutEntries.reduce((sum, entry) => sum + entry.amount, 0);
  if (totalBkCashOut > 0 || bkCashOutEntries.length > 0) {
    builder.appendColumns(
      `(-) Keluar Tunai (${bkCashOutEntries.length}x)`,
      `-${formatRupiah(totalBkCashOut)}`,
      width
    );
  }

  const escPosTfEntries = input.transferBookkeepingEntries ?? [];
  if (escPosTfEntries.length > 0) {
    const escPosTfTotal = escPosTfEntries.reduce(
      (sum, entry) => sum + entry.amount,
      0
    );
    builder.appendColumns(
      `(i) Info Keluar TF (${escPosTfEntries.length}x Non-Laci)`,
      formatRupiah(escPosTfTotal),
      width
    );
  }

  builder
    .appendDivider("=", width)
    .appendColumns("Kas Akhir Sistem", formatRupiah(input.expectedClosingCash), width, {
      bold: true,
    })
    .appendColumns("Kas Akhir Aktual", formatRupiah(input.actualClosingCash), width, {
      bold: true,
    })
    .appendColumns(
      "Selisih Laci",
      input.cashDifference === 0
        ? "PAS (Rp 0)"
        : input.cashDifference > 0
          ? `+${formatRupiah(input.cashDifference)}`
          : `-${formatRupiah(Math.abs(input.cashDifference))}`,
      width,
      { bold: true }
    )
    .appendDivider("-", width)
    .appendColumns(
      `Omzet Bersih (${input.paidOrdersCount} trx)`,
      formatRupiah(input.netSales),
      width,
      { bold: true }
    );

  if ((input.entertainCount ?? 0) > 0 || (input.entertainTotal ?? 0) > 0) {
    builder.appendColumns(
      `Entertain (${input.entertainCount ?? 0}x Non-Kas)`,
      formatRupiah(input.entertainTotal ?? 0),
      width
    );
  }

  if (input.incomes.length > 0) {
    builder.appendDivider("-", width);
    builder.appendWrappedLines("PEMASUKAN KAS SHIFT:", width, { bold: true });
    input.incomes.forEach((inc, idx) => {
      builder.appendColumns(
        `${idx + 1}. ${inc.itemName} (${inc.qtyLabel})`,
        `+${formatRupiah(inc.amount)}`,
        width
      );
    });
  }

  if (input.expenses.length > 0) {
    builder.appendDivider("-", width);
    builder.appendWrappedLines("PENGELUARAN KAS SHIFT:", width, { bold: true });
    input.expenses.forEach((exp, idx) => {
      builder.appendColumns(
        `${idx + 1}. ${exp.itemName} (${exp.qtyLabel})`,
        `-${formatRupiah(exp.amount)}`,
        width
      );
      if (exp.category?.trim()) {
        builder.appendWrappedLines(`   [${exp.category.trim()}]`, width);
      }
    });
    const categorySummaries = summarizeShiftExpensesByCategory(input.expenses);
    if (categorySummaries.length > 0) {
      builder.appendWrappedLines("Rekap Kategori:", width, { bold: true });
      categorySummaries.forEach((cat) => {
        builder.appendColumns(
          `- ${cat.category} (${cat.count}x)`,
          formatRupiah(cat.totalAmount),
          width
        );
      });
    }
  }

  if (bkCashInEntries.length > 0 || escPosTfInEntries.length > 0) {
    builder.appendDivider("-", width);
    builder.appendWrappedLines("PEMBUKUAN UANG MASUK / EVENT:", width, {
      bold: true,
    });
    bkCashInEntries.forEach((entry, idx) => {
      builder.appendColumns(
        `${idx + 1}. [TUNAI] ${entry.description}`,
        `+${formatRupiah(entry.amount)}`,
        width
      );
      if (entry.category?.trim()) {
        builder.appendWrappedLines(`   [${entry.category.trim()}]`, width);
      }
    });
    escPosTfInEntries.forEach((entry, idx) => {
      builder.appendColumns(
        `${idx + 1}. [TF NON-LACI] ${entry.description}`,
        formatRupiah(entry.amount),
        width
      );
      if (entry.category?.trim()) {
        builder.appendWrappedLines(`   [${entry.category.trim()}]`, width);
      }
    });
  }

  if (bkCashOutEntries.length > 0) {
    builder.appendDivider("-", width);
    builder.appendWrappedLines("PEMBUKUAN KELUAR TUNAI (LACI):", width, {
      bold: true,
    });
    bkCashOutEntries.forEach((entry, idx) => {
      builder.appendColumns(
        `${idx + 1}. ${entry.description}`,
        `-${formatRupiah(entry.amount)}`,
        width
      );
      if (entry.category?.trim()) {
        builder.appendWrappedLines(`   [${entry.category.trim()}]`, width);
      }
    });
  }

  const transferEntries = input.transferBookkeepingEntries ?? [];
  if (transferEntries.length > 0) {
    const totalTransferExpenses = transferEntries.reduce(
      (sum, entry) => sum + entry.amount,
      0
    );
    builder.appendDivider("-", width);
    builder.appendWrappedLines("INFO PENGELUARAN TF (NON-LACI):", width, {
      bold: true,
    });
    transferEntries.forEach((entry, idx) => {
      builder.appendColumns(
        `${idx + 1}. ${entry.description}`,
        formatRupiah(entry.amount),
        width
      );
      if (entry.category?.trim()) {
        builder.appendWrappedLines(`   [${entry.category.trim()}]`, width);
      }
    });
    builder.appendColumns(
      "Total Pengeluaran TF:",
      formatRupiah(totalTransferExpenses),
      width,
      { bold: true }
    );
  }

  if (input.closingNotes.trim()) {
    builder
      .appendDivider("-", width)
      .appendWrappedLines(`Catatan: ${input.closingNotes}`, width);
  }

  builder
    .appendDivider("-", width)
    .appendWrappedLines(`Dicetak: ${formatDateTimeWIB(new Date())}`, width, {
      align: "center",
    })
    .appendBytes(CMD_FEED_AND_CUT);

  return builder.toUint8Array();
}

export interface MenuSalesReportEscPosInput {
  paperSize: ReceiptPaperSize;
  outletName: string;
  periodLabel: string;
  items: ReadonlyArray<{
    productName: string;
    avgUnitPrice: number;
    totalQty: number;
    totalBillAmount: number;
  }>;
  totalQty: number;
  totalPayment: number;
  paidBillsCount: number;
}

/**
 * Membentuk struk thermal ESC/POS untuk laporan Penjualan Berdasarkan Menu (Ganti Shift / Periode).
 */
export function buildMenuSalesReportEscPosBytes(
  input: MenuSalesReportEscPosInput
): Uint8Array {
  const width = getEscPosColumnWidth(input.paperSize);
  const builder = new EscPosBufferBuilder();

  builder
    .appendBytes(CMD_INIT)
    .appendBytes(CMD_SIZE_NORMAL)
    .appendWrappedLines(input.outletName.toUpperCase(), width, {
      align: "center",
      bold: true,
    })
    .appendWrappedLines("PENJUALAN BERDASARKAN MENU", width, {
      align: "center",
      bold: true,
    })
    .appendWrappedLines(input.periodLabel, width, { align: "center" })
    .appendDivider("=", width);

  for (const item of input.items) {
    builder.appendWrappedLines(item.productName, width, { bold: true });
    builder.appendColumns(
      `${item.totalQty}x @ ${formatRupiah(item.avgUnitPrice)}`,
      formatRupiah(item.totalBillAmount),
      width
    );
  }

  builder
    .appendDivider("=", width)
    .appendColumns("Total Porsi", `${input.totalQty} item`, width)
    .appendColumns("Jumlah Bill", `${input.paidBillsCount} order`, width)
    .appendColumns(
      "TOTAL PEMBAYARAN",
      formatRupiah(input.totalPayment),
      width,
      { bold: true }
    )
    .appendDivider("-", width)
    .appendWrappedLines(`Dicetak: ${formatDateTimeWIB(new Date())}`, width, {
      align: "center",
    })
    .appendBytes(CMD_FEED_AND_CUT);

  return builder.toUint8Array();
}

const BASE64_ALPHABET =
  "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";

/**
 * Mengonversi Uint8Array ESC/POS ke Base64 tanpa ketergantungan global Buffer/atob.
 */
export function encodeEscPosBytesToBase64(bytes: Uint8Array): string {
  let output = "";
  const len = bytes.length;

  for (let i = 0; i < len; i += 3) {
    const b0 = bytes[i] ?? 0;
    const b1 = i + 1 < len ? (bytes[i + 1] ?? 0) : 0;
    const b2 = i + 2 < len ? (bytes[i + 2] ?? 0) : 0;

    const triplet = (b0 << 16) | (b1 << 8) | b2;
    output += BASE64_ALPHABET[(triplet >> 18) & 0x3f];
    output += BASE64_ALPHABET[(triplet >> 12) & 0x3f];
    output +=
      i + 1 < len ? BASE64_ALPHABET[(triplet >> 6) & 0x3f] : "=";
    output += i + 2 < len ? BASE64_ALPHABET[triplet & 0x3f] : "=";
  }

  return output;
}
