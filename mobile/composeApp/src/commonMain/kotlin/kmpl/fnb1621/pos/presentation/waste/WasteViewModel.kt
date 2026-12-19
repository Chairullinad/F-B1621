package kmpl.fnb1621.pos.presentation.waste

import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import kmpl.fnb1621.pos.core.network.ApiResult
import kmpl.fnb1621.pos.domain.model.IngredientItem
import kmpl.fnb1621.pos.domain.model.WastePageData
import kmpl.fnb1621.pos.domain.model.WasteReason
import kmpl.fnb1621.pos.domain.usecase.GetWasteDataUseCase
import kmpl.fnb1621.pos.domain.usecase.RecordWasteUseCase
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch

data class WasteUiState(
    val pageData: WastePageData? = null,
    val searchIngredient: String = "",
    val selectedIngredient: IngredientItem? = null,
    val qtyInput: String = "",
    val selectedReason: WasteReason = WasteReason.RUSAK_PRODUKSI,
    val notes: String = "",
    val isLoading: Boolean = false,
    val isSubmitting: Boolean = false,
    val feedbackMessage: String? = null,
    val isError: Boolean = false,
)

class WasteViewModel(
    private val getWasteDataUseCase: GetWasteDataUseCase,
    private val recordWasteUseCase: RecordWasteUseCase,
) : ViewModel() {

    private val _uiState = MutableStateFlow(WasteUiState())
    val uiState: StateFlow<WasteUiState> = _uiState.asStateFlow()

    init {
        loadData()
    }

    fun loadData() {
        viewModelScope.launch {
            _uiState.update { it.copy(isLoading = true, feedbackMessage = null) }
            when (val res = getWasteDataUseCase()) {
                is ApiResult.Success -> {
                    val data = res.data
                    _uiState.update { prev ->
                        val refreshedSelected = prev.selectedIngredient?.let { cur ->
                            data.ingredients.firstOrNull { it.id == cur.id }
                        } ?: data.ingredients.firstOrNull()
                        prev.copy(
                            pageData = data,
                            selectedIngredient = refreshedSelected,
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

    fun onSearchIngredientChanged(value: String) {
        _uiState.update { it.copy(searchIngredient = value) }
    }

    fun selectIngredient(ingredient: IngredientItem) {
        _uiState.update { it.copy(selectedIngredient = ingredient, feedbackMessage = null) }
    }

    fun onQtyChanged(value: String) {
        val cleaned = sanitizeDecimalInput(value)
        _uiState.update { it.copy(qtyInput = cleaned, feedbackMessage = null) }
    }

    fun selectReason(reason: WasteReason) {
        _uiState.update { it.copy(selectedReason = reason) }
    }

    fun onNotesChanged(value: String) {
        _uiState.update { it.copy(notes = value) }
    }

    fun submitWaste() {
        val s = _uiState.value
        if (s.isSubmitting) return
        val ingredient = s.selectedIngredient
        if (ingredient == null) {
            _uiState.update {
                it.copy(feedbackMessage = "Pilih bahan baku terlebih dahulu.", isError = true)
            }
            return
        }
        val qty = s.qtyInput.replace(',', '.').toDoubleOrNull() ?: 0.0

        viewModelScope.launch {
            _uiState.update { it.copy(isSubmitting = true, feedbackMessage = null) }
            when (
                val res = recordWasteUseCase(
                    ingredientId = ingredient.id,
                    qty = qty,
                    reason = s.selectedReason,
                    notes = s.notes,
                )
            ) {
                is ApiResult.Success -> {
                    _uiState.update {
                        it.copy(
                            isSubmitting = false,
                            qtyInput = "",
                            notes = "",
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
