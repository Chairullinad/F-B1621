package kmpl.fnb1621.pos.domain.model

data class StaffUser(
    val userId: String,
    val email: String,
    val fullName: String,
    val role: String,
    val assignedOutletId: String,
)

data class OutletOption(
    val id: String,
    val name: String,
    val logoUrl: String? = null,
)

data class ModulePermissions(
    val canDashboardSummary: Boolean,
    val canPos: Boolean,
    val canHandover: Boolean,
    val canOpname: Boolean,
    val canOpnameApprove: Boolean,
    val canWaste: Boolean,
    val canClosing: Boolean,
    val canAttendance: Boolean = true,
    val canManageAttendanceLocations: Boolean = false,
)

data class StoredSession(
    val accessToken: String,
    val refreshToken: String,
    val expiresAtEpochSeconds: Long?,
    val user: StaffUser,
    val activeOutletId: String,
    val activeOutletName: String,
    val outlets: List<OutletOption>,
    val permissions: ModulePermissions,
)

data class SavedThermalPrinter(
    val name: String,
    val macAddress: String,
    val paperSizeName: String = "MM_58",
)
