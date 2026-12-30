package kmpl.fnb1621.pos.core.location

data class LocationResult(
    val latitude: Double,
    val longitude: Double,
    val accuracy: Float = 0f,
    val altitude: Double = 0.0,
    val provider: String = "",
    val isMock: Boolean = false,
    val isFromMockProvider: Boolean = false,
    val gpsNetworkDriftMeters: Double? = null,
)

expect class LocationService {
    fun hasLocationPermission(): Boolean
    fun isLocationEnabled(): Boolean
    suspend fun getCurrentLocation(): LocationResult?
}
