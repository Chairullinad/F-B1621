package kmpl.fnb1621.pos

import kmpl.fnb1621.pos.domain.model.OrderPaymentInfo
import kmpl.fnb1621.pos.domain.model.OrderPaymentSplit
import kmpl.fnb1621.pos.domain.model.OrderType
import kmpl.fnb1621.pos.domain.model.PaymentMethod
import kmpl.fnb1621.pos.domain.model.PendingOrder
import kmpl.fnb1621.pos.domain.model.PendingOrderItem
import kmpl.fnb1621.pos.presentation.orders.CountdownSeverity
import kmpl.fnb1621.pos.presentation.orders.HistoryDatePreset
import kmpl.fnb1621.pos.presentation.orders.canVoidOrRefundOrder
import kmpl.fnb1621.pos.presentation.orders.filterHistoryOrders
import kmpl.fnb1621.pos.presentation.orders.formatHistoryStatusBadgeLabel
import kmpl.fnb1621.pos.presentation.orders.formatOrderDestinationLabel
import kmpl.fnb1621.pos.presentation.orders.formatOrderPaymentBadgeLabel
import kmpl.fnb1621.pos.presentation.orders.formatRemainingCountdownWib
import kmpl.fnb1621.pos.presentation.orders.paginateOrders
import kmpl.fnb1621.pos.presentation.orders.resolveCountdownSeverity
import kmpl.fnb1621.pos.presentation.orders.resolveHistoryDateRange
import kmpl.fnb1621.pos.presentation.orders.voidRestrictionReason
import kotlinx.datetime.Instant
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertFalse
import kotlin.test.assertNotNull
import kotlin.test.assertNull
import kotlin.test.assertTrue

class OrdersFilterAndCountdownTest {

    private fun sampleOrder(
        id: String = "ord-1",
        orderNo: String = "ORD-2412-0142",
        orderType: OrderType = OrderType.DINE_IN,
        tableName: String = "Meja 4",
        customerName: String? = "Andi",
        status: String = "paid",
        payment: OrderPaymentInfo? = null,
        expiresAt: String? = null,
        customerClaimedPaidAt: String? = null,
    ): PendingOrder = PendingOrder(
        id = id,
        orderNo = orderNo,
        orderType = orderType,
        tableId = null,
        tableName = tableName,
        customerName = customerName,
        isOpenBill = false,
        paymentChoice = payment?.method ?: PaymentMethod.QRIS,
        customerClaimedPaidAt = customerClaimedPaidAt,
        status = status,
        subtotal = 60_000L,
        discount = 0L,
        serviceAmount = 0L,
        taxAmount = 0L,
        total = 60_000L,
        version = 1,
        createdAt = "2026-12-28T05:00:00Z",
        expiresAt = expiresAt,
        payment = payment,
        items = listOf(
            PendingOrderItem(
                id = "item-1",
                productId = "prod-1",
                productName = "Kopi Susu Gula Aren",
                unitPrice = 32_000L,
                qty = 1,
                note = "Ice",
                lineTotal = 32_000L,
            ),
        ),
    )

    @Test
    fun resolveHistoryDateRange_resolves_all_presets_accurately() {
        val today = "2026-12-28"
        val todayRange = resolveHistoryDateRange(HistoryDatePreset.TODAY, todayYmd = today)
        assertEquals("2026-12-28", todayRange.startDateWib)
        assertEquals("2026-12-28", todayRange.endDateWib)

        val sevenDays = resolveHistoryDateRange(HistoryDatePreset.LAST_7_DAYS, todayYmd = today)
        assertEquals("2026-12-22", sevenDays.startDateWib)
        assertEquals("2026-12-28", sevenDays.endDateWib)

        val month = resolveHistoryDateRange(HistoryDatePreset.THIS_MONTH, todayYmd = today)
        assertEquals("2026-12-01", month.startDateWib)
        assertEquals("2026-12-28", month.endDateWib)

        // Swapped custom dates get auto-normalized
        val swappedCustom = resolveHistoryDateRange(
            preset = HistoryDatePreset.CUSTOM,
            todayYmd = today,
            customStartYmd = "2026-12-28",
            customEndYmd = "2026-12-10",
        )
        assertEquals("2026-12-10", swappedCustom.startDateWib)
        assertEquals("2026-12-28", swappedCustom.endDateWib)
    }

    @Test
    fun countdown_formatter_and_severity_behave_accurately() {
        val nowMillis = Instant.parse("2026-12-28T05:00:00Z").toEpochMilliseconds()
        assertNull(formatRemainingCountdownWib(null, nowMillis))
        assertEquals(
            "12:40",
            formatRemainingCountdownWib("2026-12-28T05:12:40Z", nowMillis),
        )
        assertEquals(
            "00:00",
            formatRemainingCountdownWib("2026-12-28T04:59:00Z", nowMillis),
        )
        assertEquals(
            CountdownSeverity.URGENT_RED,
            resolveCountdownSeverity("2026-12-28T05:10:00Z", "2026-12-28T05:00:00Z", nowMillis),
        )
        assertEquals(
            CountdownSeverity.WARNING_AMBER,
            resolveCountdownSeverity("2026-12-28T05:04:00Z", null, nowMillis),
        )
        assertEquals(
            CountdownSeverity.NORMAL,
            resolveCountdownSeverity("2026-12-28T05:12:00Z", null, nowMillis),
        )
    }

    @Test
    fun filter_and_pagination_work_correctly() {
        val splitPayment = OrderPaymentInfo(
            id = "pay-1",
            method = PaymentMethod.SPLIT,
            amountReceived = 95_000L,
            changeAmount = 0L,
            createdAt = "2026-12-28T05:55:00Z",
            splits = listOf(
                OrderPaymentSplit(PaymentMethod.CASH, 45_000L, 45_000L, 0L),
                OrderPaymentSplit(PaymentMethod.QRIS, 50_000L, 50_000L, 0L),
            ),
        )
        val orders = listOf(
            sampleOrder(id = "1", orderNo = "ORD-2412-0142", tableName = "Meja 2", customerName = "Andi"),
            sampleOrder(
                id = "2",
                orderNo = "ORD-2412-0141",
                orderType = OrderType.TAKEAWAY,
                tableName = "Takeaway",
                customerName = "Budi",
            ),
            sampleOrder(
                id = "3",
                orderNo = "ORD-2412-0140",
                tableName = "Meja 5",
                customerName = "Cici",
                payment = splitPayment,
            ),
        )

        assertEquals(1, filterHistoryOrders(orders, "budi").size)
        assertEquals(1, filterHistoryOrders(orders, "split").size)
        assertEquals("MEJA-02", formatOrderDestinationLabel(orders[0]))
        assertEquals("TAKEAWAY - BUDI", formatOrderDestinationLabel(orders[1]))
        assertEquals("Split • Tunai+QRIS", formatOrderPaymentBadgeLabel(orders[2]))
        assertEquals("LUNAS", formatHistoryStatusBadgeLabel("paid"))
        assertEquals("BATAL", formatHistoryStatusBadgeLabel("cancelled"))
        assertEquals("KEDALUWARSA", formatHistoryStatusBadgeLabel("expired"))

        val page1 = paginateOrders(orders, requestedPage = 1, pageSize = 2)
        assertEquals(2, page1.items.size)
        assertEquals(2, page1.totalPages)
        assertEquals(1, page1.currentPage)

        val page2 = paginateOrders(orders, requestedPage = 9, pageSize = 2)
        assertEquals(1, page2.items.size)
        assertEquals(2, page2.currentPage)
    }

    @Test
    fun void_restriction_blocks_cashier_on_served_but_allows_owner() {
        val servedOrder = sampleOrder(status = "served")
        val paidOrder = sampleOrder(status = "paid")
        val cancelledOrder = sampleOrder(status = "cancelled")

        assertFalse(canVoidOrRefundOrder(servedOrder, "cashier"))
        assertNotNull(voidRestrictionReason(servedOrder, "cashier"))
        assertTrue(canVoidOrRefundOrder(servedOrder, "owner"))
        assertTrue(canVoidOrRefundOrder(paidOrder, "cashier"))
        assertFalse(canVoidOrRefundOrder(cancelledOrder, "owner"))
    }
}
