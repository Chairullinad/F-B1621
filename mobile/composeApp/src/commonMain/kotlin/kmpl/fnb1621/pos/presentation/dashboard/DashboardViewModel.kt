package kmpl.fnb1621.pos.presentation.dashboard

import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import kmpl.fnb1621.pos.core.network.ApiResult
import kmpl.fnb1621.pos.core.util.todayWibYmd
import kmpl.fnb1621.pos.domain.model.DashboardSummary
import kmpl.fnb1621.pos.domain.model.OutletOption
import kmpl.fnb1621.pos.domain.model.StoredSession
import kmpl.fnb1621.pos.domain.usecase.GetDashboardSummaryUseCase
import kmpl.fnb1621.pos.domain.usecase.LogoutUseCase
import kmpl.fnb1621.pos.domain.usecase.RestoreSessionUseCase
import kmpl.fnb1621.pos.domain.usecase.SwitchOutletUseCase
import kotlinx.coroutines.flow.MutableSharedFlow
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.SharedFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asSharedFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch

data class DashboardUiState(
    val session: StoredSession? = null,
    val summary: DashboardSummary? = null,
    val startDateWib: String = todayWibYmd(),
    val endDateWib: String = todayWibYmd(),
    val isLoading: Boolean = false,
    val errorMessage: String? = null,
    val showAccountDialog: Boolean = false,
    val showDateFilterDialog: Boolean = false,
)

sealed interface DashboardEvent {
    data object LoggedOut : DashboardEvent
}

class DashboardViewModel(
    private val restoreSessionUseCase: RestoreSessionUseCase,
    private val getDashboardSummaryUseCase: GetDashboardSummaryUseCase,
    private val switchOutletUseCase: SwitchOutletUseCase,
    private val logoutUseCase: LogoutUseCase,
) : ViewModel() {
    private val _uiState = MutableStateFlow(DashboardUiState())
    val uiState: StateFlow<DashboardUiState> = _uiState.asStateFlow()

    private val _events = MutableSharedFlow<DashboardEvent>()
    val events: SharedFlow<DashboardEvent> = _events.asSharedFlow()

    init {
        loadInitial()
    }

    fun loadInitial() {
        viewModelScope.launch {
            val saved = restoreSessionUseCase()
            _uiState.update { it.copy(session = saved) }
            refreshSummary()
        }
    }

    fun refreshSummary() {
        val current = _uiState.value
        viewModelScope.launch {
            _uiState.update { it.copy(isLoading = true, errorMessage = null) }
            when (val res = getDashboardSummaryUseCase(current.startDateWib, current.endDateWib)) {
                is ApiResult.Success -> {
                    _uiState.update {
                        it.copy(
                            isLoading = false,
                            summary = res.data,
                        )
                    }
                }
                is ApiResult.Error -> {
                    if (res.statusCode == 401) {
                        logoutUseCase()
                        _events.emit(DashboardEvent.LoggedOut)
                    } else {
                        _uiState.update {
                            it.copy(
                                isLoading = false,
                                errorMessage = res.message,
                            )
                        }
                    }
                }
            }
        }
    }

    fun selectOutlet(
        outlet: OutletOption,
        onSwitched: (() -> Unit)? = null,
    ) {
        viewModelScope.launch {
            switchOutletUseCase(outlet.id, outlet.name)
            val refreshedSession = restoreSessionUseCase()
            _uiState.update { it.copy(session = refreshedSession) }
            refreshSummary()
            onSwitched?.invoke()
        }
    }

    fun applyDateRange(startYmd: String, endYmd: String) {
        val (resolvedStart, resolvedEnd) = if (startYmd <= endYmd) {
            startYmd to endYmd
        } else {
            endYmd to startYmd
        }
        _uiState.update {
            it.copy(
                startDateWib = resolvedStart,
                endDateWib = resolvedEnd,
                showDateFilterDialog = false,
            )
        }
        refreshSummary()
    }

    fun resetToToday() {
        val today = todayWibYmd()
        applyDateRange(today, today)
    }

    fun setShowAccountDialog(show: Boolean) {
        _uiState.update { it.copy(showAccountDialog = show) }
    }

    fun setShowDateFilterDialog(show: Boolean) {
        _uiState.update { it.copy(showDateFilterDialog = show) }
    }

    fun logout() {
        viewModelScope.launch {
            logoutUseCase()
            _events.emit(DashboardEvent.LoggedOut)
        }
    }
}
