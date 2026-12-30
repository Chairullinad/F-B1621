package kmpl.fnb1621.pos

import kmpl.fnb1621.pos.core.designsystem.AppThemeMode
import kmpl.fnb1621.pos.core.designsystem.FnbColors
import kmpl.fnb1621.pos.core.designsystem.FnbDarkPalette
import kmpl.fnb1621.pos.core.designsystem.FnbLightPalette
import kmpl.fnb1621.pos.core.designsystem.ThemeController
import kmpl.fnb1621.pos.core.designsystem.resolveIsDarkTheme
import kmpl.fnb1621.pos.core.storage.SessionStorage
import kmpl.fnb1621.pos.core.util.formatOutletDisplayName
import kmpl.fnb1621.pos.core.util.formatWibFullIndoDate
import kmpl.fnb1621.pos.domain.model.SavedThermalPrinter
import kmpl.fnb1621.pos.domain.model.StoredSession
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.runBlocking
import kotlinx.datetime.Instant
import kotlin.test.AfterTest
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertFalse
import kotlin.test.assertTrue

private class InMemoryThemeSessionStorage(
    initialTheme: AppThemeMode = AppThemeMode.LIGHT,
) : SessionStorage {
    var storedTheme: AppThemeMode = initialTheme
    override suspend fun readSession(): StoredSession? = null
    override suspend fun saveSession(session: StoredSession) = Unit
    override suspend fun updateActiveOutlet(outletId: String, outletName: String) = Unit
    override suspend fun clearSession() = Unit
    private var storedPaperSizeName: String? = null
    override suspend fun readSavedPrinter(): SavedThermalPrinter? = null
    override suspend fun savePrinter(printer: SavedThermalPrinter) = Unit
    override suspend fun clearSavedPrinter() = Unit
    override suspend fun readPaperSizeName(): String? = storedPaperSizeName
    override suspend fun savePaperSizeName(name: String) {
        storedPaperSizeName = name
    }
    override suspend fun readThemeMode(): AppThemeMode = storedTheme
    override suspend fun saveThemeMode(mode: AppThemeMode) {
        storedTheme = mode
    }
}

class FnbThemeModeTest {

    @AfterTest
    fun resetPalette() {
        FnbColors.applyPalette(darkTheme = false)
    }

    @Test
    fun appThemeMode_fromStorage_handles_known_and_fallback_values() {
        assertEquals(AppThemeMode.LIGHT, AppThemeMode.fromStorage(null))
        assertEquals(AppThemeMode.LIGHT, AppThemeMode.fromStorage("unknown"))
        assertEquals(AppThemeMode.DARK, AppThemeMode.fromStorage("DARK"))
        assertEquals(AppThemeMode.SYSTEM, AppThemeMode.fromStorage("system"))
        assertEquals(AppThemeMode.LIGHT, AppThemeMode.fromStorage("light"))
    }

    @Test
    fun resolveIsDarkTheme_and_palette_switching_work_correctly() {
        assertFalse(resolveIsDarkTheme(AppThemeMode.LIGHT, systemIsDark = true))
        assertTrue(resolveIsDarkTheme(AppThemeMode.DARK, systemIsDark = false))
        assertTrue(resolveIsDarkTheme(AppThemeMode.SYSTEM, systemIsDark = true))
        assertFalse(resolveIsDarkTheme(AppThemeMode.SYSTEM, systemIsDark = false))

        FnbColors.applyPalette(darkTheme = true)
        assertTrue(FnbColors.isDark)
        assertEquals(FnbDarkPalette.pageBackground, FnbColors.PageBackground)
        assertEquals(FnbDarkPalette.textPrimary, FnbColors.TextPrimary)

        FnbColors.applyPalette(darkTheme = false)
        assertFalse(FnbColors.isDark)
        assertEquals(FnbLightPalette.pageBackground, FnbColors.PageBackground)
        assertEquals(FnbLightPalette.textPrimary, FnbColors.TextPrimary)
    }

    @Test
    fun themeController_loads_persists_and_toggles_mode() = runBlocking {
        val fakeStorage = InMemoryThemeSessionStorage(AppThemeMode.DARK)
        val controller = ThemeController(fakeStorage, persistenceDispatcher = Dispatchers.Unconfined)

        controller.initializeIfNeeded()
        assertEquals(AppThemeMode.DARK, controller.themeMode.value)

        controller.toggleLightDark(currentlyDark = true)
        assertEquals(AppThemeMode.LIGHT, controller.themeMode.value)
        assertEquals(AppThemeMode.LIGHT, fakeStorage.storedTheme)

        controller.setThemeMode(AppThemeMode.SYSTEM)
        assertEquals(AppThemeMode.SYSTEM, controller.themeMode.value)
        assertEquals(AppThemeMode.SYSTEM, fakeStorage.storedTheme)
    }

    @Test
    fun formatWibFullIndoDate_and_outletDisplayName_match_design_formatting() {
        // 2026-12-28T05:00:00Z = 2026-12-28 12:00 WIB (Senin)
        val formatted = formatWibFullIndoDate(Instant.parse("2026-12-28T05:00:00Z"))
        assertEquals("Senin, 28 Desember 2026", formatted)
        assertEquals("Latte Space", formatOutletDisplayName("LATTE SPACE"))
        assertEquals("Kaiteki", formatOutletDisplayName("KAITEKI"))
    }

    @Test
    fun sessionStorage_persists_paperSizeName_without_clobbering() = runBlocking {
        val fakeStorage = InMemoryThemeSessionStorage()
        assertEquals(null, fakeStorage.readPaperSizeName())
        fakeStorage.savePaperSizeName("MM_80")
        assertEquals("MM_80", fakeStorage.readPaperSizeName())
    }
}
