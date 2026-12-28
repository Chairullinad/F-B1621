package kmpl.fnb1621.pos.presentation.closing

import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import kmpl.fnb1621.pos.core.network.ApiResult
import kmpl.fnb1621.pos.core.printer.EscPosReceiptBuilder
import kmpl.fnb1621.pos.core.printer.ThermalPrinterManager
import kmpl.fnb1621.pos.core.util.formatRupiah
import kmpl.fnb1621.pos.core.util.sanitizeIntegerInput
import kmpl.fnb1621.pos.core.util.todayWibYmd
import kmpl.fnb1621.pos.domain.model.BookkeepingDirection
import kmpl.fnb1621.pos.domain.model.BookkeepingMethod
import kmpl.fnb1621.pos.domain.model.ShiftCashExpense
import kmpl.fnb1621.pos.domain.model.ShiftCashIncome
import kmpl.fnb1621.pos.domain.model.ShiftClosingReport
import kmpl.fnb1621.pos.domain.model.ShiftClosingWorkspace
import kmpl.fnb1621.pos.domain.usecase.CalculateShiftCashPreviewUseCase
import kmpl.fnb1621.pos.domain.usecase.CreateBookkeepingEntryUseCase
import kmpl.fnb1621.pos.domain.usecase.DeleteBookkeepingEntryUseCase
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

data class ClosingActionFeedback(
    val title: String,
    val message: String,
    val isSuccess: Boolean,
    val detailLines: List<String> = emptyList(),
)

data class ClosingUiState(
    val activeSubTab: ClosingSubTab = ClosingSubTab.KAS_SHIFT,
    val selectedPreset: ShiftQuickPreset? = null,
    val workspace: ShiftClosingWorkspace? = null,
    val isShiftOpen: Boolean = true,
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

    // Modal edits on Kas & Shift
    val showShiftTimeEditorDialog: Boolean = false,
    val showFinalizeConfirmDialog: Boolean = false,
    val selectedReportForModal: ShiftClosingReport? = null,

    // Tab Riwayat
    val historyPreset: ClosingHistoryPreset = ClosingHistoryPreset.LAST_7_DAYS,
    val historyStartDateYmd: String = resolveClosingHistoryDateRange(ClosingHistoryPreset.LAST_7_DAYS).startDateWib,
    val historyEndDateYmd: String = resolveClosingHistoryDateRange(ClosingHistoryPreset.LAST_7_DAYS).endDateWib,
    val historyPageSize: Int = 10,
    val historyCurrentPage: Int = 1,
    val showHistoryCustomDateDialog: Boolean = false,

    // Tab Pembukuan
    val bkDirection: BookkeepingDirection = BookkeepingDirection.INCOME,
    val bkEntryDateYmd: String = todayWibYmd(),
    val bkMethod: BookkeepingMethod = BookkeepingMethod.CASH,
    val bkCategory: String = "Modal Tambahan",
    val bkDescription: String = "",
    val bkAmountInput: String = "",
    val isSubmittingBookkeeping: Boolean = false,
    val deletingBookkeepingId: String? = null,

    val isLoading: Boolean = false,
    val isRefreshingMetrics: Boolean = false,
    val isSubmitting: Boolean = false,
    val isOpeningShift: Boolean = false,
    val feedbackMessage: String? = null,
    val isError: Boolean = false,
    val actionFeedback: ClosingActionFeedback? = null,
    val printWarningNeedsPrinter: Boolean = false,
    val staffRole: String = "cashier",
) {
    val paginatedHistory: PaginatedClosingReportsPage
        get() = paginateClosingReports(
            reports = workspace?.recentReports.orEmpty(),
            requestedPage = historyCurrentPage,
            pageSize = historyPageSize,
        )

    val availableIncomeCategories: List<String>
        get() {
            val fromServer = workspace?.incomeCategories.orEmpty()
            return if (fromServer.isNotEmpty()) {
                fromServer
            } else {
                listOf(
                    "Modal Tambahan",
                    "Reservasi / Event",
                    "Pendapatan Lain-Lain",
                    "Pelunasan Piutang",
                )
            }
        }

    val availableExpenseCategories: List<String>
        get() {
            val serverCats = workspace?.expenseCategories.orEmpty().map { it.name }
            val defaults = listOf(
                "Operasional Floor/Kasir",
                "Belanja Bahan",
                "Gaji Staff",
                "Sewa Tempat",
                "Listrik, Air & Gas",
                "Pembelian Aset",
                "Transportasi & Kurir",
                "Keamanan & Kebersihan",
                "Operasional Lainnya",
            )
            return (serverCats + defaults).distinct()
        }
}

class ClosingViewModel(
    private val getShiftClosingUseCase: GetShiftClosingUseCase,
    private val saveShiftHandoverUseCase: SaveShiftHandoverUseCase,
    private val finalizeShiftClosingUseCase: FinalizeShiftClosingUseCase,
    private val calculateShiftCashPreviewUseCase: CalculateShiftCashPreviewUseCase,
    private val createBookkeepingEntryUseCase: CreateBookkeepingEntryUseCase,
    private val deleteBookkeepingEntryUseCase: DeleteBookkeepingEntryUseCase,
    private val thermalPrinterManager: ThermalPrinterManager,
) : ViewModel() {

    private val _uiState = MutableStateFlow(ClosingUiState())
    val uiState: StateFlow<ClosingUiState> = _uiState.asStateFlow()

    init {
        loadWorkspace()
    }

    fun setStaffRole(role: String) {
        _uiState.update { it.copy(staffRole = role) }
    }

    fun selectSubTab(tab: ClosingSubTab) {
        _uiState.update { it.copy(activeSubTab = tab, feedbackMessage = null) }
    }

    fun loadWorkspace(
        shiftStartIso: String? = null,
        shiftEndIso: String? = null,
        historyStartDate: String? = null,
        historyEndDate: String? = null,
        preserveInputs: Boolean = false,
    ) {
        viewModelScope.launch {
            val prev = _uiState.value
            val histStart = historyStartDate ?: prev.historyStartDateYmd
            val histEnd = historyEndDate ?: prev.historyEndDateYmd

            _uiState.update {
                it.copy(
                    isLoading = it.workspace == null,
                    isRefreshingMetrics = it.workspace != null,
                    feedbackMessage = null,
                )
            }
            when (
                val res = getShiftClosingUseCase(
                    shiftStartIso = shiftStartIso,
                    shiftEndIso = shiftEndIso,
                    historyStartDate = histStart,
                    historyEndDate = histEnd,
                )
            ) {
                is ApiResult.Success -> {
                    val ws = res.data
                    val draft = ws.activeDraft
                    val resolvedStart = shiftStartIso
                        ?: draft.shiftStartIso.ifBlank { ws.currentMetrics.shiftStartIso }
                    val resolvedEnd = shiftEndIso
                        ?: draft.shiftEndIso?.takeIf { it.isNotBlank() }
                        ?: ws.currentMetrics.shiftEndIso.ifBlank { Clock.System.now().toString() }

                    val nextOpening = if (preserveInputs && prev.openingCashInput.isNotEmpty()) {
                        prev.openingCashInput
                    } else {
                        draft.openingCash.toString()
                    }
                    val openingVal = nextOpening.toLongOrNull() ?: 0L

                    val initialPreview = calculateShiftCashPreviewUseCase(
                        openingCash = openingVal,
                        cashRevenue = ws.currentMetrics.cashRevenue,
                        cashRefundTotal = ws.currentMetrics.cashRefundTotal,
                        incomes = draft.incomes,
                        expenses = draft.expenses,
                        actualClosingCash = if (preserveInputs) {
                            prev.actualClosingCashInput.toLongOrNull()
                        } else {
                            draft.actualClosingCash
                        },
                        bookkeepingCashInTotal = ws.totalBookkeepingCashIn,
                        bookkeepingCashOutTotal = ws.totalBookkeepingCashOut,
                    )

                    val resolvedActualStr = if (preserveInputs && prev.actualClosingCashInput.isNotEmpty()) {
                        prev.actualClosingCashInput
                    } else {
                        (draft.actualClosingCash ?: initialPreview.expectedClosingCash).toString()
                    }

                    _uiState.update { current ->
                        val next = current.copy(
                            workspace = ws,
                            isShiftOpen = ws.isShiftOpen,
                            shiftInCashierName = if (preserveInputs && current.shiftInCashierName.isNotBlank()) {
                                current.shiftInCashierName
                            } else {
                                draft.shiftInCashierName.ifBlank {
                                    ws.staffNames.firstOrNull().orEmpty()
                                }
                            },
                            shiftOutCashierName = if (preserveInputs && current.shiftOutCashierName.isNotBlank()) {
                                current.shiftOutCashierName
                            } else {
                                draft.shiftOutCashierName.ifBlank {
                                    ws.staffNames.firstOrNull().orEmpty()
                                }
                            },
                            shiftStartIso = resolvedStart,
                            shiftEndIso = resolvedEnd,
                            openingCashInput = nextOpening,
                            actualClosingCashInput = resolvedActualStr,
                            closingNotes = if (preserveInputs && current.closingNotes.isNotEmpty()) {
                                current.closingNotes
                            } else {
                                draft.closingNotes
                            },
                            incomes = draft.incomes,
                            expenses = draft.expenses,
                            historyStartDateYmd = ws.recentReportsStartDate.ifBlank { histStart },
                            historyEndDateYmd = ws.recentReportsEndDate.ifBlank { histEnd },
                            isLoading = false,
                            isRefreshingMetrics = false,
                        )
                        recomputePreview(next)
                    }
                }
                is ApiResult.Error -> {
                    _uiState.update {
                        it.copy(
                            isLoading = false,
                            isRefreshingMetrics = false,
                            feedbackMessage = res.message,
                            isError = true,
                        )
                    }
                }
            }
        }
    }

    fun selectShiftPreset(preset: ShiftQuickPreset) {
        val (startIso, endIso) = resolveShiftPresetBoundsWib(preset)
        _uiState.update {
            it.copy(
                selectedPreset = preset,
                shiftStartIso = startIso,
                shiftEndIso = endIso,
            )
        }
        loadWorkspace(
            shiftStartIso = startIso,
            shiftEndIso = endIso,
            preserveInputs = true,
        )
    }

    fun openShiftTimeEditor() {
        _uiState.update { it.copy(showShiftTimeEditorDialog = true) }
    }

    fun dismissShiftTimeEditor() {
        _uiState.update { it.copy(showShiftTimeEditorDialog = false) }
    }

    fun applyCustomShiftPeriod(startIso: String, endIso: String) {
        _uiState.update {
            it.copy(
                selectedPreset = null,
                shiftStartIso = startIso,
                shiftEndIso = endIso,
                showShiftTimeEditorDialog = false,
            )
        }
        loadWorkspace(
            shiftStartIso = startIso,
            shiftEndIso = endIso,
            preserveInputs = true,
        )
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
                ),
            )
        }
    }

    fun onClosingNotesChanged(value: String) {
        _uiState.update { it.copy(closingNotes = value) }
    }

    fun saveOpeningCashAndOpenShift(onShiftUpdated: (() -> Unit)? = null) {
        val s = _uiState.value
        if (s.isOpeningShift || s.isSubmitting) return
        val openingCash = s.openingCashInput.toLongOrNull() ?: 0L
        val actualCash = s.actualClosingCashInput.toLongOrNull()

        viewModelScope.launch {
            _uiState.update { it.copy(isOpeningShift = true, feedbackMessage = null) }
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
                markShiftOpen = true,
            )
            when (res) {
                is ApiResult.Success -> {
                    _uiState.update {
                        it.copy(
                            isOpeningShift = false,
                            isShiftOpen = true,
                            actionFeedback = ClosingActionFeedback(
                                title = "Shift Dibuka",
                                message = "Kas awal berhasil disimpan dan status shift kini SHIFT DIBUKA.",
                                isSuccess = true,
                                detailLines = listOf(
                                    "Kasir In: ${s.shiftInCashierName.ifBlank { "-" }}",
                                    "Modal Kas Awal: ${formatRupiah(openingCash)}",
                                ),
                            ),
                        )
                    }
                    onShiftUpdated?.invoke()
                    loadWorkspace(
                        shiftStartIso = s.shiftStartIso.ifBlank { null },
                        shiftEndIso = s.shiftEndIso.ifBlank { null },
                        preserveInputs = false,
                    )
                }
                is ApiResult.Error -> {
                    _uiState.update {
                        it.copy(
                            isOpeningShift = false,
                            actionFeedback = ClosingActionFeedback(
                                title = "Gagal Buka Shift",
                                message = res.message,
                                isSuccess = false,
                            ),
                        )
                    }
                }
            }
        }
    }

    fun saveDraft() {
        val s = _uiState.value
        if (s.isSubmitting || s.isOpeningShift) return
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
                markShiftOpen = false,
            )
            when (res) {
                is ApiResult.Success -> {
                    _uiState.update {
                        it.copy(
                            isSubmitting = false,
                            actionFeedback = ClosingActionFeedback(
                                title = "Draft Disimpan",
                                message = "Draft perhitungan kas akhir & catatan closing shift berhasil disimpan.",
                                isSuccess = true,
                            ),
                        )
                    }
                }
                is ApiResult.Error -> {
                    _uiState.update {
                        it.copy(
                            isSubmitting = false,
                            actionFeedback = ClosingActionFeedback(
                                title = "Gagal Menyimpan Draft",
                                message = res.message,
                                isSuccess = false,
                            ),
                        )
                    }
                }
            }
        }
    }

    fun openFinalizeConfirmDialog() {
        _uiState.update { it.copy(showFinalizeConfirmDialog = true) }
    }

    fun dismissFinalizeConfirmDialog() {
        if (_uiState.value.isSubmitting) return
        _uiState.update { it.copy(showFinalizeConfirmDialog = false) }
    }

    fun finalizeShift(
        printAfterSave: Boolean,
        onShiftUpdated: (() -> Unit)? = null,
    ) {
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
                            showFinalizeConfirmDialog = false,
                            isShiftOpen = false,
                            selectedReportForModal = report,
                            printWarningNeedsPrinter = needPrinter,
                            actionFeedback = ClosingActionFeedback(
                                title = "Tutup Shift Berhasil",
                                message = msg,
                                isSuccess = true,
                                detailLines = listOf(
                                    "No. Laporan: #${report.reportNo}",
                                    "Kas Akhir: ${formatRupiah(report.actualClosingCash)}",
                                    "Selisih: ${formatClosingDifferenceBadge(report.cashDifference)}",
                                ),
                            ),
                        )
                    }
                    onShiftUpdated?.invoke()
                    loadWorkspace(preserveInputs = false)
                }
                is ApiResult.Error -> {
                    _uiState.update {
                        it.copy(
                            isSubmitting = false,
                            showFinalizeConfirmDialog = false,
                            actionFeedback = ClosingActionFeedback(
                                title = "Gagal Finalisasi Shift",
                                message = res.message,
                                isSuccess = false,
                            ),
                        )
                    }
                }
            }
        }
    }

    // --- Tab Riwayat ---

    fun selectHistoryPreset(preset: ClosingHistoryPreset) {
        if (preset == ClosingHistoryPreset.CUSTOM) {
            _uiState.update { it.copy(showHistoryCustomDateDialog = true) }
            return
        }
        val range = resolveClosingHistoryDateRange(preset)
        _uiState.update {
            it.copy(
                historyPreset = preset,
                historyStartDateYmd = range.startDateWib,
                historyEndDateYmd = range.endDateWib,
                historyCurrentPage = 1,
            )
        }
        loadWorkspace(
            historyStartDate = range.startDateWib,
            historyEndDate = range.endDateWib,
            preserveInputs = true,
        )
    }

    fun applyHistoryRange(startYmd: String, endYmd: String) {
        val normalized = resolveClosingHistoryDateRange(
            preset = ClosingHistoryPreset.CUSTOM,
            customStartYmd = startYmd,
            customEndYmd = endYmd,
        )
        _uiState.update {
            it.copy(
                historyPreset = ClosingHistoryPreset.CUSTOM,
                historyStartDateYmd = normalized.startDateWib,
                historyEndDateYmd = normalized.endDateWib,
                showHistoryCustomDateDialog = false,
                historyCurrentPage = 1,
            )
        }
        loadWorkspace(
            historyStartDate = normalized.startDateWib,
            historyEndDate = normalized.endDateWib,
            preserveInputs = true,
        )
    }

    fun openHistoryCustomDateDialog() {
        _uiState.update { it.copy(showHistoryCustomDateDialog = true) }
    }

    fun dismissHistoryCustomDateDialog() {
        _uiState.update { it.copy(showHistoryCustomDateDialog = false) }
    }

    fun changeHistoryPageSize(size: Int) {
        _uiState.update { it.copy(historyPageSize = size, historyCurrentPage = 1) }
    }

    fun goToHistoryPage(page: Int) {
        val total = _uiState.value.paginatedHistory.totalPages
        _uiState.update { it.copy(historyCurrentPage = page.coerceIn(1, total)) }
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
                            printWarningNeedsPrinter = false,
                            actionFeedback = ClosingActionFeedback(
                                title = "Struk Closing Tercetak",
                                message = "Laporan #${report.reportNo} berhasil dikirim ke printer thermal.",
                                isSuccess = true,
                            ),
                        )
                    }
                }
                .onFailure { err ->
                    _uiState.update {
                        it.copy(
                            printWarningNeedsPrinter = true,
                            selectedReportForModal = report,
                            actionFeedback = ClosingActionFeedback(
                                title = "Printer Belum Terhubung",
                                message = err.message ?: "Sambungkan printer thermal Bluetooth atau cetak dari pratinjau.",
                                isSuccess = false,
                            ),
                        )
                    }
                }
        }
    }

    // --- Tab Pembukuan ---

    fun selectBookkeepingDirection(direction: BookkeepingDirection) {
        _uiState.update { s ->
            val defaultCat = if (direction == BookkeepingDirection.INCOME) {
                s.availableIncomeCategories.firstOrNull() ?: "Modal Tambahan"
            } else {
                s.availableExpenseCategories.firstOrNull() ?: "Operasional Floor/Kasir"
            }
            s.copy(
                bkDirection = direction,
                bkCategory = defaultCat,
            )
        }
    }

    fun updateBookkeepingDate(ymd: String) {
        _uiState.update { it.copy(bkEntryDateYmd = ymd.trim()) }
    }

    fun updateBookkeepingMethod(method: BookkeepingMethod) {
        _uiState.update { it.copy(bkMethod = method) }
    }

    fun updateBookkeepingCategory(category: String) {
        _uiState.update { it.copy(bkCategory = category) }
    }

    fun updateBookkeepingDescription(desc: String) {
        _uiState.update { it.copy(bkDescription = desc) }
    }

    fun updateBookkeepingAmount(raw: String) {
        _uiState.update { it.copy(bkAmountInput = sanitizeIntegerInput(raw)) }
    }

    fun submitBookkeepingEntry(onShiftUpdated: (() -> Unit)? = null) {
        val s = _uiState.value
        if (s.isSubmittingBookkeeping) return
        val amount = s.bkAmountInput.toLongOrNull() ?: 0L
        val effectiveDirection = resolveEffectiveBookkeepingDirection(
            uiDirection = s.bkDirection,
            category = s.bkCategory,
            staffRole = s.staffRole,
        )

        viewModelScope.launch {
            _uiState.update { it.copy(isSubmittingBookkeeping = true) }
            when (
                val res = createBookkeepingEntryUseCase(
                    entryDate = s.bkEntryDateYmd,
                    direction = effectiveDirection,
                    method = s.bkMethod,
                    category = s.bkCategory,
                    description = s.bkDescription,
                    amount = amount,
                )
            ) {
                is ApiResult.Success -> {
                    val entry = res.data
                    _uiState.update {
                        it.copy(
                            isSubmittingBookkeeping = false,
                            bkDescription = "",
                            bkAmountInput = "",
                            actionFeedback = ClosingActionFeedback(
                                title = "Pembukuan Tersimpan",
                                message = "${entry.direction.label} (${entry.method.label}) berhasil dicatat ke jurnal.",
                                isSuccess = true,
                                detailLines = listOf(
                                    "Kategori: ${entry.category}",
                                    "Keterangan: ${entry.description}",
                                    "Nominal: ${formatRupiah(entry.amount)}",
                                ),
                            ),
                        )
                    }
                    onShiftUpdated?.invoke()
                    loadWorkspace(preserveInputs = true)
                }
                is ApiResult.Error -> {
                    _uiState.update {
                        it.copy(
                            isSubmittingBookkeeping = false,
                            actionFeedback = ClosingActionFeedback(
                                title = "Gagal Menyimpan Pembukuan",
                                message = res.message,
                                isSuccess = false,
                            ),
                        )
                    }
                }
            }
        }
    }

    fun deleteBookkeepingEntry(entryId: String, onShiftUpdated: (() -> Unit)? = null) {
        if (_uiState.value.deletingBookkeepingId != null) return
        viewModelScope.launch {
            _uiState.update { it.copy(deletingBookkeepingId = entryId) }
            when (val res = deleteBookkeepingEntryUseCase(entryId)) {
                is ApiResult.Success -> {
                    _uiState.update {
                        it.copy(
                            deletingBookkeepingId = null,
                            actionFeedback = ClosingActionFeedback(
                                title = "Entri Dihapus",
                                message = res.data,
                                isSuccess = true,
                            ),
                        )
                    }
                    onShiftUpdated?.invoke()
                    loadWorkspace(preserveInputs = true)
                }
                is ApiResult.Error -> {
                    _uiState.update {
                        it.copy(
                            deletingBookkeepingId = null,
                            actionFeedback = ClosingActionFeedback(
                                title = "Gagal Menghapus Entri",
                                message = res.message,
                                isSuccess = false,
                            ),
                        )
                    }
                }
            }
        }
    }

    fun dismissActionFeedback() {
        _uiState.update { it.copy(actionFeedback = null) }
    }

    fun clearFeedback() {
        _uiState.update { it.copy(feedbackMessage = null, printWarningNeedsPrinter = false) }
    }

    private fun recomputePreview(state: ClosingUiState): ClosingUiState {
        val openingCash = state.openingCashInput.toLongOrNull() ?: 0L
        val actualCash = state.actualClosingCashInput.toLongOrNull()
        val ws = state.workspace
        val metrics = ws?.currentMetrics
        val preview = calculateShiftCashPreviewUseCase(
            openingCash = openingCash,
            cashRevenue = metrics?.cashRevenue ?: 0L,
            cashRefundTotal = metrics?.cashRefundTotal ?: 0L,
            incomes = state.incomes,
            expenses = state.expenses,
            actualClosingCash = actualCash,
            bookkeepingCashInTotal = ws?.totalBookkeepingCashIn ?: 0L,
            bookkeepingCashOutTotal = ws?.totalBookkeepingCashOut ?: 0L,
        )
        return state.copy(cashPreview = preview)
    }
}
