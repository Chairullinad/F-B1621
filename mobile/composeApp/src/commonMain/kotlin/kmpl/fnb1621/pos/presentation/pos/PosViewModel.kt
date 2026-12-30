package kmpl.fnb1621.pos.presentation.pos

import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import kmpl.fnb1621.pos.core.network.ApiResult
import kmpl.fnb1621.pos.core.printer.EscPosReceiptBuilder
import kmpl.fnb1621.pos.core.printer.PaperSize
import kmpl.fnb1621.pos.core.printer.ThermalPrinterManager
import kmpl.fnb1621.pos.core.util.formatRupiah
import kmpl.fnb1621.pos.core.util.sanitizeIntegerInput
import kmpl.fnb1621.pos.domain.model.CartItem
import kmpl.fnb1621.pos.domain.model.CartTotalsBreakdown
import kmpl.fnb1621.pos.domain.model.DiningTable
import kmpl.fnb1621.pos.domain.model.DiscountType
import kmpl.fnb1621.pos.domain.model.MenuProduct
import kmpl.fnb1621.pos.domain.model.OpenBillAppendTarget
import kmpl.fnb1621.pos.domain.model.OrderType
import kmpl.fnb1621.pos.domain.model.PaymentMethod
import kmpl.fnb1621.pos.domain.model.PendingOrder
import kmpl.fnb1621.pos.domain.model.PosCatalog
import kmpl.fnb1621.pos.domain.model.ProductAddonGroup
import kmpl.fnb1621.pos.domain.model.ReceiptDetail
import kmpl.fnb1621.pos.domain.model.SelectedAddonSummary
import kmpl.fnb1621.pos.domain.model.ShiftDraft
import kmpl.fnb1621.pos.domain.usecase.AppendOpenBillUseCase
import kmpl.fnb1621.pos.domain.usecase.CalculateCartTotalsUseCase
import kmpl.fnb1621.pos.domain.usecase.GetPosCatalogUseCase
import kmpl.fnb1621.pos.domain.usecase.GetPosOrdersUseCase
import kmpl.fnb1621.pos.domain.usecase.GetReceiptDetailUseCase
import kmpl.fnb1621.pos.domain.usecase.GetShiftHandoverUseCase
import kmpl.fnb1621.pos.domain.usecase.PayPendingOrderUseCase
import kmpl.fnb1621.pos.domain.usecase.SaveShiftHandoverUseCase
import kmpl.fnb1621.pos.domain.usecase.SubmitPosOrderUseCase
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch
import kotlin.random.Random

enum class PosPhoneTab { MENU, CART, ORDERS }
enum class PosPaymentQuickPreset { NONE, EXACT, NOMINAL_50K, NOMINAL_100K, CUSTOM, QRIS, SPLIT }

data class AddonSelectionDraft(
    val product: MenuProduct,
    val groups: List<ProductAddonGroup>,
    val selectedOptionIdsByGroup: Map<String, Set<String>>,
    val qty: Int = 1,
    val note: String = "",
)

data class CheckoutTarget(
    val isPendingOrder: Boolean,
    val pendingOrder: PendingOrder? = null,
    val breakdown: CartTotalsBreakdown,
    val itemSummaryLines: List<Triple<Int, String, Long>>,
    val headerCode: String,
    val destinationLabel: String,
    val customerLabel: String,
)

data class PosUiState(
    val catalog: PosCatalog? = null,
    val pendingOrders: List<PendingOrder> = emptyList(),
    val recentOrders: List<PendingOrder> = emptyList(),
    val selectedCategoryId: String = "all",
    val searchQuery: String = "",
    val phoneTab: PosPhoneTab = PosPhoneTab.MENU,
    val orderType: OrderType = OrderType.TAKEAWAY,
    val selectedTable: DiningTable? = null,
    val customerName: String = "",
    val cartItems: List<CartItem> = emptyList(),
    val discountType: DiscountType = DiscountType.NONE,
    val discountValueInput: String = "",
    val discountReason: String = "",
    val cartTotals: CartTotalsBreakdown = CartTotalsBreakdown(0L, 0L, 0L, 0L, 0L),

    val addonDraft: AddonSelectionDraft? = null,
    val showTablePicker: Boolean = false,
    val showDiscountDialog: Boolean = false,

    val showOpenShiftDialog: Boolean = false,
    val openShiftCashInput: String = "",
    val openShiftCashierName: String = "",
    val openShiftStaffNames: List<String> = emptyList(),
    val openShiftDraftCache: ShiftDraft? = null,
    val isOpeningShift: Boolean = false,
    val openShiftError: String? = null,

    val checkoutTarget: CheckoutTarget? = null,
    val appendTarget: OpenBillAppendTarget? = null,
    val paymentMethod: PaymentMethod = PaymentMethod.CASH,
    val quickPreset: PosPaymentQuickPreset = PosPaymentQuickPreset.EXACT,
    val customCashInput: String = "",
    val splitCashAmountInput: String = "",
    val splitCashReceivedInput: String = "",
    val lastAppendedMessage: String? = null,

    val isLoading: Boolean = false,
    val isSubmitting: Boolean = false,
    val feedbackMessage: String? = null,
    val isError: Boolean = false,

    val successReceipt: ReceiptDetail? = null,
    val previewReceipt: ReceiptDetail? = null,
    val activeIdempotencyKey: String = newIdempotencyKey(),
)

private fun newIdempotencyKey(): String =
    "kmp-${Random.nextLong(100_000_000L, 999_999_999L)}-${Random.nextInt(1000, 9999)}"

class PosViewModel(
    private val getPosCatalogUseCase: GetPosCatalogUseCase,
    private val getPosOrdersUseCase: GetPosOrdersUseCase,
    private val calculateCartTotalsUseCase: CalculateCartTotalsUseCase,
    private val submitPosOrderUseCase: SubmitPosOrderUseCase,
    private val appendOpenBillUseCase: AppendOpenBillUseCase,
    private val payPendingOrderUseCase: PayPendingOrderUseCase,
    private val getReceiptDetailUseCase: GetReceiptDetailUseCase,
    private val getShiftHandoverUseCase: GetShiftHandoverUseCase,
    private val saveShiftHandoverUseCase: SaveShiftHandoverUseCase,
    private val printerManager: ThermalPrinterManager,
) : ViewModel() {
    private val _uiState = MutableStateFlow(PosUiState())
    val uiState: StateFlow<PosUiState> = _uiState.asStateFlow()
    val paperSize: StateFlow<PaperSize> = printerManager.paperSize

    fun selectPaperSize(size: PaperSize) {
        printerManager.setPaperSize(size)
        viewModelScope.launch {
            printerManager.persistPaperSize(size)
        }
    }

    init {
        loadPosData()
    }

    fun loadPosData() {
        viewModelScope.launch {
            _uiState.update { it.copy(isLoading = true, feedbackMessage = null) }
            val catalogRes = getPosCatalogUseCase()
            val ordersRes = getPosOrdersUseCase()

            when (catalogRes) {
                is ApiResult.Success -> {
                    val ordersPair = (ordersRes as? ApiResult.Success)?.data
                    val isShiftClosed = !catalogRes.data.outlet.isShiftOpen
                    _uiState.update { current ->
                        val nextState = current.copy(
                            isLoading = false,
                            catalog = catalogRes.data,
                            pendingOrders = ordersPair?.first ?: current.pendingOrders,
                            recentOrders = ordersPair?.second ?: current.recentOrders,
                            selectedTable = current.selectedTable ?: catalogRes.data.tables.firstOrNull(),
                            showOpenShiftDialog = if (isShiftClosed) true else false,
                        )
                        recalculateCart(nextState)
                    }
                    if (isShiftClosed) {
                        preloadOpenShiftDraft()
                    }
                }
                is ApiResult.Error -> {
                    _uiState.update {
                        it.copy(
                            isLoading = false,
                            feedbackMessage = catalogRes.message,
                            isError = true,
                        )
                    }
                }
            }
        }
    }

    fun refreshOrdersOnly() {
        viewModelScope.launch {
            when (val res = getPosOrdersUseCase()) {
                is ApiResult.Success -> {
                    _uiState.update {
                        it.copy(
                            pendingOrders = res.data.first,
                            recentOrders = res.data.second,
                        )
                    }
                }
                is ApiResult.Error -> {
                    _uiState.update { it.copy(feedbackMessage = res.message, isError = true) }
                }
            }
        }
    }

    fun selectCategory(categoryId: String) {
        _uiState.update { it.copy(selectedCategoryId = categoryId) }
    }

    fun updateSearchQuery(query: String) {
        _uiState.update { it.copy(searchQuery = query) }
    }

    fun selectPhoneTab(tab: PosPhoneTab) {
        _uiState.update { it.copy(phoneTab = tab) }
    }

    fun setOrderType(type: OrderType) {
        _uiState.update { current ->
            val defaultTable = current.selectedTable ?: current.catalog?.tables?.firstOrNull()
            current.copy(orderType = type, selectedTable = defaultTable)
        }
    }

    fun selectTable(table: DiningTable) {
        _uiState.update {
            it.copy(
                orderType = OrderType.DINE_IN,
                selectedTable = table,
                showTablePicker = false,
            )
        }
    }

    fun setShowTablePicker(show: Boolean) {
        _uiState.update { it.copy(showTablePicker = show) }
    }

    fun updateCustomerName(name: String) {
        _uiState.update { it.copy(customerName = name) }
    }

    fun setShowDiscountDialog(show: Boolean) {
        _uiState.update { it.copy(showDiscountDialog = show) }
    }

    fun applyDiscount(type: DiscountType, valueStr: String, reason: String) {
        _uiState.update { current ->
            val updated = current.copy(
                discountType = type,
                discountValueInput = valueStr,
                discountReason = reason,
                showDiscountDialog = false,
            )
            recalculateCart(updated)
        }
    }

    fun onProductClicked(product: MenuProduct) {
        if (!product.isAvailable) {
            _uiState.update {
                it.copy(feedbackMessage = "Menu \"${product.name}\" sedang habis.", isError = true)
            }
            return
        }
        val groups = _uiState.value.catalog?.addonsByProduct?.get(product.id).orEmpty()
        if (groups.isEmpty()) {
            addCartItemInternal(product = product, selectedAddons = emptyList(), qty = 1, note = "")
            return
        }
        val initialSelections = groups.associate { g ->
            val defaultSet = if (g.isRequired && g.selectionType == "single") {
                val firstAvail = g.options.firstOrNull { it.isAvailable }
                if (firstAvail != null) setOf(firstAvail.id) else emptySet()
            } else {
                emptySet()
            }
            g.id to defaultSet
        }
        _uiState.update {
            it.copy(
                addonDraft = AddonSelectionDraft(
                    product = product,
                    groups = groups,
                    selectedOptionIdsByGroup = initialSelections,
                ),
            )
        }
    }

    fun toggleAddonOption(group: ProductAddonGroup, optionId: String) {
        val draft = _uiState.value.addonDraft ?: return
        val currentSet = draft.selectedOptionIdsByGroup[group.id].orEmpty()
        val nextSet = if (group.selectionType == "single") {
            setOf(optionId)
        } else {
            if (currentSet.contains(optionId)) {
                currentSet - optionId
            } else {
                val limit = group.maxSelect
                if (limit != null && currentSet.size >= limit) {
                    currentSet
                } else {
                    currentSet + optionId
                }
            }
        }
        _uiState.update {
            it.copy(
                addonDraft = draft.copy(
                    selectedOptionIdsByGroup = draft.selectedOptionIdsByGroup + (group.id to nextSet),
                ),
            )
        }
    }

    fun updateAddonDraftQty(delta: Int) {
        val draft = _uiState.value.addonDraft ?: return
        val nextQty = (draft.qty + delta).coerceIn(1, 99)
        _uiState.update { it.copy(addonDraft = draft.copy(qty = nextQty)) }
    }

    fun updateAddonDraftNote(note: String) {
        val draft = _uiState.value.addonDraft ?: return
        _uiState.update { it.copy(addonDraft = draft.copy(note = note)) }
    }

    fun dismissAddonDialog() {
        _uiState.update { it.copy(addonDraft = null) }
    }

    fun confirmAddonSelection() {
        val draft = _uiState.value.addonDraft ?: return
        for (group in draft.groups) {
            val selected = draft.selectedOptionIdsByGroup[group.id].orEmpty()
            if (group.isRequired && selected.isEmpty()) {
                _uiState.update {
                    it.copy(
                        feedbackMessage = "Wajib pilih salah satu pada \"${group.name}\".",
                        isError = true,
                    )
                }
                return
            }
        }
        val selectedSummaries = draft.groups.flatMap { group ->
            val selectedIds = draft.selectedOptionIdsByGroup[group.id].orEmpty()
            group.options
                .filter { selectedIds.contains(it.id) }
                .map { opt ->
                    SelectedAddonSummary(
                        optionId = opt.id,
                        groupName = group.name,
                        optionName = opt.name,
                        priceDelta = opt.priceDelta,
                    )
                }
        }
        addCartItemInternal(
            product = draft.product,
            selectedAddons = selectedSummaries,
            qty = draft.qty,
            note = draft.note,
        )
        _uiState.update { it.copy(addonDraft = null) }
    }

    private fun addCartItemInternal(
        product: MenuProduct,
        selectedAddons: List<SelectedAddonSummary>,
        qty: Int,
        note: String,
    ) {
        val addonKey = selectedAddons.map { it.optionId }.sorted().joinToString(",")
        val cartKey = "${product.id}|$addonKey|${note.trim()}"
        _uiState.update { current ->
            val existingIdx = current.cartItems.indexOfFirst { it.cartKey == cartKey }
            val nextItems = if (existingIdx >= 0) {
                current.cartItems.mapIndexed { idx, item ->
                    if (idx == existingIdx) item.copy(qty = item.qty + qty) else item
                }
            } else {
                current.cartItems + CartItem(
                    cartKey = cartKey,
                    product = product,
                    qty = qty,
                    note = note.trim(),
                    selectedAddons = selectedAddons,
                )
            }
            recalculateCart(
                current.copy(
                    cartItems = nextItems,
                    feedbackMessage = null,
                ),
            )
        }
    }

    fun updateCartItemQty(cartKey: String, delta: Int) {
        _uiState.update { current ->
            val nextItems = current.cartItems.mapNotNull { item ->
                if (item.cartKey != cartKey) item
                else {
                    val newQty = item.qty + delta
                    if (newQty <= 0) null else item.copy(qty = newQty)
                }
            }
            recalculateCart(current.copy(cartItems = nextItems))
        }
    }

    fun clearCart() {
        _uiState.update { current ->
            recalculateCart(
                current.copy(
                    cartItems = emptyList(),
                    discountType = DiscountType.NONE,
                    discountValueInput = "",
                    discountReason = "",
                    customerName = "",
                    activeIdempotencyKey = newIdempotencyKey(),
                ),
            )
        }
    }

    private fun recalculateCart(state: PosUiState): PosUiState {
        val taxConfig = state.catalog?.outlet?.taxConfig
            ?: kmpl.fnb1621.pos.domain.model.TaxAndServiceConfig()
        val discValue = state.discountValueInput.filter { it.isDigit() }.toLongOrNull() ?: 0L
        val totals = calculateCartTotalsUseCase(
            items = state.cartItems,
            discountType = state.discountType,
            discountValue = discValue,
            taxConfig = taxConfig,
        )
        return state.copy(cartTotals = totals)
    }

    fun openCheckoutFromCart() {
        val current = _uiState.value
        if (current.catalog != null && !current.catalog.outlet.isShiftOpen) {
            openShiftDialog()
            return
        }
        if (current.cartItems.isEmpty()) {
            _uiState.update {
                it.copy(feedbackMessage = "Keranjang masih kosong. Pilih minimal 1 menu.", isError = true)
            }
            return
        }
        val destLabel = if (current.orderType == OrderType.DINE_IN) {
            current.selectedTable?.name ?: "Pilih Meja"
        } else {
            OrderType.TAKEAWAY.label
        }
        val custLabel = current.customerName.trim().ifEmpty {
            if (current.orderType == OrderType.DINE_IN) current.selectedTable?.name ?: "Pelanggan"
            else "Walk-In Customer"
        }
        val target = CheckoutTarget(
            isPendingOrder = false,
            pendingOrder = null,
            breakdown = current.cartTotals,
            itemSummaryLines = current.cartItems.map { item ->
                val addonText = if (item.selectedAddons.isNotEmpty()) {
                    " (${item.selectedAddons.joinToString(", ") { it.optionName }})"
                } else ""
                Triple(item.qty, "${item.product.name}$addonText", item.lineTotal)
            },
            headerCode = "Order Baru",
            destinationLabel = destLabel,
            customerLabel = custLabel,
        )
        _uiState.update {
            it.copy(
                checkoutTarget = target,
                paymentMethod = PaymentMethod.CASH,
                quickPreset = PosPaymentQuickPreset.EXACT,
                customCashInput = "",
                feedbackMessage = null,
            )
        }
    }

    fun openCheckoutFromPendingOrder(order: PendingOrder) {
        val target = CheckoutTarget(
            isPendingOrder = true,
            pendingOrder = order,
            breakdown = CartTotalsBreakdown(
                subtotal = order.subtotal,
                discount = order.discount,
                serviceAmount = order.serviceAmount,
                taxAmount = order.taxAmount,
                total = order.total,
            ),
            itemSummaryLines = order.items.map {
                Triple(it.qty, it.productName, it.lineTotal)
            },
            headerCode = "#${order.orderNo}",
            destinationLabel = order.tableName,
            customerLabel = order.customerName?.takeIf { it.isNotBlank() } ?: order.tableName,
        )
        _uiState.update {
            it.copy(
                checkoutTarget = target,
                paymentMethod = order.paymentChoice,
                quickPreset = if (order.paymentChoice == PaymentMethod.QRIS) {
                    PosPaymentQuickPreset.QRIS
                } else {
                    PosPaymentQuickPreset.EXACT
                },
                customCashInput = "",
                feedbackMessage = null,
            )
        }
    }

    fun closeCheckout() {
        _uiState.update { it.copy(checkoutTarget = null) }
    }

    fun startAppendOpenBill(target: OpenBillAppendTarget) {
        _uiState.update {
            recalculateCart(
                it.copy(
                    appendTarget = target,
                    checkoutTarget = null,
                    phoneTab = PosPhoneTab.MENU,
                    cartItems = emptyList(),
                    discountType = DiscountType.NONE,
                    discountValueInput = "",
                    discountReason = "",
                    feedbackMessage = null,
                    lastAppendedMessage = null,
                ),
            )
        }
        if (_uiState.value.catalog == null) {
            loadPosData()
        }
    }

    fun cancelAppendOpenBill() {
        _uiState.update {
            recalculateCart(
                it.copy(
                    appendTarget = null,
                    cartItems = emptyList(),
                    feedbackMessage = null,
                ),
            )
        }
    }

    fun clearLastAppendedMessage() {
        _uiState.update { it.copy(lastAppendedMessage = null) }
    }

    fun submitAppendOpenBill() {
        val current = _uiState.value
        val target = current.appendTarget ?: return
        if (current.isSubmitting) return
        if (current.cartItems.isEmpty()) {
            _uiState.update {
                it.copy(
                    feedbackMessage = "Pilih minimal 1 menu untuk ditambahkan ke Open Bill #${target.orderNo}.",
                    isError = true,
                )
            }
            return
        }
        viewModelScope.launch {
            _uiState.update { it.copy(isSubmitting = true, feedbackMessage = null) }
            when (
                val res = appendOpenBillUseCase(
                    orderId = target.orderId,
                    expectedVersion = target.expectedVersion,
                    cartItems = current.cartItems,
                )
            ) {
                is ApiResult.Success -> {
                    val msg = res.data.message.ifBlank {
                        "Item berhasil ditambahkan ke Open Bill #${target.orderNo}."
                    }
                    _uiState.update {
                        recalculateCart(
                            it.copy(
                                isSubmitting = false,
                                appendTarget = null,
                                cartItems = emptyList(),
                                phoneTab = PosPhoneTab.MENU,
                                feedbackMessage = msg,
                                lastAppendedMessage = msg,
                                isError = false,
                            ),
                        )
                    }
                    refreshOrdersOnly()
                }
                is ApiResult.Error -> {
                    _uiState.update {
                        it.copy(isSubmitting = false, feedbackMessage = res.message, isError = true)
                    }
                }
            }
        }
    }

    fun selectQuickPayment(preset: PosPaymentQuickPreset) {
        _uiState.update {
            val total = it.checkoutTarget?.breakdown?.total ?: it.cartTotals.total
            val nextMethod = when (preset) {
                PosPaymentQuickPreset.QRIS -> PaymentMethod.QRIS
                PosPaymentQuickPreset.SPLIT -> PaymentMethod.SPLIT
                else -> PaymentMethod.CASH
            }
            val defaultSplitCash = if (preset == PosPaymentQuickPreset.SPLIT && it.splitCashAmountInput.isBlank()) {
                (total / 2L).toString()
            } else {
                it.splitCashAmountInput
            }
            val defaultSplitRecv = if (preset == PosPaymentQuickPreset.SPLIT && it.splitCashReceivedInput.isBlank()) {
                defaultSplitCash
            } else {
                it.splitCashReceivedInput
            }
            it.copy(
                quickPreset = preset,
                paymentMethod = nextMethod,
                splitCashAmountInput = defaultSplitCash,
                splitCashReceivedInput = defaultSplitRecv,
                feedbackMessage = null,
            )
        }
    }

    fun updateCustomCashInput(raw: String) {
        val digitsOnly = sanitizeIntegerInput(raw)
        _uiState.update {
            it.copy(
                quickPreset = PosPaymentQuickPreset.CUSTOM,
                paymentMethod = PaymentMethod.CASH,
                customCashInput = digitsOnly,
            )
        }
    }

    fun updateSplitCashAmountInput(raw: String) {
        val digitsOnly = sanitizeIntegerInput(raw)
        _uiState.update {
            it.copy(
                quickPreset = PosPaymentQuickPreset.SPLIT,
                paymentMethod = PaymentMethod.SPLIT,
                splitCashAmountInput = digitsOnly,
                splitCashReceivedInput = digitsOnly,
            )
        }
    }

    fun updateSplitCashReceivedInput(raw: String) {
        val digitsOnly = sanitizeIntegerInput(raw)
        _uiState.update {
            it.copy(
                quickPreset = PosPaymentQuickPreset.SPLIT,
                paymentMethod = PaymentMethod.SPLIT,
                splitCashReceivedInput = digitsOnly,
            )
        }
    }

    fun resolveEnteredAmountReceived(total: Long, state: PosUiState = _uiState.value): Long =
        when (state.quickPreset) {
            PosPaymentQuickPreset.EXACT -> total
            PosPaymentQuickPreset.NOMINAL_50K -> 50_000L
            PosPaymentQuickPreset.NOMINAL_100K -> 100_000L
            PosPaymentQuickPreset.CUSTOM -> state.customCashInput.toLongOrNull() ?: 0L
            PosPaymentQuickPreset.QRIS -> total
            PosPaymentQuickPreset.SPLIT -> total
            PosPaymentQuickPreset.NONE -> 0L
        }

    fun submitAsOpenBill() {
        val current = _uiState.value
        if (current.isSubmitting) return
        if (current.catalog != null && !current.catalog.outlet.isShiftOpen) {
            openShiftDialog()
            return
        }
        val custName = current.customerName.trim().ifEmpty {
            if (current.orderType == OrderType.DINE_IN) current.selectedTable?.name ?: "Meja"
            else "Walk-In Customer"
        }
        viewModelScope.launch {
            _uiState.update { it.copy(isSubmitting = true, feedbackMessage = null) }
            val discVal = current.discountValueInput.filter { it.isDigit() }.toLongOrNull() ?: 0L
            val res = submitPosOrderUseCase(
                mode = "open_bill",
                orderType = current.orderType,
                customerName = custName,
                table = if (current.orderType == OrderType.DINE_IN) current.selectedTable else null,
                cartItems = current.cartItems,
                discountType = current.discountType,
                discountValue = discVal,
                discountReason = current.discountReason,
                paymentMethod = PaymentMethod.CASH,
                amountReceived = 0L,
                idempotencyKey = current.activeIdempotencyKey,
            )
            when (res) {
                is ApiResult.Success -> {
                    _uiState.update {
                        recalculateCart(
                            it.copy(
                                isSubmitting = false,
                                cartItems = emptyList(),
                                customerName = "",
                                discountType = DiscountType.NONE,
                                discountValueInput = "",
                                discountReason = "",
                                activeIdempotencyKey = newIdempotencyKey(),
                                feedbackMessage = res.data.message.ifBlank {
                                    "Open Bill #${res.data.orderNo} berhasil dibuat."
                                },
                                isError = false,
                            ),
                        )
                    }
                    refreshOrdersOnly()
                }
                is ApiResult.Error -> {
                    _uiState.update {
                        it.copy(isSubmitting = false, feedbackMessage = res.message, isError = true)
                    }
                }
            }
        }
    }

    fun processCheckoutPayment() {
        val current = _uiState.value
        val target = current.checkoutTarget ?: return
        if (current.isSubmitting) return

        val total = target.breakdown.total
        val amountReceived = resolveEnteredAmountReceived(total, current)
        val splitCashAmount = if (current.paymentMethod == PaymentMethod.SPLIT) {
            (current.splitCashAmountInput.toLongOrNull() ?: 0L).coerceIn(0L, total)
        } else {
            null
        }
        val splitQrisAmount = if (splitCashAmount != null) {
            (total - splitCashAmount).coerceAtLeast(0L)
        } else {
            null
        }
        val splitCashReceived = if (splitCashAmount != null) {
            current.splitCashReceivedInput.toLongOrNull() ?: splitCashAmount
        } else {
            null
        }

        if (current.paymentMethod == PaymentMethod.CASH && amountReceived < total) {
            _uiState.update {
                it.copy(
                    feedbackMessage = "Nominal uang diterima kurang dari total tagihan.",
                    isError = true,
                )
            }
            return
        }
        if (
            current.paymentMethod == PaymentMethod.SPLIT &&
            (splitCashAmount == null ||
                splitQrisAmount == null ||
                splitCashAmount <= 0L ||
                splitQrisAmount <= 0L ||
                (splitCashReceived ?: 0L) < splitCashAmount)
        ) {
            _uiState.update {
                it.copy(
                    feedbackMessage = "Nominal Split Tunai + QRIS tidak valid atau uang tunai kurang.",
                    isError = true,
                )
            }
            return
        }

        viewModelScope.launch {
            _uiState.update { it.copy(isSubmitting = true, feedbackMessage = null) }
            if (target.isPendingOrder && target.pendingOrder != null) {
                val payRes = payPendingOrderUseCase(
                    orderId = target.pendingOrder.id,
                    expectedVersion = target.pendingOrder.version,
                    method = current.paymentMethod,
                    amountReceived = amountReceived,
                    splitCashAmount = splitCashAmount,
                    splitCashReceived = splitCashReceived,
                    splitQrisAmount = splitQrisAmount,
                )
                when (payRes) {
                    is ApiResult.Success -> {
                        _uiState.update {
                            it.copy(
                                isSubmitting = false,
                                checkoutTarget = null,
                                successReceipt = payRes.data,
                            )
                        }
                        refreshOrdersOnly()
                    }
                    is ApiResult.Error -> {
                        _uiState.update {
                            it.copy(isSubmitting = false, feedbackMessage = payRes.message, isError = true)
                        }
                    }
                }
            } else {
                val custName = target.customerLabel
                val discVal = current.discountValueInput.filter { it.isDigit() }.toLongOrNull() ?: 0L
                val submitRes = submitPosOrderUseCase(
                    mode = "paid",
                    orderType = current.orderType,
                    customerName = custName,
                    table = if (current.orderType == OrderType.DINE_IN) current.selectedTable else null,
                    cartItems = current.cartItems,
                    discountType = current.discountType,
                    discountValue = discVal,
                    discountReason = current.discountReason,
                    paymentMethod = current.paymentMethod,
                    amountReceived = if (current.paymentMethod == PaymentMethod.SPLIT) {
                        splitCashReceived ?: amountReceived
                    } else {
                        amountReceived
                    },
                    idempotencyKey = current.activeIdempotencyKey,
                    splitCashAmount = splitCashAmount,
                    splitQrisAmount = splitQrisAmount,
                )
                when (submitRes) {
                    is ApiResult.Success -> {
                        _uiState.update {
                            recalculateCart(
                                it.copy(
                                    isSubmitting = false,
                                    checkoutTarget = null,
                                    cartItems = emptyList(),
                                    customerName = "",
                                    discountType = DiscountType.NONE,
                                    discountValueInput = "",
                                    discountReason = "",
                                    activeIdempotencyKey = newIdempotencyKey(),
                                    successReceipt = submitRes.data.receiptDetail,
                                ),
                            )
                        }
                        refreshOrdersOnly()
                    }
                    is ApiResult.Error -> {
                        _uiState.update {
                            it.copy(isSubmitting = false, feedbackMessage = submitRes.message, isError = true)
                        }
                    }
                }
            }
        }
    }

    fun printCustomerReceipt(receipt: ReceiptDetail) {
        viewModelScope.launch {
            val bytes = EscPosReceiptBuilder.buildCustomerReceipt(receipt, printerManager.paperSize.value)
            printerManager.printBytes(bytes)
                .onSuccess {
                    _uiState.update {
                        it.copy(feedbackMessage = "Struk Customer berhasil dikirim ke printer.", isError = false)
                    }
                }
                .onFailure { err ->
                    _uiState.update {
                        it.copy(feedbackMessage = err.message ?: "Gagal mencetak struk.", isError = true)
                    }
                }
        }
    }

    fun printCheckerTicket(receipt: ReceiptDetail) {
        viewModelScope.launch {
            val bytes = EscPosReceiptBuilder.buildCheckerTicket(receipt, printerManager.paperSize.value)
            printerManager.printBytes(bytes)
                .onSuccess {
                    _uiState.update {
                        it.copy(feedbackMessage = "Struk Checker berhasil dikirim ke printer.", isError = false)
                    }
                }
                .onFailure { err ->
                    _uiState.update {
                        it.copy(feedbackMessage = err.message ?: "Gagal mencetak checker.", isError = true)
                    }
                }
        }
    }

    fun openOrderReceiptPreview(orderId: String) {
        viewModelScope.launch {
            when (val res = getReceiptDetailUseCase(orderId)) {
                is ApiResult.Success -> _uiState.update { it.copy(previewReceipt = res.data) }
                is ApiResult.Error -> _uiState.update {
                    it.copy(feedbackMessage = res.message, isError = true)
                }
            }
        }
    }

    fun setPreviewReceipt(receipt: ReceiptDetail?) {
        _uiState.update { it.copy(previewReceipt = receipt) }
    }

    fun dismissSuccessDialog() {
        _uiState.update { it.copy(successReceipt = null) }
    }

    fun clearMessage() {
        _uiState.update { it.copy(feedbackMessage = null) }
    }

    fun openShiftDialog() {
        _uiState.update { it.copy(showOpenShiftDialog = true, openShiftError = null) }
        preloadOpenShiftDraft()
    }

    fun dismissOpenShiftDialog() {
        _uiState.update { it.copy(showOpenShiftDialog = false, openShiftError = null) }
    }

    fun updateOpenShiftCashInput(raw: String) {
        _uiState.update {
            it.copy(
                openShiftCashInput = sanitizeIntegerInput(raw),
                openShiftError = null,
            )
        }
    }

    fun applyOpenShiftCashPreset(amount: Long) {
        _uiState.update {
            it.copy(
                openShiftCashInput = amount.toString(),
                openShiftError = null,
            )
        }
    }

    fun updateOpenShiftCashierName(name: String) {
        _uiState.update {
            it.copy(
                openShiftCashierName = name,
                openShiftError = null,
            )
        }
    }

    private fun preloadOpenShiftDraft() {
        viewModelScope.launch {
            when (val res = getShiftHandoverUseCase()) {
                is ApiResult.Success -> {
                    val ws = res.data
                    val draft = ws.activeDraft
                    _uiState.update { current ->
                        current.copy(
                            openShiftStaffNames = ws.staffNames,
                            openShiftDraftCache = draft,
                            openShiftCashierName = current.openShiftCashierName.ifBlank {
                                draft.shiftInCashierName.ifBlank { ws.staffNames.firstOrNull().orEmpty() }
                            },
                            openShiftCashInput = current.openShiftCashInput.ifBlank {
                                draft.openingCash.takeIf { it > 0L }?.toString().orEmpty()
                            },
                        )
                    }
                }
                is ApiResult.Error -> Unit
            }
        }
    }

    fun submitOpenShift() {
        val current = _uiState.value
        if (current.isOpeningShift) return
        val openingCash = current.openShiftCashInput.toLongOrNull() ?: 0L
        val draft = current.openShiftDraftCache
        val cashierIn = current.openShiftCashierName.trim().ifBlank {
            draft?.shiftInCashierName.orEmpty()
        }
        val cashierOut = draft?.shiftOutCashierName?.ifBlank { cashierIn } ?: cashierIn

        viewModelScope.launch {
            _uiState.update { it.copy(isOpeningShift = true, openShiftError = null) }
            val res = saveShiftHandoverUseCase(
                shiftInCashierName = cashierIn,
                shiftOutCashierName = cashierOut,
                shiftStartIso = draft?.shiftStartIso?.takeIf { it.isNotBlank() },
                shiftEndIso = draft?.shiftEndIso,
                openingCash = openingCash,
                actualClosingCash = draft?.actualClosingCash,
                closingNotes = draft?.closingNotes.orEmpty(),
                incomes = draft?.incomes.orEmpty(),
                expenses = draft?.expenses.orEmpty(),
                markShiftOpen = true,
            )
            when (res) {
                is ApiResult.Success -> {
                    _uiState.update { state ->
                        val updatedCatalog = state.catalog?.let { cat ->
                            cat.copy(outlet = cat.outlet.copy(isShiftOpen = true))
                        }
                        state.copy(
                            catalog = updatedCatalog,
                            openShiftDraftCache = res.data,
                            isOpeningShift = false,
                            showOpenShiftDialog = false,
                            openShiftError = null,
                            feedbackMessage = "Kas Awal (${formatRupiah(openingCash)}) tersimpan! Shift kasir kini DIBUKA.",
                            isError = false,
                        )
                    }
                }
                is ApiResult.Error -> {
                    _uiState.update {
                        it.copy(
                            isOpeningShift = false,
                            openShiftError = res.message,
                        )
                    }
                }
            }
        }
    }
}
