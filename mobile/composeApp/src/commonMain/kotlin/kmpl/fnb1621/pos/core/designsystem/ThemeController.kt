package kmpl.fnb1621.pos.core.designsystem

import kmpl.fnb1621.pos.core.storage.SessionStorage
import kotlinx.coroutines.CoroutineDispatcher
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.launch

/**
 * Mengelola pilihan tema Light/Dark/Sistem secara global beserta persistensi lokal.
 */
class ThemeController(
    private val sessionStorage: SessionStorage,
    persistenceDispatcher: CoroutineDispatcher = Dispatchers.Default,
) {
    private val scope = CoroutineScope(SupervisorJob() + persistenceDispatcher)

    private val _themeMode = MutableStateFlow(AppThemeMode.LIGHT)
    val themeMode: StateFlow<AppThemeMode> = _themeMode.asStateFlow()

    private var initialized = false

    suspend fun initializeIfNeeded() {
        if (initialized) return
        initialized = true
        _themeMode.value = sessionStorage.readThemeMode()
    }

    fun setThemeMode(mode: AppThemeMode) {
        if (_themeMode.value == mode && initialized) return
        initialized = true
        _themeMode.value = mode
        scope.launch {
            sessionStorage.saveThemeMode(mode)
        }
    }

    fun toggleLightDark(currentlyDark: Boolean) {
        setThemeMode(if (currentlyDark) AppThemeMode.LIGHT else AppThemeMode.DARK)
    }
}
