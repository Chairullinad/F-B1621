package kmpl.fnb1621.pos.presentation.orders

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
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.KeyboardActions
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.rounded.KeyboardArrowLeft
import androidx.compose.material.icons.automirrored.rounded.KeyboardArrowRight
import androidx.compose.material.icons.rounded.KeyboardArrowDown
import androidx.compose.material.icons.rounded.MarkunreadMailbox
import androidx.compose.material.icons.rounded.Refresh
import androidx.compose.material.icons.rounded.Search
import androidx.compose.material.icons.rounded.WarningAmber
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.DropdownMenu
import androidx.compose.material3.DropdownMenuItem
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.OutlinedTextFieldDefaults
import androidx.compose.material3.Surface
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
import androidx.compose.ui.text.font.FontStyle
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import kmpl.fnb1621.pos.core.designsystem.FnbActionFeedbackDialog
import kmpl.fnb1621.pos.core.designsystem.FnbColors
import kmpl.fnb1621.pos.core.designsystem.FnbMessageBanner
import kmpl.fnb1621.pos.core.designsystem.FnbStatusBadge
import kmpl.fnb1621.pos.core.designsystem.currentFnbMetrics
import kmpl.fnb1621.pos.core.util.formatRupiah
import kmpl.fnb1621.pos.core.util.formatYmdToDisplayId
import kmpl.fnb1621.pos.domain.model.OpenBillAppendTarget
import kmpl.fnb1621.pos.domain.model.PaymentMethod
import kmpl.fnb1621.pos.domain.model.PendingOrder
import kmpl.fnb1621.pos.presentation.printer.PrinterUiState
import kmpl.fnb1621.pos.presentation.printer.ReceiptPreviewDialog

@Composable
fun OrdersScreen(
    viewModel: OrdersViewModel,
    printerUiState: PrinterUiState,
    onOpenPrinterSettings: () -> Unit,
    onReconnectPrinter: () -> Unit,
    onAppendOpenBill: (OpenBillAppendTarget) -> Unit,
    bottomBarClearance: Dp = 104.dp,
) {
    val uiState by viewModel.uiState.collectAsState()
    val paperSize by viewModel.paperSize.collectAsState()

    Column(
        modifier = Modifier
            .fillMaxSize()
            .background(FnbColors.PageBackground),
    ) {
        // Segmented Sub-Tab Bar: Menunggu [N] | Riwayat & Struk
        OrdersSubTabSwitcher(
            activeTab = uiState.activeSubTab,
            waitingCount = uiState.pendingOrders.size,
            onSelectTab = viewModel::selectSubTab,
        )

        uiState.bannerError?.let { errorMsg ->
            Box(modifier = Modifier.padding(horizontal = 12.dp, vertical = 6.dp)) {
                FnbMessageBanner(
                    message = errorMsg,
                    isError = true,
                    onDismiss = viewModel::clearBannerError,
                )
            }
        }

        when (uiState.activeSubTab) {
            OrdersSubTab.WAITING -> {
                WaitingOrdersContent(
                    uiState = uiState,
                    printerUiState = printerUiState,
                    bottomBarClearance = bottomBarClearance,
                    onOpenPrinterSettings = onOpenPrinterSettings,
                    onReconnect = {
                        onReconnectPrinter()
                        viewModel.refresh(showFullLoading = false)
                    },
                    onOpenShiftDialog = viewModel::openShiftDialog,
                    onPayClick = viewModel::openPayDialog,
                    onAppendClick = { order ->
                        onAppendOpenBill(
                            OpenBillAppendTarget(
                                orderId = order.id,
                                orderNo = order.orderNo,
                                destinationLabel = formatOrderDestinationLabel(order),
                                expectedVersion = order.version,
                                existingTotal = order.total,
                            ),
                        )
                    },
                    onReviseClick = viewModel::openReviseDialog,
                    onPrintCheckerClick = viewModel::printCheckerOrder,
                    onCancelClick = viewModel::openCancelPendingDialog,
                )
            }

            OrdersSubTab.HISTORY -> {
                HistoryOrdersContent(
                    uiState = uiState,
                    bottomBarClearance = bottomBarClearance,
                    onSearchChange = viewModel::updateSearchInput,
                    onApplySearch = viewModel::applyHistorySearch,
                    onSelectPreset = viewModel::selectDatePreset,
                    onReprintClick = viewModel::reprintOrderReceipt,
                    onVoidClick = viewModel::openVoidDialog,
                    onChangePageSize = viewModel::changePageSize,
                    onGoToPage = viewModel::goToPage,
                )
            }
        }
    }

    // --- Dialogs ---

    uiState.payTarget?.let { target ->
        OrderPaymentDialog(
            order = target,
            isSubmitting = uiState.isProcessingAction,
            onConfirm = { method, amountReceived, splitCash, splitCashRecv, splitQris ->
                viewModel.confirmPayment(
                    order = target,
                    method = method,
                    amountReceived = amountReceived,
                    splitCashAmount = splitCash,
                    splitCashReceived = splitCashRecv,
                    splitQrisAmount = splitQris,
                    autoPrintOnPay = printerUiState.autoPrintOnPay,
                )
            },
            onDismiss = viewModel::dismissPayDialog,
        )
    }

    uiState.reviseTarget?.let { target ->
        OrderReviseDialog(
            order = target,
            catalog = uiState.catalogForRevise,
            isLoadingCatalog = uiState.isLoadingReviseCatalog,
            isSubmitting = uiState.isProcessingAction,
            onConfirm = { items, reason, discountType, discountVal, discountReason ->
                viewModel.confirmReviseOrder(
                    order = target,
                    revisedItems = items,
                    reason = reason,
                    discountType = discountType,
                    discountValue = discountVal,
                    discountReason = discountReason,
                )
            },
            onDismiss = viewModel::dismissReviseDialog,
        )
    }

    uiState.cancelTarget?.let { target ->
        OrderCancelPendingDialog(
            order = target,
            isSubmitting = uiState.isProcessingAction,
            onConfirm = { reason -> viewModel.confirmCancelPending(target, reason) },
            onDismiss = viewModel::dismissCancelPendingDialog,
        )
    }

    uiState.voidTarget?.let { target ->
        OrderVoidDialog(
            order = target,
            staffRole = uiState.staffRole,
            isSubmitting = uiState.isProcessingAction,
            onConfirm = { mode, category, reason, partialItems ->
                viewModel.confirmVoidOrder(
                    order = target,
                    mode = mode,
                    reasonCategory = category,
                    reason = reason,
                    itemsToVoid = partialItems,
                )
            },
            onDismiss = viewModel::dismissVoidDialog,
        )
    }

    if (uiState.showOpenShiftDialog) {
        OpenShiftCashDialog(
            staffName = uiState.staffName,
            openingCashInput = uiState.openShiftOpeningCashInput,
            notes = uiState.openShiftHandoverNotes,
            isSubmitting = uiState.isSubmittingOpenShift,
            onCashChange = viewModel::updateOpenShiftCashInput,
            onNotesChange = viewModel::updateOpenShiftNotes,
            onConfirm = viewModel::submitOpenShift,
            onDismiss = viewModel::dismissOpenShiftDialog,
        )
    }

    if (uiState.showCustomDateDialog) {
        CustomDateRangeDialog(
            initialStartYmd = uiState.customStartDateWib,
            initialEndYmd = uiState.customEndDateWib,
            onApply = viewModel::applyCustomDateRange,
            onDismiss = viewModel::dismissCustomDateDialog,
        )
    }

    uiState.previewReceipt?.let { receipt ->
        ReceiptPreviewDialog(
            receipt = receipt,
            onPrintCustomer = { viewModel.printPreviewReceiptNow(receipt) },
            onPrintChecker = { viewModel.printPreviewCheckerNow(receipt) },
            onDismiss = viewModel::dismissPreviewReceipt,
            paperSize = paperSize,
            onSelectPaperSize = viewModel::selectPaperSize,
        )
    }

    uiState.actionFeedback?.let { feedback ->
        FnbActionFeedbackDialog(
            title = feedback.title,
            message = feedback.message,
            isSuccess = feedback.isSuccess,
            detailLines = feedback.detailLines,
            onDismiss = viewModel::dismissActionFeedback,
        )
    }
}

@Composable
private fun OrdersSubTabSwitcher(
    activeTab: OrdersSubTab,
    waitingCount: Int,
    onSelectTab: (OrdersSubTab) -> Unit,
) {
    val metrics = currentFnbMetrics()
    Surface(
        color = FnbColors.SurfaceWhite,
        shadowElevation = 1.dp,
    ) {
        Column {
            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .padding(
                        horizontal = metrics.pagePadding,
                        vertical = if (metrics.isSmallTablet) 6.dp else 10.dp,
                    ),
                horizontalArrangement = Arrangement.spacedBy(8.dp),
            ) {
                OrdersSubTab.entries.forEach { tab ->
                    val selected = activeTab == tab
                    Box(
                        modifier = Modifier
                            .weight(1f)
                            .heightIn(min = metrics.compactControlHeight)
                            .clip(RoundedCornerShape(10.dp))
                            .background(if (selected) FnbColors.PrimaryBlue else Color.Transparent)
                            .clickable { onSelectTab(tab) }
                            .padding(
                                horizontal = if (metrics.isSmallTablet) 10.dp else 12.dp,
                                vertical = if (metrics.isSmallTablet) 6.dp else 10.dp,
                            ),
                        contentAlignment = Alignment.Center,
                    ) {
                        Row(
                            verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.spacedBy(6.dp),
                        ) {
                            Text(
                                text = tab.label,
                                fontSize = metrics.bodySp,
                                fontWeight = if (selected) FontWeight.Bold else FontWeight.SemiBold,
                                color = if (selected) Color.White else FnbColors.TextPrimary,
                                maxLines = 1,
                            )
                            if (tab == OrdersSubTab.WAITING) {
                                Box(
                                    modifier = Modifier
                                        .clip(CircleShape)
                                        .background(
                                            if (selected) {
                                                Color.White.copy(alpha = 0.25f)
                                            } else {
                                                FnbColors.SoftBlueTint
                                            },
                                        )
                                        .padding(horizontal = 7.dp, vertical = 2.dp),
                                ) {
                                    Text(
                                        text = waitingCount.toString(),
                                        fontSize = 11.sp,
                                        fontWeight = FontWeight.ExtraBold,
                                        color = if (selected) Color.White else FnbColors.PrimaryBlue,
                                    )
                                }
                            }
                        }
                    }
                }
            }
            HorizontalDivider(color = FnbColors.DividerSlate)
        }
    }
}

@Composable
private fun WaitingOrdersContent(
    uiState: OrdersUiState,
    printerUiState: PrinterUiState,
    bottomBarClearance: Dp,
    onOpenPrinterSettings: () -> Unit,
    onReconnect: () -> Unit,
    onOpenShiftDialog: () -> Unit,
    onPayClick: (PendingOrder) -> Unit,
    onAppendClick: (PendingOrder) -> Unit,
    onReviseClick: (PendingOrder) -> Unit,
    onPrintCheckerClick: (PendingOrder) -> Unit,
    onCancelClick: (PendingOrder) -> Unit,
) {
    LazyColumn(
        modifier = Modifier.fillMaxSize(),
        contentPadding = PaddingValues(
            start = 12.dp,
            end = 12.dp,
            top = 10.dp,
            bottom = bottomBarClearance,
        ),
        verticalArrangement = Arrangement.spacedBy(12.dp),
    ) {
        // Status Bar Auto-Bayar, Auto-OB, Reconnect
        if (uiState.isShiftOpen || uiState.pendingOrders.isNotEmpty()) {
            item(key = "status-strip") {
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.SpaceBetween,
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    Row(
                        modifier = Modifier
                            .weight(1f)
                            .clickable(onClick = onOpenPrinterSettings)
                            .padding(vertical = 4.dp),
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.spacedBy(12.dp),
                    ) {
                        AutoStatusDotLabel(
                            label = if (printerUiState.autoPrintOnPay) {
                                "Auto-Bayar: Aktif"
                            } else {
                                "Auto-Bayar: Off"
                            },
                            active = printerUiState.autoPrintOnPay,
                        )
                        AutoStatusDotLabel(
                            label = if (printerUiState.autoPrintOnOpenBill) {
                                "Auto-OB: Aktif"
                            } else {
                                "Auto-OB: Off"
                            },
                            active = printerUiState.autoPrintOnOpenBill,
                        )
                    }

                    Surface(
                        color = FnbColors.SoftBlueTint,
                        shape = RoundedCornerShape(8.dp),
                        border = BorderStroke(1.dp, FnbColors.SoftBlueBorder),
                        modifier = Modifier.clickable(onClick = onReconnect),
                    ) {
                        Row(
                            modifier = Modifier.padding(horizontal = 10.dp, vertical = 6.dp),
                            verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.spacedBy(4.dp),
                        ) {
                            if (uiState.isRefreshing) {
                                CircularProgressIndicator(
                                    modifier = Modifier.size(12.dp),
                                    strokeWidth = 2.dp,
                                    color = FnbColors.PrimaryBlue,
                                )
                            } else {
                                Icon(
                                    imageVector = Icons.Rounded.Refresh,
                                    contentDescription = null,
                                    tint = FnbColors.PrimaryBlue,
                                    modifier = Modifier.size(14.dp),
                                )
                            }
                            Text(
                                text = "Reconnect",
                                fontSize = 11.5.sp,
                                fontWeight = FontWeight.Bold,
                                color = FnbColors.PrimaryBlue,
                            )
                        }
                    }
                }
            }
        }

        // Banner Shift Kasir Sedang Ditutup
        if (!uiState.isShiftOpen) {
            item(key = "shift-closed-banner") {
                ShiftClosedBannerCard(onInputKasAwal = onOpenShiftDialog)
            }
        }

        if (uiState.isLoading) {
            item(key = "loading") {
                Box(
                    modifier = Modifier
                        .fillMaxWidth()
                        .padding(vertical = 48.dp),
                    contentAlignment = Alignment.Center,
                ) {
                    CircularProgressIndicator(color = FnbColors.PrimaryBlue)
                }
            }
        } else if (uiState.pendingOrders.isEmpty()) {
            item(key = "empty-waiting") {
                EmptyWaitingState(
                    isShiftOpen = uiState.isShiftOpen,
                    onRefresh = onReconnect,
                )
            }
        } else {
            items(uiState.pendingOrders, key = { it.id }) { order ->
                WaitingOrderCard(
                    order = order,
                    nowEpochMillis = uiState.nowEpochMillis,
                    isShiftOpen = uiState.isShiftOpen,
                    onPayClick = { onPayClick(order) },
                    onAppendClick = { onAppendClick(order) },
                    onReviseClick = { onReviseClick(order) },
                    onPrintCheckerClick = { onPrintCheckerClick(order) },
                    onCancelClick = { onCancelClick(order) },
                )
            }
        }
    }
}

@Composable
private fun AutoStatusDotLabel(
    label: String,
    active: Boolean,
) {
    Row(
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(5.dp),
    ) {
        Box(
            modifier = Modifier
                .size(6.dp)
                .clip(CircleShape)
                .background(if (active) FnbColors.SuccessGreen else FnbColors.TextMuted),
        )
        Text(
            text = label,
            fontSize = 11.5.sp,
            fontWeight = FontWeight.Medium,
            color = FnbColors.TextSecondary,
        )
    }
}

@Composable
private fun ShiftClosedBannerCard(
    onInputKasAwal: () -> Unit,
) {
    val isDark = FnbColors.isDark
    val titleColor = if (isDark) Color(0xFFFDE68A) else Color(0xFF78350F)
    val subColor = if (isDark) Color(0xFFFCD34D) else Color(0xFF92400E)

    Surface(
        color = FnbColors.SoftAmberBg,
        shape = RoundedCornerShape(14.dp),
        border = BorderStroke(1.dp, FnbColors.WarningAmber.copy(alpha = 0.55f)),
        modifier = Modifier.fillMaxWidth(),
    ) {
        Row(
            modifier = Modifier.padding(14.dp),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(12.dp),
        ) {
            Box(
                modifier = Modifier
                    .size(40.dp)
                    .clip(RoundedCornerShape(10.dp))
                    .background(if (isDark) FnbColors.SurfaceMuted else Color.White.copy(alpha = 0.85f)),
                contentAlignment = Alignment.Center,
            ) {
                Icon(
                    imageVector = Icons.Rounded.WarningAmber,
                    contentDescription = null,
                    tint = FnbColors.WarningAmber,
                    modifier = Modifier.size(22.dp),
                )
            }
            Column(
                modifier = Modifier.weight(1f),
                verticalArrangement = Arrangement.spacedBy(2.dp),
            ) {
                Text(
                    text = "Shift Kasir Sedang Ditutup",
                    fontSize = 13.5.sp,
                    fontWeight = FontWeight.Bold,
                    color = titleColor,
                )
                Text(
                    text = "Input kas awal untuk membuka shift dan menerima pesanan.",
                    fontSize = 11.5.sp,
                    color = subColor,
                )
            }
            Button(
                onClick = onInputKasAwal,
                shape = RoundedCornerShape(10.dp),
                colors = ButtonDefaults.buttonColors(
                    containerColor = Color(0xFFEA580C),
                    contentColor = Color.White,
                ),
                contentPadding = PaddingValues(horizontal = 14.dp, vertical = 10.dp),
                modifier = Modifier.heightIn(min = 44.dp),
            ) {
                Text(
                    text = "Input Kas Awal",
                    fontSize = 12.sp,
                    fontWeight = FontWeight.Bold,
                    maxLines = 1,
                )
            }
        }
    }
}

@Composable
private fun EmptyWaitingState(
    isShiftOpen: Boolean,
    onRefresh: () -> Unit,
) {
    Column(
        modifier = Modifier
            .fillMaxWidth()
            .padding(vertical = 72.dp, horizontal = 24.dp),
        horizontalAlignment = Alignment.CenterHorizontally,
        verticalArrangement = Arrangement.spacedBy(10.dp),
    ) {
        Box(
            modifier = Modifier
                .size(64.dp)
                .clip(RoundedCornerShape(18.dp))
                .background(FnbColors.SoftBlueTint),
            contentAlignment = Alignment.Center,
        ) {
            Icon(
                imageVector = Icons.Rounded.MarkunreadMailbox,
                contentDescription = null,
                tint = FnbColors.PrimaryBlue.copy(alpha = 0.78f),
                modifier = Modifier.size(34.dp),
            )
        }
        Text(
            text = "Belum ada pesanan",
            fontSize = 15.sp,
            fontWeight = FontWeight.Bold,
            color = FnbColors.TextPrimary,
        )
        Text(
            text = if (isShiftOpen) {
                "Pesanan pelanggan QR meja, kasir, dan Open Bill akan muncul otomatis di sini."
            } else {
                "Buka shift dulu untuk mulai bertransaksi."
            },
            fontSize = 12.5.sp,
            color = FnbColors.TextMuted,
            textAlign = TextAlign.Center,
        )
        OutlinedButton(
            onClick = onRefresh,
            shape = RoundedCornerShape(10.dp),
            border = BorderStroke(1.dp, FnbColors.BorderSlate),
            modifier = Modifier.padding(top = 4.dp),
        ) {
            Icon(
                imageVector = Icons.Rounded.Refresh,
                contentDescription = null,
                tint = FnbColors.PrimaryBlue,
                modifier = Modifier.size(16.dp),
            )
            Spacer(modifier = Modifier.width(6.dp))
            Text(
                text = "Muat Ulang",
                fontSize = 12.5.sp,
                fontWeight = FontWeight.SemiBold,
                color = FnbColors.PrimaryBlue,
            )
        }
    }
}

@Composable
private fun WaitingOrderCard(
    order: PendingOrder,
    nowEpochMillis: Long,
    isShiftOpen: Boolean,
    onPayClick: () -> Unit,
    onAppendClick: () -> Unit,
    onReviseClick: () -> Unit,
    onPrintCheckerClick: () -> Unit,
    onCancelClick: () -> Unit,
) {
    val countdown = formatRemainingCountdownWib(order.expiresAt, nowEpochMillis)
    val severity = resolveCountdownSeverity(
        expiresAtIso = order.expiresAt,
        customerClaimedPaidAt = order.customerClaimedPaidAt,
        nowEpochMillis = nowEpochMillis,
    )
    val canRevise = order.status.equals("pending", ignoreCase = true)

    Surface(
        color = FnbColors.SurfaceWhite,
        shape = RoundedCornerShape(16.dp),
        border = BorderStroke(1.dp, FnbColors.BorderSlate),
        shadowElevation = 1.dp,
        modifier = Modifier.fillMaxWidth(),
    ) {
        Column(
            modifier = Modifier.padding(14.dp),
            verticalArrangement = Arrangement.spacedBy(10.dp),
        ) {
            // Header Card: MEJA-04 / TAKEAWAY + Timer Countdown
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.SpaceBetween,
                verticalAlignment = Alignment.CenterVertically,
            ) {
                Box(
                    modifier = Modifier
                        .clip(RoundedCornerShape(8.dp))
                        .background(FnbColors.PrimaryBlue)
                        .padding(horizontal = 10.dp, vertical = 5.dp),
                ) {
                    Text(
                        text = formatOrderDestinationLabel(order),
                        fontSize = 12.sp,
                        fontWeight = FontWeight.ExtraBold,
                        color = Color.White,
                    )
                }

                if (countdown != null) {
                    val (badgeBg, badgeFg) = when (severity) {
                        CountdownSeverity.URGENT_RED -> FnbColors.SoftRedBg to FnbColors.DangerRed
                        CountdownSeverity.WARNING_AMBER -> FnbColors.SoftAmberBg to FnbColors.WarningAmber
                        else -> FnbColors.SoftBlueTint to FnbColors.PrimaryBlue
                    }
                    Box(
                        modifier = Modifier
                            .clip(RoundedCornerShape(8.dp))
                            .background(badgeBg)
                            .padding(horizontal = 10.dp, vertical = 5.dp),
                    ) {
                        Text(
                            text = countdown,
                            fontSize = 12.sp,
                            fontWeight = FontWeight.ExtraBold,
                            color = badgeFg,
                        )
                    }
                }
            }

            // Status Badges
            Row(
                modifier = Modifier.horizontalScroll(rememberScrollState()),
                horizontalArrangement = Arrangement.spacedBy(6.dp),
                verticalAlignment = Alignment.CenterVertically,
            ) {
                if (order.isOpenBill) {
                    FnbStatusBadge(
                        text = "OPEN BILL",
                        backgroundColor = FnbColors.SoftGreenBg,
                        textColor = FnbColors.SuccessGreen,
                    )
                } else {
                    FnbStatusBadge(
                        text = "PENDING",
                        backgroundColor = FnbColors.SoftAmberBg,
                        textColor = FnbColors.WarningAmber,
                    )
                }

                if (!order.customerClaimedPaidAt.isNullOrBlank()) {
                    FnbStatusBadge(
                        text = "Pelanggan Sudah Klaim QRIS",
                        backgroundColor = FnbColors.SoftPurpleBg,
                        textColor = FnbColors.PurpleAccent,
                    )
                }

                FnbStatusBadge(
                    text = "#${order.orderNo}",
                    backgroundColor = FnbColors.SurfaceMuted,
                    textColor = FnbColors.TextSecondary,
                )
            }

            HorizontalDivider(color = FnbColors.DividerSlate)

            // Daftar Item
            Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                order.items.forEach { item ->
                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.SpaceBetween,
                        verticalAlignment = Alignment.Top,
                    ) {
                        Column(
                            modifier = Modifier
                                .weight(1f)
                                .padding(end = 8.dp),
                        ) {
                            Text(
                                text = "${item.qty}x ${item.productName}",
                                fontSize = 13.5.sp,
                                fontWeight = FontWeight.SemiBold,
                                color = FnbColors.TextPrimary,
                            )
                            if (!item.note.isNullOrBlank()) {
                                Text(
                                    text = item.note,
                                    fontSize = 11.5.sp,
                                    fontStyle = FontStyle.Italic,
                                    color = FnbColors.TextSecondary,
                                )
                            }
                        }
                        Text(
                            text = formatRupiah(item.lineTotal),
                            fontSize = 13.sp,
                            fontWeight = FontWeight.Medium,
                            color = FnbColors.TextPrimary,
                        )
                    }
                }
            }

            if (order.discount > 0L || order.serviceAmount > 0L || order.taxAmount > 0L) {
                Column(verticalArrangement = Arrangement.spacedBy(2.dp)) {
                    if (order.discount > 0L) {
                        CompactAmountRow("Diskon", "-${formatRupiah(order.discount)}", FnbColors.SuccessGreen)
                    }
                    if (order.serviceAmount > 0L) {
                        CompactAmountRow("Service Charge", formatRupiah(order.serviceAmount), FnbColors.TextSecondary)
                    }
                    if (order.taxAmount > 0L) {
                        CompactAmountRow("Pajak", formatRupiah(order.taxAmount), FnbColors.TextSecondary)
                    }
                }
            }

            HorizontalDivider(color = FnbColors.DividerSlate)

            // Total
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.SpaceBetween,
                verticalAlignment = Alignment.CenterVertically,
            ) {
                Text(
                    text = "Total",
                    fontSize = 13.sp,
                    color = FnbColors.TextSecondary,
                )
                Text(
                    text = formatRupiah(order.total),
                    fontSize = 19.sp,
                    fontWeight = FontWeight.ExtraBold,
                    color = FnbColors.TextPrimary,
                )
            }

            // Tombol Aksi sesuai Mockup 1
            Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                Button(
                    onClick = onPayClick,
                    enabled = isShiftOpen,
                    shape = RoundedCornerShape(10.dp),
                    colors = ButtonDefaults.buttonColors(
                        containerColor = FnbColors.PrimaryBlue,
                        contentColor = Color.White,
                        disabledContainerColor = FnbColors.BorderSlate,
                        disabledContentColor = FnbColors.TextMuted,
                    ),
                    modifier = Modifier
                        .fillMaxWidth()
                        .heightIn(min = 46.dp),
                ) {
                    Text(
                        text = if (order.customerClaimedPaidAt != null) {
                            "Verifikasi QRIS • Bayar"
                        } else {
                            "Bayar"
                        },
                        fontSize = 14.sp,
                        fontWeight = FontWeight.Bold,
                    )
                }

                if (order.isOpenBill) {
                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.spacedBy(8.dp),
                    ) {
                        OrderCardActionButton(
                            text = "+ Tambah",
                            onClick = onAppendClick,
                            borderColor = FnbColors.PrimaryBlue,
                            textColor = FnbColors.PrimaryBlue,
                            modifier = Modifier.weight(1f),
                        )
                        OrderCardActionButton(
                            text = "Revisi",
                            onClick = onReviseClick,
                            enabled = canRevise,
                            borderColor = FnbColors.BorderSlate,
                            textColor = FnbColors.TextPrimary,
                            modifier = Modifier.weight(1f),
                        )
                    }
                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.spacedBy(8.dp),
                    ) {
                        OrderCardActionButton(
                            text = "Cetak",
                            onClick = onPrintCheckerClick,
                            borderColor = FnbColors.BorderSlate,
                            textColor = FnbColors.TextPrimary,
                            modifier = Modifier.weight(1f),
                        )
                        OrderCardActionButton(
                            text = "Batal",
                            onClick = onCancelClick,
                            borderColor = FnbColors.DangerRed.copy(alpha = 0.65f),
                            textColor = FnbColors.DangerRed,
                            modifier = Modifier.weight(1f),
                        )
                    }
                } else {
                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.spacedBy(8.dp),
                    ) {
                        OrderCardActionButton(
                            text = "Revisi",
                            onClick = onReviseClick,
                            enabled = canRevise,
                            borderColor = FnbColors.PrimaryBlue,
                            textColor = FnbColors.PrimaryBlue,
                            modifier = Modifier.weight(1f),
                        )
                        OrderCardActionButton(
                            text = "Cetak",
                            onClick = onPrintCheckerClick,
                            borderColor = FnbColors.BorderSlate,
                            textColor = FnbColors.TextPrimary,
                            modifier = Modifier.weight(1f),
                        )
                    }
                    OrderCardActionButton(
                        text = "Batal",
                        onClick = onCancelClick,
                        borderColor = FnbColors.DangerRed.copy(alpha = 0.65f),
                        textColor = FnbColors.DangerRed,
                        modifier = Modifier.fillMaxWidth(),
                    )
                }
            }
        }
    }
}

@Composable
private fun CompactAmountRow(
    label: String,
    value: String,
    color: Color,
) {
    Row(
        modifier = Modifier.fillMaxWidth(),
        horizontalArrangement = Arrangement.SpaceBetween,
    ) {
        Text(text = label, fontSize = 11.5.sp, color = FnbColors.TextSecondary)
        Text(text = value, fontSize = 11.5.sp, fontWeight = FontWeight.SemiBold, color = color)
    }
}

@Composable
private fun OrderCardActionButton(
    text: String,
    onClick: () -> Unit,
    borderColor: Color,
    textColor: Color,
    modifier: Modifier = Modifier,
    enabled: Boolean = true,
) {
    OutlinedButton(
        onClick = onClick,
        enabled = enabled,
        shape = RoundedCornerShape(10.dp),
        border = BorderStroke(1.dp, if (enabled) borderColor else FnbColors.DividerSlate),
        colors = ButtonDefaults.outlinedButtonColors(
            contentColor = textColor,
            disabledContentColor = FnbColors.TextMuted,
        ),
        contentPadding = PaddingValues(horizontal = 12.dp, vertical = 10.dp),
        modifier = modifier.heightIn(min = 44.dp),
    ) {
        Text(
            text = text,
            fontSize = 13.sp,
            fontWeight = FontWeight.SemiBold,
            maxLines = 1,
            overflow = TextOverflow.Ellipsis,
        )
    }
}

@Composable
private fun HistoryOrdersContent(
    uiState: OrdersUiState,
    bottomBarClearance: Dp,
    onSearchChange: (String) -> Unit,
    onApplySearch: () -> Unit,
    onSelectPreset: (HistoryDatePreset) -> Unit,
    onReprintClick: (PendingOrder) -> Unit,
    onVoidClick: (PendingOrder) -> Unit,
    onChangePageSize: (Int) -> Unit,
    onGoToPage: (Int) -> Unit,
) {
    val paginated = uiState.paginatedHistory
    var showPageSizeMenu by remember { mutableStateOf(false) }

    Column(modifier = Modifier.fillMaxSize()) {
        // Search Bar + Date Presets
        Column(
            modifier = Modifier
                .fillMaxWidth()
                .background(FnbColors.SurfaceWhite)
                .padding(horizontal = 12.dp, vertical = 10.dp),
            verticalArrangement = Arrangement.spacedBy(10.dp),
        ) {
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.spacedBy(8.dp),
                verticalAlignment = Alignment.CenterVertically,
            ) {
                OutlinedTextField(
                    value = uiState.searchInput,
                    onValueChange = onSearchChange,
                    placeholder = {
                        Text(
                            text = "Cari no. order / nama...",
                            fontSize = 13.sp,
                            color = FnbColors.TextMuted,
                        )
                    },
                    leadingIcon = {
                        Icon(
                            imageVector = Icons.Rounded.Search,
                            contentDescription = null,
                            tint = FnbColors.TextMuted,
                            modifier = Modifier.size(18.dp),
                        )
                    },
                    singleLine = true,
                    shape = RoundedCornerShape(10.dp),
                    colors = OutlinedTextFieldDefaults.colors(
                        focusedBorderColor = FnbColors.PrimaryBlue,
                        unfocusedBorderColor = FnbColors.BorderSlate,
                        focusedContainerColor = FnbColors.SurfaceWhite,
                        unfocusedContainerColor = FnbColors.SurfaceWhite,
                    ),
                    keyboardOptions = KeyboardOptions(imeAction = ImeAction.Search),
                    keyboardActions = KeyboardActions(onSearch = { onApplySearch() }),
                    modifier = Modifier.weight(1f),
                )

                Button(
                    onClick = onApplySearch,
                    shape = RoundedCornerShape(10.dp),
                    colors = ButtonDefaults.buttonColors(
                        containerColor = FnbColors.PrimaryBlue,
                        contentColor = Color.White,
                    ),
                    contentPadding = PaddingValues(horizontal = 16.dp, vertical = 12.dp),
                    modifier = Modifier.heightIn(min = 50.dp),
                ) {
                    Text(
                        text = "Terapkan",
                        fontSize = 13.sp,
                        fontWeight = FontWeight.Bold,
                    )
                }
            }

            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .horizontalScroll(rememberScrollState()),
                horizontalArrangement = Arrangement.spacedBy(8.dp),
            ) {
                HistoryDatePreset.entries.forEach { preset ->
                    val selected = uiState.selectedPreset == preset
                    val chipLabel = if (preset == HistoryDatePreset.CUSTOM && selected) {
                        "Custom (${formatYmdToDisplayId(uiState.customStartDateWib)} - ${formatYmdToDisplayId(uiState.customEndDateWib)})"
                    } else {
                        preset.label
                    }
                    Box(
                        modifier = Modifier
                            .clip(CircleShape)
                            .background(if (selected) FnbColors.SoftBlueTint else FnbColors.SurfaceWhite)
                            .border(
                                width = 1.dp,
                                color = if (selected) FnbColors.PrimaryBlue else FnbColors.BorderSlate,
                                shape = CircleShape,
                            )
                            .clickable { onSelectPreset(preset) }
                            .padding(horizontal = 14.dp, vertical = 8.dp),
                    ) {
                        Text(
                            text = chipLabel,
                            fontSize = 12.sp,
                            fontWeight = if (selected) FontWeight.Bold else FontWeight.Medium,
                            color = if (selected) FnbColors.PrimaryBlue else FnbColors.TextSecondary,
                        )
                    }
                }
            }
        }
        HorizontalDivider(color = FnbColors.DividerSlate)

        // Daftar Riwayat & Struk
        Box(modifier = Modifier.weight(1f)) {
            if (uiState.isLoading) {
                Box(
                    modifier = Modifier.fillMaxSize(),
                    contentAlignment = Alignment.Center,
                ) {
                    CircularProgressIndicator(color = FnbColors.PrimaryBlue)
                }
            } else if (paginated.items.isEmpty()) {
                Column(
                    modifier = Modifier
                        .fillMaxSize()
                        .padding(24.dp),
                    horizontalAlignment = Alignment.CenterHorizontally,
                    verticalArrangement = Arrangement.Center,
                ) {
                    Text(
                        text = "Tidak ada riwayat transaksi",
                        fontSize = 15.sp,
                        fontWeight = FontWeight.Bold,
                        color = FnbColors.TextPrimary,
                    )
                    Spacer(modifier = Modifier.height(4.dp))
                    Text(
                        text = "Coba ubah rentang tanggal atau kata kunci pencarian.",
                        fontSize = 12.5.sp,
                        color = FnbColors.TextSecondary,
                        textAlign = TextAlign.Center,
                    )
                }
            } else {
                LazyColumn(
                    modifier = Modifier.fillMaxSize(),
                    contentPadding = PaddingValues(horizontal = 12.dp, vertical = 10.dp),
                    verticalArrangement = Arrangement.spacedBy(10.dp),
                ) {
                    items(paginated.items, key = { it.id }) { order ->
                        HistoryOrderCard(
                            order = order,
                            staffRole = uiState.staffRole,
                            onReprintClick = { onReprintClick(order) },
                            onVoidClick = { onVoidClick(order) },
                        )
                    }
                }
            }
        }

        // Bar Paginasi di atas Floating Glass Bottom Bar
        Surface(
            color = FnbColors.PageBackground,
            modifier = Modifier.fillMaxWidth(),
        ) {
            Column(
                modifier = Modifier
                    .fillMaxWidth()
                    .padding(start = 12.dp, end = 12.dp, top = 8.dp, bottom = bottomBarClearance),
            ) {
                Row(
                    modifier = Modifier.fillMaxWidth(),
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
                                .clickable { showPageSizeMenu = true }
                                .padding(horizontal = 12.dp, vertical = 8.dp),
                            verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.spacedBy(6.dp),
                        ) {
                            Text(
                                text = "${uiState.pageSize} baris",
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
                            expanded = showPageSizeMenu,
                            onDismissRequest = { showPageSizeMenu = false },
                        ) {
                            listOf(5, 10, 20, 50).forEach { sizeOption ->
                                DropdownMenuItem(
                                    text = { Text("$sizeOption baris") },
                                    onClick = {
                                        showPageSizeMenu = false
                                        onChangePageSize(sizeOption)
                                    },
                                )
                            }
                        }
                    }

                    Row(
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.spacedBy(6.dp),
                    ) {
                        PaginationArrowButton(
                            icon = Icons.AutoMirrored.Rounded.KeyboardArrowLeft,
                            contentDescription = "Halaman sebelumnya",
                            enabled = paginated.currentPage > 1,
                            onClick = { onGoToPage(paginated.currentPage - 1) },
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
                                text = "${paginated.currentPage}/${paginated.totalPages}",
                                fontSize = 12.5.sp,
                                fontWeight = FontWeight.Bold,
                                color = Color.White,
                            )
                        }
                        PaginationArrowButton(
                            icon = Icons.AutoMirrored.Rounded.KeyboardArrowRight,
                            contentDescription = "Halaman berikutnya",
                            enabled = paginated.currentPage < paginated.totalPages,
                            onClick = { onGoToPage(paginated.currentPage + 1) },
                        )
                    }
                }
            }
        }
    }
}

@Composable
private fun PaginationArrowButton(
    icon: androidx.compose.ui.graphics.vector.ImageVector,
    contentDescription: String,
    enabled: Boolean,
    onClick: () -> Unit,
) {
    Box(
        modifier = Modifier
            .size(38.dp)
            .clip(RoundedCornerShape(10.dp))
            .background(FnbColors.SurfaceWhite)
            .border(
                width = 1.dp,
                color = if (enabled) FnbColors.BorderSlate else FnbColors.DividerSlate,
                shape = RoundedCornerShape(10.dp),
            )
            .clickable(enabled = enabled, onClick = onClick),
        contentAlignment = Alignment.Center,
    ) {
        Icon(
            imageVector = icon,
            contentDescription = contentDescription,
            tint = if (enabled) FnbColors.TextPrimary else FnbColors.TextMuted,
            modifier = Modifier.size(18.dp),
        )
    }
}

@Composable
private fun HistoryOrderCard(
    order: PendingOrder,
    staffRole: String,
    onReprintClick: () -> Unit,
    onVoidClick: () -> Unit,
) {
    val statusLower = order.status.lowercase()
    val statusLabel = formatHistoryStatusBadgeLabel(order.status)
    val (statusBg, statusFg) = when (statusLower) {
        "paid", "ready", "served" -> FnbColors.SoftGreenBg to FnbColors.SuccessGreen
        "cancelled" -> FnbColors.SoftRedBg to FnbColors.DangerRed
        "expired" -> FnbColors.SoftAmberBg to FnbColors.WarningAmber
        else -> FnbColors.SurfaceMuted to FnbColors.TextSecondary
    }
    val canVoid = canVoidOrRefundOrder(order, staffRole) && !order.isEntertain

    Surface(
        color = FnbColors.SurfaceWhite,
        shape = RoundedCornerShape(14.dp),
        border = BorderStroke(1.dp, FnbColors.BorderSlate),
        modifier = Modifier.fillMaxWidth(),
    ) {
        Column(
            modifier = Modifier.padding(14.dp),
            verticalArrangement = Arrangement.spacedBy(8.dp),
        ) {
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.SpaceBetween,
                verticalAlignment = Alignment.CenterVertically,
            ) {
                Text(
                    text = "#${order.orderNo} · ${formatOrderDestinationLabel(order)}",
                    fontSize = 13.5.sp,
                    fontWeight = FontWeight.ExtraBold,
                    color = FnbColors.TextPrimary,
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis,
                    modifier = Modifier
                        .weight(1f)
                        .padding(end = 8.dp),
                )
                Text(
                    text = formatHistoryTimeWibLabel(order),
                    fontSize = 11.5.sp,
                    color = FnbColors.TextSecondary,
                )
            }

            Row(
                modifier = Modifier.horizontalScroll(rememberScrollState()),
                horizontalArrangement = Arrangement.spacedBy(6.dp),
                verticalAlignment = Alignment.CenterVertically,
            ) {
                FnbStatusBadge(
                    text = statusLabel,
                    backgroundColor = statusBg,
                    textColor = statusFg,
                )

                if (statusLower in setOf("paid", "ready", "served") || order.payment != null) {
                    val paymentMethod = order.payment?.method ?: order.paymentChoice
                    val (payBg, payFg) = when (paymentMethod) {
                        PaymentMethod.QRIS -> FnbColors.SoftBlueTint to FnbColors.PrimaryBlue
                        PaymentMethod.CASH -> FnbColors.SoftGreenBg to FnbColors.SuccessGreen
                        PaymentMethod.SPLIT -> FnbColors.SoftIndigoBg to FnbColors.IndigoAccent
                    }
                    FnbStatusBadge(
                        text = formatOrderPaymentBadgeLabel(order),
                        backgroundColor = payBg,
                        textColor = payFg,
                    )
                }

                if (order.isEntertain) {
                    FnbStatusBadge(
                        text = "Entertain",
                        backgroundColor = FnbColors.SoftPurpleBg,
                        textColor = FnbColors.PurpleAccent,
                    )
                }
            }

            Text(
                text = formatHistoryItemsPreview(order),
                fontSize = 12.sp,
                color = FnbColors.TextSecondary,
                maxLines = 2,
                overflow = TextOverflow.Ellipsis,
            )

            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.SpaceBetween,
                verticalAlignment = Alignment.CenterVertically,
            ) {
                Text(
                    text = formatRupiah(if (order.isEntertain) 0L else order.total),
                    fontSize = 16.5.sp,
                    fontWeight = FontWeight.ExtraBold,
                    color = FnbColors.TextPrimary,
                )
                Row(
                    horizontalArrangement = Arrangement.spacedBy(6.dp),
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    Box(
                        modifier = Modifier
                            .heightIn(min = 38.dp)
                            .clip(RoundedCornerShape(8.dp))
                            .background(FnbColors.SurfaceMuted)
                            .border(1.dp, FnbColors.BorderSlate, RoundedCornerShape(8.dp))
                            .clickable(onClick = onReprintClick)
                            .padding(horizontal = 12.dp, vertical = 8.dp),
                        contentAlignment = Alignment.Center,
                    ) {
                        Text(
                            text = "Cetak Ulang",
                            fontSize = 12.sp,
                            fontWeight = FontWeight.SemiBold,
                            color = FnbColors.TextPrimary,
                        )
                    }
                    if (canVoid) {
                        Box(
                            modifier = Modifier
                                .heightIn(min = 38.dp)
                                .clip(RoundedCornerShape(8.dp))
                                .background(FnbColors.SoftRedBg)
                                .border(
                                    width = 1.dp,
                                    color = FnbColors.DangerRed.copy(alpha = 0.25f),
                                    shape = RoundedCornerShape(8.dp),
                                )
                                .clickable(onClick = onVoidClick)
                                .padding(horizontal = 12.dp, vertical = 8.dp),
                            contentAlignment = Alignment.Center,
                        ) {
                            Text(
                                text = "Void",
                                fontSize = 12.sp,
                                fontWeight = FontWeight.Bold,
                                color = FnbColors.DangerRed,
                            )
                        }
                    }
                }
            }
        }
    }
}
