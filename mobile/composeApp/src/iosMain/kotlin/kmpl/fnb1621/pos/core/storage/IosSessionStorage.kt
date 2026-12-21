package kmpl.fnb1621.pos.core.storage

import kmpl.fnb1621.pos.domain.model.SavedThermalPrinter
import kmpl.fnb1621.pos.domain.model.StoredSession

class IosSessionStorage : SessionStorage {
    private var cachedSession: StoredSession? = null
    private var cachedPrinter: SavedThermalPrinter? = null

    override suspend fun readSession(): StoredSession? = cachedSession
    override suspend fun saveSession(session: StoredSession) {
        cachedSession = session
    }
    override suspend fun updateActiveOutlet(outletId: String, outletName: String) {
        val current = cachedSession ?: return
        cachedSession = current.copy(activeOutletId = outletId, activeOutletName = outletName)
    }
    override suspend fun clearSession() {
        cachedSession = null
    }
    override suspend fun readSavedPrinter(): SavedThermalPrinter? = cachedPrinter
    override suspend fun savePrinter(printer: SavedThermalPrinter) {
        cachedPrinter = printer
    }
    override suspend fun clearSavedPrinter() {
        cachedPrinter = null
    }
}
