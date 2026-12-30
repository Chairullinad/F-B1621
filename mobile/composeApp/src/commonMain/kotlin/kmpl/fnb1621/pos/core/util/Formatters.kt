package kmpl.fnb1621.pos.core.util

import kotlinx.datetime.Clock
import kotlinx.datetime.DayOfWeek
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

/**
 * Sanitasi input angka bulat (misal nominal Rupiah / diskon):
 * hanya menyimpan digit dan otomatis menghapus angka 0 di depan saat angka lain diketik
 * (contoh: "0100000" -> "100000", "00" -> "0", "" -> "").
 */
fun sanitizeIntegerInput(raw: String): String {
    val digits = raw.filter { it.isDigit() }
    if (digits.isEmpty()) return ""
    return digits.trimStart('0').ifEmpty { "0" }
}

/**
 * Sanitasi input angka desimal (misal qty opname / waste):
 * mendukung koma atau titik, menghapus nol berlebih di depan bagian bulat
 * (contoh: "05" -> "5", "00.5" -> "0.5", "0.5" -> "0.5").
 */
fun sanitizeDecimalInput(raw: String): String {
    val normalized = raw.replace(',', '.')
    val sb = StringBuilder()
    var hasDot = false
    for (ch in normalized) {
        if (ch.isDigit()) {
            sb.append(ch)
        } else if (ch == '.' && !hasDot) {
            if (sb.isEmpty()) sb.append('0')
            sb.append('.')
            hasDot = true
        }
    }
    val cleaned = sb.toString()
    if (cleaned.isEmpty()) return ""
    val dotIndex = cleaned.indexOf('.')
    if (dotIndex < 0) {
        return cleaned.trimStart('0').ifEmpty { "0" }
    }
    val intPart = cleaned.substring(0, dotIndex).trimStart('0').ifEmpty { "0" }
    val fracPart = cleaned.substring(dotIndex + 1)
    return "$intPart.$fracPart"
}

private val WIB_ZONE = TimeZone.of("Asia/Jakarta")

private val SHORT_MONTHS_ID = listOf(
    "Jan", "Feb", "Mar", "Apr", "Mei", "Jun",
    "Jul", "Agu", "Sep", "Okt", "Nov", "Des"
)

private val FULL_MONTHS_ID = listOf(
    "Januari", "Februari", "Maret", "April", "Mei", "Juni",
    "Juli", "Agustus", "September", "Oktober", "November", "Desember"
)

private fun dayOfWeekToIndo(dayOfWeek: DayOfWeek): String = when (dayOfWeek) {
    DayOfWeek.MONDAY -> "Senin"
    DayOfWeek.TUESDAY -> "Selasa"
    DayOfWeek.WEDNESDAY -> "Rabu"
    DayOfWeek.THURSDAY -> "Kamis"
    DayOfWeek.FRIDAY -> "Jumat"
    DayOfWeek.SATURDAY -> "Sabtu"
    DayOfWeek.SUNDAY -> "Minggu"
}

/**
 * Format tanggal lengkap bahasa Indonesia dalam WIB, misalnya: "Senin, 28 Desember 2026".
 */
fun formatWibFullIndoDate(now: Instant = Clock.System.now()): String {
    val local = now.toLocalDateTime(WIB_ZONE)
    val dayName = dayOfWeekToIndo(local.dayOfWeek)
    val monthName = FULL_MONTHS_ID.getOrElse(local.monthNumber - 1) { local.monthNumber.toString() }
    return "$dayName, ${local.dayOfMonth} $monthName ${local.year}"
}

/**
 * Mengubah nama cabang berhuruf kapital penuh (mis. "LATTE SPACE") menjadi Title Case rapi ("Latte Space").
 */
fun formatOutletDisplayName(raw: String): String {
    val clean = raw.trim()
    if (clean.isEmpty()) return "1621 Group"
    if (clean.none { it.isLowerCase() }) {
        return clean.split(Regex("\\s+")).joinToString(" ") { word ->
            word.lowercase().replaceFirstChar { ch -> ch.uppercase() }
        }
    }
    return clean
}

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
