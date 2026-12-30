package kmpl.fnb1621.pos.domain.model

data class AttendanceCurrentUser(
    val userId: String,
    val fullName: String,
    val role: String,
    val activeOutletId: String?,
)

data class AttendanceLocation(
    val id: String,
    val outletId: String?,
    val outletName: String?,
    val code: String,
    val name: String,
    val address: String?,
    val latitude: Double,
    val longitude: Double,
    val radiusMeters: Int,
    val isActive: Boolean,
    val createdAt: String,
)

data class AttendanceRecord(
    val id: String,
    val outletId: String?,
    val outletName: String?,
    val userId: String,
    val employeeName: String,
    val employeeRole: String,
    val attendanceDate: String,
    val clockInAt: String,
    val clockInLocationName: String,
    val clockInLat: Double,
    val clockInLng: Double,
    val clockInDistanceMeters: Int,
    val clockInAccuracyMeters: Double?,
    val clockInProvider: String?,
    val clockInNotes: String?,
    val clockOutAt: String?,
    val clockOutLocationName: String?,
    val clockOutLat: Double?,
    val clockOutLng: Double?,
    val clockOutDistanceMeters: Int?,
    val clockOutAccuracyMeters: Double?,
    val clockOutProvider: String?,
    val clockOutNotes: String?,
    val sourceChannel: String,
    val durationLabel: String,
)

data class FakeGpsSecurityLog(
    val id: Long,
    val createdAt: String,
    val userId: String?,
    val role: String,
    val device: String,
    val ip: String,
    val reason: String,
    val employeeName: String?,
    val latitude: Double?,
    val longitude: Double?,
    val driftMeters: Double?,
    val accuracyMeters: Double?,
    val provider: String?,
)

data class AttendanceWorkspaceData(
    val schemaMissing: Boolean,
    val schemaMessage: String?,
    val todayWibDate: String,
    val currentUser: AttendanceCurrentUser,
    val canClockAttendance: Boolean,
    val canManageLocations: Boolean,
    val outlets: List<OutletOption>,
    val activeLocations: List<AttendanceLocation>,
    val allLocations: List<AttendanceLocation>,
    val activeOpenSession: AttendanceRecord?,
    val todayCompletedSession: AttendanceRecord?,
    val myRecords: List<AttendanceRecord>,
    val teamRecords: List<AttendanceRecord>,
    val securityLogs: List<FakeGpsSecurityLog>,
    val startDateYmd: String,
    val endDateYmd: String,
)

data class AttendanceClockOutcome(
    val message: String,
    val isSecurityBlocked: Boolean = false,
    val record: AttendanceRecord? = null,
)

data class SaveAttendanceLocationInput(
    val id: String? = null,
    val outletId: String? = null,
    val code: String = "",
    val name: String,
    val address: String? = null,
    val latitude: Double,
    val longitude: Double,
    val radiusMeters: Int,
    val isActive: Boolean = true,
)

data class AttendanceLocationMutationOutcome(
    val message: String,
    val location: AttendanceLocation? = null,
)
