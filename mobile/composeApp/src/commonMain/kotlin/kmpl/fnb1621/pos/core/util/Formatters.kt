package kmpl.fnb1621.pos.core.util

import kotlinx.datetime.Clock
import kotlinx.datetime.Instant
import kotlinx.datetime.TimeZone
import kotlinx.datetime.toLocalDateTime
import kotlin.math.abs

/**
 * Format bilangan bulat Rupiah konsisten dengan konvensi web f&b1621 (`Rp 25.000`).
 */
fun formatRupiah(amount: Long, showPlusForPositive: Boolean = false): String {
    val prefix = when {
        amount < 0L -> "-Rp "
        showPlusForPositive && amount > 0L -> "+Rp "
        else -> "Rp "
    }
    return prefix + formatThousands(abs(amount))
}

fun formatThousands(value: Long): String {
    val digits = abs(value).toString()
    val sb = StringBuilder(digits.length + digits.length / 3)
    var count = 0
    for (i in digits.length - 1 downTo 0) {
        sb.append(digits[i])
        count++
        if (count == 3 && i != 0) {
            sb.append('.')
            count = 0
        }
    }
    return sb.reverse().toString()
}

private val WIB_ZONE = TimeZone.of("Asia/Jakarta")

private val SHORT_MONTHS_ID = listOf(
    "Jan", "Feb", "Mar", "Apr", "Mei", "Jun",
    "Jul", "Agu", "Sep", "Okt", "Nov", "Des"
)

fun todayWibYmd(now: Instant = Clock.System.now()): String {
    val local = now.toLocalDateTime(WIB_ZONE)
    val y = local.year.toString().padStart(4, '0')
    val m = local.monthNumber.toString().padStart(2, '0')
    val d = local.dayOfMonth.toString().padStart(2, '0')
    return "$y-$m-$d"
}

fun formatYmdToDisplayId(ymd: String): String {
    val parts = ymd.split("-")
    if (parts.size != 3) return ymd
    val y = parts[0]
    val m = parts[1].toIntOrNull() ?: return ymd
    val d = parts[2].toIntOrNull() ?: return ymd
    val monthLabel = SHORT_MONTHS_ID.getOrNull(m - 1) ?: parts[1]
    return "${d.toString().padStart(2, '0')} $monthLabel $y"
}

fun formatIsoToWibDateTime(iso: String?): String {
    if (iso.isNullOrBlank()) return "-"
    return try {
        val instant = Instant.parse(iso)
        val local = instant.toLocalDateTime(WIB_ZONE)
        val day = local.dayOfMonth.toString().padStart(2, '0')
        val month = SHORT_MONTHS_ID.getOrNull(local.monthNumber - 1) ?: local.monthNumber.toString()
        val year = local.year
        val hour = local.hour.toString().padStart(2, '0')
        val minute = local.minute.toString().padStart(2, '0')
        "$day $month $year, $hour:$minute WIB"
    } catch (_: Throwable) {
        iso
    }
}

fun formatIsoToWibTime(iso: String?): String {
    if (iso.isNullOrBlank()) return "-"
    return try {
        val instant = Instant.parse(iso)
        val local = instant.toLocalDateTime(WIB_ZONE)
        val hour = local.hour.toString().padStart(2, '0')
        val minute = local.minute.toString().padStart(2, '0')
        "$hour:$minute WIB"
    } catch (_: Throwable) {
        iso
    }
}
