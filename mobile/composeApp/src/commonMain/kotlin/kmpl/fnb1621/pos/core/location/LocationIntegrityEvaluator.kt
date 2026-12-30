package kmpl.fnb1621.pos.core.location

import kotlin.math.PI
import kotlin.math.atan2
import kotlin.math.cos
import kotlin.math.roundToLong
import kotlin.math.sin
import kotlin.math.sqrt

data class LocationIntegrityReport(
    val isTrusted: Boolean,
    val blockingReason: String? = null,
    val isMockDetected: Boolean = false,
    val gpsNetworkDriftMeters: Double? = null,
)

object LocationIntegrityEvaluator {
    const val MAX_ALLOWED_GPS_NETWORK_DRIFT_METERS = 5000.0
    const val MAX_ALLOWED_ACCURACY_METERS = 5000f

    fun haversineDistanceMeters(
        lat1: Double,
        lon1: Double,
        lat2: Double,
        lon2: Double,
    ): Double {
        val earthRadiusMeters = 6_371_000.0
        val dLat = (lat2 - lat1) * PI / 180.0
        val dLon = (lon2 - lon1) * PI / 180.0
        val a =
            sin(dLat / 2) * sin(dLat / 2) +
                cos(lat1 * PI / 180.0) * cos(lat2 * PI / 180.0) *
                sin(dLon / 2) * sin(dLon / 2)
        val c = 2 * atan2(sqrt(a), sqrt(1 - a))
        return earthRadiusMeters * c
    }

    fun evaluate(location: LocationResult?): LocationIntegrityReport {
        if (location == null) {
            return LocationIntegrityReport(
                isTrusted = false,
                blockingReason = "Sinyal GPS tidak ditemukan. Pastikan izin lokasi presisi & GPS perangkat aktif.",
            )
        }

        if (location.isMock || location.isFromMockProvider) {
            return LocationIntegrityReport(
                isTrusted = false,
                blockingReason = "Fake GPS / Mock Location terdeteksi di perangkat Anda. Matikan aplikasi pemalsu lokasi terlebih dahulu.",
                isMockDetected = true,
                gpsNetworkDriftMeters = location.gpsNetworkDriftMeters,
            )
        }

        val coordsInvalid =
            !location.latitude.isFinite() ||
                !location.longitude.isFinite() ||
                (location.latitude == 0.0 && location.longitude == 0.0) ||
                location.latitude < -90.0 ||
                location.latitude > 90.0 ||
                location.longitude < -180.0 ||
                location.longitude > 180.0

        if (coordsInvalid) {
            return LocationIntegrityReport(
                isTrusted = false,
                blockingReason = "Koordinat GPS tidak valid. Silakan segarkan lokasi Anda.",
            )
        }

        if (!location.accuracy.isFinite() ||
            location.accuracy <= 0f ||
            location.accuracy > MAX_ALLOWED_ACCURACY_METERS
        ) {
            return LocationIntegrityReport(
                isTrusted = false,
                blockingReason = "Akurasi GPS tidak wajar (${location.accuracy.roundToLong()} m). Coba pindah ke area dengan sinyal GPS lebih stabil.",
            )
        }

        val drift = location.gpsNetworkDriftMeters
        if (drift != null && drift.isFinite() && drift > MAX_ALLOWED_GPS_NETWORK_DRIFT_METERS) {
            return LocationIntegrityReport(
                isTrusted = false,
                blockingReason = "Anomali GPS terdeteksi (selisih GPS vs jaringan ${drift.roundToLong()} m). Fake GPS / Location Spoofing ditolak.",
                isMockDetected = true,
                gpsNetworkDriftMeters = drift,
            )
        }

        return LocationIntegrityReport(
            isTrusted = true,
            blockingReason = null,
            isMockDetected = false,
            gpsNetworkDriftMeters = drift,
        )
    }
}
