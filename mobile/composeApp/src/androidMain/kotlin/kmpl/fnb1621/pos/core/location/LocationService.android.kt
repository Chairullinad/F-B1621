package kmpl.fnb1621.pos.core.location

import android.Manifest
import android.annotation.SuppressLint
import android.content.Context
import android.content.pm.PackageManager
import android.location.Location
import android.location.LocationListener
import android.location.LocationManager
import android.os.Build
import android.os.Bundle
import android.os.Looper
import android.os.SystemClock
import androidx.core.content.ContextCompat
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.async
import kotlinx.coroutines.coroutineScope
import kotlinx.coroutines.suspendCancellableCoroutine
import kotlinx.coroutines.withContext
import kotlinx.coroutines.withTimeoutOrNull
import kotlin.coroutines.resume

actual class LocationService(private val context: Context) {
    private val appContext = context.applicationContext

    actual fun hasLocationPermission(): Boolean {
        val fine = ContextCompat.checkSelfPermission(
            appContext,
            Manifest.permission.ACCESS_FINE_LOCATION,
        ) == PackageManager.PERMISSION_GRANTED
        val coarse = ContextCompat.checkSelfPermission(
            appContext,
            Manifest.permission.ACCESS_COARSE_LOCATION,
        ) == PackageManager.PERMISSION_GRANTED
        return fine || coarse
    }

    actual fun isLocationEnabled(): Boolean {
        val lm = appContext.getSystemService(Context.LOCATION_SERVICE) as? LocationManager
            ?: return false
        return if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {
            lm.isLocationEnabled
        } else {
            runCatching {
                lm.isProviderEnabled(LocationManager.GPS_PROVIDER) ||
                    lm.isProviderEnabled(LocationManager.NETWORK_PROVIDER)
            }.getOrDefault(false)
        }
    }

    @SuppressLint("MissingPermission")
    actual suspend fun getCurrentLocation(): LocationResult? {
        if (!hasLocationPermission()) return null
        val lm = appContext.getSystemService(Context.LOCATION_SERVICE) as? LocationManager
            ?: return null

        val cachedMockDetected = hasRecentMockInLastKnownProviders(lm)

        val sampledFixes = withContext(Dispatchers.Main) {
            coroutineScope {
                val gpsDeferred = async {
                    if (isProviderEnabledSafe(lm, LocationManager.GPS_PROVIDER)) {
                        requestFreshLocationFromProvider(lm, LocationManager.GPS_PROVIDER, 7_500L)
                    } else {
                        null
                    }
                }
                val networkDeferred = async {
                    if (isProviderEnabledSafe(lm, LocationManager.NETWORK_PROVIDER)) {
                        requestFreshLocationFromProvider(lm, LocationManager.NETWORK_PROVIDER, 5_000L)
                    } else {
                        null
                    }
                }
                val fusedDeferred = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S &&
                    isProviderEnabledSafe(lm, LocationManager.FUSED_PROVIDER)
                ) {
                    async {
                        requestFreshLocationFromProvider(lm, LocationManager.FUSED_PROVIDER, 6_000L)
                    }
                } else {
                    null
                }

                Triple(gpsDeferred.await(), networkDeferred.await(), fusedDeferred?.await())
            }
        }

        val liveGpsFix = sampledFixes.first
        val liveNetworkFix = sampledFixes.second ?: getRecentLastKnown(lm, LocationManager.NETWORK_PROVIDER, 120_000L)
        val liveFusedFix = sampledFixes.third

        val primaryFix = liveGpsFix
            ?: liveFusedFix
            ?: liveNetworkFix
            ?: findNewestRecentLastKnown(lm, 90_000L)
            ?: return null

        val driftMeters = computeGpsNetworkDriftMeters(
            gpsFix = liveGpsFix,
            networkFix = liveNetworkFix,
        )

        val isPrimaryMock = isLocationMocked(primaryFix) ||
            isLocationMocked(liveGpsFix) ||
            isLocationMocked(liveNetworkFix) ||
            isLocationMocked(liveFusedFix) ||
            cachedMockDetected

        return LocationResult(
            latitude = primaryFix.latitude,
            longitude = primaryFix.longitude,
            accuracy = if (primaryFix.hasAccuracy()) primaryFix.accuracy else 0f,
            altitude = if (primaryFix.hasAltitude()) primaryFix.altitude else 0.0,
            provider = primaryFix.provider ?: "unknown",
            isMock = isPrimaryMock,
            isFromMockProvider = isPrimaryMock,
            gpsNetworkDriftMeters = driftMeters,
        )
    }

    private fun computeGpsNetworkDriftMeters(
        gpsFix: Location?,
        networkFix: Location?,
    ): Double? {
        if (gpsFix == null || networkFix == null) return null
        if (gpsFix.latitude == 0.0 && gpsFix.longitude == 0.0) return null
        if (networkFix.latitude == 0.0 && networkFix.longitude == 0.0) return null
        if (networkFix.hasAccuracy() && networkFix.accuracy > 1500f) return null
        return LocationIntegrityEvaluator.haversineDistanceMeters(
            gpsFix.latitude,
            gpsFix.longitude,
            networkFix.latitude,
            networkFix.longitude,
        )
    }

    @SuppressLint("MissingPermission")
    private fun hasRecentMockInLastKnownProviders(lm: LocationManager): Boolean {
        val providers = buildList {
            add(LocationManager.GPS_PROVIDER)
            add(LocationManager.NETWORK_PROVIDER)
            add(LocationManager.PASSIVE_PROVIDER)
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
                add(LocationManager.FUSED_PROVIDER)
            }
        }
        return providers.any { provider ->
            val loc = getRecentLastKnown(lm, provider, 300_000L)
            isLocationMocked(loc)
        }
    }

    @SuppressLint("MissingPermission")
    private fun findNewestRecentLastKnown(lm: LocationManager, maxAgeMs: Long): Location? {
        val providers = buildList {
            add(LocationManager.GPS_PROVIDER)
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
                add(LocationManager.FUSED_PROVIDER)
            }
            add(LocationManager.NETWORK_PROVIDER)
        }
        return providers
            .mapNotNull { getRecentLastKnown(lm, it, maxAgeMs) }
            .maxByOrNull { it.time }
    }

    @SuppressLint("MissingPermission")
    private fun getRecentLastKnown(
        lm: LocationManager,
        provider: String,
        maxAgeMs: Long,
    ): Location? {
        val loc = runCatching { lm.getLastKnownLocation(provider) }.getOrNull() ?: return null
        val ageMs = if (loc.elapsedRealtimeNanos > 0L) {
            (SystemClock.elapsedRealtimeNanos() - loc.elapsedRealtimeNanos) / 1_000_000L
        } else {
            System.currentTimeMillis() - loc.time
        }
        return if (ageMs in -5_000L..maxAgeMs) loc else null
    }

    private fun isProviderEnabledSafe(lm: LocationManager, provider: String): Boolean {
        return runCatching { lm.isProviderEnabled(provider) }.getOrDefault(false)
    }

    @Suppress("DEPRECATION")
    private fun isLocationMocked(location: Location?): Boolean {
        if (location == null) return false
        val mockApi31 = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
            location.isMock
        } else {
            false
        }
        val legacyMock = runCatching { location.isFromMockProvider }.getOrDefault(false)
        return mockApi31 || legacyMock
    }

    @SuppressLint("MissingPermission")
    private suspend fun requestFreshLocationFromProvider(
        lm: LocationManager,
        provider: String,
        timeoutMs: Long,
    ): Location? {
        return withTimeoutOrNull(timeoutMs) {
            suspendCancellableCoroutine { cont ->
                val listener = object : LocationListener {
                    override fun onLocationChanged(location: Location) {
                        runCatching { lm.removeUpdates(this) }
                        if (cont.isActive) {
                            cont.resume(location)
                        }
                    }

                    @Deprecated("Deprecated in Android API")
                    override fun onStatusChanged(provider: String?, status: Int, extras: Bundle?) {
                    }

                    override fun onProviderEnabled(provider: String) {}
                    override fun onProviderDisabled(provider: String) {}
                }

                runCatching {
                    lm.requestLocationUpdates(
                        provider,
                        0L,
                        0f,
                        listener,
                        Looper.getMainLooper(),
                    )
                }.onFailure {
                    if (cont.isActive) cont.resume(null)
                }

                cont.invokeOnCancellation {
                    runCatching { lm.removeUpdates(listener) }
                }
            }
        }
    }
}
