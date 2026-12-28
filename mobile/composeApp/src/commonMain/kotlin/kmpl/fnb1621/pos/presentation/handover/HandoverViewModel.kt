package kmpl.fnb1621.pos.presentation.handover

import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import kmpl.fnb1621.pos.core.network.ApiResult
import kmpl.fnb1621.pos.core.util.sanitizeIntegerInput
import kmpl.fnb1621.pos.domain.model.ShiftCashExpense
import kmpl.fnb1621.pos.domain.model.ShiftCashIncome
import kmpl.fnb1621.pos.domain.model.ShiftHandoverWorkspace
import kmpl.fnb1621.pos.domain.usecase.CalculateShiftCashPreviewUseCase
import kmpl.fnb1621.pos.domain.usecase.GetShiftHandoverUseCase
import kmpl.fnb1621.pos.domain.usecase.SaveShiftHandoverUseCase
import kmpl.fnb1621.pos.domain.usecase.ShiftCashPreviewResult
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch
import kotlin.random.Random

data class HandoverUiState(
    val workspace: ShiftHandoverWorkspace? = null,
    val shiftInCashierName: String = "",
    val shiftOutCashierName: String = "",
    val shiftStartIso: String = "",
    val openingCashInput: String = "",
    val closingNotes: String = "",
    val incomes: List<ShiftCashIncome> = emptyList(),
    val expenses: List<ShiftCashExpense> = emptyList(),
    val cashPreview: ShiftCashPreviewResult = ShiftCashPreviewResult(0L, 0L, 0L, 0L, 0L),

    val newIncomeName: String = "",
    val newIncomeQty: String = "",
    val newIncomeAmountInput: String = "",

    val newExpenseCategory: String = "",
    val newExpenseName: String = "",
    val newExpenseQty: String = "",
    val newExpenseAmountInput: String = "",

    val isLoading: Boolean = false,
    val isSaving: Boolean = false,
    val feedbackMessage: String? = null,
    val isError: Boolean = false,
)

class HandoverViewModel(
    private val getShiftHandoverUseCase: GetShiftHandoverUseCase,
    private val saveShiftHandoverUseCase: SaveShiftHandoverUseCase,
    private val calculateShiftCashPreviewUseCase: CalculateShiftCashPreviewUseCase,
) : ViewModel() {

    private val _uiState = MutableStateFlow(HandoverUiState())
    val uiState: StateFlow<HandoverUiState> = _uiState.asStateFlow()

    init {
        loadWorkspace()
    }

    fun loadWorkspace() {
        viewModelScope.launch {
            _uiState.update { it.copy(isLoading = true, feedbackMessage = null) }
            when (val res = getShiftHandoverUseCase()) {
                is ApiResult.Success -> {
                    val ws = res.data
                    val draft = ws.activeDraft
                    val defaultCategory = ws.expenseCategories.firstOrNull()?.name ?: "Operasional"
                    _uiState.update { prev ->
                        val next = prev.copy(
                            workspace = ws,
                            shiftInCashierName = draft.shiftInCashierName,
                            shiftOutCashierName = draft.shiftOutCashierName,
                            shiftStartIso = draft.shiftStartIso,
                            openingCashInput = draft.openingCash.takeIf { it > 0L }?.toString() ?: "0",
                            closingNotes = draft.closingNotes,
                            incomes = draft.incomes,
                            expenses = draft.expenses,
                            newExpenseCategory = prev.newExpenseCategory.ifBlank { defaultCategory },
                            isLoading = false,
                        )
                        recomputePreview(next)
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

    fun onShiftInCashierChanged(value: String) {
        _uiState.update { it.copy(shiftInCashierName = value, feedbackMessage = null) }
    }

    fun onShiftOutCashierChanged(value: String) {
        _uiState.update { it.copy(shiftOutCashierName = value, feedbackMessage = null) }
    }

    fun onOpeningCashChanged(value: String) {
        val digits = sanitizeIntegerInput(value)
        _uiState.update {
            recomputePreview(it.copy(openingCashInput = digits, feedbackMessage = null))
        }
    }

    fun applyOpeningCashPreset(amount: Long) {
        _uiState.update {
            recomputePreview(it.copy(openingCashInput = amount.toString(), feedbackMessage = null))
        }
    }

    fun onClosingNotesChanged(value: String) {
        _uiState.update { it.copy(closingNotes = value) }
    }

    fun onNewIncomeNameChanged(value: String) {
        _uiState.update { it.copy(newIncomeName = value) }
    }

    fun onNewIncomeQtyChanged(value: String) {
        _uiState.update { it.copy(newIncomeQty = value) }
    }

    fun onNewIncomeAmountChanged(value: String) {
        _uiState.update { it.copy(newIncomeAmountInput = sanitizeIntegerInput(value)) }
    }

    fun addIncomeItem() {
        val s = _uiState.value
        val name = s.newIncomeName.trim()
        val amount = s.newIncomeAmountInput.toLongOrNull() ?: 0L
        if (name.length < 2) {
            _uiState.update {
                it.copy(feedbackMessage = "Isi keterangan pemasukan minimal 2 karakter.", isError = true)
            }
            return
        }
        if (amount <= 0L) {
            _uiState.update {
                it.copy(feedbackMessage = "Nominal pemasukan harus lebih dari Rp 0.", isError = true)
            }
            return
        }
        val item = ShiftCashIncome(
            id = "inc-${Random.nextInt(100000, 999999)}",
            itemName = name,
            qtyLabel = s.newIncomeQty.trim().ifBlank { "1x" },
            amount = amount,
        )
        _uiState.update {
            recomputePreview(
                it.copy(
                    incomes = it.incomes + item,
                    newIncomeName = "",
                    newIncomeQty = "",
                    newIncomeAmountInput = "",
                    feedbackMessage = null,
                )
            )
        }
    }

    fun removeIncomeItem(id: String) {
        _uiState.update {
            recomputePreview(it.copy(incomes = it.incomes.filterNot { item -> item.id == id }))
        }
    }

    fun onNewExpenseCategorySelected(category: String) {
        _uiState.update { it.copy(newExpenseCategory = category) }
    }

    fun onNewExpenseNameChanged(value: String) {
        _uiState.update { it.copy(newExpenseName = value) }
    }

    fun onNewExpenseQtyChanged(value: String) {
        _uiState.update { it.copy(newExpenseQty = value) }
    }

    fun onNewExpenseAmountChanged(value: String) {
        _uiState.update { it.copy(newExpenseAmountInput = sanitizeIntegerInput(value)) }
    }

    fun applyQuickExpenseTemplate(name: String, qty: String, categoryHint: String? = null) {
        _uiState.update {
            it.copy(
                newExpenseName = name,
                newExpenseQty = qty,
                newExpenseCategory = categoryHint ?: it.newExpenseCategory.ifBlank { "Operasional" },
            )
        }
    }

    fun addExpenseItem() {
        val s = _uiState.value
        val name = s.newExpenseName.trim()
        val amount = s.newExpenseAmountInput.toLongOrNull() ?: 0L
        val category = s.newExpenseCategory.trim().ifBlank { "Operasional" }
        if (name.length < 2) {
            _uiState.update {
                it.copy(feedbackMessage = "Isi nama barang/pengeluaran minimal 2 karakter.", isError = true)
            }
            return
        }
        if (amount <= 0L) {
            _uiState.update {
                it.copy(feedbackMessage = "Nominal pengeluaran harus lebih dari Rp 0.", isError = true)
            }
            return
        }
        val item = ShiftCashExpense(
            id = "exp-${Random.nextInt(100000, 999999)}",
            category = category,
            itemName = name,
            qtyLabel = s.newExpenseQty.trim().ifBlank { "1x" },
            amount = amount,
        )
        _uiState.update {
            recomputePreview(
                it.copy(
                    expenses = it.expenses + item,
                    newExpenseName = "",
                    newExpenseQty = "",
                    newExpenseAmountInput = "",
                    feedbackMessage = null,
                )
            )
        }
    }

    fun removeExpenseItem(id: String) {
        _uiState.update {
            recomputePreview(it.copy(expenses = it.expenses.filterNot { item -> item.id == id }))
        }
    }

    fun saveDraft() {
        val s = _uiState.value
        if (s.isSaving) return
        val openingCash = s.openingCashInput.toLongOrNull() ?: 0L
        val currentDraft = s.workspace?.activeDraft

        viewModelScope.launch {
            _uiState.update { it.copy(isSaving = true, feedbackMessage = null) }
            val res = saveShiftHandoverUseCase(
                shiftInCashierName = s.shiftInCashierName,
                shiftOutCashierName = s.shiftOutCashierName,
                shiftStartIso = s.shiftStartIso.ifBlank { null },
                shiftEndIso = currentDraft?.shiftEndIso,
                openingCash = openingCash,
                actualClosingCash = currentDraft?.actualClosingCash,
                closingNotes = s.closingNotes,
                incomes = s.incomes,
                expenses = s.expenses,
            )
            when (res) {
                is ApiResult.Success -> {
                    val saved = res.data
                    _uiState.update { prev ->
                        val updatedWs = prev.workspace?.copy(activeDraft = saved)
                        recomputePreview(
                            prev.copy(
                                workspace = updatedWs,
                                shiftInCashierName = saved.shiftInCashierName,
                                shiftOutCashierName = saved.shiftOutCashierName,
                                shiftStartIso = saved.shiftStartIso,
                                openingCashInput = saved.openingCash.toString(),
                                closingNotes = saved.closingNotes,
                                incomes = saved.incomes,
                                expenses = saved.expenses,
                                isSaving = false,
                                feedbackMessage = "Draft Operan Kasir berhasil disimpan.",
                                isError = false,
                            )
                        )
                    }
                }
                is ApiResult.Error -> {
                    _uiState.update {
                        it.copy(
                            isSaving = false,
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

    private fun recomputePreview(state: HandoverUiState): HandoverUiState {
        val openingCash = state.openingCashInput.toLongOrNull() ?: 0L
        val metrics = state.workspace?.currentMetrics
        val preview = calculateShiftCashPreviewUseCase(
            openingCash = openingCash,
            cashRevenue = metrics?.cashRevenue ?: 0L,
            cashRefundTotal = metrics?.cashRefundTotal ?: 0L,
            incomes = state.incomes,
            expenses = state.expenses,
            actualClosingCash = state.workspace?.activeDraft?.actualClosingCash,
        )
        return state.copy(cashPreview = preview)
    }
}
