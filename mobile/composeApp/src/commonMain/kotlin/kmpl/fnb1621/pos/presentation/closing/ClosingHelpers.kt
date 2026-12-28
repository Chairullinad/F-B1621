package kmpl.fnb1621.pos.presentation.closing

import kmpl.fnb1621.pos.core.util.formatIsoToWibTime
import kmpl.fnb1621.pos.core.util.formatRupiah
import kmpl.fnb1621.pos.core.util.todayWibYmd
import kmpl.fnb1621.pos.domain.model.BookkeepingDirection
import kmpl.fnb1621.pos.domain.model.ShiftClosingReport
import kmpl.fnb1621.pos.presentation.orders.DateRangeYmd
import kotlinx.datetime.Clock
import kotlinx.datetime.DateTimeUnit
import kotlinx.datetime.Instant
import kotlinx.datetime.LocalDate
import kotlinx.datetime.TimeZone
import kotlinx.datetime.minus
import kotlinx.datetime.toLocalDateTime

enum class ClosingSubTab(val label: String) {
    KAS_SHIFT("Kas & Shift"),
    RIWAYAT("Riwayat"),
    PEMBUKUAN("Pembukuan"),
    PENJUALAN("Penjualan"),
}

enum class ShiftQuickPreset(val title: String, val subtitle: String) {
    TODAY("Hari Ini", "00:00–Skrg"),
    MORNING("Pagi", "07:00–15:00"),
    EVENING("Sore", "15:00–Skrg"),
}

enum class ClosingHistoryPreset(val label: String) {
    LAST_7_DAYS("7 Hari"),
    THIS_MONTH("Bulan Ini"),
    CUSTOM("Custom"),
}

data class PaginatedClosingReportsPage(
    val items: List<ShiftClosingReport>,
    val currentPage: Int,
    val totalPages: Int,
    val pageSize: Int,
    val totalItems: Int,
)

private val WIB_MONTHS = listOf(
    "Jan", "Feb", "Mar", "Apr", "Mei", "Jun",
    "Jul", "Agu", "Sep", "Okt", "Nov", "Des",
)

fun resolveShiftPresetBoundsWib(
    preset: ShiftQuickPreset,
    todayYmd: String = todayWibYmd(),
    nowIso: String = Clock.System.now().toString(),
): Pair<String, String> {
    val startIso = when (preset) {
        ShiftQuickPreset.TODAY -> "${todayYmd}T00:00:00+07:00"
        ShiftQuickPreset.MORNING -> "${todayYmd}T07:00:00+07:00"
        ShiftQuickPreset.EVENING -> "${todayYmd}T15:00:00+07:00"
    }
    val endIso = when (preset) {
        ShiftQuickPreset.MORNING -> "${todayYmd}T15:00:00+07:00"
        ShiftQuickPreset.TODAY, ShiftQuickPreset.EVENING -> {
            val startMs = runCatching { Instant.parse(startIso).toEpochMilliseconds() }.getOrDefault(0L)
            val nowMs = runCatching { Instant.parse(nowIso).toEpochMilliseconds() }.getOrDefault(startMs)
            if (nowMs >= startMs) nowIso else startIso
        }
    }
    return startIso to endIso
}

fun formatIsoToCompactWibSchedule(iso: String?): String {
    if (iso.isNullOrBlank()) return "-"
    return runCatching {
        val local = Instant.parse(iso).toLocalDateTime(TimeZone.of("Asia/Jakarta"))
        val monthLabel = WIB_MONTHS.getOrElse(local.monthNumber - 1) { "Jan" }
        val hh = local.hour.toString().padStart(2, '0')
        val mm = local.minute.toString().padStart(2, '0')
        "${local.dayOfMonth} $monthLabel · $hh:$mm"
    }.getOrElse { "-" }
}

fun extractWibDateYmdFromIso(iso: String?, fallbackYmd: String = todayWibYmd()): String {
    if (iso.isNullOrBlank()) return fallbackYmd
    return runCatching {
        val local = Instant.parse(iso).toLocalDateTime(TimeZone.of("Asia/Jakarta"))
        val yyyy = local.year.toString().padStart(4, '0')
        val mm = local.monthNumber.toString().padStart(2, '0')
        val dd = local.dayOfMonth.toString().padStart(2, '0')
        "$yyyy-$mm-$dd"
    }.getOrDefault(fallbackYmd)
}

fun extractWibTimeHmFromIso(iso: String?, fallbackHm: String = "00:00"): String {
    if (iso.isNullOrBlank()) return fallbackHm
    return runCatching {
        val local = Instant.parse(iso).toLocalDateTime(TimeZone.of("Asia/Jakarta"))
        "${local.hour.toString().padStart(2, '0')}:${local.minute.toString().padStart(2, '0')}"
    }.getOrDefault(fallbackHm)
}

fun buildWibIsoFromDateAndTime(ymd: String, hm: String): String? {
    val cleanYmd = ymd.trim()
    val cleanHm = hm.trim()
    val dateOk = runCatching { LocalDate.parse(cleanYmd) }.isSuccess
    val parts = cleanHm.split(":")
    val hour = parts.getOrNull(0)?.toIntOrNull()
    val minute = parts.getOrNull(1)?.toIntOrNull()
    if (!dateOk || hour == null || minute == null || hour !in 0..23 || minute !in 0..59) {
        return null
    }
    val hh = hour.toString().padStart(2, '0')
    val mm = minute.toString().padStart(2, '0')
    return "${cleanYmd}T$hh:$mm:00+07:00"
}

fun formatYmdToShortIndoDate(ymd: String): String {
    return runCatching {
        val d = LocalDate.parse(ymd.trim())
        val m = WIB_MONTHS.getOrElse(d.monthNumber - 1) { "Jan" }
        "${d.dayOfMonth} $m ${d.year}"
    }.getOrDefault(ymd)
}

fun formatYmdToSlashDate(ymd: String): String {
    return runCatching {
        val d = LocalDate.parse(ymd.trim())
        "${d.dayOfMonth.toString().padStart(2, '0')}/${d.monthNumber.toString().padStart(2, '0')}/${d.year}"
    }.getOrDefault(ymd)
}

fun resolveClosingHistoryDateRange(
    preset: ClosingHistoryPreset,
    todayYmd: String = todayWibYmd(),
    customStartYmd: String = todayYmd,
    customEndYmd: String = todayYmd,
): DateRangeYmd {
    val today = runCatching { LocalDate.parse(todayYmd) }.getOrNull()
    return when (preset) {
        ClosingHistoryPreset.LAST_7_DAYS -> {
            val start = today?.minus(6, DateTimeUnit.DAY)?.toString() ?: todayYmd
            DateRangeYmd(start, todayYmd)
        }
        ClosingHistoryPreset.THIS_MONTH -> {
            val start = if (today != null) {
                "${today.year.toString().padStart(4, '0')}-${today.monthNumber.toString().padStart(2, '0')}-01"
            } else {
                todayYmd
            }
            DateRangeYmd(start, todayYmd)
        }
        ClosingHistoryPreset.CUSTOM -> {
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

fun paginateClosingReports(
    reports: List<ShiftClosingReport>,
    requestedPage: Int,
    pageSize: Int,
): PaginatedClosingReportsPage {
    val safeSize = pageSize.coerceAtLeast(1)
    val totalPages = ((reports.size + safeSize - 1) / safeSize).coerceAtLeast(1)
    val safePage = requestedPage.coerceIn(1, totalPages)
    val from = (safePage - 1) * safeSize
    val to = (from + safeSize).coerceAtMost(reports.size)
    val slice = if (from in 0..to && from < reports.size) reports.subList(from, to) else emptyList()
    return PaginatedClosingReportsPage(
        items = slice,
        currentPage = safePage,
        totalPages = totalPages,
        pageSize = safeSize,
        totalItems = reports.size,
    )
}

fun formatClosingDifferenceBadge(diff: Long): String {
    if (diff == 0L) return "Pas"
    val absDiff = if (diff < 0L) -diff else diff
    val compact = if (absDiff >= 1_000L && absDiff % 1_000L == 0L) {
        "${absDiff / 1_000L}rb"
    } else {
        formatRupiah(absDiff)
    }
    return if (diff < 0L) "Kurang $compact" else "Lebih $compact"
}

fun formatVoidTimeWib(createdAt: String, cancelledAt: String?): String =
    formatIsoToWibTime(cancelledAt ?: createdAt)

fun resolveEffectiveBookkeepingDirection(
    uiDirection: BookkeepingDirection,
    category: String,
    staffRole: String,
): BookkeepingDirection {
    if (
        uiDirection == BookkeepingDirection.INCOME &&
        category.equals("Setoran Modal Pemilik", ignoreCase = true) &&
        staffRole.equals("owner", ignoreCase = true)
    ) {
        return BookkeepingDirection.CAPITAL
    }
    return uiDirection
}
