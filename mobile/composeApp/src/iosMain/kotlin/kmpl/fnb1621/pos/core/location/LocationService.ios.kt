package kmpl.fnb1621.pos.core.location

import kotlinx.cinterop.ExperimentalForeignApi
import kotlinx.cinterop.useContents
import kotlinx.coroutines.suspendCancellableCoroutine
import kotlinx.coroutines.withTimeoutOrNull
import platform.CoreLocation.CLAuthorizationStatus
import platform.CoreLocation.CLLocation
import platform.CoreLocation.CLLocationManager
import platform.CoreLocation.CLLocationManagerDelegateProtocol
import platform.CoreLocation.kCLAuthorizationStatusAuthorizedAlways
import platform.CoreLocation.kCLAuthorizationStatusAuthorizedWhenInUse
import platform.CoreLocation.kCLLocationAccuracyBest
import platform.Foundation.NSError
import platform.darwin.NSObject
import kotlin.coroutines.resume

actual class LocationService {
    private val locationManager = CLLocationManager()

    actual fun hasLocationPermission(): Boolean {
        val status: CLAuthorizationStatus = CLLocationManager.authorizationStatus()
        return status == kCLAuthorizationStatusAuthorizedWhenInUse ||
            status == kCLAuthorizationStatusAuthorizedAlways
    }

    actual fun isLocationEnabled(): Boolean = CLLocationManager.locationServicesEnabled()

    @OptIn(ExperimentalForeignApi::class)
    actual suspend fun getCurrentLocation(): LocationResult? {
        return withTimeoutOrNull(12_000L) {
            suspendCancellableCoroutine { cont ->
                val delegate = object : NSObject(), CLLocationManagerDelegateProtocol {
                    override fun locationManager(
                        manager: CLLocationManager,
                        didUpdateLocations: List<*>,
                    ) {
                        val loc = didUpdateLocations.lastOrNull() as? CLLocation
                        manager.stopUpdatingLocation()
                        manager.delegate = null
                        if (cont.isActive) {
                            if (loc == null) {
                                cont.resume(null)
                            } else {
                                val (lat, lng) = loc.coordinate.useContents { latitude to longitude }
                                val isSimulated = loc.sourceInformation?.let { info ->
                                    info.isSimulatedBySoftware() || info.isProducedByAccessory()
                                } ?: false
                                cont.resume(
                                    LocationResult(
                                        latitude = lat,
                                        longitude = lng,
                                        accuracy = loc.horizontalAccuracy.toFloat(),
                                        altitude = loc.altitude,
                                        provider = "corelocation",
                                        isMock = isSimulated,
                                        isFromMockProvider = isSimulated,
                                    ),
                                )
                            }
                        }
                    }

                    override fun locationManager(
                        manager: CLLocationManager,
                        didFailWithError: NSError,
                    ) {
                        manager.stopUpdatingLocation()
                        manager.delegate = null
                        if (cont.isActive) cont.resume(null)
                    }
                }

                locationManager.delegate = delegate
                locationManager.desiredAccuracy = kCLLocationAccuracyBest
                locationManager.requestWhenInUseAuthorization()
                locationManager.startUpdatingLocation()

                cont.invokeOnCancellation {
                    locationManager.stopUpdatingLocation()
                    locationManager.delegate = null
                }
            }
        }
    }
}
