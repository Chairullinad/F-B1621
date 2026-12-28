package kmpl.fnb1621.pos.presentation.orders

import kmpl.fnb1621.pos.core.util.formatIsoToWibTime
import kmpl.fnb1621.pos.core.util.todayWibYmd
import kmpl.fnb1621.pos.domain.model.OrderType
import kmpl.fnb1621.pos.domain.model.PaymentMethod
import kmpl.fnb1621.pos.domain.model.PendingOrder
import kotlinx.datetime.Clock
import kotlinx.datetime.DateTimeUnit
import kotlinx.datetime.Instant
import kotlinx.datetime.LocalDate
import kotlinx.datetime.minus

enum class OrdersSubTab(val label: String) {
    WAITING("Menunggu"),
    HISTORY("Riwayat & Struk"),
}

enum class HistoryDatePreset(val label: String) {
    TODAY("Hari Ini"),
    LAST_7_DAYS("7 Hari"),
    THIS_MONTH("Bulan Ini"),
    CUSTOM("Custom"),
}

enum class CountdownSeverity {
    NONE,
    NORMAL,
    WARNING_AMBER,
    URGENT_RED,
}

data class DateRangeYmd(
    val startDateWib: String,
    val endDateWib: String,
)

data class PaginatedOrdersPage(
    val items: List<PendingOrder>,
    val currentPage: Int,
    val totalPages: Int,
    val pageSize: Int,
    val totalItems: Int,
)

fun resolveHistoryDateRange(
    preset: HistoryDatePreset,
    todayYmd: String = todayWibYmd(),
    customStartYmd: String = todayYmd,
    customEndYmd: String = todayYmd,
): DateRangeYmd {
    val today = runCatching { LocalDate.parse(todayYmd) }.getOrNull()
    return when (preset) {
        HistoryDatePreset.TODAY -> DateRangeYmd(todayYmd, todayYmd)
        HistoryDatePreset.LAST_7_DAYS -> {
            val start = today?.minus(6, DateTimeUnit.DAY)?.toString() ?: todayYmd
            DateRangeYmd(start, todayYmd)
        }
        HistoryDatePreset.THIS_MONTH -> {
            val start = if (today != null) {
                "${today.year.toString().padStart(4, '0')}-${today.monthNumber.toString().padStart(2, '0')}-01"
            } else {
                todayYmd
            }
            DateRangeYmd(start, todayYmd)
        }
        HistoryDatePreset.CUSTOM -> {
            val parsedStart = runCatching { LocalDate.parse(customStartYmd.trim()) }.getOrNull()
            val parsedEnd = runCatching { LocalDate.parse(customEndYmd.trim()) }.getOrNull()
            when {
                parsedStart != null && parsedEnd != null -> {
                    if (parsedStart <= parsedEnd) {
                        DateRangeYmd(parsedStart.toString(), parsedEnd.toString())
                    } else {
                        DateRangeYmd(parsedEnd.toString(), parsedStart.toString())
                    }
                }
                parsedStart != null -> DateRangeYmd(parsedStart.toString(), parsedStart.toString())
                parsedEnd != null -> DateRangeYmd(parsedEnd.toString(), parsedEnd.toString())
                else -> DateRangeYmd(todayYmd, todayYmd)
            }
        }
    }
}

fun formatRemainingCountdownWib(
    expiresAtIso: String?,
    nowEpochMillis: Long = Clock.System.now().toEpochMilliseconds(),
): String? {
    if (expiresAtIso.isNullOrBlank()) return null
    val expiresMillis = runCatching { Instant.parse(expiresAtIso).toEpochMilliseconds() }.getOrNull()
        ?: return null
    val remainingSeconds = ((expiresMillis - nowEpochMillis) / 1000L).coerceAtLeast(0L)
    val hours = remainingSeconds / 3600L
    val minutes = (remainingSeconds % 3600L) / 60L
    val seconds = remainingSeconds % 60L
    return if (hours > 0L) {
        "${hours.toString().padStart(2, '0')}:${minutes.toString().padStart(2, '0')}:${seconds.toString().padStart(2, '0')}"
    } else {
        "${minutes.toString().padStart(2, '0')}:${seconds.toString().padStart(2, '0')}"
    }
}

fun resolveCountdownSeverity(
    expiresAtIso: String?,
    customerClaimedPaidAt: String?,
    nowEpochMillis: Long = Clock.System.now().toEpochMilliseconds(),
): CountdownSeverity {
    if (expiresAtIso.isNullOrBlank()) return CountdownSeverity.NONE
    val expiresMillis = runCatching { Instant.parse(expiresAtIso).toEpochMilliseconds() }.getOrNull()
        ?: return CountdownSeverity.NONE
    val remainingSeconds = ((expiresMillis - nowEpochMillis) / 1000L).coerceAtLeast(0L)
    return when {
        !customerClaimedPaidAt.isNullOrBlank() || remainingSeconds <= 180L -> CountdownSeverity.URGENT_RED
        remainingSeconds <= 360L -> CountdownSeverity.WARNING_AMBER
        else -> CountdownSeverity.NORMAL
    }
}

fun filterHistoryOrders(
    orders: List<PendingOrder>,
    query: String,
): List<PendingOrder> {
    val cleanQuery = query.trim().lowercase()
    if (cleanQuery.isEmpty()) return orders
    return orders.filter { order ->
        val paymentLabel = formatOrderPaymentBadgeLabel(order).lowercase()
        val destination = formatOrderDestinationLabel(order).lowercase()
        order.orderNo.lowercase().contains(cleanQuery) ||
            order.tableName.lowercase().contains(cleanQuery) ||
            destination.contains(cleanQuery) ||
            order.customerName.orEmpty().lowercase().contains(cleanQuery) ||
            paymentLabel.contains(cleanQuery) ||
            order.items.any { it.productName.lowercase().contains(cleanQuery) }
    }
}

fun paginateOrders(
    orders: List<PendingOrder>,
    requestedPage: Int,
    pageSize: Int,
): PaginatedOrdersPage {
    val safeSize = pageSize.coerceAtLeast(1)
    val totalPages = ((orders.size + safeSize - 1) / safeSize).coerceAtLeast(1)
    val safePage = requestedPage.coerceIn(1, totalPages)
    val fromIndex = (safePage - 1) * safeSize
    val toIndex = (fromIndex + safeSize).coerceAtMost(orders.size)
    val pageItems = if (fromIndex in 0..toIndex && fromIndex < orders.size) {
        orders.subList(fromIndex, toIndex)
    } else {
        emptyList()
    }
    return PaginatedOrdersPage(
        items = pageItems,
        currentPage = safePage,
        totalPages = totalPages,
        pageSize = safeSize,
        totalItems = orders.size,
    )
}

fun formatOrderDestinationLabel(order: PendingOrder): String {
    if (order.orderType == OrderType.TAKEAWAY) {
        val cust = order.customerName?.trim().orEmpty()
        return if (cust.isNotEmpty() && !cust.equals("Takeaway", ignoreCase = true)) {
            "TAKEAWAY - ${cust.uppercase()}"
        } else {
            "TAKEAWAY"
        }
    }
    val raw = order.tableName.trim()
    val digitsOnly = raw.filter { it.isDigit() }
    return when {
        raw.startsWith("MEJA", ignoreCase = true) && digitsOnly.isNotEmpty() -> {
            "MEJA-${digitsOnly.padStart(2, '0')}"
        }
        digitsOnly.isNotEmpty() && raw.lowercase().startsWith("meja") -> {
            "MEJA-${digitsOnly.padStart(2, '0')}"
        }
        raw.isNotEmpty() -> raw.uppercase()
        else -> "DINE IN"
    }
}

fun formatOrderPaymentBadgeLabel(order: PendingOrder): String {
    val payment = order.payment ?: return order.paymentChoice.label
    if (payment.method == PaymentMethod.SPLIT) {
        val splitParts = payment.splits
            .map { it.method.label }
            .distinct()
        return if (splitParts.size >= 2) {
            "Split • ${splitParts.joinToString("+")}"
        } else {
            "Split • Tunai+QRIS"
        }
    }
    return payment.method.label
}

fun formatHistoryStatusBadgeLabel(status: String): String =
    when (status.lowercase()) {
        "paid", "ready", "served" -> "LUNAS"
        "cancelled" -> "BATAL"
        "expired" -> "KEDALUWARSA"
        else -> status.uppercase()
    }

fun formatHistoryTimeWibLabel(order: PendingOrder): String {
    val iso = order.paidAt ?: order.cancelledAt ?: order.createdAt
    return "${formatIsoToWibTime(iso)} WIB"
}

fun formatHistoryItemsPreview(order: PendingOrder): String {
    if (order.items.isEmpty()) return "-"
    val itemPart = order.items.joinToString(" · ") { "${it.qty}x ${it.productName}" }
    val reasonSuffix = order.entertainReason?.trim()?.takeIf { it.isNotEmpty() }?.let { " · $it" }
        ?: order.cancelReason?.trim()?.takeIf { it.isNotEmpty() }?.let { " · Alasan: $it" }
        ?: ""
    return itemPart + reasonSuffix
}

fun voidRestrictionReason(order: PendingOrder, staffRole: String): String? {
    val normalizedStatus = order.status.lowercase()
    if (normalizedStatus !in setOf("paid", "ready", "served")) {
        return "Hanya order berstatus LUNAS yang dapat di-void."
    }
    if (normalizedStatus == "served" && !staffRole.equals("owner", ignoreCase = true)) {
        return "Order berstatus SERVED (sudah diantar) hanya dapat di-void/refund oleh Owner untuk kesalahan outlet."
    }
    return null
}

fun canVoidOrRefundOrder(order: PendingOrder, staffRole: String): Boolean =
    voidRestrictionReason(order, staffRole) == null
