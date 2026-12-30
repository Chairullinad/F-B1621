package kmpl.fnb1621.pos.core.printer

import kmpl.fnb1621.pos.core.util.formatIsoToWibDateTime
import kmpl.fnb1621.pos.core.util.formatRupiah
import kmpl.fnb1621.pos.domain.model.PaymentMethod
import kmpl.fnb1621.pos.domain.model.ReceiptDetail
import kmpl.fnb1621.pos.domain.model.ShiftClosingReport

enum class PaperSize(val columnWidth: Int, val label: String) {
    MM_58(32, "58mm"),
    MM_80(48, "80mm"),
}

/**
 * Builder ESC/POS pure Kotlin (multiplatform) untuk:
 * 1. Struk Customer (Kasir)
 * 2. Struk Checker (Dapur/Checker)
 * 3. Struk Tutup Shift (Closing Shift)
 */
object EscPosReceiptBuilder {
    private val INIT = byteArrayOf(0x1B, 0x40)
    private val FONT_A = byteArrayOf(0x1B, 0x4D, 0x00)
    private val LEFT_MARGIN_ZERO = byteArrayOf(0x1D, 0x4C, 0x00, 0x00)
    private val PRINT_AREA_WIDTH_58 = byteArrayOf(0x1D, 0x57, 0x80.toByte(), 0x01)
    private val PRINT_AREA_WIDTH_80 = byteArrayOf(0x1D, 0x57, 0x40, 0x02)
    private val ALIGN_LEFT = byteArrayOf(0x1B, 0x61, 0x00)
    private val ALIGN_CENTER = byteArrayOf(0x1B, 0x61, 0x01)
    private val BOLD_ON = byteArrayOf(0x1B, 0x45, 0x01)
    private val BOLD_OFF = byteArrayOf(0x1B, 0x45, 0x00)
    private val SIZE_NORMAL = byteArrayOf(0x1D, 0x21, 0x00)
    private val SIZE_DOUBLE_HEIGHT = byteArrayOf(0x1D, 0x21, 0x01)
    private val SIZE_DOUBLE_ALL = byteArrayOf(0x1D, 0x21, 0x11)
    private val CUT_PAPER = byteArrayOf(0x1D, 0x56, 0x42, 0x00)

    fun printAreaWidthBytes(paperSize: PaperSize): ByteArray = when (paperSize) {
        PaperSize.MM_58 -> PRINT_AREA_WIDTH_58
        PaperSize.MM_80 -> PRINT_AREA_WIDTH_80
    }

    private fun appendLayoutInit(out: MutableList<Byte>, paperSize: PaperSize) {
        INIT.forEach { out.add(it) }
        FONT_A.forEach { out.add(it) }
        LEFT_MARGIN_ZERO.forEach { out.add(it) }
        printAreaWidthBytes(paperSize).forEach { out.add(it) }
        SIZE_NORMAL.forEach { out.add(it) }
    }

    fun sanitizeAscii(raw: String): String =
        raw.map { ch ->
            if (ch.code in 32..126) ch else ' '
        }.joinToString("")

    fun formatColumns(left: String, right: String, width: Int): String {
        val cleanLeft = sanitizeAscii(left).trim()
        val cleanRight = sanitizeAscii(right).trim()
        if (cleanLeft.length + cleanRight.length + 1 <= width) {
            val spaces = width - cleanLeft.length - cleanRight.length
            return cleanLeft + " ".repeat(spaces) + cleanRight
        }
        val maxLeft = (width - cleanRight.length - 1).coerceAtLeast(4)
        val clippedLeft = cleanLeft.take(maxLeft)
        val spaces = (width - clippedLeft.length - cleanRight.length).coerceAtLeast(1)
        return clippedLeft + " ".repeat(spaces) + cleanRight
    }

    fun wrapText(text: String, maxWidth: Int): List<String> {
        val clean = sanitizeAscii(text).trim()
        if (clean.isEmpty()) return emptyList()
        if (clean.length <= maxWidth) return listOf(clean)
        val lines = mutableListOf<String>()
        var remaining = clean
        while (remaining.length > maxWidth) {
            val cutIdx = remaining.lastIndexOf(' ', maxWidth).takeIf { it > 0 } ?: maxWidth
            lines += remaining.substring(0, cutIdx).trim()
            remaining = remaining.substring(cutIdx).trimStart()
        }
        if (remaining.isNotEmpty()) lines += remaining
        return lines
    }

    fun buildCustomerReceipt(
        receipt: ReceiptDetail,
        paperSize: PaperSize = PaperSize.MM_58,
    ): ByteArray {
        val w = paperSize.columnWidth
        val divider = "-".repeat(w)
        val out = mutableListOf<Byte>()
        fun writeRaw(bytes: ByteArray) = bytes.forEach { out.add(it) }
        fun writeLine(text: String = "") {
            sanitizeAscii(text).encodeToByteArray().forEach { out.add(it) }
            out.add('\n'.code.toByte())
        }

        appendLayoutInit(out, paperSize)
        writeRaw(ALIGN_CENTER)
        writeRaw(BOLD_ON)
        writeRaw(SIZE_DOUBLE_HEIGHT)
        writeLine(receipt.outletName.uppercase())
        writeRaw(SIZE_NORMAL)
        writeRaw(BOLD_OFF)
        receipt.outletAddress?.takeIf { it.isNotBlank() }?.let { addr ->
            wrapText(addr, w).forEach(::writeLine)
        }
        writeLine(divider)

        writeRaw(ALIGN_LEFT)
        writeLine(formatColumns("No. Order", "#${receipt.orderNo}", w))
        writeLine(formatColumns("Waktu", formatIsoToWibDateTime(receipt.paidAt ?: receipt.createdAt), w))
        writeLine(formatColumns("Tujuan", receipt.tableName, w))
        writeLine(formatColumns("Kasir", receipt.cashierName, w))
        if (receipt.isEntertain) {
            writeLine(formatColumns("Status", "ENTERTAIN (NON-KAS)", w))
        }
        writeLine(divider)

        receipt.items.forEach { item ->
            wrapText(item.productName, w).forEach(::writeLine)
            val qtyPrice = "  ${item.qty} x ${formatRupiah(item.unitPrice)}"
            writeLine(formatColumns(qtyPrice, formatRupiah(item.lineTotal), w))
            item.note?.takeIf { it.isNotBlank() }?.let { note ->
                wrapText("  * $note", w).forEach(::writeLine)
            }
        }
        writeLine(divider)

        writeLine(formatColumns("Subtotal", formatRupiah(receipt.subtotal), w))
        if (receipt.discount > 0L) {
            writeLine(formatColumns("Diskon", "-${formatRupiah(receipt.discount)}", w))
        }
        if (receipt.serviceAmount > 0L) {
            writeLine(formatColumns("Layanan", formatRupiah(receipt.serviceAmount), w))
        }
        if (receipt.taxAmount > 0L) {
            val taxLabel = if (receipt.priceIncludesTax) "Pajak (Inc.)" else "Pajak"
            writeLine(formatColumns(taxLabel, formatRupiah(receipt.taxAmount), w))
        }
        writeLine(divider)

        writeRaw(BOLD_ON)
        writeRaw(SIZE_DOUBLE_HEIGHT)
        writeLine(formatColumns("TOTAL", formatRupiah(receipt.total), w))
        writeRaw(SIZE_NORMAL)
        writeRaw(BOLD_OFF)

        val payLabel = when (receipt.paymentMethod) {
            PaymentMethod.QRIS -> "Bayar (QRIS)"
            PaymentMethod.SPLIT -> "Bayar (Split)"
            PaymentMethod.CASH -> "Tunai"
        }
        writeLine(formatColumns(payLabel, formatRupiah(receipt.amountReceived), w))
        if (receipt.paymentMethod != PaymentMethod.QRIS && receipt.changeAmount > 0L) {
            writeLine(formatColumns("Kembali", formatRupiah(receipt.changeAmount), w))
        }
        writeLine(divider)

        writeRaw(ALIGN_CENTER)
        receipt.wifiName?.let { wifi ->
            writeLine("WiFi: $wifi")
            receipt.wifiPassword?.let { pass -> writeLine("Pass: $pass") }
        }
        val footer = receipt.receiptFooter?.takeIf { it.isNotBlank() }
            ?: "Terima kasih atas kunjungan Anda!"
        wrapText(footer, w).forEach(::writeLine)
        writeLine("")
        writeLine("")
        writeLine("")
        writeRaw(CUT_PAPER)

        return out.toByteArray()
    }

    fun buildCheckerTicket(
        receipt: ReceiptDetail,
        paperSize: PaperSize = PaperSize.MM_58,
    ): ByteArray {
        val w = paperSize.columnWidth
        val divider = "-".repeat(w)
        val out = mutableListOf<Byte>()
        fun writeRaw(bytes: ByteArray) = bytes.forEach { out.add(it) }
        fun writeLine(text: String = "") {
            sanitizeAscii(text).encodeToByteArray().forEach { out.add(it) }
            out.add('\n'.code.toByte())
        }

        appendLayoutInit(out, paperSize)
        writeRaw(ALIGN_CENTER)
        writeRaw(BOLD_ON)
        writeRaw(SIZE_DOUBLE_ALL)
        writeLine("CHECKER")
        writeRaw(SIZE_NORMAL)
        writeLine(receipt.tableName.uppercase())
        writeRaw(BOLD_OFF)
        writeLine("#${receipt.orderNo}")
        writeLine(formatIsoToWibDateTime(receipt.paidAt ?: receipt.createdAt))
        writeLine(divider)

        writeRaw(ALIGN_LEFT)
        receipt.items.forEach { item ->
            writeRaw(BOLD_ON)
            writeRaw(SIZE_DOUBLE_HEIGHT)
            wrapText("${item.qty}x ${item.productName}", w).forEach(::writeLine)
            writeRaw(SIZE_NORMAL)
            writeRaw(BOLD_OFF)
            item.note?.takeIf { it.isNotBlank() }?.let { note ->
                wrapText("  Catatan: $note", w).forEach(::writeLine)
            }
        }
        writeLine(divider)
        writeRaw(ALIGN_CENTER)
        writeLine("Kasir: ${receipt.cashierName}")
        writeLine("")
        writeLine("")
        writeLine("")
        writeRaw(CUT_PAPER)

        return out.toByteArray()
    }

    fun buildShiftClosingReceipt(
        report: ShiftClosingReport,
        paperSize: PaperSize = PaperSize.MM_58,
    ): ByteArray {
        val w = paperSize.columnWidth
        val divider = "-".repeat(w)
        val out = mutableListOf<Byte>()
        fun writeRaw(bytes: ByteArray) = bytes.forEach { out.add(it) }
        fun writeLine(text: String = "") {
            sanitizeAscii(text).encodeToByteArray().forEach { out.add(it) }
            out.add('\n'.code.toByte())
        }

        appendLayoutInit(out, paperSize)
        writeRaw(ALIGN_CENTER)
        writeRaw(BOLD_ON)
        writeRaw(SIZE_DOUBLE_HEIGHT)
        writeLine("CLOSING SHIFT")
        writeRaw(SIZE_NORMAL)
        writeLine(report.outletName.uppercase())
        writeRaw(BOLD_OFF)
        writeLine("#${report.reportNo}")
        writeLine(divider)

        writeRaw(ALIGN_LEFT)
        writeLine(formatColumns("Kasir In", report.shiftInCashierName, w))
        writeLine(formatColumns("Kasir Out", report.shiftOutCashierName, w))
        writeLine(formatColumns("Mulai", formatIsoToWibDateTime(report.shiftStartIso), w))
        writeLine(formatColumns("Tutup", formatIsoToWibDateTime(report.closedAtIso), w))
        writeLine(divider)

        writeLine(formatColumns("Kas Awal", formatRupiah(report.openingCash), w))
        writeLine(formatColumns("(+) Tunai Masuk", formatRupiah(report.cashRevenue), w))
        writeLine(formatColumns("(+) Pemasukan Laci", formatRupiah(report.totalIncomes), w))
        writeLine(formatColumns("(-) Refund Tunai", formatRupiah(report.cashRefundTotal), w))
        writeLine(formatColumns("(-) Pengeluaran", formatRupiah(report.totalExpenses), w))
        writeLine(formatColumns("(i) QRIS Non-Laci", formatRupiah(report.qrisRevenue), w))
        writeLine(divider)

        writeRaw(BOLD_ON)
        writeLine(formatColumns("Kas Seharusnya", formatRupiah(report.expectedClosingCash), w))
        writeLine(formatColumns("Kas Aktual Laci", formatRupiah(report.actualClosingCash), w))
        val diffLabel = when {
            report.cashDifference == 0L -> "PAS (Rp 0)"
            report.cashDifference > 0L -> "+${formatRupiah(report.cashDifference)}"
            else -> formatRupiah(report.cashDifference)
        }
        writeLine(formatColumns("Selisih Kas", diffLabel, w))
        writeRaw(BOLD_OFF)
        writeLine(divider)

        writeLine(formatColumns("Order Lunas", "${report.paidOrdersCount} order", w))
        writeLine(formatColumns("Omset Bersih", formatRupiah(report.netSales), w))
        if (report.closingNotes.isNotBlank()) {
            writeLine(divider)
            writeLine("Catatan:")
            wrapText(report.closingNotes, w).forEach(::writeLine)
        }
        writeLine("")
        writeLine("")
        writeLine("")
        writeRaw(CUT_PAPER)

        return out.toByteArray()
    }

    fun buildTestPrint(outletName: String, paperSize: PaperSize = PaperSize.MM_58): ByteArray {
        val w = paperSize.columnWidth
        val out = mutableListOf<Byte>()
        fun writeRaw(bytes: ByteArray) = bytes.forEach { out.add(it) }
        fun writeLine(text: String = "") {
            sanitizeAscii(text).encodeToByteArray().forEach { out.add(it) }
            out.add('\n'.code.toByte())
        }
        appendLayoutInit(out, paperSize)
        writeRaw(ALIGN_CENTER)
        writeRaw(BOLD_ON)
        writeLine("TES PRINTER BLUETOOTH")
        writeRaw(BOLD_OFF)
        writeLine(outletName)
        writeLine("-".repeat(w))
        writeLine("Koneksi Bluetooth Classic SPP OK")
        writeLine("Lebar Kertas: ${paperSize.label} (${paperSize.columnWidth} col)")
        writeLine("123456789012345678901234567890123456789012345678".take(w))
        writeLine("")
        writeLine("")
        writeRaw(CUT_PAPER)
        return out.toByteArray()
    }
}
