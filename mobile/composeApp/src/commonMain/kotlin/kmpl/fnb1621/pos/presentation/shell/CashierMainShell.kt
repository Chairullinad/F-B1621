package kmpl.fnb1621.pos.presentation.shell

import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.outlined.ReceiptLong
import androidx.compose.material.icons.automirrored.rounded.ReceiptLong
import androidx.compose.material.icons.outlined.AccountBalanceWallet
import androidx.compose.material.icons.outlined.Inventory2
import androidx.compose.material.icons.outlined.ShoppingCart
import androidx.compose.material.icons.rounded.AccountBalanceWallet
import androidx.compose.material.icons.rounded.Check
import androidx.compose.material.icons.rounded.Close
import androidx.compose.material.icons.rounded.Inventory2
import androidx.compose.material.icons.rounded.ShoppingCart
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.compose.ui.window.Dialog
import kmpl.fnb1621.pos.core.designsystem.FnbCashierTopBar
import kmpl.fnb1621.pos.core.designsystem.FnbColors
import kmpl.fnb1621.pos.core.designsystem.FnbGlassBottomBar
import kmpl.fnb1621.pos.core.designsystem.FnbGlassNavItem
import kmpl.fnb1621.pos.core.designsystem.FnbOutlinedButton
import kmpl.fnb1621.pos.core.designsystem.FnbPrimaryButton
import kmpl.fnb1621.pos.core.printer.PrinterConnectionState
import kmpl.fnb1621.pos.domain.model.OpnamePhase
import kmpl.fnb1621.pos.domain.model.StoredSession
import kmpl.fnb1621.pos.domain.usecase.LogoutUseCase
import kmpl.fnb1621.pos.domain.usecase.RestoreSessionUseCase
import kmpl.fnb1621.pos.domain.usecase.SwitchOutletUseCase
import kmpl.fnb1621.pos.presentation.closing.ClosingScreen
import kmpl.fnb1621.pos.presentation.closing.ClosingViewModel
import kmpl.fnb1621.pos.presentation.handover.HandoverScreen
import kmpl.fnb1621.pos.presentation.handover.HandoverViewModel
import kmpl.fnb1621.pos.presentation.opname.OpnameScreen
import kmpl.fnb1621.pos.presentation.opname.OpnameViewModel
import kmpl.fnb1621.pos.presentation.orders.OrdersScreen
import kmpl.fnb1621.pos.presentation.orders.OrdersViewModel
import kmpl.fnb1621.pos.presentation.pos.PosScreen
import kmpl.fnb1621.pos.presentation.pos.PosViewModel
import kmpl.fnb1621.pos.presentation.printer.PrinterSettingsDialog
import kmpl.fnb1621.pos.presentation.printer.PrinterViewModel
import kmpl.fnb1621.pos.presentation.waste.WasteScreen
import kmpl.fnb1621.pos.presentation.waste.WasteViewModel
import kotlinx.coroutines.launch
import org.koin.compose.viewmodel.koinViewModel

private enum class CashierShellTab(val key: String, val label: String) {
    PESANAN("pesanan", "Pesanan"),
    ORDER("order", "Order"),
    CLOSING("closing", "Closing"),
    STOK("stok", "Stok"),
}

private enum class ClosingSubTab(val label: String) {
    CLOSING("Closing Shift"),
    HANDOVER("Operan / Arus Kas"),
}

private enum class StockSubTab(val label: String) {
    OPNAME("Stock Opname"),
    WASTE("Barang Rusak (Waste)"),
}

@Composable
fun CashierMainShell(
    printerViewModel: PrinterViewModel,
    restoreSessionUseCase: RestoreSessionUseCase,
    switchOutletUseCase: SwitchOutletUseCase,
    logoutUseCase: LogoutUseCase,
    onOpenOwnerDashboard: () -> Unit,
    onLoggedOut: () -> Unit,
) {
    val ordersViewModel: OrdersViewModel = koinViewModel()
    val posViewModel: PosViewModel = koinViewModel()
    val closingViewModel: ClosingViewModel = koinViewModel()
    val handoverViewModel: HandoverViewModel = koinViewModel()
    val opnameViewModel: OpnameViewModel = koinViewModel()
    val wasteViewModel: WasteViewModel = koinViewModel()

    val ordersUiState by ordersViewModel.uiState.collectAsState()
    val printerUiState by printerViewModel.uiState.collectAsState()
    val printerConnState by printerViewModel.connectionState.collectAsState()

    var selectedTabKey by rememberSaveable { mutableStateOf(CashierShellTab.PESANAN.key) }
    var closingSubTab by rememberSaveable { mutableStateOf(ClosingSubTab.CLOSING) }
    var stockSubTab by rememberSaveable { mutableStateOf(StockSubTab.OPNAME) }
    var showPrinterDialog by remember { mutableStateOf(false) }
    var showAccountDialog by remember { mutableStateOf(false) }
    var session by remember { mutableStateOf<StoredSession?>(null) }

    val scope = rememberCoroutineScope()

    LaunchedEffect(Unit) {
        session = restoreSessionUseCase()
    }

    val activeTab = CashierShellTab.entries.firstOrNull { it.key == selectedTabKey }
        ?: CashierShellTab.PESANAN

    val outletName = ordersUiState.outletName.ifBlank {
        session?.activeOutletName ?: "f&b1621"
    }
    val staffName = session?.user?.fullName?.ifBlank { ordersUiState.staffName }
        ?: ordersUiState.staffName.ifBlank { "Kasir" }
    val staffRoleRaw = session?.user?.role ?: ordersUiState.staffRole
    val staffRoleLabel = when (staffRoleRaw.lowercase()) {
        "owner" -> "Owner"
        "cashier" -> "Kasir"
        "warehouse" -> "Gudang"
        "kitchen" -> "Dapur"
        "waiter" -> "Pelayan"
        else -> staffRoleRaw
    }

    val navItems = remember(ordersUiState.pendingOrders.size) {
        listOf(
            FnbGlassNavItem(
                key = CashierShellTab.PESANAN.key,
                label = CashierShellTab.PESANAN.label,
                icon = Icons.AutoMirrored.Outlined.ReceiptLong,
                selectedIcon = Icons.AutoMirrored.Rounded.ReceiptLong,
                badgeCount = ordersUiState.pendingOrders.size,
            ),
            FnbGlassNavItem(
                key = CashierShellTab.ORDER.key,
                label = CashierShellTab.ORDER.label,
                icon = Icons.Outlined.ShoppingCart,
                selectedIcon = Icons.Rounded.ShoppingCart,
            ),
            FnbGlassNavItem(
                key = CashierShellTab.CLOSING.key,
                label = CashierShellTab.CLOSING.label,
                icon = Icons.Outlined.AccountBalanceWallet,
                selectedIcon = Icons.Rounded.AccountBalanceWallet,
            ),
            FnbGlassNavItem(
                key = CashierShellTab.STOK.key,
                label = CashierShellTab.STOK.label,
                icon = Icons.Outlined.Inventory2,
                selectedIcon = Icons.Rounded.Inventory2,
            ),
        )
    }

    val bottomClearance = 104.dp

    Box(
        modifier = Modifier
            .fillMaxSize()
            .background(FnbColors.PageBackground),
    ) {
        Column(modifier = Modifier.fillMaxSize()) {
            FnbCashierTopBar(
                outletName = outletName,
                isShiftOpen = ordersUiState.isShiftOpen,
                stationLabel = "${ordersUiState.printerStationsCount} Station",
                isPrinterConnected = printerConnState is PrinterConnectionState.Connected,
                staffName = staffName,
                staffRoleLabel = staffRoleLabel,
                onShiftClick = {
                    if (!ordersUiState.isShiftOpen) {
                        selectedTabKey = CashierShellTab.PESANAN.key
                        ordersViewModel.openShiftDialog()
                    } else {
                        selectedTabKey = CashierShellTab.CLOSING.key
                    }
                },
                onPrinterClick = { showPrinterDialog = true },
                onAccountClick = { showAccountDialog = true },
                onOutletClick = if ((session?.outlets?.size ?: 0) > 1 || session?.permissions?.canDashboardSummary == true) {
                    { showAccountDialog = true }
                } else {
                    null
                },
            )

            Box(modifier = Modifier.weight(1f).fillMaxWidth()) {
                when (activeTab) {
                    CashierShellTab.PESANAN -> {
                        OrdersScreen(
                            viewModel = ordersViewModel,
                            printerUiState = printerUiState,
                            onOpenPrinterSettings = { showPrinterDialog = true },
                            onReconnectPrinter = printerViewModel::refreshStatusAndAutoReconnect,
                            onAppendOpenBill = { target ->
                                posViewModel.startAppendOpenBill(target)
                                selectedTabKey = CashierShellTab.ORDER.key
                            },
                            bottomBarClearance = bottomClearance,
                        )
                    }

                    CashierShellTab.ORDER -> {
                        PosScreen(
                            viewModel = posViewModel,
                            printerViewModel = printerViewModel,
                            onBack = { selectedTabKey = CashierShellTab.PESANAN.key },
                            showTopBar = false,
                            bottomBarClearance = bottomClearance,
                            onOpenBillAppended = {
                                ordersViewModel.refresh(showFullLoading = false)
                                selectedTabKey = CashierShellTab.PESANAN.key
                            },
                            onOrderCompleted = {
                                ordersViewModel.refresh(showFullLoading = false)
                            },
                        )
                    }

                    CashierShellTab.CLOSING -> {
                        Column(modifier = Modifier.fillMaxSize()) {
                            ShellSubTabHeader(
                                leftLabel = ClosingSubTab.CLOSING.label,
                                rightLabel = ClosingSubTab.HANDOVER.label,
                                isLeftSelected = closingSubTab == ClosingSubTab.CLOSING,
                                onSelectLeft = { closingSubTab = ClosingSubTab.CLOSING },
                                onSelectRight = { closingSubTab = ClosingSubTab.HANDOVER },
                            )
                            Box(modifier = Modifier.weight(1f).fillMaxWidth()) {
                                when (closingSubTab) {
                                    ClosingSubTab.CLOSING -> {
                                        ClosingScreen(
                                            viewModel = closingViewModel,
                                            printerViewModel = printerViewModel,
                                            onBack = { selectedTabKey = CashierShellTab.PESANAN.key },
                                            showTopBar = false,
                                            bottomBarClearance = bottomClearance,
                                        )
                                    }
                                    ClosingSubTab.HANDOVER -> {
                                        HandoverScreen(
                                            viewModel = handoverViewModel,
                                            onBack = { selectedTabKey = CashierShellTab.PESANAN.key },
                                            onGoToClosing = { closingSubTab = ClosingSubTab.CLOSING },
                                            showTopBar = false,
                                            bottomBarClearance = bottomClearance,
                                        )
                                    }
                                }
                            }
                        }
                    }

                    CashierShellTab.STOK -> {
                        Column(modifier = Modifier.fillMaxSize()) {
                            ShellSubTabHeader(
                                leftLabel = StockSubTab.OPNAME.label,
                                rightLabel = StockSubTab.WASTE.label,
                                isLeftSelected = stockSubTab == StockSubTab.OPNAME,
                                onSelectLeft = { stockSubTab = StockSubTab.OPNAME },
                                onSelectRight = { stockSubTab = StockSubTab.WASTE },
                            )
                            Box(modifier = Modifier.weight(1f).fillMaxWidth()) {
                                when (stockSubTab) {
                                    StockSubTab.OPNAME -> {
                                        OpnameScreen(
                                            initialPhase = OpnamePhase.OPENING,
                                            viewModel = opnameViewModel,
                                            onBack = { selectedTabKey = CashierShellTab.PESANAN.key },
                                            showTopBar = false,
                                            bottomBarClearance = bottomClearance,
                                        )
                                    }
                                    StockSubTab.WASTE -> {
                                        WasteScreen(
                                            viewModel = wasteViewModel,
                                            onBack = { selectedTabKey = CashierShellTab.PESANAN.key },
                                            showTopBar = false,
                                            bottomBarClearance = bottomClearance,
                                        )
                                    }
                                }
                            }
                        }
                    }
                }
            }
        }

        // Modern Floating Glassbar Bottom Navigation
        FnbGlassBottomBar(
            items = navItems,
            selectedKey = activeTab.key,
            onSelect = { nextKey ->
                selectedTabKey = nextKey
                when (nextKey) {
                    CashierShellTab.PESANAN.key -> ordersViewModel.refresh(showFullLoading = false)
                    CashierShellTab.ORDER.key -> if (posViewModel.uiState.value.catalog == null) posViewModel.loadPosData()
                    CashierShellTab.CLOSING.key -> {
                        closingViewModel.loadWorkspace()
                        handoverViewModel.loadWorkspace()
                    }
                    CashierShellTab.STOK.key -> {
                        opnameViewModel.loadData()
                        wasteViewModel.loadData()
                    }
                }
            },
            modifier = Modifier.align(Alignment.BottomCenter),
        )
    }

    if (showPrinterDialog) {
        PrinterSettingsDialog(
            viewModel = printerViewModel,
            outletName = outletName,
            onDismiss = { showPrinterDialog = false },
        )
    }

    if (showAccountDialog) {
        AccountAndOutletDialog(
            session = session,
            staffName = staffName,
            staffRoleLabel = staffRoleLabel,
            outletName = outletName,
            onSwitchOutlet = { outletId, nextOutletName ->
                scope.launch {
                    switchOutletUseCase(outletId, nextOutletName)
                    session = restoreSessionUseCase()
                    ordersViewModel.loadInitial()
                    posViewModel.loadPosData()
                    closingViewModel.loadWorkspace()
                    handoverViewModel.loadWorkspace()
                    opnameViewModel.loadData()
                    wasteViewModel.loadData()
                    showAccountDialog = false
                }
            },
            onOpenPrinter = {
                showAccountDialog = false
                showPrinterDialog = true
            },
            onOpenOwnerDashboard = {
                showAccountDialog = false
                onOpenOwnerDashboard()
            },
            onLogout = {
                scope.launch {
                    logoutUseCase()
                    showAccountDialog = false
                    onLoggedOut()
                }
            },
            onDismiss = { showAccountDialog = false },
        )
    }
}

@Composable
private fun ShellSubTabHeader(
    leftLabel: String,
    rightLabel: String,
    isLeftSelected: Boolean,
    onSelectLeft: () -> Unit,
    onSelectRight: () -> Unit,
) {
    Surface(
        color = FnbColors.SurfaceWhite,
        shadowElevation = 1.dp,
    ) {
        Column {
            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .padding(horizontal = 12.dp, vertical = 10.dp),
                horizontalArrangement = Arrangement.spacedBy(8.dp),
            ) {
                listOf(true to leftLabel, false to rightLabel).forEach { (isLeft, label) ->
                    val selected = if (isLeft) isLeftSelected else !isLeftSelected
                    Box(
                        modifier = Modifier
                            .weight(1f)
                            .heightIn(min = 42.dp)
                            .clip(RoundedCornerShape(10.dp))
                            .background(if (selected) FnbColors.PrimaryBlue else Color.Transparent)
                            .clickable { if (isLeft) onSelectLeft() else onSelectRight() }
                            .padding(horizontal = 10.dp, vertical = 9.dp),
                        contentAlignment = Alignment.Center,
                    ) {
                        Text(
                            text = label,
                            fontSize = 13.sp,
                            fontWeight = if (selected) FontWeight.Bold else FontWeight.SemiBold,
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

@Composable
private fun AccountAndOutletDialog(
    session: StoredSession?,
    staffName: String,
    staffRoleLabel: String,
    outletName: String,
    onSwitchOutlet: (outletId: String, outletName: String) -> Unit,
    onOpenPrinter: () -> Unit,
    onOpenOwnerDashboard: () -> Unit,
    onLogout: () -> Unit,
    onDismiss: () -> Unit,
) {
    val outlets = session?.outlets.orEmpty()
    val canOwnerDash = session?.permissions?.canDashboardSummary == true

    Dialog(onDismissRequest = onDismiss) {
        Surface(
            shape = RoundedCornerShape(18.dp),
            color = FnbColors.SurfaceWhite,
            modifier = Modifier.fillMaxWidth(),
        ) {
            Column(
                modifier = Modifier.padding(18.dp),
                verticalArrangement = Arrangement.spacedBy(12.dp),
            ) {
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.SpaceBetween,
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    Column(modifier = Modifier.weight(1f)) {
                        Text(
                            text = staffName,
                            fontSize = 17.sp,
                            fontWeight = FontWeight.Bold,
                            color = FnbColors.TextPrimary,
                        )
                        Text(
                            text = "$staffRoleLabel · $outletName",
                            fontSize = 12.sp,
                            color = FnbColors.TextSecondary,
                        )
                    }
                    IconButton(onClick = onDismiss) {
                        Icon(Icons.Rounded.Close, contentDescription = "Tutup")
                    }
                }

                if (outlets.size > 1) {
                    HorizontalDivider(color = FnbColors.DividerSlate)
                    Text(
                        text = "Pindah Outlet Aktif",
                        fontSize = 12.5.sp,
                        fontWeight = FontWeight.Bold,
                        color = FnbColors.TextPrimary,
                    )
                    Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
                        outlets.forEach { outlet ->
                            val isActive = outlet.id == session?.activeOutletId
                            Surface(
                                color = if (isActive) FnbColors.SoftBlueTint else FnbColors.SurfaceMuted,
                                shape = RoundedCornerShape(10.dp),
                                border = BorderStroke(
                                    1.dp,
                                    if (isActive) FnbColors.PrimaryBlue else FnbColors.BorderSlate,
                                ),
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .clickable {
                                        if (!isActive) onSwitchOutlet(outlet.id, outlet.name)
                                    },
                            ) {
                                Row(
                                    modifier = Modifier.padding(horizontal = 12.dp, vertical = 10.dp),
                                    horizontalArrangement = Arrangement.SpaceBetween,
                                    verticalAlignment = Alignment.CenterVertically,
                                ) {
                                    Text(
                                        text = outlet.name,
                                        fontSize = 13.sp,
                                        fontWeight = if (isActive) FontWeight.Bold else FontWeight.Medium,
                                        color = if (isActive) FnbColors.PrimaryBlueDark else FnbColors.TextPrimary,
                                    )
                                    if (isActive) {
                                        Icon(
                                            imageVector = Icons.Rounded.Check,
                                            contentDescription = "Aktif",
                                            tint = FnbColors.PrimaryBlue,
                                            modifier = Modifier.size(18.dp),
                                        )
                                    }
                                }
                            }
                        }
                    }
                }

                HorizontalDivider(color = FnbColors.DividerSlate)

                FnbOutlinedButton(
                    text = "Pengaturan Printer Thermal",
                    onClick = onOpenPrinter,
                    modifier = Modifier.fillMaxWidth(),
                )

                if (canOwnerDash) {
                    FnbOutlinedButton(
                        text = "Buka Dashboard Owner",
                        onClick = onOpenOwnerDashboard,
                        modifier = Modifier.fillMaxWidth(),
                    )
                }

                Spacer(modifier = Modifier.size(2.dp))

                FnbPrimaryButton(
                    text = "Keluar Akun",
                    onClick = onLogout,
                    containerColor = FnbColors.DangerRed,
                    modifier = Modifier.fillMaxWidth(),
                )
            }
        }
    }
}
