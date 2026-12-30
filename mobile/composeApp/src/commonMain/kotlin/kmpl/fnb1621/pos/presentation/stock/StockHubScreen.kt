package kmpl.fnb1621.pos.presentation.stock

import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.BasicTextField
import androidx.compose.foundation.text.KeyboardActions
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.outlined.ReceiptLong
import androidx.compose.material.icons.automirrored.rounded.ArrowBack
import androidx.compose.material.icons.automirrored.rounded.KeyboardArrowLeft
import androidx.compose.material.icons.automirrored.rounded.KeyboardArrowRight
import androidx.compose.material.icons.filled.Close
import androidx.compose.material.icons.filled.LocalCafe
import androidx.compose.material.icons.filled.Print
import androidx.compose.material.icons.filled.Restaurant
import androidx.compose.material.icons.filled.Search
import androidx.compose.material.icons.filled.Warning
import androidx.compose.material.icons.outlined.Inventory2
import androidx.compose.material.icons.outlined.Kitchen
import androidx.compose.material.icons.outlined.LocalBar
import androidx.compose.material.icons.rounded.KeyboardArrowDown
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.DropdownMenu
import androidx.compose.material3.DropdownMenuItem
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.OutlinedTextFieldDefaults
import androidx.compose.material3.Surface
import androidx.compose.material3.Switch
import androidx.compose.material3.SwitchDefaults
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.SolidColor
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.text.SpanStyle
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.buildAnnotatedString
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.text.withStyle
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import kmpl.fnb1621.pos.core.designsystem.FnbActionFeedbackDialog
import kmpl.fnb1621.pos.core.designsystem.FnbColors
import kmpl.fnb1621.pos.core.designsystem.FnbMessageBanner
import kmpl.fnb1621.pos.core.designsystem.FnbOutlinedButton
import kmpl.fnb1621.pos.core.designsystem.FnbPrimaryButton
import kmpl.fnb1621.pos.core.designsystem.FnbStatusBadge
import kmpl.fnb1621.pos.core.designsystem.currentFnbMetrics
import kmpl.fnb1621.pos.core.printer.PairedThermalPrinter
import kmpl.fnb1621.pos.core.printer.PaperSize
import kmpl.fnb1621.pos.core.printer.PrinterConnectionState
import kmpl.fnb1621.pos.core.util.formatRupiah
import kmpl.fnb1621.pos.domain.model.MenuStockAlertLevel
import kmpl.fnb1621.pos.domain.model.MenuStockEntry
import kmpl.fnb1621.pos.domain.model.OpnamePhase
import kmpl.fnb1621.pos.domain.model.OutletIngredientStockItem
import kmpl.fnb1621.pos.domain.model.OutletStockRequestEntry
import kmpl.fnb1621.pos.domain.model.PrinterStationConfig
import kmpl.fnb1621.pos.domain.model.WarehouseTransferEntry
import kmpl.fnb1621.pos.presentation.opname.OpnameScreen
import kmpl.fnb1621.pos.presentation.opname.OpnameViewModel
import kmpl.fnb1621.pos.presentation.printer.PrinterViewModel
import kmpl.fnb1621.pos.presentation.waste.WasteScreen
import kmpl.fnb1621.pos.presentation.waste.WasteViewModel

@Composable
fun StockHubScreen(
    viewModel: StockHubViewModel,
    opnameViewModel: OpnameViewModel,
    wasteViewModel: WasteViewModel,
    printerViewModel: PrinterViewModel,
    opnameInitialPhase: OpnamePhase,
    onBack: () -> Unit,
    bottomBarClearance: Dp = 0.dp,
) {
    val uiState by viewModel.uiState.collectAsState()
    val printerUiState by printerViewModel.uiState.collectAsState()
    val printerConnState by printerViewModel.connectionState.collectAsState()

    Column(
        modifier = Modifier
            .fillMaxSize()
            .background(FnbColors.PageBackground),
    ) {
        StockHubSubTabBar(
            activeTab = uiState.activeSubTab,
            pendingTransferCount = uiState.transfersData?.pendingTransfers?.size ?: 0,
            onSelectTab = { tab ->
                viewModel.selectSubTab(tab)
                if (tab == StockHubTab.OPNAME) {
                    opnameViewModel.loadData()
                }
            },
        )

        uiState.bannerMessage?.let { msg ->
            Box(modifier = Modifier.padding(horizontal = 12.dp, vertical = 6.dp)) {
                FnbMessageBanner(
                    message = msg,
                    isError = uiState.bannerIsError,
                    onDismiss = viewModel::dismissBanner,
                )
            }
        }

        Box(modifier = Modifier.weight(1f).fillMaxWidth()) {
            when (uiState.activeSubTab) {
                StockHubTab.STOK_MENU -> {
                    MenuStockTabContent(
                        uiState = uiState,
                        bottomBarClearance = bottomBarClearance,
                        onSearchChanged = viewModel::onMenuSearchQueryChanged,
                        onToggleMenu = viewModel::toggleMenuAvailability,
                        onReload = viewModel::loadMenuStock,
                    )
                }

                StockHubTab.KIRIMAN_STOK -> {
                    TransfersTabContent(
                        uiState = uiState,
                        bottomBarClearance = bottomBarClearance,
                        onSearchInputChanged = viewModel::onTransferSearchInputChanged,
                        onApplySearch = viewModel::applyTransferSearch,
                        onSelectDatePreset = viewModel::selectTransferDatePreset,
                        onClickReceive = viewModel::openReceiveConfirmDialog,
                        onClickReject = viewModel::openRejectDialog,
                        onClickDetail = viewModel::openTransferDetailDialog,
                        onChangePageSize = viewModel::changeTransferPageSize,
                        onGoToPage = viewModel::goToTransferPage,
                        onReload = viewModel::loadTransfers,
                    )
                }

                StockHubTab.REQUEST -> {
                    RequestsTabContent(
                        uiState = uiState,
                        bottomBarClearance = bottomBarClearance,
                        onSearchInputChanged = viewModel::onRequestSearchInputChanged,
                        onApplySearch = viewModel::applyRequestSearch,
                        onSelectFilter = viewModel::selectRequestFilter,
                        onQtyChanged = viewModel::onRequestQtyChanged,
                        onSendRequest = viewModel::submitQuickStockRequest,
                        onChangePageSize = viewModel::changeRequestPageSize,
                        onGoToPage = viewModel::goToRequestPage,
                        onReload = viewModel::loadRequests,
                    )
                }

                StockHubTab.OPNAME -> {
                    if (uiState.showWastePanel) {
                        Column(modifier = Modifier.fillMaxSize()) {
                            Surface(
                                color = FnbColors.SurfaceWhite,
                                border = BorderStroke(1.dp, FnbColors.BorderSlate),
                                modifier = Modifier.fillMaxWidth(),
                            ) {
                                Row(
                                    modifier = Modifier
                                        .fillMaxWidth()
                                        .padding(horizontal = 12.dp, vertical = 8.dp),
                                    verticalAlignment = Alignment.CenterVertically,
                                    horizontalArrangement = Arrangement.SpaceBetween,
                                ) {
                                    Row(
                                        modifier = Modifier
                                            .clip(RoundedCornerShape(8.dp))
                                            .clickable { viewModel.setWastePanelVisible(false) }
                                            .padding(horizontal = 6.dp, vertical = 6.dp),
                                        verticalAlignment = Alignment.CenterVertically,
                                    ) {
                                        Icon(
                                            imageVector = Icons.AutoMirrored.Rounded.ArrowBack,
                                            contentDescription = "Kembali ke Opname",
                                            tint = FnbColors.PrimaryBlue,
                                            modifier = Modifier.size(18.dp),
                                        )
                                        Spacer(modifier = Modifier.width(6.dp))
                                        Text(
                                            text = "Kembali ke Opname",
                                            fontSize = 13.sp,
                                            fontWeight = FontWeight.SemiBold,
                                            color = FnbColors.PrimaryBlue,
                                        )
                                    }
                                    FnbStatusBadge(
                                        text = "Barang Rusak / Waste",
                                        backgroundColor = FnbColors.SoftRedBg,
                                        textColor = FnbColors.DangerRed,
                                    )
                                }
                            }
                            Box(modifier = Modifier.weight(1f)) {
                                WasteScreen(
                                    viewModel = wasteViewModel,
                                    onBack = { viewModel.setWastePanelVisible(false) },
                                    showTopBar = false,
                                    bottomBarClearance = bottomBarClearance,
                                )
                            }
                        }
                    } else {
                        OpnameScreen(
                            initialPhase = opnameInitialPhase,
                            viewModel = opnameViewModel,
                            onBack = onBack,
                            showTopBar = false,
                            bottomBarClearance = bottomBarClearance,
                            onOpenWaste = {
                                wasteViewModel.loadData()
                                viewModel.setWastePanelVisible(true)
                            },
                        )
                    }
                }

                StockHubTab.PRINTER -> {
                    PrinterStationsTabContent(
                        uiState = uiState,
                        autoPrintOnPay = printerUiState.autoPrintOnPay,
                        autoPrintOnOpenBill = printerUiState.autoPrintOnOpenBill,
                        printerFeedback = printerUiState.feedbackMessage,
                        printerFeedbackIsError = printerUiState.isError,
                        printerConnState = printerConnState,
                        bottomBarClearance = bottomBarClearance,
                        onToggleAutoPay = printerViewModel::toggleAutoPrintOnPay,
                        onToggleAutoOpenBill = printerViewModel::toggleAutoPrintOnOpenBill,
                        onDismissPrinterFeedback = printerViewModel::clearMessage,
                        onToggleStationActive = viewModel::toggleStationActive,
                        onCyclePaperSize = { station ->
                            viewModel.cycleStationPaperSize(station)
                            if (station.stationRole.equals("cashier", ignoreCase = true)) {
                                val nextSize = if (station.paperSize == "58mm") PaperSize.MM_80 else PaperSize.MM_58
                                printerViewModel.selectPaperSize(nextSize)
                            }
                        },
                        onCycleTemplate = viewModel::cycleStationTemplate,
                        onScanBt = viewModel::openBtPickerForStation,
                        onConnectStation = { station ->
                            val devId = station.btDeviceId
                            if (!devId.isNullOrBlank() && printerUiState.hasPermission) {
                                printerViewModel.connectPrinter(
                                    PairedThermalPrinter(
                                        name = station.btDeviceName ?: devId,
                                        macAddress = devId,
                                    ),
                                )
                            } else {
                                viewModel.openBtPickerForStation(station)
                            }
                        },
                        onTestPrint = { station ->
                            val paper = if (station.paperSize == "80mm") PaperSize.MM_80 else PaperSize.MM_58
                            printerViewModel.selectPaperSize(paper)
                            printerViewModel.printTestTicket("${station.outletName} • ${station.stationName}")
                        },
                        onReload = viewModel::loadPrinters,
                    )
                }
            }
        }
    }

    // Dialog Konfirmasi & Detail Kiriman Stok
    uiState.pendingReceiveTransfer?.let { transfer ->
        ReceiveTransferConfirmDialog(
            transfer = transfer,
            isBusy = uiState.respondingTransferId == transfer.id,
            onConfirm = { viewModel.confirmReceiveTransfer(transfer) },
            onDismiss = viewModel::dismissReceiveConfirmDialog,
        )
    }

    uiState.pendingRejectTransfer?.let { transfer ->
        RejectTransferDialog(
            transfer = transfer,
            isBusy = uiState.respondingTransferId == transfer.id,
            onConfirm = { reason -> viewModel.confirmRejectTransfer(transfer, reason) },
            onDismiss = viewModel::dismissRejectDialog,
        )
    }

    uiState.selectedTransferDetail?.let { transfer ->
        TransferDetailDialog(
            transfer = transfer,
            onDismiss = viewModel::dismissTransferDetailDialog,
        )
    }

    // Dialog Scan / Pilih Bluetooth per Station
    uiState.btPickerTargetStation?.let { targetStation ->
        StationBluetoothPickerDialog(
            station = targetStation,
            printerViewModel = printerViewModel,
            isSaving = uiState.savingStationId == targetStation.id,
            onSelectDevice = { printer -> viewModel.bindBluetoothDeviceToStation(targetStation, printer) },
            onClearDevice = { viewModel.unbindBluetoothDeviceFromStation(targetStation) },
            onDismiss = viewModel::dismissBtPickerForStation,
        )
    }

    // Pop-up feedback aksi
    uiState.actionFeedback?.let { fb ->
        FnbActionFeedbackDialog(
            title = fb.title,
            message = fb.message,
            isSuccess = fb.isSuccess,
            detailLines = fb.detailLines,
            onDismiss = viewModel::dismissActionFeedback,
        )
    }
}

@Composable
private fun StockHubSubTabBar(
    activeTab: StockHubTab,
    pendingTransferCount: Int,
    onSelectTab: (StockHubTab) -> Unit,
) {
    val metrics = currentFnbMetrics()
    Surface(
        color = FnbColors.SurfaceWhite,
        shadowElevation = 1.dp,
        modifier = Modifier.fillMaxWidth(),
    ) {
        Column {
            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .horizontalScroll(rememberScrollState())
                    .padding(
                        horizontal = metrics.pagePadding,
                        vertical = if (metrics.isSmallTablet) 6.dp else 10.dp,
                    ),
                horizontalArrangement = Arrangement.spacedBy(8.dp),
                verticalAlignment = Alignment.CenterVertically,
            ) {
                StockHubTab.entries.forEach { tab ->
                    val selected = activeTab == tab
                    val displayLabel = if (tab == StockHubTab.KIRIMAN_STOK && pendingTransferCount > 0) {
                        "${tab.label} ($pendingTransferCount)"
                    } else {
                        tab.label
                    }
                    Box(
                        modifier = Modifier
                            .heightIn(min = metrics.compactControlHeight)
                            .clip(RoundedCornerShape(10.dp))
                            .background(if (selected) FnbColors.PrimaryBlue else Color.Transparent)
                            .clickable { onSelectTab(tab) }
                            .padding(
                                horizontal = if (metrics.isSmallTablet) 10.dp else 14.dp,
                                vertical = if (metrics.isSmallTablet) 6.dp else 8.dp,
                            ),
                        contentAlignment = Alignment.Center,
                    ) {
                        Text(
                            text = displayLabel,
                            fontSize = metrics.bodySp,
                            fontWeight = if (selected) FontWeight.Bold else FontWeight.Medium,
                            color = if (selected) Color.White else FnbColors.TextPrimary,
                            maxLines = 1,
                        )
                    }
                }
            }
            HorizontalDivider(color = FnbColors.DividerSlate)
        }
    }
}

// ============================================================================
// SUB-TAB 1: STOK MENU (Highlight Merah Tegas untuk status Menipis / Habis)
// ============================================================================

@Composable
private fun MenuStockTabContent(
    uiState: StockHubUiState,
    bottomBarClearance: Dp,
    onSearchChanged: (String) -> Unit,
    onToggleMenu: (MenuStockEntry, Boolean) -> Unit,
    onReload: () -> Unit,
) {
    val pageData = uiState.menuStockData
    val filteredItems = remember(pageData?.items, uiState.menuSearchQuery) {
        filterMenuStockItems(pageData?.items.orEmpty(), uiState.menuSearchQuery)
    }
    val lowOrEmptyCount = remember(pageData?.items) {
        pageData?.items.orEmpty().count {
            !it.isAvailable ||
                it.alertLevel == MenuStockAlertLevel.LOW ||
                it.alertLevel == MenuStockAlertLevel.EMPTY
        }
    }

    Column(modifier = Modifier.fillMaxSize()) {
        // Search Input (Gambar 1)
        Box(
            modifier = Modifier
                .fillMaxWidth()
                .padding(horizontal = 12.dp, vertical = 10.dp),
        ) {
            OutlinedTextField(
                value = uiState.menuSearchQuery,
                onValueChange = onSearchChanged,
                leadingIcon = {
                    Icon(
                        imageVector = Icons.Default.Search,
                        contentDescription = null,
                        tint = FnbColors.TextMuted,
                    )
                },
                trailingIcon = {
                    if (uiState.menuSearchQuery.isNotEmpty()) {
                        IconButton(onClick = { onSearchChanged("") }) {
                            Icon(Icons.Default.Close, contentDescription = "Bersihkan", tint = FnbColors.TextMuted)
                        }
                    }
                },
                placeholder = { Text("Cari menu...", color = FnbColors.TextMuted) },
                singleLine = true,
                shape = RoundedCornerShape(12.dp),
                colors = OutlinedTextFieldDefaults.colors(
                    focusedContainerColor = FnbColors.SurfaceWhite,
                    unfocusedContainerColor = FnbColors.SurfaceWhite,
                    focusedBorderColor = FnbColors.PrimaryBlue,
                    unfocusedBorderColor = FnbColors.BorderSlate,
                ),
                modifier = Modifier.fillMaxWidth(),
            )
        }

        if (lowOrEmptyCount > 0) {
            Surface(
                color = FnbColors.SoftRedBg,
                shape = RoundedCornerShape(10.dp),
                border = BorderStroke(1.dp, FnbColors.DangerRed.copy(alpha = 0.45f)),
                modifier = Modifier
                    .fillMaxWidth()
                    .padding(horizontal = 12.dp, vertical = 2.dp),
            ) {
                Row(
                    modifier = Modifier.padding(horizontal = 12.dp, vertical = 8.dp),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(8.dp),
                ) {
                    Icon(
                        imageVector = Icons.Default.Warning,
                        contentDescription = null,
                        tint = FnbColors.DangerRed,
                        modifier = Modifier.size(18.dp),
                    )
                    Text(
                        text = "$lowOrEmptyCount menu bahan menipis atau habis — segera restock / matikan ketersediaan.",
                        fontSize = 12.sp,
                        fontWeight = FontWeight.SemiBold,
                        color = FnbColors.DangerRed,
                    )
                }
            }
            Spacer(modifier = Modifier.height(6.dp))
        }

        if (uiState.isLoadingMenuStock && pageData == null) {
            Box(modifier = Modifier.fillMaxSize(), contentAlignment = Alignment.Center) {
                CircularProgressIndicator(color = FnbColors.PrimaryBlue)
            }
            return
        }

        if (filteredItems.isEmpty()) {
            EmptyStateCard(
                title = "Menu tidak ditemukan",
                subtitle = "Coba kata kunci lain atau muat ulang data stok menu outlet.",
                onReload = onReload,
            )
            return
        }

        LazyColumn(
            modifier = Modifier.fillMaxSize(),
            contentPadding = PaddingValues(
                start = 12.dp,
                end = 12.dp,
                top = 4.dp,
                bottom = 16.dp + bottomBarClearance,
            ),
            verticalArrangement = Arrangement.spacedBy(10.dp),
        ) {
            items(filteredItems, key = { it.id }) { item ->
                MenuStockRowCard(
                    item = item,
                    canToggle = pageData?.canToggleMenu != false,
                    isToggling = uiState.togglingProductId == item.id,
                    onToggle = { nextChecked -> onToggleMenu(item, nextChecked) },
                )
            }
        }
    }
}

@Composable
private fun MenuStockRowCard(
    item: MenuStockEntry,
    canToggle: Boolean,
    isToggling: Boolean,
    onToggle: (Boolean) -> Unit,
) {
    val isEmpty = !item.isAvailable || item.alertLevel == MenuStockAlertLevel.EMPTY
    val isLow = !isEmpty && item.alertLevel == MenuStockAlertLevel.LOW

    // Highlight merah tegas untuk stok menipis & habis agar mudah dilihat di Light & Dark Mode
    val isDark = FnbColors.isDark
    val cardColor = when {
        isLow -> if (isDark) Color(0xFF3B151D) else Color(0xFFFFF1F2)
        isEmpty -> if (isDark) Color(0xFF2B141A) else Color(0xFFFEF2F2)
        else -> FnbColors.SurfaceWhite
    }
    val cardBorder = when {
        isLow -> BorderStroke(1.5.dp, FnbColors.DangerRed)
        isEmpty -> BorderStroke(1.dp, FnbColors.DangerRed.copy(alpha = 0.45f))
        else -> BorderStroke(1.dp, FnbColors.BorderSlate)
    }
    val isBeverage = item.categoryName.contains("minum", ignoreCase = true) ||
        item.categoryName.contains("kopi", ignoreCase = true) ||
        item.categoryName.contains("tea", ignoreCase = true)
    val iconTint = when {
        isLow || isEmpty -> FnbColors.DangerRed
        isBeverage -> FnbColors.PrimaryBlueDark
        else -> FnbColors.WarningAmber
    }
    val iconBg = when {
        isLow || isEmpty -> FnbColors.SoftRedBg
        isBeverage -> FnbColors.SoftBlueTint
        else -> FnbColors.SoftAmberBg
    }

    Surface(
        color = cardColor,
        shape = RoundedCornerShape(14.dp),
        border = cardBorder,
        modifier = Modifier.fillMaxWidth(),
    ) {
        Row(
            modifier = Modifier
                .fillMaxWidth()
                .padding(horizontal = 14.dp, vertical = 12.dp),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(12.dp),
        ) {
            Box(
                modifier = Modifier
                    .size(44.dp)
                    .clip(RoundedCornerShape(12.dp))
                    .background(iconBg),
                contentAlignment = Alignment.Center,
            ) {
                Icon(
                    imageVector = if (isBeverage) Icons.Default.LocalCafe else Icons.Default.Restaurant,
                    contentDescription = null,
                    tint = iconTint,
                    modifier = Modifier.size(22.dp),
                )
            }

            Column(
                modifier = Modifier.weight(1f),
                verticalArrangement = Arrangement.spacedBy(4.dp),
            ) {
                Text(
                    text = item.name,
                    fontSize = 15.sp,
                    fontWeight = FontWeight.Bold,
                    color = FnbColors.TextPrimary,
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis,
                )

                Row(
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(8.dp),
                ) {
                    if (isEmpty) {
                        FnbStatusBadge(
                            text = "HABIS",
                            backgroundColor = FnbColors.SoftRedBg,
                            textColor = FnbColors.DangerRed,
                        )
                        item.limitingIngredientLabel?.let { lbl ->
                            Text(
                                text = "Bahan: $lbl",
                                fontSize = 12.sp,
                                fontWeight = FontWeight.SemiBold,
                                color = FnbColors.DangerRed,
                                maxLines = 1,
                                overflow = TextOverflow.Ellipsis,
                            )
                        }
                    } else if (isLow) {
                        Text(
                            text = "Bahan: ${item.limitingIngredientLabel ?: item.categoryName}",
                            fontSize = 12.5.sp,
                            fontWeight = FontWeight.Bold,
                            color = FnbColors.DangerRed,
                            maxLines = 1,
                            overflow = TextOverflow.Ellipsis,
                            modifier = Modifier.weight(1f, fill = false),
                        )
                        // Badge merah solid agar status "Menipis" sangat mencolok (permintaan user)
                        Surface(
                            color = FnbColors.DangerRed,
                            shape = RoundedCornerShape(999.dp),
                        ) {
                            Row(
                                modifier = Modifier.padding(horizontal = 8.dp, vertical = 3.dp),
                                verticalAlignment = Alignment.CenterVertically,
                                horizontalArrangement = Arrangement.spacedBy(4.dp),
                            ) {
                                Icon(
                                    imageVector = Icons.Default.Warning,
                                    contentDescription = null,
                                    tint = Color.White,
                                    modifier = Modifier.size(12.dp),
                                )
                                Text(
                                    text = "Menipis",
                                    fontSize = 11.sp,
                                    fontWeight = FontWeight.Bold,
                                    color = Color.White,
                                )
                            }
                        }
                    } else {
                        val subtitleText = item.limitingIngredientLabel?.let { "Bahan: $it" }
                            ?: "${item.categoryName} · Siap dijual"
                        Text(
                            text = subtitleText,
                            fontSize = 12.5.sp,
                            fontWeight = FontWeight.Medium,
                            color = FnbColors.TextSecondary,
                            maxLines = 1,
                            overflow = TextOverflow.Ellipsis,
                        )
                    }
                }
            }

            if (isToggling) {
                CircularProgressIndicator(
                    modifier = Modifier.size(24.dp),
                    strokeWidth = 2.dp,
                    color = FnbColors.PrimaryBlue,
                )
            } else {
                Switch(
                    checked = item.isAvailable,
                    onCheckedChange = onToggle,
                    enabled = canToggle,
                    colors = SwitchDefaults.colors(
                        checkedThumbColor = Color.White,
                        checkedTrackColor = FnbColors.SuccessGreen,
                        uncheckedThumbColor = Color.White,
                        uncheckedTrackColor = Color(0xFFCBD5E1),
                        uncheckedBorderColor = Color.Transparent,
                    ),
                )
            }
        }
    }
}

// ============================================================================
// SUB-TAB 2: KIRIMAN STOK (Gambar 2 & 3)
// ============================================================================

@Composable
private fun TransfersTabContent(
    uiState: StockHubUiState,
    bottomBarClearance: Dp,
    onSearchInputChanged: (String) -> Unit,
    onApplySearch: () -> Unit,
    onSelectDatePreset: (TransferDatePreset) -> Unit,
    onClickReceive: (WarehouseTransferEntry) -> Unit,
    onClickReject: (WarehouseTransferEntry) -> Unit,
    onClickDetail: (WarehouseTransferEntry) -> Unit,
    onChangePageSize: (Int) -> Unit,
    onGoToPage: (Int) -> Unit,
    onReload: () -> Unit,
) {
    val pageData = uiState.transfersData
    val filteredPending = remember(pageData?.pendingTransfers, uiState.appliedTransferQuery) {
        filterPendingTransfers(pageData?.pendingTransfers.orEmpty(), uiState.appliedTransferQuery)
    }
    val filteredHistory = remember(
        pageData?.historyTransfers,
        uiState.appliedTransferQuery,
        uiState.transferDatePreset,
    ) {
        filterTransferHistory(
            items = pageData?.historyTransfers.orEmpty(),
            query = uiState.appliedTransferQuery,
            preset = uiState.transferDatePreset,
        )
    }
    val paginatedHistory = remember(filteredHistory, uiState.transferCurrentPage, uiState.transferPageSize) {
        paginateList(filteredHistory, uiState.transferCurrentPage, uiState.transferPageSize)
    }

    Column(modifier = Modifier.fillMaxSize()) {
        Column(
            modifier = Modifier
                .fillMaxWidth()
                .padding(horizontal = 12.dp, vertical = 10.dp),
            verticalArrangement = Arrangement.spacedBy(8.dp),
        ) {
            StockSearchApplyRow(
                query = uiState.transferSearchInput,
                placeholder = "Cari no. mutasi...",
                onQueryChange = onSearchInputChanged,
                onApply = onApplySearch,
            )

            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .horizontalScroll(rememberScrollState()),
                horizontalArrangement = Arrangement.spacedBy(8.dp),
            ) {
                TransferDatePreset.entries.forEach { preset ->
                    val selected = uiState.transferDatePreset == preset
                    StockFilterChipPill(
                        label = preset.label,
                        selected = selected,
                        onClick = { onSelectDatePreset(preset) },
                    )
                }
            }
        }

        if (uiState.isLoadingTransfers && pageData == null) {
            Box(modifier = Modifier.weight(1f).fillMaxWidth(), contentAlignment = Alignment.Center) {
                CircularProgressIndicator(color = FnbColors.PrimaryBlue)
            }
        } else if (pageData != null && (!pageData.schemaReady || pageData.message.isNotBlank())) {
            Column(
                modifier = Modifier.weight(1f).padding(16.dp),
                verticalArrangement = Arrangement.spacedBy(10.dp),
            ) {
                Surface(
                    color = FnbColors.SoftAmberBg,
                    shape = RoundedCornerShape(14.dp),
                    border = BorderStroke(1.dp, FnbColors.WarningAmber.copy(alpha = 0.45f)),
                    modifier = Modifier.fillMaxWidth(),
                ) {
                    Text(
                        text = pageData.message.ifBlank { "Data kiriman stok belum tersedia." },
                        fontSize = 13.sp,
                        color = FnbColors.TextPrimary,
                        modifier = Modifier.padding(14.dp),
                    )
                }
                FnbOutlinedButton(text = "Muat Ulang", onClick = onReload, modifier = Modifier.fillMaxWidth())
            }
        } else {
            LazyColumn(
                modifier = Modifier.weight(1f).fillMaxWidth(),
                contentPadding = PaddingValues(horizontal = 12.dp, vertical = 4.dp),
                verticalArrangement = Arrangement.spacedBy(10.dp),
            ) {
                // PENDING RECEIPT SECTION
                item {
                    SectionCaptionTitle("PENDING RECEIPT (${filteredPending.size})")
                }

                if (filteredPending.isEmpty()) {
                    item {
                        Surface(
                            color = FnbColors.SurfaceWhite,
                            shape = RoundedCornerShape(14.dp),
                            border = BorderStroke(1.dp, FnbColors.BorderSlate),
                            modifier = Modifier.fillMaxWidth(),
                        ) {
                            Text(
                                text = "Tidak ada kiriman barang yang menunggu konfirmasi.",
                                fontSize = 13.sp,
                                color = FnbColors.TextMuted,
                                modifier = Modifier.padding(16.dp),
                            )
                        }
                    }
                } else {
                    items(filteredPending, key = { it.id }) { transfer ->
                        PendingTransferCard(
                            transfer = transfer,
                            canRespond = pageData?.canManageTransfers == true,
                            isResponding = uiState.respondingTransferId == transfer.id,
                            onReject = { onClickReject(transfer) },
                            onReceive = { onClickReceive(transfer) },
                        )
                    }
                }

                // RIWAYAT MUTASI MASUK SECTION
                item {
                    Spacer(modifier = Modifier.height(6.dp))
                    SectionCaptionTitle("RIWAYAT MUTASI MASUK")
                }

                if (paginatedHistory.items.isEmpty()) {
                    item {
                        Surface(
                            color = FnbColors.SurfaceWhite,
                            shape = RoundedCornerShape(14.dp),
                            border = BorderStroke(1.dp, FnbColors.BorderSlate),
                            modifier = Modifier.fillMaxWidth(),
                        ) {
                            Text(
                                text = "Belum ada riwayat mutasi masuk pada rentang tanggal ini.",
                                fontSize = 13.sp,
                                color = FnbColors.TextMuted,
                                modifier = Modifier.padding(16.dp),
                            )
                        }
                    }
                } else {
                    items(paginatedHistory.items, key = { "hist-${it.id}" }) { transfer ->
                        HistoryTransferCard(
                            transfer = transfer,
                            onDetailClick = { onClickDetail(transfer) },
                        )
                    }
                }

                item { Spacer(modifier = Modifier.height(4.dp)) }
            }
        }

        StockPaginationBar(
            pageSize = uiState.transferPageSize,
            currentPage = paginatedHistory.currentPage,
            totalPages = paginatedHistory.totalPages,
            bottomBarClearance = bottomBarClearance,
            onChangePageSize = onChangePageSize,
            onGoToPage = onGoToPage,
        )
    }
}

@Composable
private fun PendingTransferCard(
    transfer: WarehouseTransferEntry,
    canRespond: Boolean,
    isResponding: Boolean,
    onReject: () -> Unit,
    onReceive: () -> Unit,
) {
    val isInProgress = transfer.status.equals("approved", ignoreCase = true) ||
        transfer.status.equals("in_transit", ignoreCase = true)
    Surface(
        color = FnbColors.SurfaceWhite,
        shape = RoundedCornerShape(16.dp),
        border = BorderStroke(1.dp, FnbColors.BorderSlate),
        modifier = Modifier.fillMaxWidth(),
    ) {
        Column(
            modifier = Modifier.padding(14.dp),
            verticalArrangement = Arrangement.spacedBy(10.dp),
        ) {
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.SpaceBetween,
                verticalAlignment = Alignment.Top,
            ) {
                Column(modifier = Modifier.weight(1f)) {
                    Text(
                        text = "#${transfer.transferNo}",
                        fontSize = 15.sp,
                        fontWeight = FontWeight.Bold,
                        color = FnbColors.TextPrimary,
                    )
                    Text(
                        text = "Dikirim: ${formatTransferTimestampWib(transfer.createdAt, transfer.transferDate)} · Dari: ${transfer.sourceLabel}",
                        fontSize = 12.sp,
                        color = FnbColors.TextSecondary,
                    )
                }
                Spacer(modifier = Modifier.width(8.dp))
                FnbStatusBadge(
                    text = if (isInProgress) "Diproses" else "Menunggu",
                    backgroundColor = if (isInProgress) FnbColors.SoftBlueTint else FnbColors.SoftAmberBg,
                    textColor = if (isInProgress) FnbColors.PrimaryBlue else FnbColors.WarningAmber,
                )
            }

            // Box Item Mutasi
            Surface(
                color = FnbColors.SurfaceMuted,
                shape = RoundedCornerShape(12.dp),
                modifier = Modifier.fillMaxWidth(),
            ) {
                Column(
                    modifier = Modifier.padding(horizontal = 12.dp, vertical = 10.dp),
                    verticalArrangement = Arrangement.spacedBy(6.dp),
                ) {
                    transfer.items.forEach { line ->
                        Row(
                            modifier = Modifier.fillMaxWidth(),
                            horizontalArrangement = Arrangement.SpaceBetween,
                        ) {
                            Text(
                                text = line.itemName,
                                fontSize = 13.sp,
                                color = FnbColors.TextPrimary,
                                modifier = Modifier.weight(1f),
                            )
                            Text(
                                text = "${formatStockQuantity(line.qty)} ${line.unit}",
                                fontSize = 13.sp,
                                fontWeight = FontWeight.SemiBold,
                                color = FnbColors.TextPrimary,
                            )
                        }
                    }
                }
            }

            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.SpaceBetween,
                verticalAlignment = Alignment.CenterVertically,
            ) {
                Text(
                    text = "Total Nilai",
                    fontSize = 12.sp,
                    color = FnbColors.TextSecondary,
                )
                Text(
                    text = formatRupiah(transfer.totalValue),
                    fontSize = 14.sp,
                    fontWeight = FontWeight.Bold,
                    color = FnbColors.PrimaryBlue,
                )
            }

            if (canRespond) {
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.spacedBy(10.dp),
                ) {
                    FnbOutlinedButton(
                        text = "Tolak Barang",
                        onClick = onReject,
                        enabled = !isResponding,
                        accentColor = FnbColors.DangerRed,
                        modifier = Modifier.weight(1f),
                    )
                    FnbPrimaryButton(
                        text = "Terima Barang",
                        onClick = onReceive,
                        loading = isResponding,
                        containerColor = FnbColors.SuccessGreen,
                        modifier = Modifier.weight(1f),
                    )
                }
            }
        }
    }
}

@Composable
private fun HistoryTransferCard(
    transfer: WarehouseTransferEntry,
    onDetailClick: () -> Unit,
) {
    val isReceived = transfer.status.equals("received", ignoreCase = true)
    Surface(
        color = FnbColors.SurfaceWhite,
        shape = RoundedCornerShape(16.dp),
        border = BorderStroke(1.dp, FnbColors.BorderSlate),
        modifier = Modifier.fillMaxWidth(),
    ) {
        Column(
            modifier = Modifier.padding(14.dp),
            verticalArrangement = Arrangement.spacedBy(10.dp),
        ) {
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.SpaceBetween,
                verticalAlignment = Alignment.Top,
            ) {
                Column(modifier = Modifier.weight(1f)) {
                    Text(
                        text = "#${transfer.transferNo}",
                        fontSize = 15.sp,
                        fontWeight = FontWeight.Bold,
                        color = FnbColors.TextPrimary,
                    )
                    Text(
                        text = formatTransferTimestampWib(transfer.createdAt, transfer.transferDate),
                        fontSize = 12.sp,
                        color = FnbColors.TextSecondary,
                    )
                }
                FnbStatusBadge(
                    text = if (isReceived) "Diterima" else "Ditolak",
                    backgroundColor = if (isReceived) FnbColors.SoftGreenBg else FnbColors.SoftRedBg,
                    textColor = if (isReceived) FnbColors.SuccessGreen else FnbColors.DangerRed,
                )
            }

            Surface(
                color = FnbColors.SurfaceMuted,
                shape = RoundedCornerShape(12.dp),
                modifier = Modifier.fillMaxWidth(),
            ) {
                Column(
                    modifier = Modifier.padding(horizontal = 12.dp, vertical = 10.dp),
                    verticalArrangement = Arrangement.spacedBy(6.dp),
                ) {
                    transfer.items.forEach { line ->
                        Row(
                            modifier = Modifier.fillMaxWidth(),
                            horizontalArrangement = Arrangement.SpaceBetween,
                        ) {
                            Text(
                                text = line.itemName,
                                fontSize = 13.sp,
                                color = FnbColors.TextPrimary,
                                modifier = Modifier.weight(1f),
                            )
                            Text(
                                text = "${formatStockQuantity(line.qty)} ${line.unit}",
                                fontSize = 13.sp,
                                fontWeight = FontWeight.SemiBold,
                                color = FnbColors.TextPrimary,
                            )
                        }
                    }
                }
            }

            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.SpaceBetween,
                verticalAlignment = Alignment.CenterVertically,
            ) {
                Text(
                    text = "Total Nilai",
                    fontSize = 12.sp,
                    color = FnbColors.TextSecondary,
                )
                Text(
                    text = formatRupiah(transfer.totalValue),
                    fontSize = 14.sp,
                    fontWeight = FontWeight.Bold,
                    color = if (isReceived) FnbColors.SuccessGreen else FnbColors.DangerRed,
                )
            }

            FnbOutlinedButton(
                text = "Lihat Detail",
                onClick = onDetailClick,
                accentColor = FnbColors.TextPrimary,
                modifier = Modifier.fillMaxWidth(),
            )
        }
    }
}

// ============================================================================
// SUB-TAB 3: REQUEST STOK (Gambar 4 & 5)
// ============================================================================

@Composable
private fun RequestsTabContent(
    uiState: StockHubUiState,
    bottomBarClearance: Dp,
    onSearchInputChanged: (String) -> Unit,
    onApplySearch: () -> Unit,
    onSelectFilter: (RequestStockFilter) -> Unit,
    onQtyChanged: (String, String) -> Unit,
    onSendRequest: (OutletIngredientStockItem) -> Unit,
    onChangePageSize: (Int) -> Unit,
    onGoToPage: (Int) -> Unit,
    onReload: () -> Unit,
) {
    val pageData = uiState.requestsData
    val filteredIngredients = remember(
        pageData?.ingredients,
        uiState.appliedRequestQuery,
        uiState.requestFilter,
    ) {
        filterRequestIngredients(
            items = pageData?.ingredients.orEmpty(),
            query = uiState.appliedRequestQuery,
            filter = uiState.requestFilter,
        )
    }
    val filteredRequests = remember(pageData?.requests, uiState.appliedRequestQuery) {
        filterRequestHistory(pageData?.requests.orEmpty(), uiState.appliedRequestQuery)
    }
    val paginatedRequests = remember(filteredRequests, uiState.requestCurrentPage, uiState.requestPageSize) {
        paginateList(filteredRequests, uiState.requestCurrentPage, uiState.requestPageSize)
    }

    Column(modifier = Modifier.fillMaxSize()) {
        Column(
            modifier = Modifier
                .fillMaxWidth()
                .padding(horizontal = 12.dp, vertical = 10.dp),
            verticalArrangement = Arrangement.spacedBy(8.dp),
        ) {
            StockSearchApplyRow(
                query = uiState.requestSearchInput,
                placeholder = "Cari bahan baku...",
                onQueryChange = onSearchInputChanged,
                onApply = onApplySearch,
            )

            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .horizontalScroll(rememberScrollState()),
                horizontalArrangement = Arrangement.spacedBy(8.dp),
            ) {
                RequestStockFilter.entries.forEach { filterOption ->
                    StockFilterChipPill(
                        label = filterOption.label,
                        selected = uiState.requestFilter == filterOption,
                        onClick = { onSelectFilter(filterOption) },
                    )
                }
            }
        }

        if (uiState.isLoadingRequests && pageData == null) {
            Box(modifier = Modifier.weight(1f).fillMaxWidth(), contentAlignment = Alignment.Center) {
                CircularProgressIndicator(color = FnbColors.PrimaryBlue)
            }
        } else {
            LazyColumn(
                modifier = Modifier.weight(1f).fillMaxWidth(),
                contentPadding = PaddingValues(horizontal = 12.dp, vertical = 4.dp),
                verticalArrangement = Arrangement.spacedBy(10.dp),
            ) {
                if (pageData != null && pageData.message.isNotBlank()) {
                    item {
                        Surface(
                            color = FnbColors.SoftAmberBg,
                            shape = RoundedCornerShape(12.dp),
                            border = BorderStroke(1.dp, FnbColors.WarningAmber.copy(alpha = 0.45f)),
                            modifier = Modifier.fillMaxWidth(),
                        ) {
                            Text(
                                text = pageData.message,
                                fontSize = 12.5.sp,
                                color = FnbColors.TextPrimary,
                                modifier = Modifier.padding(12.dp),
                            )
                        }
                    }
                }

                if (filteredIngredients.isEmpty()) {
                    item {
                        Surface(
                            color = FnbColors.SurfaceWhite,
                            shape = RoundedCornerShape(14.dp),
                            border = BorderStroke(1.dp, FnbColors.BorderSlate),
                            modifier = Modifier.fillMaxWidth(),
                        ) {
                            Text(
                                text = if (uiState.requestFilter == RequestStockFilter.BELOW_MIN) {
                                    "Semua stok bahan baku masih di atas batas minimum."
                                } else {
                                    "Bahan baku tidak ditemukan."
                                },
                                fontSize = 13.sp,
                                color = FnbColors.TextMuted,
                                modifier = Modifier.padding(16.dp),
                            )
                        }
                    }
                } else {
                    items(filteredIngredients, key = { it.id }) { ingredient ->
                        val qtyText = uiState.requestQtyInputs[ingredient.id]
                            ?: defaultSuggestedRequestQty(ingredient)
                        IngredientQuickRequestCard(
                            item = ingredient,
                            qtyInput = qtyText,
                            canSend = pageData?.canCreateRequests == true,
                            isSending = uiState.submittingRequestIngredientId == ingredient.id,
                            onQtyChanged = { onQtyChanged(ingredient.id, it) },
                            onSendClick = { onSendRequest(ingredient) },
                        )
                    }
                }

                item {
                    Spacer(modifier = Modifier.height(6.dp))
                    SectionCaptionTitle("RIWAYAT REQUEST")
                }

                if (paginatedRequests.items.isEmpty()) {
                    item {
                        Surface(
                            color = FnbColors.SurfaceWhite,
                            shape = RoundedCornerShape(14.dp),
                            border = BorderStroke(1.dp, FnbColors.BorderSlate),
                            modifier = Modifier.fillMaxWidth(),
                        ) {
                            Row(
                                modifier = Modifier.fillMaxWidth().padding(16.dp),
                                horizontalArrangement = Arrangement.SpaceBetween,
                                verticalAlignment = Alignment.CenterVertically,
                            ) {
                                Text(
                                    text = "Belum ada riwayat request stok.",
                                    fontSize = 13.sp,
                                    color = FnbColors.TextMuted,
                                )
                                Text(
                                    text = "Muat Ulang",
                                    fontSize = 12.sp,
                                    fontWeight = FontWeight.SemiBold,
                                    color = FnbColors.PrimaryBlue,
                                    modifier = Modifier.clickable { onReload() },
                                )
                            }
                        }
                    }
                } else {
                    items(paginatedRequests.items, key = { it.id }) { req ->
                        StockRequestHistoryCard(request = req)
                    }
                }

                item { Spacer(modifier = Modifier.height(4.dp)) }
            }
        }

        StockPaginationBar(
            pageSize = uiState.requestPageSize,
            currentPage = paginatedRequests.currentPage,
            totalPages = paginatedRequests.totalPages,
            bottomBarClearance = bottomBarClearance,
            onChangePageSize = onChangePageSize,
            onGoToPage = onGoToPage,
        )
    }
}

@Composable
private fun IngredientQuickRequestCard(
    item: OutletIngredientStockItem,
    qtyInput: String,
    canSend: Boolean,
    isSending: Boolean,
    onQtyChanged: (String) -> Unit,
    onSendClick: () -> Unit,
) {
    val isLow = item.isBelowMinStock
    val iconBg = if (isLow) FnbColors.SoftRedBg else FnbColors.SoftAmberBg
    val iconTint = if (isLow) FnbColors.DangerRed else FnbColors.WarningAmber

    Surface(
        color = FnbColors.SurfaceWhite,
        shape = RoundedCornerShape(14.dp),
        border = BorderStroke(
            width = if (isLow) 1.2.dp else 1.dp,
            color = if (isLow) FnbColors.DangerRed.copy(alpha = 0.45f) else FnbColors.BorderSlate,
        ),
        modifier = Modifier.fillMaxWidth(),
    ) {
        Row(
            modifier = Modifier
                .fillMaxWidth()
                .padding(horizontal = 12.dp, vertical = 12.dp),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(10.dp),
        ) {
            Box(
                modifier = Modifier
                    .size(42.dp)
                    .clip(RoundedCornerShape(12.dp))
                    .background(iconBg),
                contentAlignment = Alignment.Center,
            ) {
                Icon(
                    imageVector = Icons.Outlined.Inventory2,
                    contentDescription = null,
                    tint = iconTint,
                    modifier = Modifier.size(21.dp),
                )
            }

            Column(
                modifier = Modifier.weight(1f),
                verticalArrangement = Arrangement.spacedBy(3.dp),
            ) {
                Text(
                    text = item.name,
                    fontSize = 14.sp,
                    fontWeight = FontWeight.Bold,
                    color = FnbColors.TextPrimary,
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis,
                )
                val stockText = buildAnnotatedString {
                    withStyle(SpanStyle(color = FnbColors.TextSecondary)) {
                        append("Stok: ")
                    }
                    withStyle(
                        SpanStyle(
                            color = if (isLow) FnbColors.DangerRed else FnbColors.TextPrimary,
                            fontWeight = FontWeight.Bold,
                        ),
                    ) {
                        append("${formatStockQuantity(item.currentStock)} ${item.unit}")
                    }
                    withStyle(SpanStyle(color = FnbColors.TextSecondary)) {
                        append(" · Min: ${formatStockQuantity(item.minStock)} ${item.unit}")
                    }
                }
                Text(
                    text = stockText,
                    fontSize = 12.sp,
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis,
                )
            }

            // Input qty cepat + Tombol Kirim biru
            Box(
                modifier = Modifier
                    .width(64.dp)
                    .height(44.dp)
                    .clip(RoundedCornerShape(10.dp))
                    .background(FnbColors.SurfaceMuted)
                    .border(1.dp, FnbColors.BorderSlate, RoundedCornerShape(10.dp))
                    .padding(horizontal = 8.dp),
                contentAlignment = Alignment.Center,
            ) {
                BasicTextField(
                    value = qtyInput,
                    onValueChange = onQtyChanged,
                    singleLine = true,
                    keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Decimal),
                    cursorBrush = SolidColor(FnbColors.PrimaryBlue),
                    textStyle = TextStyle(
                        fontSize = 14.sp,
                        fontWeight = FontWeight.Bold,
                        color = FnbColors.TextPrimary,
                        textAlign = TextAlign.Center,
                    ),
                    modifier = Modifier.fillMaxWidth(),
                )
            }

            Button(
                onClick = onSendClick,
                enabled = canSend && !isSending,
                shape = RoundedCornerShape(10.dp),
                colors = ButtonDefaults.buttonColors(
                    containerColor = FnbColors.PrimaryBlue,
                    contentColor = Color.White,
                ),
                contentPadding = PaddingValues(horizontal = 14.dp, vertical = 0.dp),
                modifier = Modifier.height(44.dp),
            ) {
                if (isSending) {
                    CircularProgressIndicator(
                        modifier = Modifier.size(16.dp),
                        strokeWidth = 2.dp,
                        color = Color.White,
                    )
                } else {
                    Text("Kirim", fontSize = 13.sp, fontWeight = FontWeight.Bold)
                }
            }
        }
    }
}

@Composable
private fun StockRequestHistoryCard(request: OutletStockRequestEntry) {
    val (badgeBg, badgeColor, label) = when (request.status.lowercase()) {
        "approved_transfer" -> Triple(FnbColors.SoftGreenBg, FnbColors.SuccessGreen, "Diproses")
        "rejected" -> Triple(FnbColors.SoftRedBg, FnbColors.DangerRed, "Ditolak")
        "cancelled" -> Triple(FnbColors.DividerSlate, FnbColors.TextSecondary, "Dibatalkan")
        else -> Triple(FnbColors.SoftAmberBg, FnbColors.WarningAmber, "Menunggu")
    }

    Surface(
        color = FnbColors.SurfaceWhite,
        shape = RoundedCornerShape(16.dp),
        border = BorderStroke(1.dp, FnbColors.BorderSlate),
        modifier = Modifier.fillMaxWidth(),
    ) {
        Column(
            modifier = Modifier.padding(14.dp),
            verticalArrangement = Arrangement.spacedBy(10.dp),
        ) {
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.SpaceBetween,
                verticalAlignment = Alignment.Top,
            ) {
                Column(modifier = Modifier.weight(1f)) {
                    Text(
                        text = "#${request.requestNo}",
                        fontSize = 15.sp,
                        fontWeight = FontWeight.Bold,
                        color = FnbColors.TextPrimary,
                    )
                    Text(
                        text = formatTransferTimestampWib(request.createdAt),
                        fontSize = 12.sp,
                        color = FnbColors.TextSecondary,
                    )
                }
                FnbStatusBadge(
                    text = label,
                    backgroundColor = badgeBg,
                    textColor = badgeColor,
                )
            }

            Surface(
                color = FnbColors.SurfaceMuted,
                shape = RoundedCornerShape(12.dp),
                modifier = Modifier.fillMaxWidth(),
            ) {
                Column(
                    modifier = Modifier.padding(horizontal = 12.dp, vertical = 10.dp),
                    verticalArrangement = Arrangement.spacedBy(6.dp),
                ) {
                    request.items.forEach { line ->
                        Row(
                            modifier = Modifier.fillMaxWidth(),
                            horizontalArrangement = Arrangement.SpaceBetween,
                        ) {
                            Text(
                                text = line.itemName,
                                fontSize = 13.sp,
                                color = FnbColors.TextPrimary,
                                modifier = Modifier.weight(1f),
                            )
                            Text(
                                text = "${formatStockQuantity(line.qtyRequested)} ${line.unit}",
                                fontSize = 13.sp,
                                fontWeight = FontWeight.SemiBold,
                                color = FnbColors.TextPrimary,
                            )
                        }
                    }
                }
            }

            request.rejectionReason?.takeIf { it.isNotBlank() }?.let { reason ->
                Text(
                    text = "Alasan Tolak: $reason",
                    fontSize = 12.sp,
                    color = FnbColors.DangerRed,
                )
            }
        }
    }
}

// ============================================================================
// SUB-TAB 5: PRINTER STATIONS (Gambar 7 & 8)
// ============================================================================

@Composable
private fun PrinterStationsTabContent(
    uiState: StockHubUiState,
    autoPrintOnPay: Boolean,
    autoPrintOnOpenBill: Boolean,
    printerFeedback: String?,
    printerFeedbackIsError: Boolean,
    printerConnState: PrinterConnectionState,
    bottomBarClearance: Dp,
    onToggleAutoPay: () -> Unit,
    onToggleAutoOpenBill: () -> Unit,
    onDismissPrinterFeedback: () -> Unit,
    onToggleStationActive: (PrinterStationConfig, Boolean) -> Unit,
    onCyclePaperSize: (PrinterStationConfig) -> Unit,
    onCycleTemplate: (PrinterStationConfig) -> Unit,
    onScanBt: (PrinterStationConfig) -> Unit,
    onConnectStation: (PrinterStationConfig) -> Unit,
    onTestPrint: (PrinterStationConfig) -> Unit,
    onReload: () -> Unit,
) {
    val pageData = uiState.printersData
    val stations = pageData?.stations.orEmpty()

    LazyColumn(
        modifier = Modifier.fillMaxSize(),
        contentPadding = PaddingValues(
            start = 12.dp,
            end = 12.dp,
            top = 12.dp,
            bottom = 16.dp + bottomBarClearance,
        ),
        verticalArrangement = Arrangement.spacedBy(12.dp),
    ) {
        printerFeedback?.let { fb ->
            item {
                FnbMessageBanner(
                    message = fb,
                    isError = printerFeedbackIsError,
                    onDismiss = onDismissPrinterFeedback,
                )
            }
        }

        // Card Auto-Cetak Global (Gambar 7)
        item {
            Surface(
                color = FnbColors.SurfaceWhite,
                shape = RoundedCornerShape(16.dp),
                border = BorderStroke(1.dp, FnbColors.BorderSlate),
                modifier = Modifier.fillMaxWidth(),
            ) {
                Row(
                    modifier = Modifier
                        .fillMaxWidth()
                        .padding(horizontal = 14.dp, vertical = 14.dp),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.SpaceBetween,
                ) {
                    Column(modifier = Modifier.weight(1f)) {
                        Text(
                            text = "Auto-Cetak Global",
                            fontSize = 14.sp,
                            fontWeight = FontWeight.Bold,
                            color = FnbColors.TextPrimary,
                        )
                        Text(
                            text = "Berlaku untuk semua station",
                            fontSize = 12.sp,
                            color = FnbColors.TextSecondary,
                        )
                    }
                    Row(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                        FnbStatusBadge(
                            text = if (autoPrintOnPay) "Bayar: ON" else "Bayar: OFF",
                            backgroundColor = if (autoPrintOnPay) FnbColors.SoftBlueTint else FnbColors.SurfaceMuted,
                            textColor = if (autoPrintOnPay) FnbColors.PrimaryBlue else FnbColors.TextSecondary,
                            onClick = onToggleAutoPay,
                        )
                        FnbStatusBadge(
                            text = if (autoPrintOnOpenBill) "OB: ON" else "OB: OFF",
                            backgroundColor = if (autoPrintOnOpenBill) FnbColors.SoftBlueTint else FnbColors.SurfaceMuted,
                            textColor = if (autoPrintOnOpenBill) FnbColors.PrimaryBlue else FnbColors.TextSecondary,
                            onClick = onToggleAutoOpenBill,
                        )
                    }
                }
            }
        }

        if (uiState.isLoadingPrinters && pageData == null) {
            item {
                Box(
                    modifier = Modifier.fillMaxWidth().padding(vertical = 36.dp),
                    contentAlignment = Alignment.Center,
                ) {
                    CircularProgressIndicator(color = FnbColors.PrimaryBlue)
                }
            }
        } else if (stations.isEmpty()) {
            item {
                Surface(
                    color = FnbColors.SurfaceWhite,
                    shape = RoundedCornerShape(16.dp),
                    border = BorderStroke(1.dp, FnbColors.BorderSlate),
                    modifier = Modifier.fillMaxWidth(),
                ) {
                    Column(
                        modifier = Modifier.padding(18.dp),
                        verticalArrangement = Arrangement.spacedBy(8.dp),
                    ) {
                        Text(
                            text = if (pageData?.migrationMissing == true) {
                                "Tabel Printer Station belum diaktifkan di database."
                            } else {
                                "Belum ada Printer Station untuk outlet ini."
                            },
                            fontSize = 13.sp,
                            color = FnbColors.TextSecondary,
                        )
                        FnbOutlinedButton(
                            text = "Muat Ulang",
                            onClick = onReload,
                            modifier = Modifier.fillMaxWidth(),
                        )
                    }
                }
            }
        } else {
            items(stations, key = { it.id }) { station ->
                PrinterStationCard(
                    station = station,
                    printerConnState = printerConnState,
                    canManage = pageData?.canManageStations == true,
                    isSaving = uiState.savingStationId == station.id,
                    onToggleActive = { onToggleStationActive(station, it) },
                    onCyclePaper = { onCyclePaperSize(station) },
                    onCycleTemplate = { onCycleTemplate(station) },
                    onScanBt = { onScanBt(station) },
                    onConnectStation = { onConnectStation(station) },
                    onTestPrint = { onTestPrint(station) },
                )
            }
        }
    }
}

@Composable
private fun PrinterStationCard(
    station: PrinterStationConfig,
    printerConnState: PrinterConnectionState,
    canManage: Boolean,
    isSaving: Boolean,
    onToggleActive: (Boolean) -> Unit,
    onCyclePaper: () -> Unit,
    onCycleTemplate: () -> Unit,
    onScanBt: () -> Unit,
    onConnectStation: () -> Unit,
    onTestPrint: () -> Unit,
) {
    val roleMeta = stationRoleVisual(station.stationRole)
    val connectedPrinter = (printerConnState as? PrinterConnectionState.Connected)?.printer
    val isStationBtConnected = connectedPrinter != null && (
        (!station.btDeviceId.isNullOrBlank() && connectedPrinter.macAddress.equals(station.btDeviceId, ignoreCase = true)) ||
            (!station.btDeviceName.isNullOrBlank() && connectedPrinter.name.equals(station.btDeviceName, ignoreCase = true))
        )
    val hasAnyBtConnected = connectedPrinter != null
    val deviceDisplayName = station.btDeviceName
        ?: if (isStationBtConnected) connectedPrinter?.name else null

    Surface(
        color = FnbColors.SurfaceWhite,
        shape = RoundedCornerShape(16.dp),
        border = BorderStroke(1.dp, FnbColors.BorderSlate),
        modifier = Modifier.fillMaxWidth(),
    ) {
        Column(
            modifier = Modifier.padding(14.dp),
            verticalArrangement = Arrangement.spacedBy(12.dp),
        ) {
            // Header Station + Toggle Active
            Row(
                modifier = Modifier.fillMaxWidth(),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(10.dp),
            ) {
                Box(
                    modifier = Modifier
                        .size(42.dp)
                        .clip(RoundedCornerShape(12.dp))
                        .background(roleMeta.bgColor),
                    contentAlignment = Alignment.Center,
                ) {
                    Icon(
                        imageVector = roleMeta.icon,
                        contentDescription = null,
                        tint = roleMeta.iconTint,
                        modifier = Modifier.size(21.dp),
                    )
                }

                Column(modifier = Modifier.weight(1f)) {
                    Text(
                        text = station.stationName,
                        fontSize = 15.sp,
                        fontWeight = FontWeight.Bold,
                        color = FnbColors.TextPrimary,
                    )
                    Text(
                        text = roleMeta.subtitle,
                        fontSize = 12.sp,
                        color = FnbColors.TextSecondary,
                    )
                }

                Switch(
                    checked = station.isActive,
                    onCheckedChange = onToggleActive,
                    enabled = canManage && !isSaving,
                    colors = SwitchDefaults.colors(
                        checkedThumbColor = Color.White,
                        checkedTrackColor = FnbColors.SuccessGreen,
                        uncheckedThumbColor = Color.White,
                        uncheckedTrackColor = Color(0xFFCBD5E1),
                        uncheckedBorderColor = Color.Transparent,
                    ),
                )
            }

            // KERTAS & TEMPLATE Selector Row
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.spacedBy(10.dp),
            ) {
                StationSettingPillBox(
                    label = "KERTAS",
                    value = if (station.paperSize == "80mm") "80 mm" else "58 mm",
                    enabled = canManage && !isSaving,
                    onClick = onCyclePaper,
                    modifier = Modifier.weight(1f),
                )
                StationSettingPillBox(
                    label = "TEMPLATE",
                    value = if (station.printTemplate == "compact") "Ringkas" else "Standar",
                    enabled = canManage && !isSaving,
                    onClick = onCycleTemplate,
                    modifier = Modifier.weight(1f),
                )
            }

            // Status Koneksi Bluetooth Strip (Gambar 7 & 8)
            Surface(
                color = if (isStationBtConnected) FnbColors.SoftGreenBg else FnbColors.SurfaceMuted,
                shape = RoundedCornerShape(12.dp),
                border = BorderStroke(
                    1.dp,
                    if (isStationBtConnected) FnbColors.SuccessGreen.copy(alpha = 0.35f) else FnbColors.BorderSlate,
                ),
                modifier = Modifier.fillMaxWidth(),
            ) {
                Row(
                    modifier = Modifier
                        .fillMaxWidth()
                        .padding(horizontal = 12.dp, vertical = 10.dp),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(10.dp),
                ) {
                    Icon(
                        imageVector = Icons.Default.Print,
                        contentDescription = null,
                        tint = if (isStationBtConnected) FnbColors.SuccessGreen else FnbColors.IndigoAccent,
                        modifier = Modifier.size(20.dp),
                    )

                    Column(modifier = Modifier.weight(1f)) {
                        Text(
                            text = deviceDisplayName ?: "Belum terhubung printer BT",
                            fontSize = 13.sp,
                            fontWeight = FontWeight.SemiBold,
                            color = FnbColors.TextPrimary,
                            maxLines = 1,
                            overflow = TextOverflow.Ellipsis,
                        )
                        Text(
                            text = if (isStationBtConnected) "Terhubung" else "Terputus",
                            fontSize = 12.sp,
                            fontWeight = FontWeight.Bold,
                            color = if (isStationBtConnected) FnbColors.SuccessGreen else FnbColors.DangerRed,
                        )
                    }

                    if (isStationBtConnected) {
                        OutlinedButton(
                            onClick = onScanBt,
                            enabled = canManage && !isSaving,
                            shape = RoundedCornerShape(10.dp),
                            border = BorderStroke(1.dp, FnbColors.PrimaryBlue),
                            colors = ButtonDefaults.outlinedButtonColors(
                                containerColor = FnbColors.SurfaceWhite,
                                contentColor = FnbColors.PrimaryBlue,
                            ),
                            contentPadding = PaddingValues(horizontal = 14.dp, vertical = 0.dp),
                            modifier = Modifier.height(36.dp),
                        ) {
                            Text("Ganti", fontSize = 12.sp, fontWeight = FontWeight.Bold)
                        }
                    } else {
                        Button(
                            onClick = onConnectStation,
                            enabled = canManage && !isSaving,
                            shape = RoundedCornerShape(10.dp),
                            colors = ButtonDefaults.buttonColors(
                                containerColor = FnbColors.PrimaryBlue,
                                contentColor = Color.White,
                            ),
                            contentPadding = PaddingValues(horizontal = 14.dp, vertical = 0.dp),
                            modifier = Modifier.height(36.dp),
                        ) {
                            Text("Sambung", fontSize = 12.sp, fontWeight = FontWeight.Bold)
                        }
                    }
                }
            }

            // Tombol Scan BT & Test Print
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.spacedBy(10.dp),
            ) {
                FnbOutlinedButton(
                    text = "Scan BT",
                    onClick = onScanBt,
                    enabled = canManage && !isSaving,
                    accentColor = FnbColors.PrimaryBlue,
                    modifier = Modifier.weight(1f),
                )

                if (isStationBtConnected || hasAnyBtConnected) {
                    FnbPrimaryButton(
                        text = "Test Print",
                        onClick = onTestPrint,
                        containerColor = Color(0xFFF97316),
                        modifier = Modifier.weight(1f),
                    )
                } else {
                    FnbOutlinedButton(
                        text = "Test Print",
                        onClick = onTestPrint,
                        enabled = false,
                        accentColor = FnbColors.TextMuted,
                        modifier = Modifier.weight(1f),
                    )
                }
            }
        }
    }
}

@Composable
private fun StationSettingPillBox(
    label: String,
    value: String,
    enabled: Boolean,
    onClick: () -> Unit,
    modifier: Modifier = Modifier,
) {
    Surface(
        color = FnbColors.SurfaceMuted,
        shape = RoundedCornerShape(12.dp),
        modifier = modifier
            .clip(RoundedCornerShape(12.dp))
            .clickable(enabled = enabled, onClick = onClick),
    ) {
        Column(
            modifier = Modifier.padding(horizontal = 12.dp, vertical = 10.dp),
            verticalArrangement = Arrangement.spacedBy(2.dp),
        ) {
            Text(
                text = label,
                fontSize = 10.sp,
                fontWeight = FontWeight.Bold,
                letterSpacing = 0.5.sp,
                color = FnbColors.TextSecondary,
            )
            Text(
                text = value,
                fontSize = 13.5.sp,
                fontWeight = FontWeight.Bold,
                color = FnbColors.TextPrimary,
            )
        }
    }
}

private data class StationRoleVisual(
    val icon: ImageVector,
    val bgColor: Color,
    val iconTint: Color,
    val subtitle: String,
)

private fun stationRoleVisual(role: String): StationRoleVisual =
    when (role.lowercase()) {
        "bar" -> StationRoleVisual(
            icon = Icons.Outlined.LocalBar,
            bgColor = FnbColors.SoftAmberBg,
            iconTint = FnbColors.WarningAmber,
            subtitle = "Bar · Tiket Minuman",
        )
        "kitchen" -> StationRoleVisual(
            icon = Icons.Outlined.Kitchen,
            bgColor = FnbColors.SoftPurpleBg,
            iconTint = FnbColors.PurpleAccent,
            subtitle = "Dapur · Tiket Makanan",
        )
        "checker" -> StationRoleVisual(
            icon = Icons.AutoMirrored.Outlined.ReceiptLong,
            bgColor = FnbColors.SoftGreenBg,
            iconTint = FnbColors.SuccessGreen,
            subtitle = "Checker · Tiket Pesanan",
        )
        else -> StationRoleVisual(
            icon = Icons.Default.Print,
            bgColor = FnbColors.SoftIndigoBg,
            iconTint = FnbColors.IndigoAccent,
            subtitle = "Kasir · Struk & Open Bill",
        )
    }

// ============================================================================
// KOMPONEN SHARED INTERNAL STOCK HUB
// ============================================================================

@Composable
private fun StockSearchApplyRow(
    query: String,
    placeholder: String,
    onQueryChange: (String) -> Unit,
    onApply: () -> Unit,
) {
    Row(
        modifier = Modifier.fillMaxWidth(),
        horizontalArrangement = Arrangement.spacedBy(8.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        OutlinedTextField(
            value = query,
            onValueChange = onQueryChange,
            placeholder = { Text(placeholder, color = FnbColors.TextMuted) },
            singleLine = true,
            shape = RoundedCornerShape(12.dp),
            keyboardOptions = KeyboardOptions(imeAction = ImeAction.Search),
            keyboardActions = KeyboardActions(onSearch = { onApply() }),
            colors = OutlinedTextFieldDefaults.colors(
                focusedContainerColor = FnbColors.SurfaceWhite,
                unfocusedContainerColor = FnbColors.SurfaceWhite,
                focusedBorderColor = FnbColors.PrimaryBlue,
                unfocusedBorderColor = FnbColors.BorderSlate,
            ),
            modifier = Modifier.weight(1f),
        )
        Button(
            onClick = onApply,
            shape = RoundedCornerShape(12.dp),
            colors = ButtonDefaults.buttonColors(
                containerColor = FnbColors.PrimaryBlue,
                contentColor = Color.White,
            ),
            contentPadding = PaddingValues(horizontal = 16.dp, vertical = 0.dp),
            modifier = Modifier.height(52.dp).widthIn(min = 90.dp),
        ) {
            Text("Terapkan", fontSize = 13.sp, fontWeight = FontWeight.Bold)
        }
    }
}

@Composable
private fun StockFilterChipPill(
    label: String,
    selected: Boolean,
    onClick: () -> Unit,
) {
    Box(
        modifier = Modifier
            .clip(CircleShape)
            .background(if (selected) FnbColors.SoftBlueTint else FnbColors.SurfaceWhite)
            .border(
                width = 1.dp,
                color = if (selected) FnbColors.PrimaryBlue else FnbColors.BorderSlate,
                shape = CircleShape,
            )
            .clickable(onClick = onClick)
            .padding(horizontal = 14.dp, vertical = 8.dp),
    ) {
        Text(
            text = label,
            fontSize = 12.sp,
            fontWeight = if (selected) FontWeight.Bold else FontWeight.Medium,
            color = if (selected) FnbColors.PrimaryBlue else FnbColors.TextSecondary,
        )
    }
}

@Composable
private fun SectionCaptionTitle(text: String) {
    Text(
        text = text,
        fontSize = 11.5.sp,
        fontWeight = FontWeight.Bold,
        letterSpacing = 0.6.sp,
        color = FnbColors.TextSecondary,
        modifier = Modifier.padding(top = 4.dp, bottom = 2.dp),
    )
}

@Composable
private fun StockPaginationBar(
    pageSize: Int,
    currentPage: Int,
    totalPages: Int,
    bottomBarClearance: Dp,
    onChangePageSize: (Int) -> Unit,
    onGoToPage: (Int) -> Unit,
) {
    var showMenu by remember { mutableStateOf(false) }

    Surface(color = FnbColors.PageBackground, modifier = Modifier.fillMaxWidth()) {
        Row(
            modifier = Modifier
                .fillMaxWidth()
                .padding(
                    start = 12.dp,
                    end = 12.dp,
                    top = 8.dp,
                    bottom = bottomBarClearance,
                ),
            horizontalArrangement = Arrangement.SpaceBetween,
            verticalAlignment = Alignment.CenterVertically,
        ) {
            Box {
                Row(
                    modifier = Modifier
                        .heightIn(min = 40.dp)
                        .clip(RoundedCornerShape(10.dp))
                        .background(FnbColors.SurfaceWhite)
                        .border(1.dp, FnbColors.BorderSlate, RoundedCornerShape(10.dp))
                        .clickable { showMenu = true }
                        .padding(horizontal = 12.dp, vertical = 8.dp),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(6.dp),
                ) {
                    Text(
                        text = "$pageSize baris",
                        fontSize = 12.5.sp,
                        fontWeight = FontWeight.SemiBold,
                        color = FnbColors.TextPrimary,
                    )
                    Icon(
                        imageVector = Icons.Rounded.KeyboardArrowDown,
                        contentDescription = "Pilih jumlah baris",
                        tint = FnbColors.TextSecondary,
                        modifier = Modifier.size(18.dp),
                    )
                }
                DropdownMenu(
                    expanded = showMenu,
                    onDismissRequest = { showMenu = false },
                ) {
                    listOf(5, 10, 20, 50).forEach { opt ->
                        DropdownMenuItem(
                            text = { Text("$opt baris") },
                            onClick = {
                                showMenu = false
                                onChangePageSize(opt)
                            },
                        )
                    }
                }
            }

            Row(
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(6.dp),
            ) {
                StockPagerIconBtn(
                    icon = Icons.AutoMirrored.Rounded.KeyboardArrowLeft,
                    contentDescription = "Halaman Sebelumnya",
                    enabled = currentPage > 1,
                    onClick = { onGoToPage(currentPage - 1) },
                )
                Box(
                    modifier = Modifier
                        .heightIn(min = 38.dp)
                        .clip(RoundedCornerShape(10.dp))
                        .background(FnbColors.PrimaryBlue)
                        .padding(horizontal = 14.dp, vertical = 8.dp),
                    contentAlignment = Alignment.Center,
                ) {
                    Text(
                        text = "$currentPage/$totalPages",
                        fontSize = 12.5.sp,
                        fontWeight = FontWeight.Bold,
                        color = Color.White,
                    )
                }
                StockPagerIconBtn(
                    icon = Icons.AutoMirrored.Rounded.KeyboardArrowRight,
                    contentDescription = "Halaman Berikutnya",
                    enabled = currentPage < totalPages,
                    onClick = { onGoToPage(currentPage + 1) },
                )
            }
        }
    }
}

@Composable
private fun StockPagerIconBtn(
    icon: ImageVector,
    contentDescription: String,
    enabled: Boolean,
    onClick: () -> Unit,
) {
    Surface(
        color = if (enabled) FnbColors.SurfaceWhite else FnbColors.SurfaceMuted,
        shape = RoundedCornerShape(10.dp),
        border = BorderStroke(1.dp, FnbColors.BorderSlate),
        modifier = Modifier
            .size(38.dp)
            .clip(RoundedCornerShape(10.dp))
            .clickable(enabled = enabled, onClick = onClick),
    ) {
        Box(contentAlignment = Alignment.Center) {
            Icon(
                imageVector = icon,
                contentDescription = contentDescription,
                tint = if (enabled) FnbColors.TextPrimary else FnbColors.TextMuted,
                modifier = Modifier.size(20.dp),
            )
        }
    }
}

@Composable
private fun EmptyStateCard(
    title: String,
    subtitle: String,
    onReload: () -> Unit,
) {
    Box(
        modifier = Modifier.fillMaxSize().padding(24.dp),
        contentAlignment = Alignment.Center,
    ) {
        Column(
            horizontalAlignment = Alignment.CenterHorizontally,
            verticalArrangement = Arrangement.spacedBy(8.dp),
        ) {
            Text(
                text = title,
                fontSize = 15.sp,
                fontWeight = FontWeight.Bold,
                color = FnbColors.TextPrimary,
            )
            Text(
                text = subtitle,
                fontSize = 12.5.sp,
                color = FnbColors.TextSecondary,
                textAlign = TextAlign.Center,
            )
            Spacer(modifier = Modifier.height(4.dp))
            FnbOutlinedButton(text = "Muat Ulang", onClick = onReload)
        }
    }
}
