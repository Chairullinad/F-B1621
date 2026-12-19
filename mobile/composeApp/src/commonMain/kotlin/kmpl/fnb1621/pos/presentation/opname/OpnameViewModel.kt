package kmpl.fnb1621.pos.presentation.opname

import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import kmpl.fnb1621.pos.core.network.ApiResult
import kmpl.fnb1621.pos.domain.model.OpnameCountInput
import kmpl.fnb1621.pos.domain.model.OpnamePhase
import kmpl.fnb1621.pos.domain.model.StockOpnamePageData
import kmpl.fnb1621.pos.domain.usecase.GetStockOpnameUseCase
import kmpl.fnb1621.pos.domain.usecase.RestoreSessionUseCase
import kmpl.fnb1621.pos.domain.usecase.ReviewStockOpnameUseCase
import kmpl.fnb1621.pos.domain.usecase.SubmitStockOpnameUseCase
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch

enum class OpnameTab { INPUT, HISTORY }

data class OpnameUiState(
    val activePhase: OpnamePhase = OpnamePhase.OPENING,
    val activeTab: OpnameTab = OpnameTab.INPUT,
    val pageData: StockOpnamePageData? = null,
    val physicalCountsInput: Map<String, String> = emptyMap(),
    val searchQuery: String = "",
    val selectedCategory: String = "Semua",
    val notes: String = "",
    val digitalSignature: String = "",
    val autoApprove: Boolean = false,
    val isLoading: Boolean = false,
    val isSubmitting: Boolean = false,
    val reviewingOpnameId: String? = null,
    val feedbackMessage: String? = null,
    val isError: Boolean = false,
)

class OpnameViewModel(
    private val restoreSessionUseCase: RestoreSessionUseCase,
    private val getStockOpnameUseCase: GetStockOpnameUseCase,
    private val submitStockOpnameUseCase: SubmitStockOpnameUseCase,
    private val reviewStockOpnameUseCase: ReviewStockOpnameUseCase,
) : ViewModel() {

    private val _uiState = MutableStateFlow(OpnameUiState())
    val uiState: StateFlow<OpnameUiState> = _uiState.asStateFlow()

    init {
        viewModelScope.launch {
            val saved = restoreSessionUseCase()
            if (saved != null) {
                _uiState.update {
                    it.copy(digitalSignature = it.digitalSignature.ifBlank { saved.user.fullName })
                }
            }
            loadData()
        }
    }

    fun selectInitialPhaseIfNeeded(phase: OpnamePhase) {
        if (_uiState.value.activePhase != phase) {
            _uiState.update { it.copy(activePhase = phase, feedbackMessage = null) }
            loadData(phaseFilter = null)
        }
    }

    fun selectPhase(phase: OpnamePhase) {
        _uiState.update { it.copy(activePhase = phase, feedbackMessage = null) }
    }

    fun selectTab(tab: OpnameTab) {
        _uiState.update { it.copy(activeTab = tab) }
    }

    fun onSearchQueryChanged(query: String) {
        _uiState.update { it.copy(searchQuery = query) }
    }

    fun onCategorySelected(category: String) {
        _uiState.update { it.copy(selectedCategory = category) }
    }

    fun onCountInputChanged(ingredientId: String, value: String) {
        val cleaned = sanitizeDecimalInput(value)
        _uiState.update {
            val next = it.physicalCountsInput.toMutableMap()
            if (cleaned.isEmpty()) {
                next.remove(ingredientId)
            } else {
                next[ingredientId] = cleaned
            }
            it.copy(physicalCountsInput = next, feedbackMessage = null)
        }
    }

    fun onNotesChanged(value: String) {
        _uiState.update { it.copy(notes = value) }
    }

    fun onSignatureChanged(value: String) {
        _uiState.update { it.copy(digitalSignature = value, feedbackMessage = null) }
    }

    fun onAutoApproveChanged(enabled: Boolean) {
        _uiState.update { it.copy(autoApprove = enabled) }
    }

    fun clearAllInputs() {
        _uiState.update { it.copy(physicalCountsInput = emptyMap(), notes = "") }
    }

    fun loadData(phaseFilter: OpnamePhase? = null) {
        viewModelScope.launch {
            _uiState.update { it.copy(isLoading = true, feedbackMessage = null) }
            when (val res = getStockOpnameUseCase(phaseFilter)) {
                is ApiResult.Success -> {
                    _uiState.update { prev ->
                        prev.copy(
                            pageData = res.data,
                            autoApprove = prev.autoApprove && res.data.canAutoApprove,
                            isLoading = false,
                        )
                    }
                }
                is ApiResult.Error -> {
                    _uiState.update {
                        it.copy(
                            isLoading = false,
                            feedbackMessage = res.message,
                            isError = true,
                        )
                    }
                }
            }
        }
    }

    fun submitOpname() {
        val s = _uiState.value
        if (s.isSubmitting) return

        val parsedCounts = s.physicalCountsInput.mapNotNull { (ingredientId, raw) ->
            val parsed = raw.replace(',', '.').toDoubleOrNull() ?: return@mapNotNull null
            if (parsed < 0.0) return@mapNotNull null
            OpnameCountInput(ingredientId = ingredientId, physicalQty = parsed)
        }

        if (parsedCounts.isEmpty()) {
            _uiState.update {
                it.copy(
                    feedbackMessage = "Isi kuantitas fisik minimal 1 bahan baku sebelum mengirim.",
                    isError = true,
                )
            }
            return
        }

        viewModelScope.launch {
            _uiState.update { it.copy(isSubmitting = true, feedbackMessage = null) }
            val res = submitStockOpnameUseCase(
                phase = s.activePhase,
                counts = parsedCounts,
                notes = s.notes,
                digitalSignature = s.digitalSignature,
                autoApprove = s.autoApprove && (s.pageData?.canAutoApprove == true),
            )
            when (res) {
                is ApiResult.Success -> {
                    _uiState.update {
                        it.copy(
                            isSubmitting = false,
                            physicalCountsInput = emptyMap(),
                            notes = "",
                            activeTab = OpnameTab.HISTORY,
                            feedbackMessage = res.data,
                            isError = false,
                        )
                    }
                    loadData()
                }
                is ApiResult.Error -> {
                    _uiState.update {
                        it.copy(
                            isSubmitting = false,
                            feedbackMessage = res.message,
                            isError = true,
                        )
                    }
                }
            }
        }
    }

    fun reviewOpname(opnameId: String, approve: Boolean) {
        if (_uiState.value.reviewingOpnameId != null) return
        viewModelScope.launch {
            _uiState.update { it.copy(reviewingOpnameId = opnameId, feedbackMessage = null) }
            when (val res = reviewStockOpnameUseCase(opnameId, approve)) {
                is ApiResult.Success -> {
                    _uiState.update {
                        it.copy(
                            reviewingOpnameId = null,
                            feedbackMessage = res.data,
                            isError = false,
                        )
                    }
                    loadData()
                }
                is ApiResult.Error -> {
                    _uiState.update {
                        it.copy(
                            reviewingOpnameId = null,
                            feedbackMessage = res.message,
                            isError = true,
                        )
                    }
                }
            }
        }
    }

    fun clearFeedback() {
        _uiState.update { it.copy(feedbackMessage = null) }
    }

    private fun sanitizeDecimalInput(raw: String): String {
        val normalized = raw.replace(',', '.')
        val sb = StringBuilder()
        var hasDot = false
        for (ch in normalized) {
            if (ch.isDigit()) {
                sb.append(ch)
            } else if (ch == '.' && !hasDot) {
                if (sb.isEmpty()) sb.append('0')
                sb.append('.')
                hasDot = true
            }
        }
        return sb.toString()
    }
}
