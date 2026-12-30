package kmpl.fnb1621.pos.core.storage

import android.content.Context
import kmpl.fnb1621.pos.core.designsystem.AppThemeMode
import kmpl.fnb1621.pos.domain.model.ModulePermissions
import kmpl.fnb1621.pos.domain.model.OutletOption
import kmpl.fnb1621.pos.domain.model.SavedThermalPrinter
import kmpl.fnb1621.pos.domain.model.StaffUser
import kmpl.fnb1621.pos.domain.model.StoredSession
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import kotlinx.serialization.Serializable
import kotlinx.serialization.encodeToString
import kotlinx.serialization.json.Json

@Serializable
private data class SerializedSession(
    val accessToken: String,
    val refreshToken: String,
    val expiresAtEpochSeconds: Long? = null,
    val userId: String,
    val email: String,
    val fullName: String,
    val role: String,
    val assignedOutletId: String,
    val activeOutletId: String,
    val activeOutletName: String,
    val outlets: List<SerializedOutlet>,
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

@Serializable
private data class SerializedOutlet(
    val id: String,
    val name: String,
    val logoUrl: String? = null,
)

@Serializable
private data class SerializedPrinter(
    val name: String,
    val macAddress: String,
    val paperSizeName: String = "MM_58",
)

class AndroidSessionStorage(context: Context) : SessionStorage {
    private val prefs = context.applicationContext.getSharedPreferences(
        "fnb1621_kmp_session_v1",
        Context.MODE_PRIVATE,
    )
    private val json = Json { ignoreUnknownKeys = true }

    override suspend fun readSession(): StoredSession? = withContext(Dispatchers.IO) {
        val raw = prefs.getString(KEY_SESSION, null) ?: return@withContext null
        try {
            val dto = json.decodeFromString<SerializedSession>(raw)
            StoredSession(
                accessToken = dto.accessToken,
                refreshToken = dto.refreshToken,
                expiresAtEpochSeconds = dto.expiresAtEpochSeconds,
                user = StaffUser(
                    userId = dto.userId,
                    email = dto.email,
                    fullName = dto.fullName,
                    role = dto.role,
                    assignedOutletId = dto.assignedOutletId,
                ),
                activeOutletId = dto.activeOutletId,
                activeOutletName = dto.activeOutletName,
                outlets = dto.outlets.map { OutletOption(it.id, it.name, it.logoUrl) },
                permissions = ModulePermissions(
                    canDashboardSummary = dto.canDashboardSummary,
                    canPos = dto.canPos,
                    canHandover = dto.canHandover,
                    canOpname = dto.canOpname,
                    canOpnameApprove = dto.canOpnameApprove,
                    canWaste = dto.canWaste,
                    canClosing = dto.canClosing,
                    canAttendance = dto.canAttendance,
                    canManageAttendanceLocations = dto.canManageAttendanceLocations,
                ),
            )
        } catch (_: Throwable) {
            null
        }
    }

    override suspend fun saveSession(session: StoredSession) = withContext(Dispatchers.IO) {
        val serialized = SerializedSession(
            accessToken = session.accessToken,
            refreshToken = session.refreshToken,
            expiresAtEpochSeconds = session.expiresAtEpochSeconds,
            userId = session.user.userId,
            email = session.user.email,
            fullName = session.user.fullName,
            role = session.user.role,
            assignedOutletId = session.user.assignedOutletId,
            activeOutletId = session.activeOutletId,
            activeOutletName = session.activeOutletName,
            outlets = session.outlets.map { SerializedOutlet(it.id, it.name, it.logoUrl) },
            canDashboardSummary = session.permissions.canDashboardSummary,
            canPos = session.permissions.canPos,
            canHandover = session.permissions.canHandover,
            canOpname = session.permissions.canOpname,
            canOpnameApprove = session.permissions.canOpnameApprove,
            canWaste = session.permissions.canWaste,
            canClosing = session.permissions.canClosing,
            canAttendance = session.permissions.canAttendance,
            canManageAttendanceLocations = session.permissions.canManageAttendanceLocations,
        )
        prefs.edit().putString(KEY_SESSION, json.encodeToString(serialized)).apply()
    }

    override suspend fun updateActiveOutlet(outletId: String, outletName: String) {
        val current = readSession() ?: return
        saveSession(
            current.copy(
                activeOutletId = outletId,
                activeOutletName = outletName,
            ),
        )
    }

    override suspend fun clearSession() = withContext(Dispatchers.IO) {
        prefs.edit().remove(KEY_SESSION).apply()
    }

    override suspend fun readSavedPrinter(): SavedThermalPrinter? = withContext(Dispatchers.IO) {
        val raw = prefs.getString(KEY_PRINTER, null) ?: return@withContext null
        try {
            val dto = json.decodeFromString<SerializedPrinter>(raw)
            SavedThermalPrinter(dto.name, dto.macAddress, dto.paperSizeName)
        } catch (_: Throwable) {
            null
        }
    }

    override suspend fun savePrinter(printer: SavedThermalPrinter) = withContext(Dispatchers.IO) {
        val dto = SerializedPrinter(printer.name, printer.macAddress, printer.paperSizeName)
        prefs.edit().putString(KEY_PRINTER, json.encodeToString(dto)).apply()
    }

    override suspend fun clearSavedPrinter() = withContext(Dispatchers.IO) {
        prefs.edit().remove(KEY_PRINTER).apply()
    }

    override suspend fun readPaperSizeName(): String? = withContext(Dispatchers.IO) {
        prefs.getString(KEY_PAPER_SIZE, null)
    }

    override suspend fun savePaperSizeName(name: String) = withContext(Dispatchers.IO) {
        prefs.edit().putString(KEY_PAPER_SIZE, name).apply()
    }

    override suspend fun readThemeMode(): AppThemeMode = withContext(Dispatchers.IO) {
        AppThemeMode.fromStorage(prefs.getString(KEY_THEME_MODE, null))
    }

    override suspend fun saveThemeMode(mode: AppThemeMode) = withContext(Dispatchers.IO) {
        prefs.edit().putString(KEY_THEME_MODE, mode.storageValue).apply()
    }

    private companion object {
        const val KEY_SESSION = "staff_session_json"
        const val KEY_PRINTER = "saved_printer_json"
        const val KEY_PAPER_SIZE = "printer_paper_size_name"
        const val KEY_THEME_MODE = "app_theme_mode"
    }
}
