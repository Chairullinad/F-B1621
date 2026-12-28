package kmpl.fnb1621.pos.presentation.closing

import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import kmpl.fnb1621.pos.core.network.ApiResult
import kmpl.fnb1621.pos.core.printer.EscPosReceiptBuilder
import kmpl.fnb1621.pos.core.printer.ThermalPrinterManager
import kmpl.fnb1621.pos.core.util.sanitizeIntegerInput
import kmpl.fnb1621.pos.domain.model.ShiftCashExpense
import kmpl.fnb1621.pos.domain.model.ShiftCashIncome
import kmpl.fnb1621.pos.domain.model.ShiftClosingReport
import kmpl.fnb1621.pos.domain.model.ShiftClosingWorkspace
import kmpl.fnb1621.pos.domain.usecase.CalculateShiftCashPreviewUseCase
import kmpl.fnb1621.pos.domain.usecase.FinalizeShiftClosingUseCase
import kmpl.fnb1621.pos.domain.usecase.GetShiftClosingUseCase
import kmpl.fnb1621.pos.domain.usecase.SaveShiftHandoverUseCase
import kmpl.fnb1621.pos.domain.usecase.ShiftCashPreviewResult
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch
import kotlinx.datetime.Clock

data class ClosingUiState(
    val workspace: ShiftClosingWorkspace? = null,
    val shiftInCashierName: String = "",
    val shiftOutCashierName: String = "",
    val shiftStartIso: String = "",
    val shiftEndIso: String = "",
    val openingCashInput: String = "",
    val actualClosingCashInput: String = "",
    val closingNotes: String = "",
    val incomes: List<ShiftCashIncome> = emptyList(),
    val expenses: List<ShiftCashExpense> = emptyList(),
    val cashPreview: ShiftCashPreviewResult = ShiftCashPreviewResult(0L, 0L, 0L, 0L, 0L),

    val selectedReportForModal: ShiftClosingReport? = null,

    val isLoading: Boolean = false,
    val isSubmitting: Boolean = false,
    val feedbackMessage: String? = null,
    val isError: Boolean = false,
    val printWarningNeedsPrinter: Boolean = false,
)

class ClosingViewModel(
    private val getShiftClosingUseCase: GetShiftClosingUseCase,
    private val saveShiftHandoverUseCase: SaveShiftHandoverUseCase,
    private val finalizeShiftClosingUseCase: FinalizeShiftClosingUseCase,
    private val calculateShiftCashPreviewUseCase: CalculateShiftCashPreviewUseCase,
    private val thermalPrinterManager: ThermalPrinterManager,
) : ViewModel() {

    private val _uiState = MutableStateFlow(ClosingUiState())
    val uiState: StateFlow<ClosingUiState> = _uiState.asStateFlow()

    init {
        loadWorkspace()
    }

    fun loadWorkspace(shiftStartIso: String? = null, shiftEndIso: String? = null) {
        viewModelScope.launch {
            _uiState.update { it.copy(isLoading = true, feedbackMessage = null) }
            when (val res = getShiftClosingUseCase(shiftStartIso, shiftEndIso)) {
                is ApiResult.Success -> {
                    val ws = res.data
                    val draft = ws.activeDraft
                    val resolvedStart = draft.shiftStartIso.ifBlank { ws.currentMetrics.shiftStartIso }
                    val resolvedEnd = draft.shiftEndIso?.takeIf { it.isNotBlank() }
                        ?: ws.currentMetrics.shiftEndIso.ifBlank { Clock.System.now().toString() }

                    val initialPreview = calculateShiftCashPreviewUseCase(
                        openingCash = draft.openingCash,
                        cashRevenue = ws.currentMetrics.cashRevenue,
                        cashRefundTotal = ws.currentMetrics.cashRefundTotal,
                        incomes = draft.incomes,
                        expenses = draft.expenses,
                        actualClosingCash = draft.actualClosingCash,
                    )
                    val initialActualCash = draft.actualClosingCash ?: initialPreview.expectedClosingCash

                    _uiState.update { prev ->
                        val next = prev.copy(
                            workspace = ws,
                            shiftInCashierName = draft.shiftInCashierName,
                            shiftOutCashierName = draft.shiftOutCashierName,
                            shiftStartIso = resolvedStart,
                            shiftEndIso = resolvedEnd,
                            openingCashInput = draft.openingCash.toString(),
                            actualClosingCashInput = initialActualCash.toString(),
                            closingNotes = draft.closingNotes,
                            incomes = draft.incomes,
                            expenses = draft.expenses,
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
        _uiState.update { recomputePreview(it.copy(openingCashInput = digits, feedbackMessage = null)) }
    }

    fun onActualClosingCashChanged(value: String) {
        val digits = sanitizeIntegerInput(value)
        _uiState.update { recomputePreview(it.copy(actualClosingCashInput = digits, feedbackMessage = null)) }
    }

    fun setActualCashEqualToExpected() {
        _uiState.update {
            recomputePreview(
                it.copy(
                    actualClosingCashInput = it.cashPreview.expectedClosingCash.coerceAtLeast(0L).toString(),
                    feedbackMessage = null,
                )
            )
        }
    }

    fun onClosingNotesChanged(value: String) {
        _uiState.update { it.copy(closingNotes = value) }
    }

    fun saveDraft() {
        val s = _uiState.value
        if (s.isSubmitting) return
        val openingCash = s.openingCashInput.toLongOrNull() ?: 0L
        val actualCash = s.actualClosingCashInput.toLongOrNull()

        viewModelScope.launch {
            _uiState.update { it.copy(isSubmitting = true, feedbackMessage = null) }
            val res = saveShiftHandoverUseCase(
                shiftInCashierName = s.shiftInCashierName,
                shiftOutCashierName = s.shiftOutCashierName,
                shiftStartIso = s.shiftStartIso.ifBlank { null },
                shiftEndIso = s.shiftEndIso.ifBlank { null },
                openingCash = openingCash,
                actualClosingCash = actualCash,
                closingNotes = s.closingNotes,
                incomes = s.incomes,
                expenses = s.expenses,
            )
            when (res) {
                is ApiResult.Success -> {
                    _uiState.update {
                        it.copy(
                            isSubmitting = false,
                            feedbackMessage = "Draft Closing Shift disimpan.",
                            isError = false,
                        )
                    }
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

    fun finalizeShift(printAfterSave: Boolean) {
        val s = _uiState.value
        if (s.isSubmitting) return
        val openingCash = s.openingCashInput.toLongOrNull() ?: 0L
        val actualCash = s.actualClosingCashInput.toLongOrNull() ?: -1L
        val endIso = s.shiftEndIso.ifBlank { Clock.System.now().toString() }

        viewModelScope.launch {
            _uiState.update {
                it.copy(
                    isSubmitting = true,
                    feedbackMessage = null,
                    printWarningNeedsPrinter = false,
                )
            }
            val res = finalizeShiftClosingUseCase(
                shiftInCashierName = s.shiftInCashierName,
                shiftOutCashierName = s.shiftOutCashierName,
                shiftStartIso = s.shiftStartIso.ifBlank { endIso },
                shiftEndIso = endIso,
                openingCash = openingCash,
                actualClosingCash = actualCash,
                closingNotes = s.closingNotes,
                incomes = s.incomes,
                expenses = s.expenses,
            )
            when (res) {
                is ApiResult.Success -> {
                    val report = res.data
                    var msg = "Laporan Tutup Shift #${report.reportNo} berhasil disimpan."
                    var needPrinter = false

                    if (printAfterSave) {
                        val paperSize = thermalPrinterManager.paperSize.value
                        val bytes = EscPosReceiptBuilder.buildShiftClosingReceipt(report, paperSize)
                        thermalPrinterManager.printBytes(bytes)
                            .onSuccess {
                                msg = "Tutup Shift #${report.reportNo} disimpan & dicetak ke printer thermal."
                            }
                            .onFailure { err ->
                                msg = "Tutup Shift #${report.reportNo} disimpan, tetapi gagal cetak: ${err.message}"
                                needPrinter = true
                            }
                    }

                    _uiState.update {
                        it.copy(
                            isSubmitting = false,
                            selectedReportForModal = report,
                            feedbackMessage = msg,
                            isError = false,
                            printWarningNeedsPrinter = needPrinter,
                        )
                    }
                    loadWorkspace()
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

    fun openReportModal(report: ShiftClosingReport) {
        _uiState.update { it.copy(selectedReportForModal = report) }
    }

    fun dismissReportModal() {
        _uiState.update { it.copy(selectedReportForModal = null) }
    }

    fun printReport(report: ShiftClosingReport) {
        viewModelScope.launch {
            val bytes = EscPosReceiptBuilder.buildShiftClosingReceipt(
                report = report,
                paperSize = thermalPrinterManager.paperSize.value,
            )
            thermalPrinterManager.printBytes(bytes)
                .onSuccess {
                    _uiState.update {
                        it.copy(
                            feedbackMessage = "Struk Closing #${report.reportNo} dikirim ke printer thermal.",
                            isError = false,
                            printWarningNeedsPrinter = false,
                        )
                    }
                }
                .onFailure { err ->
                    _uiState.update {
                        it.copy(
                            feedbackMessage = err.message ?: "Printer Bluetooth belum terhubung.",
                            isError = true,
                            printWarningNeedsPrinter = true,
                        )
                    }
                }
        }
    }

    fun clearFeedback() {
        _uiState.update { it.copy(feedbackMessage = null, printWarningNeedsPrinter = false) }
    }

    private fun recomputePreview(state: ClosingUiState): ClosingUiState {
        val openingCash = state.openingCashInput.toLongOrNull() ?: 0L
        val actualCash = state.actualClosingCashInput.toLongOrNull()
        val metrics = state.workspace?.currentMetrics
        val preview = calculateShiftCashPreviewUseCase(
            openingCash = openingCash,
            cashRevenue = metrics?.cashRevenue ?: 0L,
            cashRefundTotal = metrics?.cashRefundTotal ?: 0L,
            incomes = state.incomes,
            expenses = state.expenses,
            actualClosingCash = actualCash,
        )
        return state.copy(cashPreview = preview)
    }
}
