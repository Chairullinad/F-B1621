package kmpl.fnb1621.pos.presentation.attendance

import kmpl.fnb1621.pos.core.location.LocationIntegrityEvaluator
import kmpl.fnb1621.pos.domain.model.AttendanceLocation
import kotlin.math.abs
import kotlin.math.roundToInt
import kotlin.math.roundToLong

data class NearestLocationMatch(
    val location: AttendanceLocation,
    val distanceMeters: Int,
    val isWithinRadius: Boolean,
)

val ATTENDANCE_RADIUS_PRESETS = listOf(25, 50, 100, 200, 500)

fun evaluateNearestAttendanceLocations(
    latitude: Double,
    longitude: Double,
    activeLocations: List<AttendanceLocation>,
): List<NearestLocationMatch> {
    if (!latitude.isFinite() || !longitude.isFinite()) return emptyList()
    return activeLocations
        .filter { it.isActive }
        .map { loc ->
            val distance = LocationIntegrityEvaluator.haversineDistanceMeters(
                latitude,
                longitude,
                loc.latitude,
                loc.longitude,
            ).roundToInt()
            NearestLocationMatch(
                location = loc,
                distanceMeters = distance,
                isWithinRadius = distance <= loc.radiusMeters,
            )
        }
        .sortedBy { it.distanceMeters }
}

fun formatCoordinateSixDecimals(value: Double): String {
    if (!value.isFinite()) return "-"
    val scaled = (value * 1_000_000.0).roundToLong()
    val sign = if (scaled < 0L) "-" else ""
    val absVal = abs(scaled)
    val intPart = absVal / 1_000_000L
    val fracPart = (absVal % 1_000_000L).toString().padStart(6, '0')
    return "$sign$intPart.$fracPart"
}

fun formatDistanceLabelMeters(meters: Int): String =
    if (meters >= 1000) {
        val tenths = (meters / 100.0).roundToLong()
        "${tenths / 10}.${tenths % 10} km"
    } else {
        "$meters m"
    }

private val MAPS_AT_REGEX = Regex("""@(-?\d{1,2}\.\d+),(-?\d{1,3}\.\d+)""")
private val MAPS_QUERY_REGEX = Regex("""[?&](?:q|ll|destination)=(-?\d{1,2}\.\d+),(-?\d{1,3}\.\d+)""")
private val PLAIN_COORDS_REGEX = Regex("""(-?\d{1,2}\.\d+)\s*,\s*(-?\d{1,3}\.\d+)""")

fun parseGoogleMapsCoordinatesKmp(rawInput: String): Pair<Double, Double>? {
    val trimmed = rawInput.trim()
    if (trimmed.isEmpty()) return null

    val matched = MAPS_AT_REGEX.find(trimmed)
        ?: MAPS_QUERY_REGEX.find(trimmed)
        ?: PLAIN_COORDS_REGEX.find(trimmed)
        ?: return null

    val lat = matched.groupValues.getOrNull(1)?.toDoubleOrNull() ?: return null
    val lng = matched.groupValues.getOrNull(2)?.toDoubleOrNull() ?: return null
    if (lat !in -90.0..90.0 || lng !in -180.0..180.0) return null
    if (lat == 0.0 && lng == 0.0) return null
    return lat to lng
}
