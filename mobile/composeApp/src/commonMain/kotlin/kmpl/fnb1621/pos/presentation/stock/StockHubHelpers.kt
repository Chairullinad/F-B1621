package kmpl.fnb1621.pos.presentation.stock

import kmpl.fnb1621.pos.core.util.formatIsoToWibTime
import kmpl.fnb1621.pos.core.util.todayWibYmd
import kmpl.fnb1621.pos.domain.model.MenuStockAlertLevel
import kmpl.fnb1621.pos.domain.model.MenuStockEntry
import kmpl.fnb1621.pos.domain.model.OutletIngredientStockItem
import kmpl.fnb1621.pos.domain.model.OutletStockRequestEntry
import kmpl.fnb1621.pos.domain.model.WarehouseTransferEntry
import kmpl.fnb1621.pos.presentation.closing.extractWibDateYmdFromIso
import kmpl.fnb1621.pos.presentation.closing.formatYmdToShortIndoDate
import kotlinx.datetime.Clock
import kotlinx.datetime.DateTimeUnit
import kotlinx.datetime.Instant
import kotlinx.datetime.LocalDate
import kotlinx.datetime.TimeZone
import kotlinx.datetime.minus
import kotlinx.datetime.toLocalDateTime
import kotlin.math.ceil
import kotlin.math.roundToLong

enum class StockHubTab(val key: String, val label: String, val shortLabel: String) {
    STOK_MENU("stok_menu", "Stok Menu", "Stok Menu"),
    KIRIMAN_STOK("kiriman_stok", "Kiriman Stok", "Kiriman"),
    REQUEST("request", "Request", "Request"),
    OPNAME("opname", "Opname", "Opname"),
    PRINTER("printer", "Printer", "Printer"),
}

enum class TransferDatePreset(val label: String) {
    TODAY("Hari Ini"),
    LAST_7_DAYS("7 Hari"),
    THIS_MONTH("Bulan Ini"),
}

enum class RequestStockFilter(val label: String) {
    BELOW_MIN("Di Bawah Min. Stok"),
    ALL("Semua Barang"),
}

data class PaginatedListSlice<T>(
    val items: List<T>,
    val currentPage: Int,
    val totalPages: Int,
    val pageSize: Int,
    val totalItems: Int,
)

private val STOCK_WIB_ZONE = TimeZone.of("Asia/Jakarta")
private val STOCK_MONTHS_ID = listOf(
    "Jan", "Feb", "Mar", "Apr", "Mei", "Jun",
    "Jul", "Agu", "Sep", "Okt", "Nov", "Des",
)

fun <T> paginateList(
    items: List<T>,
    requestedPage: Int,
    pageSize: Int,
): PaginatedListSlice<T> {
    val safeSize = pageSize.coerceAtLeast(1)
    val totalPages = ((items.size + safeSize - 1) / safeSize).coerceAtLeast(1)
    val safePage = requestedPage.coerceIn(1, totalPages)
    val from = (safePage - 1) * safeSize
    val to = (from + safeSize).coerceAtMost(items.size)
    val slice = if (from in 0..to && from < items.size) items.subList(from, to) else emptyList()
    return PaginatedListSlice(
        items = slice,
        currentPage = safePage,
        totalPages = totalPages,
        pageSize = safeSize,
        totalItems = items.size,
    )
}

fun filterMenuStockItems(
    items: List<MenuStockEntry>,
    query: String,
    onlyAlertsFirst: Boolean = false,
): List<MenuStockEntry> {
    val cleanQuery = query.trim()
    val matched = if (cleanQuery.isEmpty()) {
        items
    } else {
        items.filter { item ->
            item.name.contains(cleanQuery, ignoreCase = true) ||
                item.categoryName.contains(cleanQuery, ignoreCase = true) ||
                (item.limitingIngredientLabel?.contains(cleanQuery, ignoreCase = true) == true)
        }
    }
    if (!onlyAlertsFirst) return matched
    return matched.sortedBy {
        when {
            it.isAvailable && it.alertLevel == MenuStockAlertLevel.LOW -> 0
            !it.isAvailable || it.alertLevel == MenuStockAlertLevel.EMPTY -> 1
            else -> 2
        }
    }
}

fun filterPendingTransfers(
    items: List<WarehouseTransferEntry>,
    query: String,
): List<WarehouseTransferEntry> {
    val cleanQuery = query.trim()
    if (cleanQuery.isEmpty()) return items
    return items.filter { transfer ->
        transfer.transferNo.contains(cleanQuery, ignoreCase = true) ||
            transfer.sourceLabel.contains(cleanQuery, ignoreCase = true) ||
            transfer.targetLabel.contains(cleanQuery, ignoreCase = true) ||
            transfer.items.any { it.itemName.contains(cleanQuery, ignoreCase = true) }
    }
}

fun filterTransferHistory(
    items: List<WarehouseTransferEntry>,
    query: String,
    preset: TransferDatePreset?,
    todayYmd: String = todayWibYmd(),
): List<WarehouseTransferEntry> {
    val textMatched = filterPendingTransfers(items, query)
    if (preset == null) return textMatched

    val parsedToday = runCatching { LocalDate.parse(todayYmd) }.getOrNull() ?: return textMatched
    val minDate = when (preset) {
        TransferDatePreset.TODAY -> parsedToday
        TransferDatePreset.LAST_7_DAYS -> parsedToday.minus(6, DateTimeUnit.DAY)
        TransferDatePreset.THIS_MONTH -> LocalDate(parsedToday.year, parsedToday.monthNumber, 1)
    }

    return textMatched.filter { transfer ->
        val rawDate = transfer.transferDate.take(10)
        val itemYmd = if (runCatching { LocalDate.parse(rawDate) }.isSuccess) {
            rawDate
        } else {
            extractWibDateYmdFromIso(transfer.createdAt, todayYmd)
        }
        val parsedItemDate = runCatching { LocalDate.parse(itemYmd) }.getOrNull() ?: return@filter true
        parsedItemDate in minDate..parsedToday
    }
}

fun filterRequestIngredients(
    items: List<OutletIngredientStockItem>,
    query: String,
    filter: RequestStockFilter,
): List<OutletIngredientStockItem> {
    val cleanQuery = query.trim()
    return items.filter { item ->
        val filterOk = when (filter) {
            RequestStockFilter.BELOW_MIN -> item.isBelowMinStock
            RequestStockFilter.ALL -> true
        }
        if (!filterOk) return@filter false
        if (cleanQuery.isEmpty()) return@filter true
        item.name.contains(cleanQuery, ignoreCase = true) ||
            item.category.contains(cleanQuery, ignoreCase = true) ||
            item.unit.contains(cleanQuery, ignoreCase = true)
    }
}

fun filterRequestHistory(
    items: List<OutletStockRequestEntry>,
    query: String,
): List<OutletStockRequestEntry> {
    val cleanQuery = query.trim()
    if (cleanQuery.isEmpty()) return items
    return items.filter { req ->
        req.requestNo.contains(cleanQuery, ignoreCase = true) ||
            (req.notes?.contains(cleanQuery, ignoreCase = true) == true) ||
            req.items.any { it.itemName.contains(cleanQuery, ignoreCase = true) }
    }
}

fun formatStockQuantity(value: Double): String {
    if (!value.isFinite()) return "0"
    val roundedLong = value.roundToLong()
    if (kotlin.math.abs(value - roundedLong.toDouble()) < 0.0001) {
        return roundedLong.toString()
    }
    val oneDecimal = (value * 10.0).roundToLong() / 10.0
    if (kotlin.math.abs(value - oneDecimal) < 0.01) {
        val text = oneDecimal.toString()
        return if (text.endsWith(".0")) text.dropLast(2) else text
    }
    val twoDecimal = (value * 100.0).roundToLong() / 100.0
    return twoDecimal.toString().trimEnd('0').trimEnd('.')
}

fun defaultSuggestedRequestQty(item: OutletIngredientStockItem): String {
    val target = if (item.minStock > 0.0) {
        (item.minStock * 2.0 - item.currentStock).coerceAtLeast(1.0)
    } else {
        5.0
    }
    val rounded = ceil(target).toLong().coerceAtLeast(1L)
    return rounded.toString()
}

fun formatTransferTimestampWib(iso: String?, fallbackDateYmd: String = ""): String {
    if (!iso.isNullOrBlank()) {
        val formatted = runCatching {
            val local = Instant.parse(iso).toLocalDateTime(STOCK_WIB_ZONE)
            val month = STOCK_MONTHS_ID.getOrElse(local.monthNumber - 1) { "Jan" }
            val hh = local.hour.toString().padStart(2, '0')
            val mm = local.minute.toString().padStart(2, '0')
            "${local.dayOfMonth} $month ${local.year} · $hh:$mm WIB"
        }.getOrNull()
        if (!formatted.isNullOrBlank()) return formatted
    }
    if (fallbackDateYmd.isNotBlank()) {
        return formatYmdToShortIndoDate(fallbackDateYmd)
    }
    val nowTime = formatIsoToWibTime(Clock.System.now().toString())
    return nowTime
}
