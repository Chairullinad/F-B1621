package kmpl.fnb1621.pos

import kmpl.fnb1621.pos.core.location.LocationIntegrityEvaluator
import kmpl.fnb1621.pos.core.location.LocationResult
import kmpl.fnb1621.pos.domain.model.AttendanceLocation
import kmpl.fnb1621.pos.presentation.attendance.evaluateNearestAttendanceLocations
import kmpl.fnb1621.pos.presentation.attendance.formatCoordinateSixDecimals
import kmpl.fnb1621.pos.presentation.attendance.parseGoogleMapsCoordinatesKmp
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertFalse
import kotlin.test.assertNotNull
import kotlin.test.assertNull
import kotlin.test.assertTrue

class LocationIntegrityEvaluatorTest {

    @Test
    fun evaluate_rejects_null_and_mock_location_flags() {
        val nullReport = LocationIntegrityEvaluator.evaluate(null)
        assertFalse(nullReport.isTrusted)
        assertNotNull(nullReport.blockingReason)

        val mockReport = LocationIntegrityEvaluator.evaluate(
            LocationResult(
                latitude = -6.2088,
                longitude = 106.8456,
                accuracy = 12f,
                provider = "gps",
                isMock = true,
            ),
        )
        assertFalse(mockReport.isTrusted)
        assertTrue(mockReport.isMockDetected)

        val legacyMockReport = LocationIntegrityEvaluator.evaluate(
            LocationResult(
                latitude = -6.2088,
                longitude = 106.8456,
                accuracy = 15f,
                provider = "gps",
                isFromMockProvider = true,
            ),
        )
        assertFalse(legacyMockReport.isTrusted)
        assertTrue(legacyMockReport.isMockDetected)
    }

    @Test
    fun evaluate_rejects_zero_coordinates_abnormal_accuracy_and_network_drift() {
        val zeroReport = LocationIntegrityEvaluator.evaluate(
            LocationResult(latitude = 0.0, longitude = 0.0, accuracy = 10f),
        )
        assertFalse(zeroReport.isTrusted)

        val badAccuracyReport = LocationIntegrityEvaluator.evaluate(
            LocationResult(latitude = -6.2088, longitude = 106.8456, accuracy = 6200f),
        )
        assertFalse(badAccuracyReport.isTrusted)

        val driftReport = LocationIntegrityEvaluator.evaluate(
            LocationResult(
                latitude = -6.2088,
                longitude = 106.8456,
                accuracy = 15f,
                provider = "gps",
                gpsNetworkDriftMeters = 6400.0,
            ),
        )
        assertFalse(driftReport.isTrusted)
        assertTrue(driftReport.isMockDetected)
    }

    @Test
    fun evaluate_accepts_authentic_gps_and_computes_nearest_geofence() {
        val authentic = LocationResult(
            latitude = -6.2088,
            longitude = 106.8456,
            accuracy = 18f,
            provider = "gps",
            isMock = false,
            isFromMockProvider = false,
            gpsNetworkDriftMeters = 45.0,
        )
        val report = LocationIntegrityEvaluator.evaluate(authentic)
        assertTrue(report.isTrusted)
        assertFalse(report.isMockDetected)
        assertNull(report.blockingReason)

        val locations = listOf(
            AttendanceLocation(
                id = "loc-far",
                outletId = "out-1",
                outletName = "Seiko",
                code = "SEIKO",
                name = "Seiko",
                address = null,
                latitude = -6.2500,
                longitude = 106.8456,
                radiusMeters = 100,
                isActive = true,
                createdAt = "",
            ),
            AttendanceLocation(
                id = "loc-near",
                outletId = "out-2",
                outletName = "Latte Space",
                code = "LATTE",
                name = "Latte Space",
                address = null,
                latitude = -6.2089,
                longitude = 106.8456,
                radiusMeters = 50,
                isActive = true,
                createdAt = "",
            ),
        )

        val matches = evaluateNearestAttendanceLocations(-6.2088, 106.8456, locations)
        assertEquals(2, matches.size)
        assertEquals("loc-near", matches.first().location.id)
        assertTrue(matches.first().isWithinRadius)
        assertFalse(matches.last().isWithinRadius)
    }

    @Test
    fun helpers_extract_google_maps_coords_and_format_six_decimals() {
        val extracted = parseGoogleMapsCoordinatesKmp(
            "https://www.google.com/maps/place/Latte/@-6.214620,106.845130,17z",
        )
        assertNotNull(extracted)
        assertEquals("-6.214620", formatCoordinateSixDecimals(extracted.first))
        assertEquals("106.845130", formatCoordinateSixDecimals(extracted.second))

        val plain = parseGoogleMapsCoordinatesKmp("-6.917464, 107.619123")
        assertNotNull(plain)
        assertEquals("-6.917464", formatCoordinateSixDecimals(plain.first))
    }
}
