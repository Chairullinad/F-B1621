package kmpl.fnb1621.pos.data.remote.dto

import kotlinx.serialization.Serializable

@Serializable
data class AttendanceCurrentUserDto(
    val userId: String = "",
    val fullName: String = "",
    val role: String = "",
    val activeOutletId: String? = null,
)

@Serializable
data class AttendanceLocationDto(
    val id: String,
    val outletId: String? = null,
    val outletName: String? = null,
    val code: String = "",
    val name: String = "",
    val address: String? = null,
    val latitude: Double = 0.0,
    val longitude: Double = 0.0,
    val radiusMeters: Int = 100,
    val isActive: Boolean = true,
    val createdAt: String = "",
)

@Serializable
data class AttendanceRecordDto(
    val id: String,
    val outletId: String? = null,
    val outletName: String? = null,
    val userId: String = "",
    val employeeName: String = "",
    val employeeRole: String = "",
    val attendanceDate: String = "",
    val clockInAt: String = "",
    val clockInLocationName: String = "",
    val clockInLat: Double = 0.0,
    val clockInLng: Double = 0.0,
    val clockInDistanceMeters: Int = 0,
    val clockInAccuracyMeters: Double? = null,
    val clockInProvider: String? = null,
    val clockInNotes: String? = null,
    val clockOutAt: String? = null,
    val clockOutLocationName: String? = null,
    val clockOutLat: Double? = null,
    val clockOutLng: Double? = null,
    val clockOutDistanceMeters: Int? = null,
    val clockOutAccuracyMeters: Double? = null,
    val clockOutProvider: String? = null,
    val clockOutNotes: String? = null,
    val sourceChannel: String = "mobile",
    val durationLabel: String = "-",
)

@Serializable
data class FakeGpsSecurityLogDto(
    val id: Long = 0L,
    val createdAt: String = "",
    val userId: String? = null,
    val role: String = "",
    val device: String = "",
    val ip: String = "",
    val reason: String = "",
    val employeeName: String? = null,
    val latitude: Double? = null,
    val longitude: Double? = null,
    val driftMeters: Double? = null,
    val accuracyMeters: Double? = null,
    val provider: String? = null,
)

@Serializable
data class AttendanceWorkspaceResponseDto(
    val ok: Boolean = false,
    val schemaMissing: Boolean = false,
    val schemaMessage: String? = null,
    val todayWibDate: String = "",
    val currentUser: AttendanceCurrentUserDto = AttendanceCurrentUserDto(),
    val canClockAttendance: Boolean = false,
    val canManageLocations: Boolean = false,
    val outlets: List<OutletOptionDto> = emptyList(),
    val activeLocations: List<AttendanceLocationDto> = emptyList(),
    val allLocations: List<AttendanceLocationDto> = emptyList(),
    val activeOpenSession: AttendanceRecordDto? = null,
    val todayCompletedSession: AttendanceRecordDto? = null,
    val myRecords: List<AttendanceRecordDto> = emptyList(),
    val teamRecords: List<AttendanceRecordDto> = emptyList(),
    val securityLogs: List<FakeGpsSecurityLogDto> = emptyList(),
    val startDateYmd: String = "",
    val endDateYmd: String = "",
)

@Serializable
data class AttendanceClockRequestDto(
    val latitude: Double,
    val longitude: Double,
    val isMockLocation: Boolean = false,
    val locationAccuracy: Double? = null,
    val locationProvider: String? = null,
    val gpsNetworkDriftMeters: Double? = null,
    val altitudeMeters: Double? = null,
    val notes: String? = null,
    val sourceChannel: String = "mobile",
)

@Serializable
data class AttendanceClockResponseDto(
    val ok: Boolean = false,
    val message: String = "",
    val isSecurityBlocked: Boolean = false,
    val record: AttendanceRecordDto? = null,
)

@Serializable
data class SaveAttendanceLocationRequestDto(
    val id: String? = null,
    val outletId: String? = null,
    val code: String? = null,
    val name: String,
    val address: String? = null,
    val latitude: Double,
    val longitude: Double,
    val radiusMeters: Int,
    val isActive: Boolean = true,
)

@Serializable
data class ToggleAttendanceLocationRequestDto(
    val id: String,
    val isActive: Boolean,
)

@Serializable
data class AttendanceLocationMutationResponseDto(
    val ok: Boolean = false,
    val message: String = "",
    val location: AttendanceLocationDto? = null,
)
