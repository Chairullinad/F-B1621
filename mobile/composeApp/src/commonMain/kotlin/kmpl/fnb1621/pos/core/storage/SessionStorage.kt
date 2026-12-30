package kmpl.fnb1621.pos.core.storage

import kmpl.fnb1621.pos.core.designsystem.AppThemeMode
import kmpl.fnb1621.pos.domain.model.SavedThermalPrinter
import kmpl.fnb1621.pos.domain.model.StoredSession

interface SessionStorage {
    suspend fun readSession(): StoredSession?
    suspend fun saveSession(session: StoredSession)
    suspend fun updateActiveOutlet(outletId: String, outletName: String)
    suspend fun clearSession()

    suspend fun readSavedPrinter(): SavedThermalPrinter?
    suspend fun savePrinter(printer: SavedThermalPrinter)
    suspend fun clearSavedPrinter()

    suspend fun readPaperSizeName(): String?
    suspend fun savePaperSizeName(name: String)

    suspend fun readThemeMode(): AppThemeMode
    suspend fun saveThemeMode(mode: AppThemeMode)
}
