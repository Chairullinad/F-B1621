package kmpl.fnb1621.pos.presentation.pos

import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.grid.GridCells
import androidx.compose.foundation.lazy.grid.LazyVerticalGrid
import androidx.compose.foundation.lazy.grid.items
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.ArrowBack
import androidx.compose.material.icons.automirrored.filled.CallSplit
import androidx.compose.material.icons.filled.Add
import androidx.compose.material.icons.filled.Bluetooth
import androidx.compose.material.icons.filled.BluetoothConnected
import androidx.compose.material.icons.filled.Close
import androidx.compose.material.icons.filled.Delete
import androidx.compose.material.icons.filled.Fastfood
import androidx.compose.material.icons.filled.KeyboardArrowDown
import androidx.compose.material.icons.filled.QrCode2
import androidx.compose.material.icons.filled.Refresh
import androidx.compose.material.icons.filled.Remove
import androidx.compose.material.icons.filled.Search
import androidx.compose.material.icons.filled.ShoppingCart
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.FilterChip
import androidx.compose.material3.FilterChipDefaults
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import coil3.compose.SubcomposeAsyncImage
import kmpl.fnb1621.pos.core.config.AppConfig
import kmpl.fnb1621.pos.core.designsystem.FnbColors
import kmpl.fnb1621.pos.core.designsystem.FnbCompactTextField
import kmpl.fnb1621.pos.core.designsystem.FnbMessageBanner
import kmpl.fnb1621.pos.core.designsystem.FnbOutlinedButton
import kmpl.fnb1621.pos.core.designsystem.FnbPrimaryButton
import kmpl.fnb1621.pos.core.designsystem.FnbStatusBadge
import kmpl.fnb1621.pos.core.designsystem.FnbTopAppBar
import kmpl.fnb1621.pos.core.designsystem.currentFnbMetrics
import kmpl.fnb1621.pos.core.designsystem.resolveFnbAdaptiveMetrics
import kmpl.fnb1621.pos.core.printer.PrinterConnectionState
import kmpl.fnb1621.pos.core.util.formatIsoToWibTime
import kmpl.fnb1621.pos.core.util.formatRupiah
import kmpl.fnb1621.pos.domain.model.MenuProduct
import kmpl.fnb1621.pos.domain.model.OrderType
import kmpl.fnb1621.pos.domain.model.PaymentMethod
import kmpl.fnb1621.pos.domain.model.PendingOrder
import kmpl.fnb1621.pos.presentation.printer.PrinterSettingsDialog
import kmpl.fnb1621.pos.presentation.printer.PrinterViewModel
import kmpl.fnb1621.pos.presentation.printer.ReceiptPreviewDialog

@Composable
fun PosScreen(
    viewModel: PosViewModel,
    printerViewModel: PrinterViewModel,
    onBack: () -> Unit,
    showTopBar: Boolean = true,
    bottomBarClearance: Dp = 0.dp,
    onOpenBillAppended: (() -> Unit)? = null,
    onOrderCompleted: (() -> Unit)? = null,
) {
    val uiState by viewModel.uiState.collectAsState()
    val paperSize by viewModel.paperSize.collectAsState()
    val printerState by printerViewModel.connectionState.collectAsState()
    var showPrinterDialog by remember { mutableStateOf(false) }

    LaunchedEffect(uiState.lastAppendedMessage) {
        if (uiState.lastAppendedMessage != null) {
            onOpenBillAppended?.invoke()
            viewModel.clearLastAppendedMessage()
        }
    }

    LaunchedEffect(uiState.successReceipt) {
        if (uiState.successReceipt != null) {
            onOrderCompleted?.invoke()
        }
    }

    val outletName = uiState.catalog?.outlet?.name ?: "POS Kasir"
    val allProducts = uiState.catalog?.products.orEmpty()
    val filteredProducts = remember(allProducts, uiState.selectedCategoryId, uiState.searchQuery) {
        val q = uiState.searchQuery.trim().lowercase()
        allProducts.filter { p ->
            val catMatch = uiState.selectedCategoryId == "all" || p.categoryId == uiState.selectedCategoryId
            val queryMatch = q.isEmpty() || p.name.lowercase().contains(q)
            catMatch && queryMatch
        }
    }

    Column(
        modifier = Modifier
            .fillMaxSize()
            .background(FnbColors.PageBackground),
    ) {
        if (showTopBar) {
            FnbTopAppBar(
                title = if (uiState.checkoutTarget != null) "Rincian & Pembayaran" else "Kasir / POS",
                subtitle = outletName,
                onBack = {
                    if (uiState.checkoutTarget != null) {
                        viewModel.closeCheckout()
                    } else {
                        onBack()
                    }
                },
                actions = {
                    val connected = printerState is PrinterConnectionState.Connected
                    IconButton(onClick = { showPrinterDialog = true }) {
                        Icon(
                            imageVector = if (connected) Icons.Default.BluetoothConnected else Icons.Default.Bluetooth,
                            contentDescription = "Printer",
                            tint = if (connected) FnbColors.SuccessGreen else FnbColors.PrimaryBlue,
                        )
                    }
                    IconButton(onClick = viewModel::loadPosData) {
                        Icon(
                            imageVector = Icons.Default.Refresh,
                            contentDescription = "Refresh POS",
                            tint = FnbColors.PrimaryBlue,
                        )
                    }
                },
            )
        } else if (uiState.checkoutTarget != null) {
            Surface(
                color = FnbColors.SurfaceWhite,
                shadowElevation = 1.dp,
            ) {
                Row(
                    modifier = Modifier
                        .fillMaxWidth()
                        .padding(horizontal = 8.dp, vertical = 6.dp),
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    IconButton(onClick = viewModel::closeCheckout) {
                        Icon(
                            imageVector = Icons.AutoMirrored.Filled.ArrowBack,
                            contentDescription = "Kembali ke Keranjang",
                            tint = FnbColors.PrimaryBlue,
                        )
                    }
                    Text(
                        text = "Rincian & Pembayaran",
                        fontSize = 15.sp,
                        fontWeight = FontWeight.Bold,
                        color = FnbColors.TextPrimary,
                    )
                }
            }
        }

        uiState.appendTarget?.let { target ->
            val metrics = currentFnbMetrics()
            Surface(
                color = FnbColors.SoftBlueTint,
                border = BorderStroke(1.dp, FnbColors.PrimaryBlue.copy(alpha = 0.45f)),
                shape = RoundedCornerShape(10.dp),
                modifier = Modifier
                    .fillMaxWidth()
                    .padding(horizontal = metrics.pagePadding, vertical = if (metrics.isSmallTablet) 3.dp else 6.dp),
            ) {
                Row(
                    modifier = Modifier
                        .fillMaxWidth()
                        .padding(
                            horizontal = metrics.cardPadding,
                            vertical = if (metrics.isSmallTablet) 6.dp else 10.dp,
                        ),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.SpaceBetween,
                ) {
                    Column(modifier = Modifier.weight(1f)) {
                        Text(
                            text = "Tambah Item Open Bill #${target.orderNo}",
                            fontSize = metrics.bodySp,
                            fontWeight = FontWeight.Bold,
                            color = FnbColors.PrimaryBlueDark,
                        )
                        Text(
                            text = "${target.destinationLabel} · Total saat ini ${formatRupiah(target.existingTotal)}",
                            fontSize = metrics.captionSp,
                            color = FnbColors.TextSecondary,
                        )
                    }
                    Spacer(modifier = Modifier.width(8.dp))
                    FnbStatusBadge(
                        text = "Batal",
                        backgroundColor = FnbColors.SoftRedBg,
                        textColor = FnbColors.DangerRed,
                        onClick = viewModel::cancelAppendOpenBill,
                    )
                }
            }
        }

        if (uiState.catalog != null && !uiState.catalog!!.outlet.isShiftOpen) {
            val metrics = currentFnbMetrics()
            Surface(
                color = FnbColors.SoftAmberBg,
                border = BorderStroke(1.dp, FnbColors.WarningAmber.copy(alpha = 0.5f)),
                shape = RoundedCornerShape(10.dp),
                modifier = Modifier
                    .fillMaxWidth()
                    .padding(horizontal = metrics.pagePadding, vertical = if (metrics.isSmallTablet) 3.dp else 6.dp),
            ) {
                Row(
                    modifier = Modifier
                        .fillMaxWidth()
                        .padding(
                            horizontal = metrics.cardPadding,
                            vertical = if (metrics.isSmallTablet) 6.dp else 10.dp,
                        ),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.SpaceBetween,
                ) {
                    Column(modifier = Modifier.weight(1f)) {
                        Text(
                            text = "Shift Kasir Ditutup",
                            fontSize = metrics.bodySp,
                            fontWeight = FontWeight.Bold,
                            color = FnbColors.TextPrimary,
                        )
                        Text(
                            text = "Input Kas Awal untuk membuka shift & mengaktifkan pesanan / Open Bill.",
                            fontSize = metrics.captionSp,
                            color = FnbColors.TextSecondary,
                        )
                    }
                    Spacer(modifier = Modifier.width(10.dp))
                    Button(
                        onClick = viewModel::openShiftDialog,
                        colors = ButtonDefaults.buttonColors(
                            containerColor = FnbColors.SuccessGreen,
                            contentColor = Color.White,
                        ),
                        shape = RoundedCornerShape(10.dp),
                        contentPadding = PaddingValues(
                            horizontal = if (metrics.isSmallTablet) 10.dp else 14.dp,
                            vertical = if (metrics.isSmallTablet) 6.dp else 8.dp,
                        ),
                    ) {
                        Text(
                            text = "Buka Shift",
                            fontSize = metrics.captionSp,
                            fontWeight = FontWeight.Bold,
                        )
                    }
                }
            }
        }

        uiState.feedbackMessage?.let { msg ->
            Box(modifier = Modifier.padding(horizontal = 12.dp, vertical = 6.dp)) {
                FnbMessageBanner(
                    message = msg,
                    isError = uiState.isError,
                    onDismiss = viewModel::clearMessage,
                )
            }
        }

        if (uiState.isLoading && uiState.catalog == null) {
            Box(modifier = Modifier.fillMaxSize(), contentAlignment = Alignment.Center) {
                CircularProgressIndicator(color = FnbColors.PrimaryBlue)
            }
        } else {
            BoxWithConstraints(modifier = Modifier.weight(1f).fillMaxWidth()) {
                val metrics = currentFnbMetrics().let { current ->
                    if (current.screenWidthDp == 1024 && current.screenHeightDp == 720 && (maxWidth.value.toInt() != 1024 || maxHeight.value.toInt() != 720)) {
                        resolveFnbAdaptiveMetrics(maxWidth.value, maxHeight.value)
                    } else {
                        current
                    }
                }
                val isTablet = maxWidth >= 700.dp
                val checkoutTarget = uiState.checkoutTarget
                val effectiveBottomClearance = if (bottomBarClearance > 0.dp) bottomBarClearance else metrics.bottomBarClearance

                if (checkoutTarget != null) {
                    CheckoutStepScreen(
                        isTablet = isTablet,
                        uiState = uiState,
                        target = checkoutTarget,
                        enteredAmount = viewModel.resolveEnteredAmountReceived(checkoutTarget.breakdown.total),
                        bottomBarClearance = effectiveBottomClearance,
                        onOpenDiscount = { viewModel.setShowDiscountDialog(true) },
                        onSelectPreset = viewModel::selectQuickPayment,
                        onCustomCashChanged = viewModel::updateCustomCashInput,
                        onSplitCashAmountChanged = viewModel::updateSplitCashAmountInput,
                        onSplitCashReceivedChanged = viewModel::updateSplitCashReceivedInput,
                        onProcessPayment = viewModel::processCheckoutPayment,
                    )
                } else if (isTablet) {
                    // Tablet Split-Screen: 1 baris kontrol di panel kanan + seluruh keranjang & tombol aksi ikut scroll
                    var rightPanelMode by remember { mutableStateOf("cart") }
                    val leftWeight = if (metrics.isSmallTablet) 0.53f else 0.58f
                    val rightWeight = 1f - leftWeight
                    val catalogPadding = if (metrics.isSmallTablet) 8.dp else 12.dp
                    val gridGap = if (metrics.isSmallTablet) 7.dp else 10.dp

                    Row(
                        modifier = Modifier.fillMaxSize(),
                        horizontalArrangement = Arrangement.spacedBy(1.dp),
                    ) {
                        Column(
                            modifier = Modifier
                                .weight(leftWeight)
                                .fillMaxHeight()
                                .background(FnbColors.SurfaceWhite)
                                .padding(catalogPadding),
                            verticalArrangement = Arrangement.spacedBy(gridGap),
                        ) {
                            CatalogFilterHeader(
                                uiState = uiState,
                                onSearchChanged = viewModel::updateSearchQuery,
                                onSelectCategory = viewModel::selectCategory,
                            )
                            LazyVerticalGrid(
                                columns = GridCells.Adaptive(minSize = metrics.productGridMinSize),
                                contentPadding = PaddingValues(bottom = effectiveBottomClearance),
                                verticalArrangement = Arrangement.spacedBy(gridGap),
                                horizontalArrangement = Arrangement.spacedBy(gridGap),
                                modifier = Modifier.weight(1f),
                            ) {
                                items(filteredProducts, key = { it.id }) { prod ->
                                    TabletProductCard(
                                        product = prod,
                                        onClick = { viewModel.onProductClicked(prod) },
                                    )
                                }
                            }
                        }

                        Surface(
                            color = FnbColors.SurfaceWhite,
                            shadowElevation = 2.dp,
                            modifier = Modifier
                                .weight(rightWeight)
                                .fillMaxHeight(),
                        ) {
                            Column(modifier = Modifier.fillMaxSize()) {
                                // 1 Baris Tunggal: Keranjang | Pesanan | Dine in | Takeaway
                                Row(
                                    modifier = Modifier
                                        .fillMaxWidth()
                                        .padding(
                                            horizontal = if (metrics.isSmallTablet) 6.dp else 8.dp,
                                            vertical = if (metrics.isSmallTablet) 6.dp else 8.dp,
                                        ),
                                    horizontalArrangement = Arrangement.spacedBy(if (metrics.isSmallTablet) 4.dp else 6.dp),
                                    verticalAlignment = Alignment.CenterVertically,
                                ) {
                                    ModeSwitchChip(
                                        label = "Keranjang (${uiState.cartItems.sumOf { it.qty }})",
                                        selected = rightPanelMode == "cart",
                                        onClick = { rightPanelMode = "cart" },
                                        modifier = Modifier.weight(1.12f),
                                    )
                                    ModeSwitchChip(
                                        label = "Pesanan (${uiState.pendingOrders.size})",
                                        selected = rightPanelMode == "orders",
                                        onClick = { rightPanelMode = "orders" },
                                        modifier = Modifier.weight(1.02f),
                                    )
                                    if (uiState.appendTarget == null) {
                                        OrderTypePillChip(
                                            label = if (uiState.orderType == OrderType.DINE_IN) {
                                                uiState.selectedTable?.name ?: "Dine in"
                                            } else {
                                                "Dine in"
                                            },
                                            selected = uiState.orderType == OrderType.DINE_IN,
                                            showDropdownArrow = true,
                                            onClick = {
                                                rightPanelMode = "cart"
                                                viewModel.setOrderType(OrderType.DINE_IN)
                                                viewModel.setShowTablePicker(true)
                                            },
                                            modifier = Modifier.weight(0.96f),
                                        )
                                        OrderTypePillChip(
                                            label = "Takeaway",
                                            selected = uiState.orderType == OrderType.TAKEAWAY,
                                            showDropdownArrow = false,
                                            onClick = {
                                                rightPanelMode = "cart"
                                                viewModel.setOrderType(OrderType.TAKEAWAY)
                                            },
                                            modifier = Modifier.weight(0.90f),
                                        )
                                    }
                                }
                                HorizontalDivider(color = FnbColors.DividerSlate)

                                if (rightPanelMode == "cart") {
                                    CartPanelContent(
                                        uiState = uiState,
                                        bottomBarClearance = effectiveBottomClearance,
                                        showInlineOrderTypeRow = false,
                                        onOrderTypeChange = viewModel::setOrderType,
                                        onOpenTablePicker = { viewModel.setShowTablePicker(true) },
                                        onCustomerNameChange = viewModel::updateCustomerName,
                                        onQtyDelta = viewModel::updateCartItemQty,
                                        onOpenDiscount = { viewModel.setShowDiscountDialog(true) },
                                        onPay = viewModel::openCheckoutFromCart,
                                        onOpenBill = viewModel::submitAsOpenBill,
                                        onSubmitAppendOpenBill = viewModel::submitAppendOpenBill,
                                        onCancelAppendOpenBill = viewModel::cancelAppendOpenBill,
                                        onClear = viewModel::clearCart,
                                    )
                                } else {
                                    OrdersQueueListContent(
                                        pendingOrders = uiState.pendingOrders,
                                        recentOrders = uiState.recentOrders,
                                        bottomBarClearance = effectiveBottomClearance,
                                        onPayOrder = viewModel::openCheckoutFromPendingOrder,
                                        onViewReceipt = viewModel::openOrderReceiptPreview,
                                    )
                                }
                            }
                        }
                    }
                } else {
                    // Phone Portrait Layout ala Drive 07.jpg & 08.jpg
                    Column(modifier = Modifier.fillMaxSize()) {
                        Row(
                            modifier = Modifier
                                .fillMaxWidth()
                                .background(FnbColors.SurfaceWhite)
                                .padding(horizontal = 10.dp, vertical = 8.dp),
                            horizontalArrangement = Arrangement.spacedBy(6.dp),
                        ) {
                            ModeSwitchChip(
                                label = "Menu",
                                selected = uiState.phoneTab == PosPhoneTab.MENU,
                                onClick = { viewModel.selectPhoneTab(PosPhoneTab.MENU) },
                                modifier = Modifier.weight(1f),
                            )
                            ModeSwitchChip(
                                label = "Keranjang (${uiState.cartItems.sumOf { it.qty }})",
                                selected = uiState.phoneTab == PosPhoneTab.CART,
                                onClick = { viewModel.selectPhoneTab(PosPhoneTab.CART) },
                                modifier = Modifier.weight(1f),
                            )
                            ModeSwitchChip(
                                label = "Pesanan (${uiState.pendingOrders.size})",
                                selected = uiState.phoneTab == PosPhoneTab.ORDERS,
                                onClick = { viewModel.selectPhoneTab(PosPhoneTab.ORDERS) },
                                modifier = Modifier.weight(1f),
                            )
                        }
                        HorizontalDivider(color = FnbColors.DividerSlate)

                        when (uiState.phoneTab) {
                            PosPhoneTab.MENU -> {
                                Column(modifier = Modifier.fillMaxSize()) {
                                    Column(
                                        modifier = Modifier
                                            .weight(1f)
                                            .background(FnbColors.SurfaceWhite)
                                            .padding(horizontal = 12.dp, vertical = 8.dp),
                                        verticalArrangement = Arrangement.spacedBy(8.dp),
                                    ) {
                                        CatalogFilterHeader(
                                            uiState = uiState,
                                            onSearchChanged = viewModel::updateSearchQuery,
                                            onSelectCategory = viewModel::selectCategory,
                                        )
                                        LazyColumn(
                                            modifier = Modifier.weight(1f),
                                            contentPadding = PaddingValues(bottom = if (uiState.cartItems.isEmpty()) bottomBarClearance else 8.dp),
                                        ) {
                                            items(filteredProducts, key = { it.id }) { prod ->
                                                PhoneProductRow(
                                                    product = prod,
                                                    onClick = { viewModel.onProductClicked(prod) },
                                                )
                                                HorizontalDivider(color = FnbColors.DividerSlate)
                                            }
                                        }
                                    }

                                    if (uiState.cartItems.isNotEmpty()) {
                                        Surface(
                                            color = FnbColors.PrimaryBlue,
                                            shadowElevation = 4.dp,
                                            modifier = Modifier
                                                .fillMaxWidth()
                                                .padding(bottom = bottomBarClearance)
                                                .clickable { viewModel.selectPhoneTab(PosPhoneTab.CART) },
                                        ) {
                                            Row(
                                                modifier = Modifier.padding(horizontal = 16.dp, vertical = 14.dp),
                                                verticalAlignment = Alignment.CenterVertically,
                                                horizontalArrangement = Arrangement.SpaceBetween,
                                            ) {
                                                Row(verticalAlignment = Alignment.CenterVertically) {
                                                    Icon(
                                                        Icons.Default.ShoppingCart,
                                                        contentDescription = null,
                                                        tint = Color.White,
                                                        modifier = Modifier.size(20.dp),
                                                    )
                                                    Spacer(modifier = Modifier.width(8.dp))
                                                    Text(
                                                        text = "${uiState.cartItems.sumOf { it.qty }} Item di Keranjang",
                                                        color = Color.White,
                                                        fontWeight = FontWeight.Bold,
                                                        fontSize = 14.sp,
                                                    )
                                                }
                                                Text(
                                                    text = formatRupiah(uiState.cartTotals.total),
                                                    color = Color.White,
                                                    fontWeight = FontWeight.ExtraBold,
                                                    fontSize = 15.sp,
                                                )
                                            }
                                        }
                                    }
                                }
                            }
                            PosPhoneTab.CART -> {
                                Surface(color = FnbColors.SurfaceWhite, modifier = Modifier.fillMaxSize()) {
                                    CartPanelContent(
                                        uiState = uiState,
                                        bottomBarClearance = effectiveBottomClearance,
                                        showInlineOrderTypeRow = true,
                                        onOrderTypeChange = viewModel::setOrderType,
                                        onOpenTablePicker = { viewModel.setShowTablePicker(true) },
                                        onCustomerNameChange = viewModel::updateCustomerName,
                                        onQtyDelta = viewModel::updateCartItemQty,
                                        onOpenDiscount = { viewModel.setShowDiscountDialog(true) },
                                        onPay = viewModel::openCheckoutFromCart,
                                        onOpenBill = viewModel::submitAsOpenBill,
                                        onSubmitAppendOpenBill = viewModel::submitAppendOpenBill,
                                        onCancelAppendOpenBill = viewModel::cancelAppendOpenBill,
                                        onClear = viewModel::clearCart,
                                    )
                                }
                            }
                            PosPhoneTab.ORDERS -> {
                                Surface(color = FnbColors.SurfaceWhite, modifier = Modifier.fillMaxSize()) {
                                    OrdersQueueListContent(
                                        pendingOrders = uiState.pendingOrders,
                                        recentOrders = uiState.recentOrders,
                                        bottomBarClearance = effectiveBottomClearance,
                                        onPayOrder = viewModel::openCheckoutFromPendingOrder,
                                        onViewReceipt = viewModel::openOrderReceiptPreview,
                                    )
                                }
                            }
                        }
                    }
                }
            }
        }
    }

    if (uiState.showOpenShiftDialog) {
        OpenShiftCashDialog(
            outletName = uiState.catalog?.outlet?.name ?: "Outlet",
            cashierName = uiState.openShiftCashierName,
            staffNames = uiState.openShiftStaffNames,
            openingCashInput = uiState.openShiftCashInput,
            isSubmitting = uiState.isOpeningShift,
            errorMessage = uiState.openShiftError,
            onCashierNameChanged = viewModel::updateOpenShiftCashierName,
            onOpeningCashChanged = viewModel::updateOpenShiftCashInput,
            onSelectPreset = viewModel::applyOpenShiftCashPreset,
            onSubmit = viewModel::submitOpenShift,
            onDismiss = viewModel::dismissOpenShiftDialog,
        )
    }

    uiState.addonDraft?.let { draft ->
        AddonSelectionDialog(
            draft = draft,
            onToggleOption = viewModel::toggleAddonOption,
            onQtyDelta = viewModel::updateAddonDraftQty,
            onNoteChange = viewModel::updateAddonDraftNote,
            onDismiss = viewModel::dismissAddonDialog,
            onConfirm = viewModel::confirmAddonSelection,
        )
    }

    if (uiState.showTablePicker) {
        TablePickerDialog(
            tables = uiState.catalog?.tables.orEmpty(),
            selectedTableId = uiState.selectedTable?.id,
            onSelect = viewModel::selectTable,
            onDismiss = { viewModel.setShowTablePicker(false) },
        )
    }

    if (uiState.showDiscountDialog) {
        DiscountEditorDialog(
            initialType = uiState.discountType,
            initialValue = uiState.discountValueInput,
            initialReason = uiState.discountReason,
            onApply = viewModel::applyDiscount,
            onDismiss = { viewModel.setShowDiscountDialog(false) },
        )
    }

    uiState.successReceipt?.let { receipt ->
        TransactionSuccessDialog(
            receipt = receipt,
            onPreviewReceipt = { viewModel.setPreviewReceipt(receipt) },
            onPrintCustomer = { viewModel.printCustomerReceipt(receipt) },
            onPrintChecker = { viewModel.printCheckerTicket(receipt) },
            onNewTransaction = viewModel::dismissSuccessDialog,
        )
    }

    uiState.previewReceipt?.let { receipt ->
        ReceiptPreviewDialog(
            receipt = receipt,
            onPrintCustomer = { viewModel.printCustomerReceipt(receipt) },
            onPrintChecker = { viewModel.printCheckerTicket(receipt) },
            onDismiss = { viewModel.setPreviewReceipt(null) },
            paperSize = paperSize,
            onSelectPaperSize = viewModel::selectPaperSize,
        )
    }

    if (showPrinterDialog) {
        PrinterSettingsDialog(
            viewModel = printerViewModel,
            outletName = outletName,
            onDismiss = { showPrinterDialog = false },
        )
    }
}

@Composable
private fun ModeSwitchChip(
    label: String,
    selected: Boolean,
    onClick: () -> Unit,
    modifier: Modifier = Modifier,
) {
    val metrics = currentFnbMetrics()
    Surface(
        shape = RoundedCornerShape(if (metrics.isSmallTablet) 8.dp else 10.dp),
        color = if (selected) FnbColors.PrimaryBlue else FnbColors.SoftBlueTint,
        modifier = modifier
            .heightIn(min = metrics.compactControlHeight)
            .clip(RoundedCornerShape(if (metrics.isSmallTablet) 8.dp else 10.dp))
            .clickable(onClick = onClick),
    ) {
        Box(
            modifier = Modifier.padding(
                vertical = if (metrics.isSmallTablet) 6.dp else 9.dp,
                horizontal = if (metrics.isSmallTablet) 5.dp else 8.dp,
            ),
            contentAlignment = Alignment.Center,
        ) {
            Text(
                text = label,
                fontSize = if (metrics.isSmallTablet) 10.5.sp else 12.sp,
                fontWeight = FontWeight.Bold,
                color = if (selected) Color.White else FnbColors.PrimaryBlue,
                maxLines = 1,
                overflow = TextOverflow.Ellipsis,
                softWrap = false,
            )
        }
    }
}

@Composable
private fun OrderTypePillChip(
    label: String,
    selected: Boolean,
    showDropdownArrow: Boolean,
    onClick: () -> Unit,
    modifier: Modifier = Modifier,
) {
    val metrics = currentFnbMetrics()
    val shape = RoundedCornerShape(if (metrics.isSmallTablet) 8.dp else 10.dp)
    Surface(
        shape = shape,
        color = if (selected) FnbColors.SoftBlueTint else FnbColors.SurfaceMuted,
        border = BorderStroke(
            width = if (selected) 1.2.dp else 1.dp,
            color = if (selected) FnbColors.PrimaryBlue else FnbColors.BorderSlate,
        ),
        modifier = modifier
            .heightIn(min = metrics.compactControlHeight)
            .clip(shape)
            .clickable(onClick = onClick),
    ) {
        Row(
            modifier = Modifier.padding(
                horizontal = if (metrics.isSmallTablet) 5.dp else 8.dp,
                vertical = if (metrics.isSmallTablet) 6.dp else 9.dp,
            ),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.Center,
        ) {
            Text(
                text = label,
                fontSize = if (metrics.isSmallTablet) 10.5.sp else 11.5.sp,
                fontWeight = FontWeight.Bold,
                color = if (selected) FnbColors.PrimaryBlue else FnbColors.TextPrimary,
                maxLines = 1,
                overflow = TextOverflow.Ellipsis,
                softWrap = false,
                modifier = if (showDropdownArrow) Modifier.weight(1f, fill = false) else Modifier,
            )
            if (showDropdownArrow) {
                Icon(
                    imageVector = Icons.Default.KeyboardArrowDown,
                    contentDescription = null,
                    tint = if (selected) FnbColors.PrimaryBlue else FnbColors.TextSecondary,
                    modifier = Modifier.size(if (metrics.isSmallTablet) 13.dp else 15.dp),
                )
            }
        }
    }
}

@Composable
private fun CatalogFilterHeader(
    uiState: PosUiState,
    onSearchChanged: (String) -> Unit,
    onSelectCategory: (String) -> Unit,
) {
    val metrics = currentFnbMetrics()
    val chipTextSize = if (metrics.isSmallTablet) 11.sp else 12.5.sp
    Column(verticalArrangement = Arrangement.spacedBy(if (metrics.isSmallTablet) 5.dp else 8.dp)) {
        FnbCompactTextField(
            value = uiState.searchQuery,
            onValueChange = onSearchChanged,
            placeholder = "Cari nama menu...",
            leadingIcon = Icons.Default.Search,
        )

        Row(
            modifier = Modifier
                .fillMaxWidth()
                .horizontalScroll(rememberScrollState()),
            horizontalArrangement = Arrangement.spacedBy(if (metrics.isSmallTablet) 6.dp else 8.dp),
        ) {
            FilterChip(
                selected = uiState.selectedCategoryId == "all",
                onClick = { onSelectCategory("all") },
                label = {
                    Text(
                        text = "Semua",
                        fontSize = chipTextSize,
                        maxLines = 1,
                    )
                },
                colors = FilterChipDefaults.filterChipColors(
                    selectedContainerColor = FnbColors.PrimaryBlue,
                    selectedLabelColor = Color.White,
                ),
                modifier = Modifier.height(metrics.compactControlHeight),
            )
            uiState.catalog?.categories.orEmpty().forEach { cat ->
                FilterChip(
                    selected = uiState.selectedCategoryId == cat.id,
                    onClick = { onSelectCategory(cat.id) },
                    label = {
                        Text(
                            text = cat.name,
                            fontSize = chipTextSize,
                            maxLines = 1,
                        )
                    },
                    colors = FilterChipDefaults.filterChipColors(
                        selectedContainerColor = FnbColors.PrimaryBlue,
                        selectedLabelColor = Color.White,
                    ),
                    modifier = Modifier.height(metrics.compactControlHeight),
                )
            }
        }
    }
}

@Composable
private fun PhoneProductRow(
    product: MenuProduct,
    onClick: () -> Unit,
) {
    Row(
        modifier = Modifier
            .fillMaxWidth()
            .clickable(onClick = onClick)
            .padding(vertical = 10.dp, horizontal = 4.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        ProductThumbnail(
            imageUrl = product.imageUrl,
            name = product.name,
            modifier = Modifier.size(56.dp),
        )
        Spacer(modifier = Modifier.width(12.dp))
        Column(modifier = Modifier.weight(1f)) {
            Text(
                text = product.name,
                fontSize = 14.sp,
                fontWeight = FontWeight.SemiBold,
                color = if (product.isAvailable) FnbColors.TextPrimary else FnbColors.TextMuted,
                maxLines = 2,
                overflow = TextOverflow.Ellipsis,
            )
            if (!product.isAvailable) {
                Text(
                    text = "Habis",
                    fontSize = 11.sp,
                    fontWeight = FontWeight.Bold,
                    color = FnbColors.DangerRed,
                )
            }
        }
        Spacer(modifier = Modifier.width(8.dp))
        Text(
            text = formatRupiah(product.price),
            fontSize = 14.sp,
            fontWeight = FontWeight.Bold,
            color = if (product.isAvailable) FnbColors.PrimaryBlueDark else FnbColors.TextMuted,
        )
    }
}

@Composable
private fun TabletProductCard(
    product: MenuProduct,
    onClick: () -> Unit,
) {
    val metrics = currentFnbMetrics()
    Surface(
        shape = RoundedCornerShape(if (metrics.isSmallTablet) 10.dp else 12.dp),
        color = FnbColors.SurfaceWhite,
        border = BorderStroke(1.dp, FnbColors.BorderSlate),
        modifier = Modifier.clickable(onClick = onClick),
    ) {
        Column {
            ProductThumbnail(
                imageUrl = product.imageUrl,
                name = product.name,
                modifier = Modifier
                    .fillMaxWidth()
                    .height(metrics.productThumbHeight),
            )
            Column(modifier = Modifier.padding(if (metrics.isSmallTablet) 6.dp else 8.dp)) {
                Text(
                    text = product.name,
                    fontSize = if (metrics.isSmallTablet) 11.sp else 12.sp,
                    fontWeight = FontWeight.SemiBold,
                    color = if (product.isAvailable) FnbColors.TextPrimary else FnbColors.TextMuted,
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis,
                )
                Text(
                    text = if (product.isAvailable) formatRupiah(product.price) else "Habis",
                    fontSize = if (metrics.isSmallTablet) 11.sp else 12.sp,
                    fontWeight = FontWeight.Bold,
                    color = if (product.isAvailable) FnbColors.PrimaryBlue else FnbColors.DangerRed,
                )
            }
        }
    }
}

@Composable
private fun ProductThumbnail(
    imageUrl: String?,
    name: String,
    modifier: Modifier = Modifier,
) {
    val resolvedModel = remember(imageUrl) { AppConfig.resolveImageModel(imageUrl) }
    Box(
        modifier = modifier
            .clip(RoundedCornerShape(10.dp))
            .background(FnbColors.SoftBlueTint),
        contentAlignment = Alignment.Center,
    ) {
        if (resolvedModel != null) {
            SubcomposeAsyncImage(
                model = resolvedModel,
                contentDescription = name,
                contentScale = ContentScale.Crop,
                modifier = Modifier.fillMaxSize(),
                error = {
                    Icon(
                        imageVector = Icons.Default.Fastfood,
                        contentDescription = name,
                        tint = FnbColors.PrimaryBlue,
                        modifier = Modifier.size(26.dp),
                    )
                },
            )
        } else {
            Icon(
                imageVector = Icons.Default.Fastfood,
                contentDescription = name,
                tint = FnbColors.PrimaryBlue,
                modifier = Modifier.size(26.dp),
            )
        }
    }
}

@Composable
private fun CartPanelContent(
    uiState: PosUiState,
    bottomBarClearance: Dp,
    showInlineOrderTypeRow: Boolean = true,
    onOrderTypeChange: (OrderType) -> Unit,
    onOpenTablePicker: () -> Unit,
    onCustomerNameChange: (String) -> Unit,
    onQtyDelta: (String, Int) -> Unit,
    onOpenDiscount: () -> Unit,
    onPay: () -> Unit,
    onOpenBill: () -> Unit,
    onSubmitAppendOpenBill: () -> Unit,
    onCancelAppendOpenBill: () -> Unit,
    onClear: () -> Unit,
) {
    val metrics = currentFnbMetrics()
    val horizontalPad = if (metrics.isSmallTablet) 8.dp else 12.dp
    val verticalGap = if (metrics.isSmallTablet) 6.dp else 8.dp
    val stepperButtonSize = if (metrics.isSmallTablet) 30.dp else 36.dp
    val stepperIconSize = if (metrics.isSmallTablet) 16.dp else 18.dp

    LazyColumn(
        modifier = Modifier.fillMaxSize(),
        contentPadding = PaddingValues(
            start = horizontalPad,
            end = horizontalPad,
            top = if (metrics.isSmallTablet) 8.dp else 10.dp,
            bottom = (if (metrics.isSmallTablet) 12.dp else 16.dp) + bottomBarClearance,
        ),
        verticalArrangement = Arrangement.spacedBy(verticalGap),
    ) {
        if (uiState.appendTarget == null) {
            if (showInlineOrderTypeRow) {
                item(key = "order-type-inline") {
                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.spacedBy(6.dp),
                    ) {
                        OrderTypePillChip(
                            label = if (uiState.orderType == OrderType.DINE_IN) {
                                uiState.selectedTable?.name ?: "Pilih Meja"
                            } else {
                                "Dine in"
                            },
                            selected = uiState.orderType == OrderType.DINE_IN,
                            showDropdownArrow = true,
                            onClick = {
                                onOrderTypeChange(OrderType.DINE_IN)
                                onOpenTablePicker()
                            },
                            modifier = Modifier.weight(1f),
                        )
                        OrderTypePillChip(
                            label = "Takeaway / Walk-in",
                            selected = uiState.orderType == OrderType.TAKEAWAY,
                            showDropdownArrow = false,
                            onClick = { onOrderTypeChange(OrderType.TAKEAWAY) },
                            modifier = Modifier.weight(1f),
                        )
                    }
                }
            }

            item(key = "customer-name") {
                FnbCompactTextField(
                    value = uiState.customerName,
                    onValueChange = onCustomerNameChange,
                    placeholder = "Atas nama pelanggan (opsional)",
                )
            }
        } else {
            item(key = "append-info") {
                Surface(
                    color = FnbColors.SoftBlueTint,
                    shape = RoundedCornerShape(10.dp),
                    modifier = Modifier.fillMaxWidth(),
                ) {
                    Text(
                        text = "Item baru ditambahkan ke ${uiState.appendTarget.destinationLabel} (#${uiState.appendTarget.orderNo})",
                        fontSize = metrics.captionSp,
                        fontWeight = FontWeight.SemiBold,
                        color = FnbColors.PrimaryBlueDark,
                        modifier = Modifier.padding(horizontal = 10.dp, vertical = 7.dp),
                    )
                }
            }
        }

        if (uiState.cartItems.isEmpty()) {
            item(key = "empty-cart") {
                Box(
                    modifier = Modifier
                        .fillMaxWidth()
                        .padding(vertical = if (metrics.isSmallTablet) 24.dp else 44.dp),
                    contentAlignment = Alignment.Center,
                ) {
                    Text(
                        text = "Belum ada menu dipilih",
                        fontSize = metrics.bodySp,
                        color = FnbColors.TextMuted,
                    )
                }
            }
        } else {
            items(uiState.cartItems, key = { it.cartKey }) { item ->
                Column(modifier = Modifier.fillMaxWidth()) {
                    Row(
                        modifier = Modifier
                            .fillMaxWidth()
                            .padding(vertical = if (metrics.isSmallTablet) 2.dp else 4.dp),
                        verticalAlignment = Alignment.CenterVertically,
                    ) {
                        Column(modifier = Modifier.weight(1f)) {
                            Text(
                                text = item.product.name,
                                fontSize = metrics.bodySp,
                                fontWeight = FontWeight.SemiBold,
                                color = FnbColors.TextPrimary,
                                maxLines = 2,
                                overflow = TextOverflow.Ellipsis,
                            )
                            if (item.selectedAddons.isNotEmpty()) {
                                Text(
                                    text = item.selectedAddons.joinToString(", ") { it.optionName },
                                    fontSize = metrics.captionSp,
                                    color = FnbColors.TextSecondary,
                                    maxLines = 2,
                                    overflow = TextOverflow.Ellipsis,
                                )
                            }
                            if (item.note.isNotBlank()) {
                                Text(
                                    text = "Catatan: ${item.note}",
                                    fontSize = metrics.captionSp,
                                    color = FnbColors.TextMuted,
                                    maxLines = 1,
                                    overflow = TextOverflow.Ellipsis,
                                )
                            }
                            Text(
                                text = formatRupiah(item.lineTotal),
                                fontSize = metrics.bodySp,
                                fontWeight = FontWeight.Bold,
                                color = FnbColors.PrimaryBlueDark,
                            )
                        }
                        Row(verticalAlignment = Alignment.CenterVertically) {
                            IconButton(
                                onClick = { onQtyDelta(item.cartKey, -1) },
                                modifier = Modifier.size(stepperButtonSize),
                            ) {
                                Icon(
                                    if (item.qty <= 1) Icons.Default.Delete else Icons.Default.Remove,
                                    contentDescription = "Kurang",
                                    tint = if (item.qty <= 1) FnbColors.DangerRed else FnbColors.TextPrimary,
                                    modifier = Modifier.size(stepperIconSize),
                                )
                            }
                            Text(
                                text = "${item.qty}",
                                fontSize = metrics.bodySp,
                                fontWeight = FontWeight.Bold,
                                color = FnbColors.TextPrimary,
                                modifier = Modifier.padding(horizontal = 4.dp),
                            )
                            IconButton(
                                onClick = { onQtyDelta(item.cartKey, 1) },
                                modifier = Modifier.size(stepperButtonSize),
                            ) {
                                Icon(
                                    Icons.Default.Add,
                                    contentDescription = "Tambah",
                                    tint = FnbColors.PrimaryBlue,
                                    modifier = Modifier.size(stepperIconSize),
                                )
                            }
                        }
                    }
                    HorizontalDivider(color = FnbColors.DividerSlate)
                }
            }
        }

        // Subtotal + Atur Diskon + Tombol Bayar / Batalkan / Open Bill ikut terscroll bersama menu
        item(key = "cart-actions-footer") {
            Column(
                modifier = Modifier
                    .fillMaxWidth()
                    .padding(top = if (metrics.isSmallTablet) 4.dp else 6.dp),
                verticalArrangement = Arrangement.spacedBy(if (metrics.isSmallTablet) 6.dp else 8.dp),
            ) {
                HorizontalDivider(color = FnbColors.BorderSlate)

                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.SpaceBetween,
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    Text(
                        text = if (uiState.cartTotals.discount > 0L) {
                            "Total (Disc -${formatRupiah(uiState.cartTotals.discount)})"
                        } else {
                            "Subtotal"
                        },
                        fontSize = metrics.bodySp,
                        fontWeight = FontWeight.SemiBold,
                        color = FnbColors.TextPrimary,
                        modifier = Modifier.weight(1f),
                    )
                    Text(
                        text = formatRupiah(uiState.cartTotals.total),
                        fontSize = metrics.titleSp,
                        fontWeight = FontWeight.ExtraBold,
                        color = FnbColors.TextPrimary,
                    )
                }

                if (uiState.appendTarget == null) {
                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.End,
                    ) {
                        Text(
                            text = "Atur Diskon",
                            fontSize = metrics.captionSp,
                            fontWeight = FontWeight.Bold,
                            color = FnbColors.PrimaryBlue,
                            modifier = Modifier
                                .clickable(onClick = onOpenDiscount)
                                .padding(vertical = 2.dp),
                        )
                    }

                    FnbPrimaryButton(
                        text = "Bayar",
                        onClick = onPay,
                        enabled = uiState.cartItems.isNotEmpty() && !uiState.isSubmitting,
                        modifier = Modifier.fillMaxWidth(),
                    )

                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.spacedBy(if (metrics.isSmallTablet) 6.dp else 8.dp),
                    ) {
                        FnbOutlinedButton(
                            text = "Batalkan",
                            onClick = onClear,
                            enabled = uiState.cartItems.isNotEmpty() && !uiState.isSubmitting,
                            accentColor = FnbColors.DangerRed,
                            modifier = Modifier.weight(0.44f),
                        )
                        FnbOutlinedButton(
                            text = "Open Bill",
                            onClick = onOpenBill,
                            enabled = uiState.cartItems.isNotEmpty() && !uiState.isSubmitting,
                            modifier = Modifier.weight(0.56f),
                        )
                    }
                } else {
                    FnbPrimaryButton(
                        text = "Tambahkan ke Open Bill",
                        onClick = onSubmitAppendOpenBill,
                        loading = uiState.isSubmitting,
                        enabled = uiState.cartItems.isNotEmpty() && !uiState.isSubmitting,
                        modifier = Modifier.fillMaxWidth(),
                    )
                    FnbOutlinedButton(
                        text = "Batal Tambah Open Bill",
                        onClick = onCancelAppendOpenBill,
                        enabled = !uiState.isSubmitting,
                        accentColor = FnbColors.DangerRed,
                        modifier = Modifier.fillMaxWidth(),
                    )
                }
            }
        }
    }
}

@Composable
private fun OrdersQueueListContent(
    pendingOrders: List<PendingOrder>,
    recentOrders: List<PendingOrder>,
    bottomBarClearance: Dp,
    onPayOrder: (PendingOrder) -> Unit,
    onViewReceipt: (String) -> Unit,
) {
    val metrics = currentFnbMetrics()
    LazyColumn(
        modifier = Modifier.fillMaxSize(),
        contentPadding = PaddingValues(
            start = metrics.cardPadding,
            end = metrics.cardPadding,
            top = metrics.cardPadding,
            bottom = metrics.cardPadding + bottomBarClearance,
        ),
        verticalArrangement = Arrangement.spacedBy(metrics.itemGap),
    ) {
        item {
            Text(
                text = "Menunggu Bayar / Open Bill (${pendingOrders.size})",
                fontSize = metrics.bodySp,
                fontWeight = FontWeight.Bold,
                color = FnbColors.TextPrimary,
            )
        }
        if (pendingOrders.isEmpty()) {
            item {
                Text(
                    text = "Tidak ada pesanan pending / Open Bill saat ini.",
                    fontSize = metrics.captionSp,
                    color = FnbColors.TextMuted,
                    modifier = Modifier.padding(vertical = 8.dp),
                )
            }
        } else {
            items(pendingOrders, key = { it.id }) { ord ->
                Surface(
                    shape = RoundedCornerShape(12.dp),
                    color = FnbColors.SoftBlueTint,
                    border = BorderStroke(1.dp, FnbColors.SoftBlueBorder),
                    modifier = Modifier.fillMaxWidth(),
                ) {
                    Column(
                        modifier = Modifier.padding(metrics.cardPadding),
                        verticalArrangement = Arrangement.spacedBy(6.dp),
                    ) {
                        Row(
                            modifier = Modifier.fillMaxWidth(),
                            horizontalArrangement = Arrangement.SpaceBetween,
                        ) {
                            Text(
                                text = "${ord.tableName} • #${ord.orderNo}",
                                fontSize = metrics.bodySp,
                                fontWeight = FontWeight.Bold,
                                color = FnbColors.TextPrimary,
                            )
                            Text(
                                text = formatRupiah(ord.total),
                                fontSize = metrics.bodySp,
                                fontWeight = FontWeight.ExtraBold,
                                color = FnbColors.PrimaryBlue,
                            )
                        }
                        Text(
                            text = "${ord.items.size} item • ${formatIsoToWibTime(ord.createdAt)} • ${
                                if (ord.isOpenBill) "OPEN BILL" else ord.paymentChoice.label
                            }",
                            fontSize = metrics.captionSp,
                            color = FnbColors.TextSecondary,
                        )
                        FnbPrimaryButton(
                            text = "Terima Pembayaran",
                            onClick = { onPayOrder(ord) },
                            modifier = Modifier.fillMaxWidth(),
                        )
                    }
                }
            }
        }

        item {
            Spacer(modifier = Modifier.height(6.dp))
            Text(
                text = "Transaksi Hari Ini (${recentOrders.size})",
                fontSize = metrics.bodySp,
                fontWeight = FontWeight.Bold,
                color = FnbColors.TextPrimary,
            )
        }
        items(recentOrders.take(15), key = { it.id }) { ord ->
            Surface(
                shape = RoundedCornerShape(10.dp),
                color = FnbColors.SurfaceMuted,
                border = BorderStroke(1.dp, FnbColors.BorderSlate),
                modifier = Modifier
                    .fillMaxWidth()
                    .clickable { onViewReceipt(ord.id) },
            ) {
                Row(
                    modifier = Modifier.padding(
                        horizontal = metrics.cardPadding,
                        vertical = if (metrics.isSmallTablet) 8.dp else 10.dp,
                    ),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.SpaceBetween,
                ) {
                    Column(modifier = Modifier.weight(1f)) {
                        Text(
                            text = "#${ord.orderNo} • ${ord.tableName}",
                            fontSize = metrics.bodySp,
                            fontWeight = FontWeight.SemiBold,
                            color = FnbColors.TextPrimary,
                        )
                        Text(
                            text = "${ord.status.uppercase()} • ${formatIsoToWibTime(ord.createdAt)}",
                            fontSize = metrics.captionSp,
                            color = FnbColors.TextSecondary,
                        )
                    }
                    Column(horizontalAlignment = Alignment.End) {
                        Text(
                            text = formatRupiah(ord.total),
                            fontSize = metrics.bodySp,
                            fontWeight = FontWeight.Bold,
                            color = FnbColors.PrimaryBlueDark,
                        )
                        Text(
                            text = "Lihat Struk",
                            fontSize = metrics.captionSp,
                            fontWeight = FontWeight.SemiBold,
                            color = FnbColors.PrimaryBlue,
                        )
                    }
                }
            }
        }
    }
}

/**
 * Layar Rincian Pesanan & Grand Total Pembayaran (meniru 09..11.jpg di HP & tablet-kasir/04.png di Tablet).
 */
@Composable
private fun CheckoutStepScreen(
    isTablet: Boolean,
    uiState: PosUiState,
    target: CheckoutTarget,
    enteredAmount: Long,
    bottomBarClearance: Dp,
    onOpenDiscount: () -> Unit,
    onSelectPreset: (PosPaymentQuickPreset) -> Unit,
    onCustomCashChanged: (String) -> Unit,
    onSplitCashAmountChanged: (String) -> Unit,
    onSplitCashReceivedChanged: (String) -> Unit,
    onProcessPayment: () -> Unit,
) {
    val total = target.breakdown.total
    val changeAmount = if (uiState.paymentMethod == PaymentMethod.CASH) {
        (enteredAmount - total).coerceAtLeast(0L)
    } else {
        0L
    }

    if (isTablet) {
        val metrics = currentFnbMetrics()
        val panePad = if (metrics.isSmallTablet) 12.dp else 18.dp
        Row(
            modifier = Modifier
                .fillMaxSize()
                .background(FnbColors.SurfaceWhite),
        ) {
            Column(
                modifier = Modifier
                    .weight(0.42f)
                    .fillMaxHeight()
                    .verticalScroll(rememberScrollState())
                    .padding(start = panePad, end = panePad, top = panePad, bottom = panePad + bottomBarClearance),
            ) {
                OrderDetailsSummaryColumn(
                    target = target,
                    onOpenDiscount = onOpenDiscount,
                    modifier = Modifier.fillMaxWidth(),
                )
            }
            Box(
                modifier = Modifier
                    .width(1.dp)
                    .fillMaxHeight()
                    .background(FnbColors.BorderSlate),
            )
            Column(
                modifier = Modifier
                    .weight(0.58f)
                    .fillMaxHeight()
                    .verticalScroll(rememberScrollState())
                    .padding(start = panePad, end = panePad, top = panePad, bottom = panePad + bottomBarClearance),
                verticalArrangement = Arrangement.spacedBy(if (metrics.isSmallTablet) 10.dp else 14.dp),
            ) {
                PaymentMethodSelectionColumn(
                    uiState = uiState,
                    total = total,
                    enteredAmount = enteredAmount,
                    changeAmount = changeAmount,
                    onSelectPreset = onSelectPreset,
                    onCustomCashChanged = onCustomCashChanged,
                    onSplitCashAmountChanged = onSplitCashAmountChanged,
                    onSplitCashReceivedChanged = onSplitCashReceivedChanged,
                    onProcessPayment = onProcessPayment,
                )
            }
        }
    } else {
        Column(
            modifier = Modifier
                .fillMaxSize()
                .background(FnbColors.SurfaceWhite)
                .verticalScroll(rememberScrollState())
                .padding(start = 16.dp, end = 16.dp, top = 16.dp, bottom = 16.dp + bottomBarClearance),
            verticalArrangement = Arrangement.spacedBy(14.dp),
        ) {
            OrderDetailsSummaryColumn(
                target = target,
                onOpenDiscount = onOpenDiscount,
                modifier = Modifier.fillMaxWidth(),
            )
            HorizontalDivider(thickness = 2.dp, color = FnbColors.DividerSlate)
            PaymentMethodSelectionColumn(
                uiState = uiState,
                total = total,
                enteredAmount = enteredAmount,
                changeAmount = changeAmount,
                onSelectPreset = onSelectPreset,
                onCustomCashChanged = onCustomCashChanged,
                onSplitCashAmountChanged = onSplitCashAmountChanged,
                onSplitCashReceivedChanged = onSplitCashReceivedChanged,
                onProcessPayment = onProcessPayment,
            )
        }
    }
}

@Composable
private fun OrderDetailsSummaryColumn(
    target: CheckoutTarget,
    onOpenDiscount: () -> Unit,
    modifier: Modifier = Modifier,
) {
    Column(
        modifier = modifier,
        verticalArrangement = Arrangement.spacedBy(8.dp),
    ) {
        Row(
            modifier = Modifier.fillMaxWidth(),
            horizontalArrangement = Arrangement.SpaceBetween,
        ) {
            Column {
                Text(target.headerCode, fontSize = 14.sp, fontWeight = FontWeight.Bold)
                Text(target.destinationLabel, fontSize = 12.sp, color = FnbColors.TextSecondary)
            }
            Text(
                text = target.customerLabel,
                fontSize = 13.sp,
                fontWeight = FontWeight.SemiBold,
                color = FnbColors.PrimaryBlue,
            )
        }
        HorizontalDivider(color = FnbColors.BorderSlate)

        target.itemSummaryLines.forEach { (qty, name, lineTotal) ->
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.SpaceBetween,
            ) {
                Text(
                    text = "$qty  $name",
                    fontSize = 13.sp,
                    color = FnbColors.TextPrimary,
                    modifier = Modifier.weight(1f),
                )
                Text(
                    text = formatRupiah(lineTotal),
                    fontSize = 13.sp,
                    fontWeight = FontWeight.SemiBold,
                )
            }
        }

        HorizontalDivider(color = FnbColors.BorderSlate)
        Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween) {
            Text("Total Sebelum Pajak", fontSize = 13.sp, color = FnbColors.TextSecondary)
            Text(formatRupiah(target.breakdown.subtotal), fontSize = 13.sp)
        }
        Row(
            modifier = Modifier
                .fillMaxWidth()
                .let { mod ->
                    if (!target.isPendingOrder) mod.clickable(onClick = onOpenDiscount) else mod
                },
            horizontalArrangement = Arrangement.SpaceBetween,
        ) {
            Text("Discount", fontSize = 13.sp, color = FnbColors.PrimaryBlue)
            Text("-${formatRupiah(target.breakdown.discount)}", fontSize = 13.sp)
        }
        Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween) {
            Text("Biaya Layanan (Rp)", fontSize = 13.sp, color = FnbColors.TextSecondary)
            Text(formatRupiah(target.breakdown.serviceAmount), fontSize = 13.sp)
        }
        Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween) {
            Text("Pajak", fontSize = 13.sp, color = FnbColors.TextSecondary)
            Text(formatRupiah(target.breakdown.taxAmount), fontSize = 13.sp)
        }
        HorizontalDivider(color = FnbColors.BorderSlate)
        Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween) {
            Text("Total", fontSize = 16.sp, fontWeight = FontWeight.Bold)
            Text(
                formatRupiah(target.breakdown.total),
                fontSize = 16.sp,
                fontWeight = FontWeight.ExtraBold,
                color = FnbColors.PrimaryBlue,
            )
        }
    }
}

@Composable
private fun PaymentMethodSelectionColumn(
    uiState: PosUiState,
    total: Long,
    enteredAmount: Long,
    changeAmount: Long,
    onSelectPreset: (PosPaymentQuickPreset) -> Unit,
    onCustomCashChanged: (String) -> Unit,
    onSplitCashAmountChanged: (String) -> Unit,
    onSplitCashReceivedChanged: (String) -> Unit,
    onProcessPayment: () -> Unit,
) {
    Row(
        modifier = Modifier.fillMaxWidth(),
        horizontalArrangement = Arrangement.SpaceBetween,
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Text("Grand Total", fontSize = 18.sp, fontWeight = FontWeight.Bold)
        Text(
            text = formatRupiah(total),
            fontSize = 20.sp,
            fontWeight = FontWeight.ExtraBold,
            color = FnbColors.PrimaryBlue,
        )
    }

    HorizontalDivider(color = FnbColors.BorderSlate)

    Text("Tunai", fontSize = 14.sp, fontWeight = FontWeight.Bold, color = FnbColors.TextPrimary)

    Row(
        modifier = Modifier.fillMaxWidth(),
        horizontalArrangement = Arrangement.spacedBy(8.dp),
    ) {
        QuickPayButton(
            text = "Uang Pas",
            selected = uiState.quickPreset == PosPaymentQuickPreset.EXACT,
            onClick = { onSelectPreset(PosPaymentQuickPreset.EXACT) },
            modifier = Modifier.weight(1f),
        )
        QuickPayButton(
            text = "Lainnya",
            selected = uiState.quickPreset == PosPaymentQuickPreset.CUSTOM,
            onClick = { onSelectPreset(PosPaymentQuickPreset.CUSTOM) },
            modifier = Modifier.weight(1f),
        )
    }
    Row(
        modifier = Modifier.fillMaxWidth(),
        horizontalArrangement = Arrangement.spacedBy(8.dp),
    ) {
        QuickPayButton(
            text = "50.000",
            selected = uiState.quickPreset == PosPaymentQuickPreset.NOMINAL_50K,
            onClick = { onSelectPreset(PosPaymentQuickPreset.NOMINAL_50K) },
            modifier = Modifier.weight(1f),
        )
        QuickPayButton(
            text = "100.000",
            selected = uiState.quickPreset == PosPaymentQuickPreset.NOMINAL_100K,
            onClick = { onSelectPreset(PosPaymentQuickPreset.NOMINAL_100K) },
            modifier = Modifier.weight(1f),
        )
    }

    if (uiState.quickPreset == PosPaymentQuickPreset.CUSTOM) {
        OutlinedTextField(
            value = uiState.customCashInput,
            onValueChange = onCustomCashChanged,
            label = { Text("Nominal Tunai Diterima (Rp)") },
            keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Number),
            singleLine = true,
            modifier = Modifier.fillMaxWidth(),
        )
    }

    Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween) {
        Text("Pembayaran", fontSize = 13.sp, color = FnbColors.TextSecondary)
        Text(
            text = if (enteredAmount > 0L) formatRupiah(enteredAmount) else "-",
            fontSize = 14.sp,
            fontWeight = FontWeight.Bold,
        )
    }
    Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween) {
        Text("Kembali", fontSize = 13.sp, color = FnbColors.TextSecondary)
        Text(
            text = formatRupiah(changeAmount),
            fontSize = 14.sp,
            fontWeight = FontWeight.Bold,
            color = FnbColors.PrimaryBlue,
        )
    }

    HorizontalDivider(color = FnbColors.BorderSlate)

    Text("QRIS", fontSize = 14.sp, fontWeight = FontWeight.Bold, color = FnbColors.TextPrimary)
    Surface(
        shape = RoundedCornerShape(10.dp),
        color = if (uiState.quickPreset == PosPaymentQuickPreset.QRIS) FnbColors.PrimaryBlue else FnbColors.SurfaceWhite,
        border = BorderStroke(
            1.dp,
            if (uiState.quickPreset == PosPaymentQuickPreset.QRIS) FnbColors.PrimaryBlue else FnbColors.PrimaryBlue.copy(alpha = 0.6f),
        ),
        modifier = Modifier
            .fillMaxWidth()
            .clickable { onSelectPreset(PosPaymentQuickPreset.QRIS) },
    ) {
        Row(
            modifier = Modifier.padding(horizontal = 14.dp, vertical = 12.dp),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.Center,
        ) {
            Icon(
                imageVector = Icons.Default.QrCode2,
                contentDescription = "QRIS",
                tint = if (uiState.quickPreset == PosPaymentQuickPreset.QRIS) Color.White else FnbColors.PrimaryBlue,
            )
            Spacer(modifier = Modifier.width(8.dp))
            Text(
                text = "QRIS Statis Outlet",
                fontSize = 14.sp,
                fontWeight = FontWeight.Bold,
                color = if (uiState.quickPreset == PosPaymentQuickPreset.QRIS) Color.White else FnbColors.PrimaryBlue,
            )
        }
    }

    HorizontalDivider(color = FnbColors.BorderSlate)

    Text("Split (Tunai + QRIS)", fontSize = 14.sp, fontWeight = FontWeight.Bold, color = FnbColors.TextPrimary)
    val isSplitSelected = uiState.quickPreset == PosPaymentQuickPreset.SPLIT
    Surface(
        shape = RoundedCornerShape(10.dp),
        color = if (isSplitSelected) FnbColors.IndigoAccent else FnbColors.SurfaceWhite,
        border = BorderStroke(
            1.dp,
            if (isSplitSelected) FnbColors.IndigoAccent else FnbColors.IndigoAccent.copy(alpha = 0.6f),
        ),
        modifier = Modifier
            .fillMaxWidth()
            .clickable { onSelectPreset(PosPaymentQuickPreset.SPLIT) },
    ) {
        Row(
            modifier = Modifier.padding(horizontal = 14.dp, vertical = 12.dp),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.Center,
        ) {
            Icon(
                imageVector = Icons.AutoMirrored.Filled.CallSplit,
                contentDescription = "Split Payment",
                tint = if (isSplitSelected) Color.White else FnbColors.IndigoAccent,
            )
            Spacer(modifier = Modifier.width(8.dp))
            Text(
                text = "Split Tunai + QRIS",
                fontSize = 14.sp,
                fontWeight = FontWeight.Bold,
                color = if (isSplitSelected) Color.White else FnbColors.IndigoAccent,
            )
        }
    }

    val splitCashPortion = (uiState.splitCashAmountInput.toLongOrNull() ?: 0L).coerceIn(0L, total)
    val splitQrisPortion = (total - splitCashPortion).coerceAtLeast(0L)
    val splitCashRecv = uiState.splitCashReceivedInput.toLongOrNull() ?: splitCashPortion
    if (isSplitSelected) {
        OutlinedTextField(
            value = uiState.splitCashAmountInput,
            onValueChange = onSplitCashAmountChanged,
            label = { Text("Porsi Tunai (Rp)") },
            keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Number),
            singleLine = true,
            modifier = Modifier.fillMaxWidth(),
        )
        Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween) {
            Text("Porsi QRIS Otomatis", fontSize = 13.sp, color = FnbColors.TextSecondary)
            Text(
                text = formatRupiah(splitQrisPortion),
                fontSize = 14.sp,
                fontWeight = FontWeight.Bold,
                color = FnbColors.IndigoAccent,
            )
        }
        OutlinedTextField(
            value = uiState.splitCashReceivedInput,
            onValueChange = onSplitCashReceivedChanged,
            label = { Text("Tunai Diterima (Rp)") },
            keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Number),
            singleLine = true,
            modifier = Modifier.fillMaxWidth(),
        )
    }

    Spacer(modifier = Modifier.height(6.dp))

    val canProcess = when (uiState.paymentMethod) {
        PaymentMethod.QRIS -> true
        PaymentMethod.CASH -> enteredAmount >= total
        PaymentMethod.SPLIT -> splitCashPortion > 0L && splitQrisPortion > 0L && splitCashRecv >= splitCashPortion
    }
    FnbPrimaryButton(
        text = "Proses Bayar >",
        onClick = onProcessPayment,
        loading = uiState.isSubmitting,
        enabled = !uiState.isSubmitting && canProcess,
        modifier = Modifier.fillMaxWidth(),
    )
}

@Composable
private fun QuickPayButton(
    text: String,
    selected: Boolean,
    onClick: () -> Unit,
    modifier: Modifier = Modifier,
) {
    val metrics = currentFnbMetrics()
    Surface(
        shape = RoundedCornerShape(if (metrics.isSmallTablet) 8.dp else 10.dp),
        color = if (selected) FnbColors.PrimaryBlue else FnbColors.SurfaceWhite,
        border = BorderStroke(
            1.dp,
            if (selected) FnbColors.PrimaryBlue else FnbColors.PrimaryBlue.copy(alpha = 0.6f),
        ),
        modifier = modifier.clickable(onClick = onClick),
    ) {
        Box(
            modifier = Modifier.padding(
                vertical = if (metrics.isSmallTablet) 9.dp else 12.dp,
                horizontal = 8.dp,
            ),
            contentAlignment = Alignment.Center,
        ) {
            Text(
                text = text,
                fontSize = metrics.bodySp,
                fontWeight = FontWeight.Bold,
                color = if (selected) Color.White else FnbColors.PrimaryBlue,
            )
        }
    }
}
