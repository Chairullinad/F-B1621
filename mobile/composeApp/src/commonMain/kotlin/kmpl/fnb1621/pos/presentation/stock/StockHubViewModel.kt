package kmpl.fnb1621.pos.presentation.stock

import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import kmpl.fnb1621.pos.core.network.ApiResult
import kmpl.fnb1621.pos.core.printer.PairedThermalPrinter
import kmpl.fnb1621.pos.core.util.sanitizeDecimalInput
import kmpl.fnb1621.pos.domain.model.MenuStockEntry
import kmpl.fnb1621.pos.domain.model.MenuStockPageData
import kmpl.fnb1621.pos.domain.model.OutletIngredientStockItem
import kmpl.fnb1621.pos.domain.model.PrinterStationConfig
import kmpl.fnb1621.pos.domain.model.PrinterStationsPageData
import kmpl.fnb1621.pos.domain.model.StockRequestsPageData
import kmpl.fnb1621.pos.domain.model.WarehouseTransferEntry
import kmpl.fnb1621.pos.domain.model.WarehouseTransfersPageData
import kmpl.fnb1621.pos.domain.usecase.GetMenuStockUseCase
import kmpl.fnb1621.pos.domain.usecase.GetPrinterStationsUseCase
import kmpl.fnb1621.pos.domain.usecase.GetStockRequestsUseCase
import kmpl.fnb1621.pos.domain.usecase.GetWarehouseTransfersUseCase
import kmpl.fnb1621.pos.domain.usecase.RespondWarehouseTransferUseCase
import kmpl.fnb1621.pos.domain.usecase.SendIngredientStockRequestUseCase
import kmpl.fnb1621.pos.domain.usecase.ToggleMenuAvailabilityUseCase
import kmpl.fnb1621.pos.domain.usecase.UpdatePrinterStationUseCase
import kotlinx.coroutines.async
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch

data class StockActionFeedback(
    val title: String,
    val message: String,
    val isSuccess: Boolean,
    val detailLines: List<String> = emptyList(),
)

data class StockHubUiState(
    val activeSubTab: StockHubTab = StockHubTab.STOK_MENU,
    val showWastePanel: Boolean = false,
    // Tab 1: Stok Menu
    val menuStockData: MenuStockPageData? = null,
    val isLoadingMenuStock: Boolean = false,
    val menuSearchQuery: String = "",
    val togglingProductId: String? = null,
    // Tab 2: Kiriman Stok
    val transfersData: WarehouseTransfersPageData? = null,
    val isLoadingTransfers: Boolean = false,
    val transferSearchInput: String = "",
    val appliedTransferQuery: String = "",
    val transferDatePreset: TransferDatePreset? = TransferDatePreset.THIS_MONTH,
    val transferPageSize: Int = 10,
    val transferCurrentPage: Int = 1,
    val respondingTransferId: String? = null,
    val pendingReceiveTransfer: WarehouseTransferEntry? = null,
    val pendingRejectTransfer: WarehouseTransferEntry? = null,
    val selectedTransferDetail: WarehouseTransferEntry? = null,
    // Tab 3: Request Stok
    val requestsData: StockRequestsPageData? = null,
    val isLoadingRequests: Boolean = false,
    val requestSearchInput: String = "",
    val appliedRequestQuery: String = "",
    val requestFilter: RequestStockFilter = RequestStockFilter.BELOW_MIN,
    val requestQtyInputs: Map<String, String> = emptyMap(),
    val submittingRequestIngredientId: String? = null,
    val requestPageSize: Int = 10,
    val requestCurrentPage: Int = 1,
    // Tab 5: Printer Stations
    val printersData: PrinterStationsPageData? = null,
    val isLoadingPrinters: Boolean = false,
    val savingStationId: String? = null,
    val btPickerTargetStation: PrinterStationConfig? = null,
    // Umpan balik umum
    val bannerMessage: String? = null,
    val bannerIsError: Boolean = false,
    val actionFeedback: StockActionFeedback? = null,
)

class StockHubViewModel(
    private val getMenuStockUseCase: GetMenuStockUseCase,
    private val toggleMenuAvailabilityUseCase: ToggleMenuAvailabilityUseCase,
    private val getWarehouseTransfersUseCase: GetWarehouseTransfersUseCase,
    private val respondWarehouseTransferUseCase: RespondWarehouseTransferUseCase,
    private val getStockRequestsUseCase: GetStockRequestsUseCase,
    private val sendIngredientStockRequestUseCase: SendIngredientStockRequestUseCase,
    private val getPrinterStationsUseCase: GetPrinterStationsUseCase,
    private val updatePrinterStationUseCase: UpdatePrinterStationUseCase,
) : ViewModel() {

    private val _uiState = MutableStateFlow(StockHubUiState())
    val uiState: StateFlow<StockHubUiState> = _uiState.asStateFlow()

    init {
        loadAll()
    }

    fun selectSubTab(tab: StockHubTab, openWasteInsideOpname: Boolean = false) {
        _uiState.update {
            it.copy(
                activeSubTab = tab,
                showWastePanel = if (tab == StockHubTab.OPNAME) openWasteInsideOpname else false,
                bannerMessage = null,
            )
        }
        when (tab) {
            StockHubTab.STOK_MENU -> if (_uiState.value.menuStockData == null) loadMenuStock()
            StockHubTab.KIRIMAN_STOK -> if (_uiState.value.transfersData == null) loadTransfers()
            StockHubTab.REQUEST -> if (_uiState.value.requestsData == null) loadRequests()
            StockHubTab.PRINTER -> if (_uiState.value.printersData == null) loadPrinters()
            StockHubTab.OPNAME -> Unit
        }
    }

    fun setWastePanelVisible(visible: Boolean) {
        _uiState.update {
            it.copy(
                activeSubTab = StockHubTab.OPNAME,
                showWastePanel = visible,
            )
        }
    }

    fun loadAll() {
        viewModelScope.launch {
            _uiState.update {
                it.copy(
                    isLoadingMenuStock = true,
                    isLoadingTransfers = true,
                    isLoadingRequests = true,
                    isLoadingPrinters = true,
                    bannerMessage = null,
                )
            }
            val menuDef = async { getMenuStockUseCase() }
            val trfDef = async { getWarehouseTransfersUseCase() }
            val reqDef = async { getStockRequestsUseCase() }
            val prnDef = async { getPrinterStationsUseCase() }

            val menuRes = menuDef.await()
            val trfRes = trfDef.await()
            val reqRes = reqDef.await()
            val prnRes = prnDef.await()

            _uiState.update { prev ->
                val seededInputs = if (reqRes is ApiResult.Success) {
                    buildSeededRequestQtyMap(reqRes.data.ingredients, prev.requestQtyInputs)
                } else {
                    prev.requestQtyInputs
                }
                prev.copy(
                    menuStockData = (menuRes as? ApiResult.Success)?.data ?: prev.menuStockData,
                    isLoadingMenuStock = false,
                    transfersData = (trfRes as? ApiResult.Success)?.data ?: prev.transfersData,
                    isLoadingTransfers = false,
                    requestsData = (reqRes as? ApiResult.Success)?.data ?: prev.requestsData,
                    isLoadingRequests = false,
                    requestQtyInputs = seededInputs,
                    printersData = (prnRes as? ApiResult.Success)?.data ?: prev.printersData,
                    isLoadingPrinters = false,
                )
            }
        }
    }

    fun refreshActiveTab() {
        when (_uiState.value.activeSubTab) {
            StockHubTab.STOK_MENU -> loadMenuStock()
            StockHubTab.KIRIMAN_STOK -> loadTransfers()
            StockHubTab.REQUEST -> loadRequests()
            StockHubTab.PRINTER -> loadPrinters()
            StockHubTab.OPNAME -> Unit
        }
    }

    fun loadMenuStock() {
        viewModelScope.launch {
            _uiState.update { it.copy(isLoadingMenuStock = true, bannerMessage = null) }
            when (val res = getMenuStockUseCase()) {
                is ApiResult.Success -> {
                    _uiState.update { it.copy(menuStockData = res.data, isLoadingMenuStock = false) }
                }
                is ApiResult.Error -> {
                    _uiState.update {
                        it.copy(
                            isLoadingMenuStock = false,
                            bannerMessage = res.message,
                            bannerIsError = true,
                        )
                    }
                }
            }
        }
    }

    fun loadTransfers() {
        viewModelScope.launch {
            _uiState.update { it.copy(isLoadingTransfers = true, bannerMessage = null) }
            when (val res = getWarehouseTransfersUseCase()) {
                is ApiResult.Success -> {
                    _uiState.update { it.copy(transfersData = res.data, isLoadingTransfers = false) }
                }
                is ApiResult.Error -> {
                    _uiState.update {
                        it.copy(
                            isLoadingTransfers = false,
                            bannerMessage = res.message,
                            bannerIsError = true,
                        )
                    }
                }
            }
        }
    }

    fun loadRequests() {
        viewModelScope.launch {
            _uiState.update { it.copy(isLoadingRequests = true, bannerMessage = null) }
            when (val res = getStockRequestsUseCase()) {
                is ApiResult.Success -> {
                    _uiState.update { prev ->
                        prev.copy(
                            requestsData = res.data,
                            requestQtyInputs = buildSeededRequestQtyMap(res.data.ingredients, prev.requestQtyInputs),
                            isLoadingRequests = false,
                        )
                    }
                }
                is ApiResult.Error -> {
                    _uiState.update {
                        it.copy(
                            isLoadingRequests = false,
                            bannerMessage = res.message,
                            bannerIsError = true,
                        )
                    }
                }
            }
        }
    }

    fun loadPrinters() {
        viewModelScope.launch {
            _uiState.update { it.copy(isLoadingPrinters = true, bannerMessage = null) }
            when (val res = getPrinterStationsUseCase()) {
                is ApiResult.Success -> {
                    _uiState.update { it.copy(printersData = res.data, isLoadingPrinters = false) }
                }
                is ApiResult.Error -> {
                    _uiState.update {
                        it.copy(
                            isLoadingPrinters = false,
                            bannerMessage = res.message,
                            bannerIsError = true,
                        )
                    }
                }
            }
        }
    }

    // --- Tab 1: Stok Menu ---
    fun onMenuSearchQueryChanged(query: String) {
        _uiState.update { it.copy(menuSearchQuery = query) }
    }

    fun toggleMenuAvailability(item: MenuStockEntry, nextAvailable: Boolean) {
        if (_uiState.value.togglingProductId != null) return
        viewModelScope.launch {
            _uiState.update { it.copy(togglingProductId = item.id, bannerMessage = null) }
            when (val res = toggleMenuAvailabilityUseCase(item.id, nextAvailable)) {
                is ApiResult.Success -> {
                    _uiState.update { prev ->
                        val updatedItems = prev.menuStockData?.items?.map { current ->
                            if (current.id == item.id) {
                                current.copy(isAvailable = nextAvailable)
                            } else {
                                current
                            }
                        }
                        prev.copy(
                            togglingProductId = null,
                            menuStockData = if (updatedItems != null) {
                                prev.menuStockData?.copy(items = updatedItems)
                            } else {
                                prev.menuStockData
                            },
                            bannerMessage = res.data,
                            bannerIsError = false,
                        )
                    }
                    loadMenuStock()
                }
                is ApiResult.Error -> {
                    _uiState.update {
                        it.copy(
                            togglingProductId = null,
                            actionFeedback = StockActionFeedback(
                                title = "Gagal Mengubah Status Menu",
                                message = res.message,
                                isSuccess = false,
                            ),
                        )
                    }
                }
            }
        }
    }

    // --- Tab 2: Kiriman Stok ---
    fun onTransferSearchInputChanged(input: String) {
        _uiState.update { it.copy(transferSearchInput = input) }
    }

    fun applyTransferSearch() {
        _uiState.update {
            it.copy(
                appliedTransferQuery = it.transferSearchInput.trim(),
                transferCurrentPage = 1,
            )
        }
    }

    fun selectTransferDatePreset(preset: TransferDatePreset) {
        _uiState.update { prev ->
            val nextPreset = if (prev.transferDatePreset == preset) null else preset
            prev.copy(
                transferDatePreset = nextPreset,
                transferCurrentPage = 1,
            )
        }
    }

    fun changeTransferPageSize(size: Int) {
        _uiState.update { it.copy(transferPageSize = size, transferCurrentPage = 1) }
    }

    fun goToTransferPage(page: Int) {
        _uiState.update { it.copy(transferCurrentPage = page.coerceAtLeast(1)) }
    }

    fun openReceiveConfirmDialog(transfer: WarehouseTransferEntry) {
        _uiState.update { it.copy(pendingReceiveTransfer = transfer) }
    }

    fun dismissReceiveConfirmDialog() {
        _uiState.update { it.copy(pendingReceiveTransfer = null) }
    }

    fun openRejectDialog(transfer: WarehouseTransferEntry) {
        _uiState.update { it.copy(pendingRejectTransfer = transfer) }
    }

    fun dismissRejectDialog() {
        _uiState.update { it.copy(pendingRejectTransfer = null) }
    }

    fun openTransferDetailDialog(transfer: WarehouseTransferEntry) {
        _uiState.update { it.copy(selectedTransferDetail = transfer) }
    }

    fun dismissTransferDetailDialog() {
        _uiState.update { it.copy(selectedTransferDetail = null) }
    }

    fun confirmReceiveTransfer(transfer: WarehouseTransferEntry) {
        if (_uiState.value.respondingTransferId != null) return
        viewModelScope.launch {
            _uiState.update { it.copy(respondingTransferId = transfer.id) }
            when (val res = respondWarehouseTransferUseCase(transfer.id, decision = "received")) {
                is ApiResult.Success -> {
                    _uiState.update {
                        it.copy(
                            respondingTransferId = null,
                            pendingReceiveTransfer = null,
                            actionFeedback = StockActionFeedback(
                                title = "Barang Diterima",
                                message = res.data,
                                isSuccess = true,
                                detailLines = listOf("No. Mutasi: #${transfer.transferNo}", "Asal: ${transfer.sourceLabel}"),
                            ),
                        )
                    }
                    loadTransfers()
                    loadMenuStock()
                    loadRequests()
                }
                is ApiResult.Error -> {
                    _uiState.update {
                        it.copy(
                            respondingTransferId = null,
                            actionFeedback = StockActionFeedback(
                                title = "Gagal Menerima Barang",
                                message = res.message,
                                isSuccess = false,
                            ),
                        )
                    }
                }
            }
        }
    }

    fun confirmRejectTransfer(transfer: WarehouseTransferEntry, reason: String) {
        val cleanReason = reason.trim()
        if (cleanReason.length < 5) {
            _uiState.update {
                it.copy(
                    actionFeedback = StockActionFeedback(
                        title = "Alasan Kurang Jelas",
                        message = "Tuliskan alasan penolakan minimal 5 karakter.",
                        isSuccess = false,
                    ),
                )
            }
            return
        }
        if (_uiState.value.respondingTransferId != null) return
        viewModelScope.launch {
            _uiState.update { it.copy(respondingTransferId = transfer.id) }
            when (
                val res = respondWarehouseTransferUseCase(
                    transferId = transfer.id,
                    decision = "rejected",
                    rejectionReason = cleanReason,
                )
            ) {
                is ApiResult.Success -> {
                    _uiState.update {
                        it.copy(
                            respondingTransferId = null,
                            pendingRejectTransfer = null,
                            actionFeedback = StockActionFeedback(
                                title = "Kiriman Ditolak",
                                message = res.data,
                                isSuccess = true,
                                detailLines = listOf("No. Mutasi: #${transfer.transferNo}", "Alasan: $cleanReason"),
                            ),
                        )
                    }
                    loadTransfers()
                }
                is ApiResult.Error -> {
                    _uiState.update {
                        it.copy(
                            respondingTransferId = null,
                            actionFeedback = StockActionFeedback(
                                title = "Gagal Menolak Kiriman",
                                message = res.message,
                                isSuccess = false,
                            ),
                        )
                    }
                }
            }
        }
    }

    // --- Tab 3: Request Stok ---
    fun onRequestSearchInputChanged(input: String) {
        _uiState.update { it.copy(requestSearchInput = input) }
    }

    fun applyRequestSearch() {
        _uiState.update {
            it.copy(
                appliedRequestQuery = it.requestSearchInput.trim(),
                requestCurrentPage = 1,
            )
        }
    }

    fun selectRequestFilter(filter: RequestStockFilter) {
        _uiState.update { it.copy(requestFilter = filter, requestCurrentPage = 1) }
    }

    fun onRequestQtyChanged(ingredientId: String, raw: String) {
        val cleaned = sanitizeDecimalInput(raw)
        _uiState.update { prev ->
            val next = prev.requestQtyInputs.toMutableMap()
            next[ingredientId] = cleaned
            prev.copy(requestQtyInputs = next)
        }
    }

    fun changeRequestPageSize(size: Int) {
        _uiState.update { it.copy(requestPageSize = size, requestCurrentPage = 1) }
    }

    fun goToRequestPage(page: Int) {
        _uiState.update { it.copy(requestCurrentPage = page.coerceAtLeast(1)) }
    }

    fun submitQuickStockRequest(item: OutletIngredientStockItem) {
        if (_uiState.value.submittingRequestIngredientId != null) return
        val rawQty = _uiState.value.requestQtyInputs[item.id] ?: defaultSuggestedRequestQty(item)
        val qty = rawQty.replace(',', '.').toDoubleOrNull()
        if (qty == null || qty <= 0.0) {
            _uiState.update {
                it.copy(
                    actionFeedback = StockActionFeedback(
                        title = "Kuantitas Tidak Valid",
                        message = "Masukkan jumlah permintaan ${item.name} lebih dari 0 ${item.unit}.",
                        isSuccess = false,
                    ),
                )
            }
            return
        }

        viewModelScope.launch {
            _uiState.update { it.copy(submittingRequestIngredientId = item.id) }
            val priority = if (item.isBelowMinStock) "urgent" else "normal"
            when (
                val res = sendIngredientStockRequestUseCase(
                    outletIngredientId = item.id,
                    qtyRequested = qty,
                    priority = priority,
                    notes = "Request cepat dari aplikasi kasir mobile",
                )
            ) {
                is ApiResult.Success -> {
                    _uiState.update {
                        it.copy(
                            submittingRequestIngredientId = null,
                            actionFeedback = StockActionFeedback(
                                title = "Request Terkirim ke Gudang",
                                message = res.data,
                                isSuccess = true,
                                detailLines = listOf(
                                    "Bahan: ${item.name}",
                                    "Jumlah Diminta: ${formatStockQuantity(qty)} ${item.unit}",
                                ),
                            ),
                        )
                    }
                    loadRequests()
                }
                is ApiResult.Error -> {
                    _uiState.update {
                        it.copy(
                            submittingRequestIngredientId = null,
                            actionFeedback = StockActionFeedback(
                                title = "Gagal Mengirim Request",
                                message = res.message,
                                isSuccess = false,
                            ),
                        )
                    }
                }
            }
        }
    }

    // --- Tab 5: Printer Stations ---
    fun toggleStationActive(station: PrinterStationConfig, active: Boolean) {
        persistStationUpdate(
            station = station.copy(isActive = active),
            successTitle = if (active) "Station Diaktifkan" else "Station Dinonaktifkan",
        )
    }

    fun cycleStationPaperSize(station: PrinterStationConfig) {
        val nextSize = if (station.paperSize == "58mm") "80mm" else "58mm"
        persistStationUpdate(
            station = station.copy(paperSize = nextSize),
            successTitle = null,
        )
    }

    fun cycleStationTemplate(station: PrinterStationConfig) {
        val nextTemplate = if (station.printTemplate == "standard") "compact" else "standard"
        persistStationUpdate(
            station = station.copy(printTemplate = nextTemplate),
            successTitle = null,
        )
    }

    fun openBtPickerForStation(station: PrinterStationConfig) {
        _uiState.update { it.copy(btPickerTargetStation = station) }
    }

    fun dismissBtPickerForStation() {
        _uiState.update { it.copy(btPickerTargetStation = null) }
    }

    fun bindBluetoothDeviceToStation(station: PrinterStationConfig, printer: PairedThermalPrinter) {
        persistStationUpdate(
            station = station.copy(btDeviceId = printer.macAddress, btDeviceName = printer.name),
            successTitle = "Perangkat Bluetooth Disimpan",
            closePicker = true,
        )
    }

    fun unbindBluetoothDeviceFromStation(station: PrinterStationConfig) {
        persistStationUpdate(
            station = station.copy(btDeviceId = null, btDeviceName = null),
            successTitle = "Perangkat Bluetooth Dilepas",
            closePicker = true,
        )
    }

    private fun persistStationUpdate(
        station: PrinterStationConfig,
        successTitle: String?,
        closePicker: Boolean = false,
    ) {
        if (_uiState.value.savingStationId != null) return
        viewModelScope.launch {
            _uiState.update { it.copy(savingStationId = station.id) }
            when (
                val res = updatePrinterStationUseCase(
                    id = station.id,
                    stationName = station.stationName,
                    stationRole = station.stationRole,
                    paperSize = station.paperSize,
                    printTemplate = station.printTemplate,
                    btDeviceId = station.btDeviceId,
                    btDeviceName = station.btDeviceName,
                    isActive = station.isActive,
                )
            ) {
                is ApiResult.Success -> {
                    _uiState.update { prev ->
                        val updatedStations = prev.printersData?.stations?.map {
                            if (it.id == station.id) station else it
                        }
                        prev.copy(
                            savingStationId = null,
                            btPickerTargetStation = if (closePicker) null else prev.btPickerTargetStation,
                            printersData = if (updatedStations != null) {
                                prev.printersData?.copy(stations = updatedStations)
                            } else {
                                prev.printersData
                            },
                            bannerMessage = if (successTitle == null) res.data else null,
                            bannerIsError = false,
                            actionFeedback = successTitle?.let {
                                StockActionFeedback(
                                    title = it,
                                    message = res.data,
                                    isSuccess = true,
                                    detailLines = listOf("Station: ${station.stationName}"),
                                )
                            },
                        )
                    }
                }
                is ApiResult.Error -> {
                    _uiState.update {
                        it.copy(
                            savingStationId = null,
                            actionFeedback = StockActionFeedback(
                                title = "Gagal Menyimpan Station",
                                message = res.message,
                                isSuccess = false,
                            ),
                        )
                    }
                }
            }
        }
    }

    fun dismissBanner() {
        _uiState.update { it.copy(bannerMessage = null) }
    }

    fun dismissActionFeedback() {
        _uiState.update { it.copy(actionFeedback = null) }
    }

    private fun buildSeededRequestQtyMap(
        ingredients: List<OutletIngredientStockItem>,
        existing: Map<String, String>,
    ): Map<String, String> {
        val next = existing.toMutableMap()
        ingredients.forEach { item ->
            if (!next.containsKey(item.id)) {
                next[item.id] = defaultSuggestedRequestQty(item)
            }
        }
        return next
    }
}
