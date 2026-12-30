package kmpl.fnb1621.pos

import kmpl.fnb1621.pos.core.printer.EscPosReceiptBuilder
import kmpl.fnb1621.pos.core.printer.PaperSize
import kmpl.fnb1621.pos.domain.model.OrderType
import kmpl.fnb1621.pos.domain.model.PaymentMethod
import kmpl.fnb1621.pos.domain.model.ReceiptDetail
import kmpl.fnb1621.pos.domain.model.ReceiptItem
import kmpl.fnb1621.pos.domain.model.ShiftCashExpense
import kmpl.fnb1621.pos.domain.model.ShiftCashIncome
import kmpl.fnb1621.pos.domain.model.ShiftClosingReport
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertTrue

class EscPosReceiptBuilderTest {
    private val sampleReceipt = ReceiptDetail(
        orderId = "ord-123",
        orderNo = "KSR-ABC1-01",
        outletName = "LATTE SPACE",
        outletAddress = "Jl. Ahmad Yani No. 16",
        receiptFooter = "Terima kasih telah berkunjung!",
        wifiName = "1621_GUEST",
        wifiPassword = "kopienak",
        orderType = OrderType.DINE_IN,
        tableName = "Meja 5",
        status = "PAID",
        isOpenBill = false,
        isEntertain = false,
        entertainReason = null,
        cashierName = "Dicky",
        paymentMethod = PaymentMethod.CASH,
        subtotal = 40_000L,
        discount = 0L,
        discountReason = null,
        serviceRate = null,
        serviceAmount = 0L,
        taxRate = null,
        taxAmount = 0L,
        priceIncludesTax = false,
        total = 40_000L,
        amountReceived = 50_000L,
        changeAmount = 10_000L,
        createdAt = "2026-12-19T05:00:00Z",
        paidAt = "2026-12-19T05:02:00Z",
        items = listOf(
            ReceiptItem(
                id = "it-1",
                productName = "Applecano",
                unitPrice = 20_000L,
                qty = 2,
                note = "Less ice",
                lineTotal = 40_000L,
            ),
        ),
    )

    @Test
    fun customerReceiptContainsExpectedLinesAndEscPosMarkers() {
        val bytes = EscPosReceiptBuilder.buildCustomerReceipt(sampleReceipt, PaperSize.MM_58)
        val ascii = bytes.decodeToString()

        assertTrue(ascii.contains("LATTE SPACE"))
        assertTrue(ascii.contains("#KSR-ABC1-01"))
        assertTrue(ascii.contains("Applecano"))
        assertTrue(ascii.contains("Rp 40.000"))
        assertTrue(ascii.contains("Rp 10.000"))
        assertTrue(bytes.size > 80)
        // Verify ESC @ init header & GS V paper cut suffix
        assertEquals(0x1B.toByte(), bytes[0])
        assertEquals(0x40.toByte(), bytes[1])
        assertEquals(0x1D.toByte(), bytes[bytes.size - 4])
        assertEquals(0x56.toByte(), bytes[bytes.size - 3])
    }

    @Test
    fun checkerTicketIncludesCheckerBannerAndNotes() {
        val bytes = EscPosReceiptBuilder.buildCheckerTicket(sampleReceipt, PaperSize.MM_80)
        val ascii = bytes.decodeToString()

        assertTrue(ascii.contains("CHECKER"))
        assertTrue(ascii.contains("MEJA 5"))
        assertTrue(ascii.contains("2x Applecano"))
        assertTrue(ascii.contains("Less ice"))
    }

    @Test
    fun shiftClosingReceiptFormatsReconciliationSummary() {
        val report = ShiftClosingReport(
            reportId = "rep-1",
            reportNo = "SHIFT-20261219-001",
            outletId = "out-1",
            outletName = "LATTE SPACE",
            outletAddress = null,
            shiftInCashierName = "Andi",
            shiftOutCashierName = "Budi",
            shiftStartIso = "2026-12-19T01:00:00Z",
            shiftEndIso = "2026-12-19T09:00:00Z",
            closedAtIso = "2026-12-19T09:05:00Z",
            openingCash = 200_000L,
            cashRevenue = 1_000_000L,
            qrisRevenue = 300_000L,
            cashRefundTotal = 0L,
            totalIncomes = 50_000L,
            totalExpenses = 20_000L,
            expectedClosingCash = 1_230_000L,
            actualClosingCash = 1_230_000L,
            cashDifference = 0L,
            closingNotes = "Laci aman",
            incomes = listOf(ShiftCashIncome("i1", "Receh", "1x", 50_000L)),
            expenses = listOf(ShiftCashExpense("e1", "Operasional", "Es", "2 bar", 20_000L)),
            paidOrdersCount = 24,
            netSales = 1_300_000L,
        )

        val bytes = EscPosReceiptBuilder.buildShiftClosingReceipt(report, PaperSize.MM_58)
        val ascii = bytes.decodeToString()

        assertTrue(ascii.contains("CLOSING SHIFT"))
        assertTrue(ascii.contains("#SHIFT-20261219-001"))
        assertTrue(ascii.contains("Rp 1.230.000"))
        assertTrue(ascii.contains("PAS (Rp 0)"))
    }

    @Test
    fun receipt80mmSetsFull576DotPrintAreaAnd48ColumnLayout() {
        val bytes80 = EscPosReceiptBuilder.buildCustomerReceipt(sampleReceipt, PaperSize.MM_80)
        val ascii80 = bytes80.decodeToString()
        val gsW80 = byteArrayOf(0x1D, 0x57, 0x40, 0x02)
        val gsLZero = byteArrayOf(0x1D, 0x4C, 0x00, 0x00)
        val fontA = byteArrayOf(0x1B, 0x4D, 0x00)

        assertTrue(containsSequence(bytes80, fontA))
        assertTrue(containsSequence(bytes80, gsLZero))
        assertTrue(containsSequence(bytes80, gsW80))
        assertTrue(ascii80.contains("-".repeat(48)))

        val bytes58 = EscPosReceiptBuilder.buildCustomerReceipt(sampleReceipt, PaperSize.MM_58)
        val gsW58 = byteArrayOf(0x1D, 0x57, 0x80.toByte(), 0x01)
        assertTrue(containsSequence(bytes58, gsW58))

        val test80 = EscPosReceiptBuilder.buildTestPrint("LATTE SPACE", PaperSize.MM_80)
        val testAscii = test80.decodeToString()
        assertTrue(containsSequence(test80, gsW80))
        assertTrue(testAscii.contains("80mm (48 col)"))
        assertTrue(testAscii.contains("123456789012345678901234567890123456789012345678"))
    }

    private fun containsSequence(haystack: ByteArray, needle: ByteArray): Boolean {
        if (needle.isEmpty() || haystack.size < needle.size) return false
        for (i in 0..haystack.size - needle.size) {
            var match = true
            for (j in needle.indices) {
                if (haystack[i + j] != needle[j]) {
                    match = false
                    break
                }
            }
            if (match) return true
        }
        return false
    }
}
