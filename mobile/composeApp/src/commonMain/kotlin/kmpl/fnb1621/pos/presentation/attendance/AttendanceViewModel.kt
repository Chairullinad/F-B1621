package kmpl.fnb1621.pos.presentation.attendance

import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import kmpl.fnb1621.pos.core.location.LocationIntegrityEvaluator
import kmpl.fnb1621.pos.core.location.LocationIntegrityReport
import kmpl.fnb1621.pos.core.location.LocationResult
import kmpl.fnb1621.pos.core.location.LocationService
import kmpl.fnb1621.pos.core.network.ApiResult
import kmpl.fnb1621.pos.domain.model.AttendanceLocation
import kmpl.fnb1621.pos.domain.model.AttendanceRecord
import kmpl.fnb1621.pos.domain.model.AttendanceWorkspaceData
import kmpl.fnb1621.pos.domain.model.SaveAttendanceLocationInput
import kmpl.fnb1621.pos.domain.usecase.ClockInAttendanceUseCase
import kmpl.fnb1621.pos.domain.usecase.ClockOutAttendanceUseCase
import kmpl.fnb1621.pos.domain.usecase.DeleteAttendanceLocationUseCase
import kmpl.fnb1621.pos.domain.usecase.GetAttendanceWorkspaceUseCase
import kmpl.fnb1621.pos.domain.usecase.SaveAttendanceLocationUseCase
import kmpl.fnb1621.pos.domain.usecase.ToggleAttendanceLocationUseCase
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch

enum class AttendanceSubTab(val label: String) {
    PRESENSI("Presensi GPS"),
    LOKASI("Lokasi & Radius"),
    REKAP("Rekap & Keamanan"),
}

data class AttendanceFeedbackPopup(
    val title: String,
    val message: String,
    val isSuccess: Boolean,
    val detailLines: List<String> = emptyList(),
)

data class AttendanceClockVerifyPrompt(
    val isClockOut: Boolean,
    val location: LocationResult?,
    val integrity: LocationIntegrityReport,
    val nearestMatch: NearestLocationMatch?,
    val openSessionLocationName: String? = null,
    val openSessionClockInAt: String? = null,
)

data class AttendanceUiState(
    val workspace: AttendanceWorkspaceData? = null,
    val activeTab: AttendanceSubTab = AttendanceSubTab.PRESENSI,
    val isLoading: Boolean = false,
    val isSamplingGps: Boolean = false,
    val isVerifyingPromptGps: Boolean = false,
    val isSubmittingClock: Boolean = false,
    val hasLocationPermission: Boolean = false,
    val isLocationServiceEnabled: Boolean = true,
    val currentLocation: LocationResult? = null,
    val integrityReport: LocationIntegrityReport? = null,
    val nearestMatches: List<NearestLocationMatch> = emptyList(),
    val clockNotes: String = "",
    val selectedRekapOutletId: String? = null,
    val bannerMessage: String? = null,
    val bannerIsError: Boolean = false,
    val clockVerifyPrompt: AttendanceClockVerifyPrompt? = null,
    val feedbackPopup: AttendanceFeedbackPopup? = null,
    // Modal editor lokasi absensi (Owner)
    val showLocationDialog: Boolean = false,
    val editingLocationId: String? = null,
    val locOutletId: String? = null,
    val locCode: String = "",
    val locName: String = "",
    val locAddress: String = "",
    val locMapsInput: String = "",
    val locLatInput: String = "",
    val locLngInput: String = "",
    val locRadiusInput: String = "100",
    val locIsActive: Boolean = true,
    val locFormError: String? = null,
    val isSavingLocation: Boolean = false,
    val togglingLocationId: String? = null,
    val deletingLocationId: String? = null,
    val pendingDeleteLocation: AttendanceLocation? = null,
)

class AttendanceViewModel(
    private val locationService: LocationService,
    private val getAttendanceWorkspaceUseCase: GetAttendanceWorkspaceUseCase,
    private val clockInAttendanceUseCase: ClockInAttendanceUseCase,
    private val clockOutAttendanceUseCase: ClockOutAttendanceUseCase,
    private val saveAttendanceLocationUseCase: SaveAttendanceLocationUseCase,
    private val toggleAttendanceLocationUseCase: ToggleAttendanceLocationUseCase,
    private val deleteAttendanceLocationUseCase: DeleteAttendanceLocationUseCase,
) : ViewModel() {

    private val _uiState = MutableStateFlow(AttendanceUiState())
    val uiState: StateFlow<AttendanceUiState> = _uiState.asStateFlow()

    init {
        syncPermissionState()
        loadWorkspace()
    }

    fun syncPermissionState() {
        _uiState.update {
            it.copy(
                hasLocationPermission = locationService.hasLocationPermission(),
                isLocationServiceEnabled = locationService.isLocationEnabled(),
            )
        }
    }

    fun onPermissionResult(granted: Boolean) {
        _uiState.update {
            it.copy(
                hasLocationPermission = granted || locationService.hasLocationPermission(),
                isLocationServiceEnabled = locationService.isLocationEnabled(),
                bannerMessage = if (!granted && !locationService.hasLocationPermission()) {
                    "Izin lokasi presisi diperlukan untuk melakukan absensi GPS."
                } else {
                    null
                },
                bannerIsError = !granted && !locationService.hasLocationPermission(),
            )
        }
        if (granted) {
            refreshGpsLocation()
        }
    }

    fun selectTab(tab: AttendanceSubTab) {
        _uiState.update { it.copy(activeTab = tab, bannerMessage = null) }
    }

    fun onClockNotesChanged(value: String) {
        _uiState.update { it.copy(clockNotes = value.take(240)) }
    }

    fun dismissBanner() {
        _uiState.update { it.copy(bannerMessage = null) }
    }

    fun dismissPopup() {
        _uiState.update { it.copy(feedbackPopup = null) }
    }

    fun selectRekapOutletFilter(outletId: String?) {
        _uiState.update { it.copy(selectedRekapOutletId = outletId) }
        loadWorkspace(outletFilterId = outletId)
    }

    fun loadWorkspace(outletFilterId: String? = _uiState.value.selectedRekapOutletId) {
        viewModelScope.launch {
            _uiState.update { it.copy(isLoading = true) }
            when (val res = getAttendanceWorkspaceUseCase(outletId = outletFilterId)) {
                is ApiResult.Success -> {
                    val data = res.data
                    _uiState.update { prev ->
                        val loc = prev.currentLocation
                        val matches = if (loc != null) {
                            evaluateNearestAttendanceLocations(
                                loc.latitude,
                                loc.longitude,
                                data.activeLocations,
                            )
                        } else {
                            emptyList()
                        }
                        val nextTab = if (!data.canManageLocations && prev.activeTab != AttendanceSubTab.PRESENSI) {
                            AttendanceSubTab.PRESENSI
                        } else {
                            prev.activeTab
                        }
                        prev.copy(
                            workspace = data,
                            activeTab = nextTab,
                            nearestMatches = matches,
                            isLoading = false,
                        )
                    }
                }
                is ApiResult.Error -> {
                    _uiState.update {
                        it.copy(
                            isLoading = false,
                            bannerMessage = res.message,
                            bannerIsError = true,
                        )
                    }
                }
            }
        }
    }

    fun refreshGpsLocation() {
        viewModelScope.launch {
            syncPermissionState()
            if (!locationService.hasLocationPermission()) {
                _uiState.update {
                    it.copy(
                        isSamplingGps = false,
                        bannerMessage = "Izin lokasi GPS belum diberikan.",
                        bannerIsError = true,
                    )
                }
                return@launch
            }
            if (!locationService.isLocationEnabled()) {
                _uiState.update {
                    it.copy(
                        isSamplingGps = false,
                        isLocationServiceEnabled = false,
                        bannerMessage = "Layanan GPS perangkat mati. Aktifkan GPS / Lokasi di pengaturan HP Anda.",
                        bannerIsError = true,
                    )
                }
                return@launch
            }

            _uiState.update { it.copy(isSamplingGps = true, bannerMessage = null) }
            val result = locationService.getCurrentLocation()
            val report = LocationIntegrityEvaluator.evaluate(result)
            val activeLocs = _uiState.value.workspace?.activeLocations.orEmpty()
            val matches = if (result != null && report.isTrusted) {
                evaluateNearestAttendanceLocations(result.latitude, result.longitude, activeLocs)
            } else {
                emptyList()
            }

            _uiState.update {
                it.copy(
                    isSamplingGps = false,
                    currentLocation = result,
                    integrityReport = report,
                    nearestMatches = matches,
                    bannerMessage = if (result == null) {
                        "Tidak bisa mengunci sinyal GPS saat ini. Pastikan GPS aktif dan coba di dekat area terbuka."
                    } else {
                        null
                    },
                    bannerIsError = result == null,
                )
            }
        }
    }

    fun submitClockIn() {
        openClockVerificationPrompt(isClockOut = false)
    }

    fun submitClockOut() {
        openClockVerificationPrompt(isClockOut = true)
    }

    fun dismissClockVerifyPrompt() {
        _uiState.update { it.copy(clockVerifyPrompt = null) }
    }

    fun recheckPromptLocation() {
        val currentPrompt = _uiState.value.clockVerifyPrompt ?: return
        openClockVerificationPrompt(isClockOut = currentPrompt.isClockOut)
    }

    fun confirmPendingClockSubmission() {
        val prompt = _uiState.value.clockVerifyPrompt ?: return
        if (_uiState.value.isSubmittingClock) return
        val freshLocation = prompt.location
        if (freshLocation == null || !prompt.integrity.isTrusted || prompt.nearestMatch?.isWithinRadius != true) {
            return
        }
        _uiState.update { it.copy(clockVerifyPrompt = null) }
        executeClockSubmission(
            isClockOut = prompt.isClockOut,
            freshLocation = freshLocation,
        )
    }

    private fun openClockVerificationPrompt(isClockOut: Boolean) {
        val current = _uiState.value
        if (current.isSubmittingClock || current.isVerifyingPromptGps) return

        viewModelScope.launch {
            syncPermissionState()
            if (!locationService.hasLocationPermission()) {
                _uiState.update {
                    it.copy(
                        bannerMessage = "Izinkan akses lokasi presisi (GPS) untuk melakukan absensi.",
                        bannerIsError = true,
                    )
                }
                return@launch
            }
            if (!locationService.isLocationEnabled()) {
                _uiState.update {
                    it.copy(
                        clockVerifyPrompt = AttendanceClockVerifyPrompt(
                            isClockOut = isClockOut,
                            location = null,
                            integrity = LocationIntegrityReport(
                                isTrusted = false,
                                blockingReason = "Layanan GPS perangkat mati. Aktifkan Lokasi/GPS di pengaturan perangkat lalu tekan Cek Ulang GPS.",
                            ),
                            nearestMatch = null,
                            openSessionLocationName = current.workspace?.activeOpenSession?.clockInLocationName,
                            openSessionClockInAt = current.workspace?.activeOpenSession?.clockInAt,
                        ),
                    )
                }
                return@launch
            }

            _uiState.update { it.copy(isVerifyingPromptGps = true, bannerMessage = null) }
            val freshLocation = locationService.getCurrentLocation()
            val report = LocationIntegrityEvaluator.evaluate(freshLocation)
            val activeLocs = _uiState.value.workspace?.activeLocations.orEmpty()
            val matches = if (freshLocation != null && report.isTrusted) {
                evaluateNearestAttendanceLocations(freshLocation.latitude, freshLocation.longitude, activeLocs)
            } else {
                emptyList()
            }

            _uiState.update {
                it.copy(
                    isVerifyingPromptGps = false,
                    currentLocation = freshLocation,
                    integrityReport = report,
                    nearestMatches = matches,
                )
            }

            // Jika Fake GPS / Spoofing terdeteksi pada sampel GPS, langsung kirim ke server untuk audit log & tampilkan blokir 403.
            if (freshLocation != null && !report.isTrusted && report.isMockDetected) {
                executeClockSubmission(
                    isClockOut = isClockOut,
                    freshLocation = freshLocation,
                )
                return@launch
            }

            val openSession = _uiState.value.workspace?.activeOpenSession
            _uiState.update {
                it.copy(
                    clockVerifyPrompt = AttendanceClockVerifyPrompt(
                        isClockOut = isClockOut,
                        location = freshLocation,
                        integrity = report,
                        nearestMatch = matches.firstOrNull(),
                        openSessionLocationName = openSession?.clockInLocationName,
                        openSessionClockInAt = openSession?.clockInAt,
                    ),
                )
            }
        }
    }

    private fun executeClockSubmission(
        isClockOut: Boolean,
        freshLocation: LocationResult?,
    ) {
        if (_uiState.value.isSubmittingClock) return

        viewModelScope.launch {
            _uiState.update { it.copy(isSubmittingClock = true, bannerMessage = null) }
            val notes = _uiState.value.clockNotes
            val outcome = if (isClockOut) {
                clockOutAttendanceUseCase(freshLocation, notes)
            } else {
                clockInAttendanceUseCase(freshLocation, notes)
            }

            when (outcome) {
                is ApiResult.Success -> {
                    val rec: AttendanceRecord? = outcome.data.record
                    val detailLines = buildList {
                        if (rec != null) {
                            add("Cabang / Titik: ${if (isClockOut) rec.clockOutLocationName ?: rec.clockInLocationName else rec.clockInLocationName}")
                            val dist = if (isClockOut) rec.clockOutDistanceMeters else rec.clockInDistanceMeters
                            if (dist != null) add("Jarak GPS dari pusat radius: $dist meter")
                            if (isClockOut) add("Durasi Kerja: ${rec.durationLabel}")
                        }
                    }
                    _uiState.update {
                        it.copy(
                            isSubmittingClock = false,
                            clockNotes = "",
                            feedbackPopup = AttendanceFeedbackPopup(
                                title = if (isClockOut) "Absen Pulang Berhasil" else "Absen Masuk Berhasil",
                                message = outcome.data.message.ifBlank {
                                    if (isClockOut) "Absen pulang GPS Anda telah tercatat." else "Absen masuk GPS Anda telah tercatat."
                                },
                                isSuccess = true,
                                detailLines = detailLines,
                            ),
                        )
                    }
                    loadWorkspace()
                }
                is ApiResult.Error -> {
                    val isBlocked = outcome.statusCode == 403
                    _uiState.update {
                        it.copy(
                            isSubmittingClock = false,
                            feedbackPopup = AttendanceFeedbackPopup(
                                title = if (isBlocked) {
                                    "Ditolak Sistem Anti-Fake GPS"
                                } else {
                                    if (isClockOut) "Absen Pulang Gagal" else "Absen Masuk Gagal"
                                },
                                message = outcome.message,
                                isSuccess = false,
                                detailLines = buildList {
                                    if (freshLocation != null) {
                                        add(
                                            "Koordinat terbaca: ${formatCoordinateSixDecimals(freshLocation.latitude)}, ${formatCoordinateSixDecimals(freshLocation.longitude)}",
                                        )
                                        if (freshLocation.accuracy > 0f) {
                                            add("Akurasi GPS: ±${freshLocation.accuracy.toInt()} meter")
                                        }
                                        freshLocation.gpsNetworkDriftMeters?.let { drift ->
                                            add("Selisih GPS vs Jaringan: ${drift.toInt()} meter")
                                        }
                                    }
                                    if (isBlocked) {
                                        add("Percobaan ini telah dicatat di Audit Keamanan GPS.")
                                    }
                                },
                            ),
                        )
                    }
                    loadWorkspace()
                }
            }
        }
    }

    // === Owner: Pengelolaan Lokasi & Radius ===

    fun openCreateLocationDialog() {
        val ws = _uiState.value.workspace
        _uiState.update {
            it.copy(
                showLocationDialog = true,
                editingLocationId = null,
                locOutletId = ws?.currentUser?.activeOutletId ?: ws?.outlets?.firstOrNull()?.id,
                locCode = "",
                locName = "",
                locAddress = "",
                locMapsInput = "",
                locLatInput = it.currentLocation?.let { loc -> formatCoordinateSixDecimals(loc.latitude) } ?: "",
                locLngInput = it.currentLocation?.let { loc -> formatCoordinateSixDecimals(loc.longitude) } ?: "",
                locRadiusInput = "100",
                locIsActive = true,
                locFormError = null,
            )
        }
    }

    fun openEditLocationDialog(location: AttendanceLocation) {
        _uiState.update {
            it.copy(
                showLocationDialog = true,
                editingLocationId = location.id,
                locOutletId = location.outletId,
                locCode = location.code,
                locName = location.name,
                locAddress = location.address.orEmpty(),
                locMapsInput = "",
                locLatInput = formatCoordinateSixDecimals(location.latitude),
                locLngInput = formatCoordinateSixDecimals(location.longitude),
                locRadiusInput = location.radiusMeters.toString(),
                locIsActive = location.isActive,
                locFormError = null,
            )
        }
    }

    fun dismissLocationDialog() {
        _uiState.update { it.copy(showLocationDialog = false, locFormError = null) }
    }

    fun onLocOutletChanged(outletId: String?) {
        _uiState.update { it.copy(locOutletId = outletId, locFormError = null) }
    }

    fun onLocCodeChanged(value: String) {
        _uiState.update { it.copy(locCode = value.take(32), locFormError = null) }
    }

    fun onLocNameChanged(value: String) {
        _uiState.update { it.copy(locName = value.take(120), locFormError = null) }
    }

    fun onLocAddressChanged(value: String) {
        _uiState.update { it.copy(locAddress = value.take(300)) }
    }

    fun onLocMapsInputChanged(value: String) {
        _uiState.update { it.copy(locMapsInput = value, locFormError = null) }
    }

    fun extractMapsCoordinates() {
        val raw = _uiState.value.locMapsInput
        val parsed = parseGoogleMapsCoordinatesKmp(raw)
        if (parsed == null) {
            _uiState.update {
                it.copy(locFormError = "Koordinat tidak ditemukan. Tempel link Google Maps lengkap atau format `-6.2088, 106.8456`.")
            }
            return
        }
        _uiState.update {
            it.copy(
                locLatInput = formatCoordinateSixDecimals(parsed.first),
                locLngInput = formatCoordinateSixDecimals(parsed.second),
                locFormError = null,
            )
        }
    }

    fun onLocLatChanged(value: String) {
        _uiState.update { it.copy(locLatInput = value.replace(',', '.'), locFormError = null) }
    }

    fun onLocLngChanged(value: String) {
        _uiState.update { it.copy(locLngInput = value.replace(',', '.'), locFormError = null) }
    }

    fun onLocRadiusChanged(value: String) {
        val digits = value.filter { it.isDigit() }.take(4)
        _uiState.update { it.copy(locRadiusInput = digits, locFormError = null) }
    }

    fun selectLocRadiusPreset(radiusMeters: Int) {
        _uiState.update { it.copy(locRadiusInput = radiusMeters.toString(), locFormError = null) }
    }

    fun onLocActiveChanged(isActive: Boolean) {
        _uiState.update { it.copy(locIsActive = isActive) }
    }

    fun fillDialogCoordsFromCurrentGps() {
        viewModelScope.launch {
            syncPermissionState()
            if (!locationService.hasLocationPermission()) {
                _uiState.update { it.copy(locFormError = "Izinkan GPS terlebih dahulu untuk mengambil koordinat perangkat.") }
                return@launch
            }
            _uiState.update { it.copy(isSamplingGps = true, locFormError = null) }
            val result = locationService.getCurrentLocation()
            val report = LocationIntegrityEvaluator.evaluate(result)
            _uiState.update { prev ->
                if (result == null) {
                    prev.copy(
                        isSamplingGps = false,
                        locFormError = "Gagal mengambil koordinat GPS. Pastikan GPS aktif.",
                    )
                } else if (!report.isTrusted) {
                    prev.copy(
                        isSamplingGps = false,
                        currentLocation = result,
                        integrityReport = report,
                        locFormError = report.blockingReason ?: "Fake GPS terdeteksi saat mengambil titik lokasi.",
                    )
                } else {
                    prev.copy(
                        isSamplingGps = false,
                        currentLocation = result,
                        integrityReport = report,
                        locLatInput = formatCoordinateSixDecimals(result.latitude),
                        locLngInput = formatCoordinateSixDecimals(result.longitude),
                        locFormError = null,
                    )
                }
            }
        }
    }

    fun saveLocation() {
        val s = _uiState.value
        if (s.isSavingLocation) return

        val lat = s.locLatInput.trim().toDoubleOrNull()
        val lng = s.locLngInput.trim().toDoubleOrNull()
        val radius = s.locRadiusInput.trim().toIntOrNull()

        if (lat == null || lng == null) {
            _uiState.update { it.copy(locFormError = "Latitude dan Longitude wajib berupa angka desimal valid.") }
            return
        }
        if (radius == null || radius !in 10..5000) {
            _uiState.update { it.copy(locFormError = "Radius absensi harus antara 10 sampai 5.000 meter.") }
            return
        }

        viewModelScope.launch {
            _uiState.update { it.copy(isSavingLocation = true, locFormError = null) }
            val res = saveAttendanceLocationUseCase(
                SaveAttendanceLocationInput(
                    id = s.editingLocationId,
                    outletId = s.locOutletId,
                    code = s.locCode,
                    name = s.locName,
                    address = s.locAddress,
                    latitude = lat,
                    longitude = lng,
                    radiusMeters = radius,
                    isActive = s.locIsActive,
                ),
            )
            when (res) {
                is ApiResult.Success -> {
                    _uiState.update {
                        it.copy(
                            isSavingLocation = false,
                            showLocationDialog = false,
                            bannerMessage = res.data.message.ifBlank { "Lokasi absensi berhasil disimpan." },
                            bannerIsError = false,
                        )
                    }
                    loadWorkspace()
                }
                is ApiResult.Error -> {
                    _uiState.update {
                        it.copy(
                            isSavingLocation = false,
                            locFormError = res.message,
                        )
                    }
                }
            }
        }
    }

    fun toggleLocationActive(location: AttendanceLocation) {
        if (_uiState.value.togglingLocationId != null) return
        viewModelScope.launch {
            _uiState.update { it.copy(togglingLocationId = location.id, bannerMessage = null) }
            when (val res = toggleAttendanceLocationUseCase(location.id, !location.isActive)) {
                is ApiResult.Success -> {
                    _uiState.update {
                        it.copy(
                            togglingLocationId = null,
                            bannerMessage = res.data.message.ifBlank { "Status lokasi diperbarui." },
                            bannerIsError = false,
                        )
                    }
                    loadWorkspace()
                }
                is ApiResult.Error -> {
                    _uiState.update {
                        it.copy(
                            togglingLocationId = null,
                            bannerMessage = res.message,
                            bannerIsError = true,
                        )
                    }
                }
            }
        }
    }

    fun requestDeleteLocation(location: AttendanceLocation) {
        _uiState.update { it.copy(pendingDeleteLocation = location) }
    }

    fun dismissDeleteLocationConfirm() {
        _uiState.update { it.copy(pendingDeleteLocation = null) }
    }

    fun confirmDeleteLocation() {
        val target = _uiState.value.pendingDeleteLocation ?: return
        viewModelScope.launch {
            _uiState.update {
                it.copy(
                    deletingLocationId = target.id,
                    pendingDeleteLocation = null,
                    bannerMessage = null,
                )
            }
            when (val res = deleteAttendanceLocationUseCase(target.id)) {
                is ApiResult.Success -> {
                    _uiState.update {
                        it.copy(
                            deletingLocationId = null,
                            bannerMessage = res.data.ifBlank { "Lokasi absensi dihapus." },
                            bannerIsError = false,
                        )
                    }
                    loadWorkspace()
                }
                is ApiResult.Error -> {
                    _uiState.update {
                        it.copy(
                            deletingLocationId = null,
                            bannerMessage = res.message,
                            bannerIsError = true,
                        )
                    }
                }
            }
        }
    }
}
