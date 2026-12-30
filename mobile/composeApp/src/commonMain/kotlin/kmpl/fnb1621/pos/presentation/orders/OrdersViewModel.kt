package kmpl.fnb1621.pos.presentation.orders

import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import kmpl.fnb1621.pos.core.network.ApiResult
import kmpl.fnb1621.pos.core.printer.EscPosReceiptBuilder
import kmpl.fnb1621.pos.core.printer.PaperSize
import kmpl.fnb1621.pos.core.printer.PrinterConnectionState
import kmpl.fnb1621.pos.core.printer.ThermalPrinterManager
import kmpl.fnb1621.pos.core.util.formatRupiah
import kmpl.fnb1621.pos.core.util.sanitizeIntegerInput
import kmpl.fnb1621.pos.core.util.todayWibYmd
import kmpl.fnb1621.pos.domain.model.DiscountType
import kmpl.fnb1621.pos.domain.model.PaymentMethod
import kmpl.fnb1621.pos.domain.model.PendingOrder
import kmpl.fnb1621.pos.domain.model.PosCatalog
import kmpl.fnb1621.pos.domain.model.ReceiptDetail
import kmpl.fnb1621.pos.domain.repository.ReviseOrderItemParam
import kmpl.fnb1621.pos.domain.repository.VoidOrderItemParam
import kmpl.fnb1621.pos.domain.usecase.GetOrdersWorkspaceUseCase
import kmpl.fnb1621.pos.domain.usecase.GetPosCatalogUseCase
import kmpl.fnb1621.pos.domain.usecase.GetReceiptDetailUseCase
import kmpl.fnb1621.pos.domain.usecase.GetShiftHandoverUseCase
import kmpl.fnb1621.pos.domain.usecase.PayPendingOrderUseCase
import kmpl.fnb1621.pos.domain.usecase.ReprintReceiptUseCase
import kmpl.fnb1621.pos.domain.usecase.RestoreSessionUseCase
import kmpl.fnb1621.pos.domain.usecase.RevisePendingOrderUseCase
import kmpl.fnb1621.pos.domain.usecase.SaveShiftHandoverUseCase
import kmpl.fnb1621.pos.domain.usecase.VoidOrderUseCase
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.isActive
import kotlinx.coroutines.launch
import kotlinx.datetime.Clock

data class OrderActionFeedback(
    val title: String,
    val message: String,
    val isSuccess: Boolean,
    val detailLines: List<String> = emptyList(),
)

data class OrdersUiState(
    val activeSubTab: OrdersSubTab = OrdersSubTab.WAITING,
    val outletName: String = "f&b1621",
    val isShiftOpen: Boolean = true,
    val printerStationsCount: Int = 1,
    val staffName: String = "",
    val staffRole: String = "cashier",
    val pendingOrders: List<PendingOrder> = emptyList(),
    val recentOrders: List<PendingOrder> = emptyList(),
    val isLoading: Boolean = false,
    val isRefreshing: Boolean = false,
    val isProcessingAction: Boolean = false,
    val nowEpochMillis: Long = Clock.System.now().toEpochMilliseconds(),
    // Tab Riwayat & Struk
    val searchInput: String = "",
    val appliedSearchQuery: String = "",
    val selectedPreset: HistoryDatePreset = HistoryDatePreset.TODAY,
    val customStartDateWib: String = todayWibYmd(),
    val customEndDateWib: String = todayWibYmd(),
    val pageSize: Int = 10,
    val currentPage: Int = 1,
    // Dialogs
    val payTarget: PendingOrder? = null,
    val reviseTarget: PendingOrder? = null,
    val catalogForRevise: PosCatalog? = null,
    val isLoadingReviseCatalog: Boolean = false,
    val cancelTarget: PendingOrder? = null,
    val voidTarget: PendingOrder? = null,
    val showCustomDateDialog: Boolean = false,
    val showOpenShiftDialog: Boolean = false,
    val openShiftOpeningCashInput: String = "",
    val openShiftHandoverNotes: String = "",
    val isSubmittingOpenShift: Boolean = false,
    val previewReceipt: ReceiptDetail? = null,
    val actionFeedback: OrderActionFeedback? = null,
    val bannerError: String? = null,
) {
    val filteredHistoryOrders: List<PendingOrder>
        get() = filterHistoryOrders(recentOrders, appliedSearchQuery)

    val paginatedHistory: PaginatedOrdersPage
        get() = paginateOrders(filteredHistoryOrders, currentPage, pageSize)

    val activeDateRange: DateRangeYmd
        get() = resolveHistoryDateRange(
            preset = selectedPreset,
            customStartYmd = customStartDateWib,
            customEndYmd = customEndDateWib,
        )
}

class OrdersViewModel(
    private val getOrdersWorkspaceUseCase: GetOrdersWorkspaceUseCase,
    private val getPosCatalogUseCase: GetPosCatalogUseCase,
    private val payPendingOrderUseCase: PayPendingOrderUseCase,
    private val revisePendingOrderUseCase: RevisePendingOrderUseCase,
    private val voidOrderUseCase: VoidOrderUseCase,
    private val reprintReceiptUseCase: ReprintReceiptUseCase,
    private val getReceiptDetailUseCase: GetReceiptDetailUseCase,
    private val getShiftHandoverUseCase: GetShiftHandoverUseCase,
    private val saveShiftHandoverUseCase: SaveShiftHandoverUseCase,
    private val restoreSessionUseCase: RestoreSessionUseCase,
    private val printerManager: ThermalPrinterManager,
) : ViewModel() {

    private val _uiState = MutableStateFlow(OrdersUiState())
    val uiState: StateFlow<OrdersUiState> = _uiState.asStateFlow()
    val paperSize: StateFlow<PaperSize> = printerManager.paperSize

    fun selectPaperSize(size: PaperSize) {
        printerManager.setPaperSize(size)
        viewModelScope.launch {
            printerManager.persistPaperSize(size)
        }
    }

    init {
        loadInitial()
        startCountdownTicker()
        startPeriodicSync()
    }

    private fun startCountdownTicker() {
        viewModelScope.launch {
            while (isActive) {
                delay(1000L)
                _uiState.update {
                    it.copy(nowEpochMillis = Clock.System.now().toEpochMilliseconds())
                }
            }
        }
    }

    private fun startPeriodicSync() {
        viewModelScope.launch {
            while (isActive) {
                delay(12_000L)
                val snapshot = _uiState.value
                val hasActiveModal = snapshot.payTarget != null ||
                    snapshot.reviseTarget != null ||
                    snapshot.cancelTarget != null ||
                    snapshot.voidTarget != null ||
                    snapshot.showOpenShiftDialog
                if (!snapshot.isLoading && !snapshot.isRefreshing && !snapshot.isProcessingAction && !hasActiveModal) {
                    refresh(showFullLoading = false)
                }
            }
        }
    }

    fun loadInitial() {
        viewModelScope.launch {
            val session = restoreSessionUseCase()
            if (session != null) {
                _uiState.update {
                    it.copy(
                        outletName = session.activeOutletName,
                        staffName = session.user.fullName,
                        staffRole = session.user.role,
                    )
                }
            }
            refresh(showFullLoading = true)
        }
    }

    fun refresh(showFullLoading: Boolean = false) {
        viewModelScope.launch {
            val current = _uiState.value
            val range = current.activeDateRange
            _uiState.update {
                it.copy(
                    isLoading = if (showFullLoading && it.pendingOrders.isEmpty() && it.recentOrders.isEmpty()) true else it.isLoading,
                    isRefreshing = !showFullLoading,
                    bannerError = null,
                )
            }
            when (
                val res = getOrdersWorkspaceUseCase(
                    startDateWib = range.startDateWib,
                    endDateWib = range.endDateWib,
                    search = current.appliedSearchQuery.takeIf { it.isNotBlank() },
                )
            ) {
                is ApiResult.Success -> {
                    val payload = res.data
                    _uiState.update {
                        it.copy(
                            isLoading = false,
                            isRefreshing = false,
                            outletName = payload.outletName.ifBlank { it.outletName },
                            isShiftOpen = payload.isShiftOpen,
                            printerStationsCount = payload.printerStationsCount.coerceAtLeast(1),
                            pendingOrders = payload.pendingOrders,
                            recentOrders = payload.recentOrders,
                        )
                    }
                }
                is ApiResult.Error -> {
                    _uiState.update {
                        it.copy(
                            isLoading = false,
                            isRefreshing = false,
                            bannerError = res.message,
                        )
                    }
                }
            }
        }
    }

    fun selectSubTab(tab: OrdersSubTab) {
        _uiState.update { it.copy(activeSubTab = tab) }
    }

    fun updateSearchInput(text: String) {
        _uiState.update { it.copy(searchInput = text) }
    }

    fun applyHistorySearch() {
        _uiState.update {
            it.copy(
                appliedSearchQuery = it.searchInput.trim(),
                currentPage = 1,
            )
        }
        refresh(showFullLoading = false)
    }

    fun selectDatePreset(preset: HistoryDatePreset) {
        if (preset == HistoryDatePreset.CUSTOM) {
            _uiState.update { it.copy(showCustomDateDialog = true) }
            return
        }
        _uiState.update {
            it.copy(
                selectedPreset = preset,
                currentPage = 1,
            )
        }
        refresh(showFullLoading = false)
    }

    fun dismissCustomDateDialog() {
        _uiState.update { it.copy(showCustomDateDialog = false) }
    }

    fun applyCustomDateRange(startYmd: String, endYmd: String) {
        val cleanStart = startYmd.trim()
        val cleanEnd = endYmd.trim()
        if (cleanStart.isEmpty() || cleanEnd.isEmpty()) {
            _uiState.update {
                it.copy(
                    actionFeedback = OrderActionFeedback(
                        title = "Tanggal Tidak Valid",
                        message = "Isi tanggal mulai dan tanggal akhir dengan format YYYY-MM-DD.",
                        isSuccess = false,
                    ),
                )
            }
            return
        }
        val normalized = resolveHistoryDateRange(
            preset = HistoryDatePreset.CUSTOM,
            customStartYmd = cleanStart,
            customEndYmd = cleanEnd,
        )
        _uiState.update {
            it.copy(
                selectedPreset = HistoryDatePreset.CUSTOM,
                customStartDateWib = normalized.startDateWib,
                customEndDateWib = normalized.endDateWib,
                showCustomDateDialog = false,
                currentPage = 1,
            )
        }
        refresh(showFullLoading = false)
    }

    fun changePageSize(size: Int) {
        _uiState.update { it.copy(pageSize = size, currentPage = 1) }
    }

    fun goToPage(page: Int) {
        val totalPages = _uiState.value.paginatedHistory.totalPages
        _uiState.update { it.copy(currentPage = page.coerceIn(1, totalPages)) }
    }

    // --- Open Shift ("Input Kas Awal") ---

    fun openShiftDialog() {
        _uiState.update {
            it.copy(
                showOpenShiftDialog = true,
                openShiftOpeningCashInput = "",
                openShiftHandoverNotes = "",
            )
        }
        viewModelScope.launch {
            when (val res = getShiftHandoverUseCase()) {
                is ApiResult.Success -> {
                    val savedCash = res.data.activeDraft.openingCash
                    if (savedCash > 0L) {
                        _uiState.update { state ->
                            state.copy(
                                openShiftOpeningCashInput = state.openShiftOpeningCashInput.ifEmpty {
                                    savedCash.toString()
                                },
                            )
                        }
                    }
                }
                is ApiResult.Error -> Unit
            }
        }
    }

    fun dismissOpenShiftDialog() {
        if (_uiState.value.isSubmittingOpenShift) return
        _uiState.update { it.copy(showOpenShiftDialog = false) }
    }

    fun updateOpenShiftCashInput(raw: String) {
        _uiState.update { it.copy(openShiftOpeningCashInput = sanitizeIntegerInput(raw)) }
    }

    fun updateOpenShiftNotes(text: String) {
        _uiState.update { it.copy(openShiftHandoverNotes = text) }
    }

    fun submitOpenShift() {
        val current = _uiState.value
        val openingCash = current.openShiftOpeningCashInput.toLongOrNull() ?: 0L
        if (current.openShiftOpeningCashInput.isBlank() || openingCash < 0L) {
            _uiState.update {
                it.copy(
                    actionFeedback = OrderActionFeedback(
                        title = "Kas Awal Wajib Diisi",
                        message = "Masukkan nominal kas awal laci kasir (minimal Rp 0).",
                        isSuccess = false,
                    ),
                )
            }
            return
        }
        viewModelScope.launch {
            _uiState.update { it.copy(isSubmittingOpenShift = true) }
            val existingDraft = (getShiftHandoverUseCase() as? ApiResult.Success)?.data?.activeDraft
            val staff = current.staffName.ifBlank { "Kasir" }
            val nowIso = Clock.System.now().toString()
            when (
                val res = saveShiftHandoverUseCase(
                    shiftInCashierName = existingDraft?.shiftInCashierName?.ifBlank { staff } ?: staff,
                    shiftOutCashierName = existingDraft?.shiftOutCashierName?.ifBlank { staff } ?: staff,
                    shiftStartIso = existingDraft?.shiftStartIso?.takeIf { it.isNotBlank() } ?: nowIso,
                    shiftEndIso = existingDraft?.shiftEndIso,
                    openingCash = openingCash,
                    actualClosingCash = existingDraft?.actualClosingCash,
                    closingNotes = current.openShiftHandoverNotes.trim(),
                    incomes = existingDraft?.incomes.orEmpty(),
                    expenses = existingDraft?.expenses.orEmpty(),
                    markShiftOpen = true,
                )
            ) {
                is ApiResult.Success -> {
                    _uiState.update {
                        it.copy(
                            isSubmittingOpenShift = false,
                            showOpenShiftDialog = false,
                            isShiftOpen = true,
                            actionFeedback = OrderActionFeedback(
                                title = "Shift Kasir Dibuka",
                                message = "Kas awal berhasil disimpan dan status shift kini SHIFT BUKA.",
                                isSuccess = true,
                                detailLines = listOf(
                                    "Kasir: $staff",
                                    "Kas Awal: ${formatRupiah(openingCash)}",
                                ),
                            ),
                        )
                    }
                    refresh(showFullLoading = false)
                }
                is ApiResult.Error -> {
                    _uiState.update {
                        it.copy(
                            isSubmittingOpenShift = false,
                            actionFeedback = OrderActionFeedback(
                                title = "Gagal Membuka Shift",
                                message = res.message,
                                isSuccess = false,
                            ),
                        )
                    }
                }
            }
        }
    }

    // --- Pembayaran Order (Tunai / QRIS / Split) ---

    fun openPayDialog(order: PendingOrder) {
        if (!_uiState.value.isShiftOpen) {
            _uiState.update {
                it.copy(
                    actionFeedback = OrderActionFeedback(
                        title = "Shift Kasir Belum Dibuka",
                        message = "Input kas awal terlebih dahulu untuk membuka shift sebelum memverifikasi pembayaran.",
                        isSuccess = false,
                    ),
                )
            }
            return
        }
        _uiState.update { it.copy(payTarget = order) }
    }

    fun dismissPayDialog() {
        if (_uiState.value.isProcessingAction) return
        _uiState.update { it.copy(payTarget = null) }
    }

    fun confirmPayment(
        order: PendingOrder,
        method: PaymentMethod,
        amountReceived: Long,
        splitCashAmount: Long? = null,
        splitCashReceived: Long? = null,
        splitQrisAmount: Long? = null,
        autoPrintOnPay: Boolean = true,
    ) {
        viewModelScope.launch {
            _uiState.update { it.copy(isProcessingAction = true) }
            when (
                val res = payPendingOrderUseCase(
                    orderId = order.id,
                    expectedVersion = order.version,
                    method = method,
                    amountReceived = amountReceived,
                    splitCashAmount = splitCashAmount,
                    splitCashReceived = splitCashReceived,
                    splitQrisAmount = splitQrisAmount,
                )
            ) {
                is ApiResult.Success -> {
                    val receipt = res.data
                    val printedAutomatically = if (
                        autoPrintOnPay &&
                        printerManager.state.value is PrinterConnectionState.Connected
                    ) {
                        val bytes = EscPosReceiptBuilder.buildCustomerReceipt(
                            receipt = receipt,
                            paperSize = printerManager.paperSize.value,
                        )
                        printerManager.printBytes(bytes).isSuccess
                    } else {
                        false
                    }
                    _uiState.update {
                        it.copy(
                            isProcessingAction = false,
                            payTarget = null,
                            previewReceipt = if (printedAutomatically) null else receipt,
                            actionFeedback = OrderActionFeedback(
                                title = "Pembayaran Diterima",
                                message = "Order ${order.orderNo} lunas dan langsung dikirim ke dapur.",
                                isSuccess = true,
                                detailLines = listOfNotNull(
                                    "Tujuan: ${formatOrderDestinationLabel(order)}",
                                    "Metode: ${method.label}",
                                    "Total: ${formatRupiah(receipt.total)}",
                                    if (receipt.changeAmount > 0L) "Kembalian: ${formatRupiah(receipt.changeAmount)}" else null,
                                    if (printedAutomatically) "Struk dicetak otomatis ke printer thermal." else null,
                                ),
                            ),
                        )
                    }
                    refresh(showFullLoading = false)
                }
                is ApiResult.Error -> {
                    _uiState.update {
                        it.copy(
                            isProcessingAction = false,
                            actionFeedback = OrderActionFeedback(
                                title = "Pembayaran Gagal",
                                message = res.message,
                                isSuccess = false,
                            ),
                        )
                    }
                }
            }
        }
    }

    // --- Revisi Order PENDING ---

    fun openReviseDialog(order: PendingOrder) {
        if (!order.status.equals("pending", ignoreCase = true)) {
            _uiState.update {
                it.copy(
                    actionFeedback = OrderActionFeedback(
                        title = "Revisi Tidak Diizinkan",
                        message = "Order berstatus ${order.status.uppercase()} tidak bisa direvisi.",
                        isSuccess = false,
                    ),
                )
            }
            return
        }
        val needCatalog = _uiState.value.catalogForRevise == null
        _uiState.update {
            it.copy(
                reviseTarget = order,
                isLoadingReviseCatalog = needCatalog,
            )
        }
        if (needCatalog) {
            viewModelScope.launch {
                when (val cat = getPosCatalogUseCase()) {
                    is ApiResult.Success -> {
                        _uiState.update {
                            it.copy(
                                catalogForRevise = cat.data,
                                isLoadingReviseCatalog = false,
                            )
                        }
                    }
                    is ApiResult.Error -> {
                        _uiState.update {
                            it.copy(isLoadingReviseCatalog = false)
                        }
                    }
                }
            }
        }
    }

    fun dismissReviseDialog() {
        if (_uiState.value.isProcessingAction) return
        _uiState.update { it.copy(reviseTarget = null) }
    }

    fun confirmReviseOrder(
        order: PendingOrder,
        revisedItems: List<ReviseOrderItemParam>,
        reason: String,
        discountType: DiscountType,
        discountValue: Long,
        discountReason: String,
    ) {
        if (revisedItems.isEmpty()) {
            _uiState.update {
                it.copy(
                    actionFeedback = OrderActionFeedback(
                        title = "Item Kosong",
                        message = "Minimal harus ada 1 item pada pesanan. Gunakan tombol Batal jika ingin membatalkan seluruh order.",
                        isSuccess = false,
                    ),
                )
            }
            return
        }
        viewModelScope.launch {
            _uiState.update { it.copy(isProcessingAction = true) }
            when (
                val res = revisePendingOrderUseCase(
                    orderId = order.id,
                    expectedVersion = order.version,
                    reason = reason.trim(),
                    items = revisedItems,
                    discountType = discountType,
                    discountValue = discountValue,
                    discountReason = discountReason.trim(),
                )
            ) {
                is ApiResult.Success -> {
                    _uiState.update {
                        it.copy(
                            isProcessingAction = false,
                            reviseTarget = null,
                            actionFeedback = OrderActionFeedback(
                                title = "Revisi Order Disimpan",
                                message = res.data,
                                isSuccess = true,
                                detailLines = listOf(
                                    "Order: ${order.orderNo}",
                                    "Alasan: ${reason.trim().ifEmpty { "Revisi pesanan" }}",
                                ),
                            ),
                        )
                    }
                    refresh(showFullLoading = false)
                }
                is ApiResult.Error -> {
                    _uiState.update {
                        it.copy(
                            isProcessingAction = false,
                            actionFeedback = OrderActionFeedback(
                                title = "Revisi Order Gagal",
                                message = res.message,
                                isSuccess = false,
                            ),
                        )
                    }
                }
            }
        }
    }

    // --- Batalkan Order PENDING ---

    fun openCancelPendingDialog(order: PendingOrder) {
        _uiState.update { it.copy(cancelTarget = order) }
    }

    fun dismissCancelPendingDialog() {
        if (_uiState.value.isProcessingAction) return
        _uiState.update { it.copy(cancelTarget = null) }
    }

    fun confirmCancelPending(order: PendingOrder, reason: String) {
        val cleanReason = reason.trim()
        if (cleanReason.length < 3) {
            _uiState.update {
                it.copy(
                    actionFeedback = OrderActionFeedback(
                        title = "Alasan Wajib Diisi",
                        message = "Masukkan alasan pembatalan order minimal 3 karakter.",
                        isSuccess = false,
                    ),
                )
            }
            return
        }
        viewModelScope.launch {
            _uiState.update { it.copy(isProcessingAction = true) }
            when (
                val res = voidOrderUseCase(
                    orderId = order.id,
                    expectedVersion = order.version,
                    mode = "full",
                    reasonCategory = "other",
                    reason = cleanReason,
                )
            ) {
                is ApiResult.Success -> {
                    _uiState.update {
                        it.copy(
                            isProcessingAction = false,
                            cancelTarget = null,
                            actionFeedback = OrderActionFeedback(
                                title = "Order Dibatalkan",
                                message = res.data,
                                isSuccess = true,
                                detailLines = listOf(
                                    "Order: ${order.orderNo}",
                                    "Alasan: $cleanReason",
                                ),
                            ),
                        )
                    }
                    refresh(showFullLoading = false)
                }
                is ApiResult.Error -> {
                    _uiState.update {
                        it.copy(
                            isProcessingAction = false,
                            actionFeedback = OrderActionFeedback(
                                title = "Pembatalan Gagal",
                                message = res.message,
                                isSuccess = false,
                            ),
                        )
                    }
                }
            }
        }
    }

    // --- Void / Refund Order LUNAS ---

    fun openVoidDialog(order: PendingOrder) {
        val blockReason = voidRestrictionReason(order, _uiState.value.staffRole)
        if (blockReason != null) {
            _uiState.update {
                it.copy(
                    actionFeedback = OrderActionFeedback(
                        title = "Void Tidak Diizinkan",
                        message = blockReason,
                        isSuccess = false,
                    ),
                )
            }
            return
        }
        _uiState.update { it.copy(voidTarget = order) }
    }

    fun dismissVoidDialog() {
        if (_uiState.value.isProcessingAction) return
        _uiState.update { it.copy(voidTarget = null) }
    }

    fun confirmVoidOrder(
        order: PendingOrder,
        mode: String, // "full" | "partial_items"
        reasonCategory: String, // "outlet_fault" | "other"
        reason: String,
        itemsToVoid: List<VoidOrderItemParam>,
    ) {
        val cleanReason = reason.trim()
        if (cleanReason.length < 3) {
            _uiState.update {
                it.copy(
                    actionFeedback = OrderActionFeedback(
                        title = "Alasan Void Wajib Diisi",
                        message = "Masukkan alasan void/refund minimal 3 karakter.",
                        isSuccess = false,
                    ),
                )
            }
            return
        }
        if (mode == "partial_items" && itemsToVoid.isEmpty()) {
            _uiState.update {
                it.copy(
                    actionFeedback = OrderActionFeedback(
                        title = "Pilih Item untuk Di-void",
                        message = "Pilih minimal 1 item untuk void sebagian.",
                        isSuccess = false,
                    ),
                )
            }
            return
        }
        viewModelScope.launch {
            _uiState.update { it.copy(isProcessingAction = true) }
            when (
                val res = voidOrderUseCase(
                    orderId = order.id,
                    expectedVersion = order.version,
                    mode = mode,
                    reasonCategory = reasonCategory,
                    reason = cleanReason,
                    itemsToVoid = itemsToVoid,
                )
            ) {
                is ApiResult.Success -> {
                    _uiState.update {
                        it.copy(
                            isProcessingAction = false,
                            voidTarget = null,
                            actionFeedback = OrderActionFeedback(
                                title = "Void / Refund Berhasil",
                                message = res.data,
                                isSuccess = true,
                                detailLines = listOf(
                                    "Order: ${order.orderNo}",
                                    "Mode: ${if (mode == "partial_items") "Void Sebagian Item" else "Void Penuh"}",
                                    "Alasan: $cleanReason",
                                ),
                            ),
                        )
                    }
                    refresh(showFullLoading = false)
                }
                is ApiResult.Error -> {
                    _uiState.update {
                        it.copy(
                            isProcessingAction = false,
                            actionFeedback = OrderActionFeedback(
                                title = "Void / Refund Gagal",
                                message = res.message,
                                isSuccess = false,
                            ),
                        )
                    }
                }
            }
        }
    }

    // --- Cetak Checker & Cetak Ulang Struk ---

    fun printCheckerOrder(order: PendingOrder) {
        viewModelScope.launch {
            _uiState.update { it.copy(isProcessingAction = true) }
            when (val res = getReceiptDetailUseCase(order.id)) {
                is ApiResult.Success -> {
                    val detail = res.data
                    val isPrinterConnected = printerManager.state.value is PrinterConnectionState.Connected
                    if (isPrinterConnected) {
                        val bytes = EscPosReceiptBuilder.buildCheckerTicket(
                            receipt = detail,
                            paperSize = printerManager.paperSize.value,
                        )
                        val printRes = printerManager.printBytes(bytes)
                        _uiState.update {
                            it.copy(
                                isProcessingAction = false,
                                actionFeedback = if (printRes.isSuccess) {
                                    OrderActionFeedback(
                                        title = "Checker Terkirim",
                                        message = "Tiket checker ${order.orderNo} berhasil dicetak ke printer thermal.",
                                        isSuccess = true,
                                    )
                                } else {
                                    OrderActionFeedback(
                                        title = "Cetak Checker Gagal",
                                        message = printRes.exceptionOrNull()?.message ?: "Printer gagal mencetak.",
                                        isSuccess = false,
                                    )
                                },
                            )
                        }
                    } else {
                        _uiState.update {
                            it.copy(
                                isProcessingAction = false,
                                previewReceipt = detail,
                            )
                        }
                    }
                }
                is ApiResult.Error -> {
                    _uiState.update {
                        it.copy(
                            isProcessingAction = false,
                            actionFeedback = OrderActionFeedback(
                                title = "Gagal Memuat Data Cetak",
                                message = res.message,
                                isSuccess = false,
                            ),
                        )
                    }
                }
            }
        }
    }

    fun reprintOrderReceipt(order: PendingOrder) {
        viewModelScope.launch {
            _uiState.update { it.copy(isProcessingAction = true) }
            when (val res = reprintReceiptUseCase(order.id)) {
                is ApiResult.Success -> {
                    val detail = res.data
                    val isPrinterConnected = printerManager.state.value is PrinterConnectionState.Connected
                    if (isPrinterConnected) {
                        val bytes = EscPosReceiptBuilder.buildCustomerReceipt(
                            receipt = detail,
                            paperSize = printerManager.paperSize.value,
                        )
                        val printRes = printerManager.printBytes(bytes)
                        _uiState.update {
                            it.copy(
                                isProcessingAction = false,
                                previewReceipt = if (printRes.isFailure) detail else null,
                                actionFeedback = if (printRes.isSuccess) {
                                    OrderActionFeedback(
                                        title = "Struk Dicetak Ulang",
                                        message = "Struk ${order.orderNo} berhasil dicetak ulang & tercatat di log audit.",
                                        isSuccess = true,
                                    )
                                } else {
                                    OrderActionFeedback(
                                        title = "Printer Gagal Mencetak",
                                        message = printRes.exceptionOrNull()?.message
                                            ?: "Silakan periksa koneksi printer thermal.",
                                        isSuccess = false,
                                    )
                                },
                            )
                        }
                    } else {
                        _uiState.update {
                            it.copy(
                                isProcessingAction = false,
                                previewReceipt = detail,
                            )
                        }
                    }
                }
                is ApiResult.Error -> {
                    _uiState.update {
                        it.copy(
                            isProcessingAction = false,
                            actionFeedback = OrderActionFeedback(
                                title = "Cetak Ulang Gagal",
                                message = res.message,
                                isSuccess = false,
                            ),
                        )
                    }
                }
            }
        }
    }

    fun dismissPreviewReceipt() {
        _uiState.update { it.copy(previewReceipt = null) }
    }

    fun printPreviewReceiptNow(receipt: ReceiptDetail) {
        viewModelScope.launch {
            val bytes = EscPosReceiptBuilder.buildCustomerReceipt(
                receipt = receipt,
                paperSize = printerManager.paperSize.value,
            )
            val result = printerManager.printBytes(bytes)
            _uiState.update {
                it.copy(
                    actionFeedback = if (result.isSuccess) {
                        OrderActionFeedback(
                            title = "Struk Tercetak",
                            message = "Struk ${receipt.orderNo} berhasil dikirim ke printer thermal.",
                            isSuccess = true,
                        )
                    } else {
                        OrderActionFeedback(
                            title = "Printer Belum Tersambung",
                            message = result.exceptionOrNull()?.message
                                ?: "Hubungkan printer thermal terlebih dahulu lewat ikon Station.",
                            isSuccess = false,
                        )
                    },
                )
            }
        }
    }

    fun printPreviewCheckerNow(receipt: ReceiptDetail) {
        viewModelScope.launch {
            val bytes = EscPosReceiptBuilder.buildCheckerTicket(
                receipt = receipt,
                paperSize = printerManager.paperSize.value,
            )
            val result = printerManager.printBytes(bytes)
            _uiState.update {
                it.copy(
                    actionFeedback = if (result.isSuccess) {
                        OrderActionFeedback(
                            title = "Checker Tercetak",
                            message = "Tiket checker ${receipt.orderNo} berhasil dikirim ke printer thermal.",
                            isSuccess = true,
                        )
                    } else {
                        OrderActionFeedback(
                            title = "Printer Belum Tersambung",
                            message = result.exceptionOrNull()?.message
                                ?: "Hubungkan printer thermal terlebih dahulu lewat ikon Station.",
                            isSuccess = false,
                        )
                    },
                )
            }
        }
    }

    fun dismissActionFeedback() {
        _uiState.update { it.copy(actionFeedback = null) }
    }

    fun clearBannerError() {
        _uiState.update { it.copy(bannerError = null) }
    }
}
