package kmpl.fnb1621.pos.presentation.shell

import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxWithConstraints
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
import androidx.compose.material.icons.outlined.Dashboard
import androidx.compose.material.icons.outlined.Inventory2
import androidx.compose.material.icons.outlined.ShoppingCart
import androidx.compose.material.icons.rounded.AccountBalanceWallet
import androidx.compose.material.icons.rounded.Check
import androidx.compose.material.icons.rounded.Close
import androidx.compose.material.icons.rounded.Dashboard
import androidx.compose.material.icons.rounded.Inventory2
import androidx.compose.material.icons.rounded.ShoppingCart
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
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
import kmpl.fnb1621.pos.core.designsystem.AppThemeMode
import kmpl.fnb1621.pos.core.designsystem.FnbColors
import kmpl.fnb1621.pos.core.designsystem.FnbGlassBottomBar
import kmpl.fnb1621.pos.core.designsystem.FnbGlassNavItem
import kmpl.fnb1621.pos.core.designsystem.FnbGroupTopBar
import kmpl.fnb1621.pos.core.designsystem.FnbOutlinedButton
import kmpl.fnb1621.pos.core.designsystem.FnbPrimaryButton
import kmpl.fnb1621.pos.core.designsystem.LocalFnbMetrics
import kmpl.fnb1621.pos.core.designsystem.ThemeController
import kmpl.fnb1621.pos.core.designsystem.resolveFnbAdaptiveMetrics
import kmpl.fnb1621.pos.core.printer.PrinterConnectionState
import kmpl.fnb1621.pos.core.util.formatWibFullIndoDate
import kmpl.fnb1621.pos.core.util.formatYmdToDisplayId
import kmpl.fnb1621.pos.core.util.todayWibYmd
import kmpl.fnb1621.pos.domain.model.OpnamePhase
import kmpl.fnb1621.pos.domain.model.StoredSession
import kmpl.fnb1621.pos.domain.usecase.LogoutUseCase
import kmpl.fnb1621.pos.domain.usecase.RestoreSessionUseCase
import kmpl.fnb1621.pos.domain.usecase.SwitchOutletUseCase
import kmpl.fnb1621.pos.presentation.attendance.AttendanceScreen
import kmpl.fnb1621.pos.presentation.attendance.AttendanceViewModel
import kmpl.fnb1621.pos.presentation.closing.ClosingScreen
import kmpl.fnb1621.pos.presentation.closing.ClosingSubTab
import kmpl.fnb1621.pos.presentation.closing.ClosingViewModel
import kmpl.fnb1621.pos.presentation.dashboard.DashboardEvent
import kmpl.fnb1621.pos.presentation.dashboard.DashboardScreen
import kmpl.fnb1621.pos.presentation.dashboard.DashboardViewModel
import kmpl.fnb1621.pos.presentation.opname.OpnameViewModel
import kmpl.fnb1621.pos.presentation.orders.OrdersScreen
import kmpl.fnb1621.pos.presentation.orders.OrdersViewModel
import kmpl.fnb1621.pos.presentation.pos.PosScreen
import kmpl.fnb1621.pos.presentation.pos.PosViewModel
import kmpl.fnb1621.pos.presentation.printer.PrinterSettingsDialog
import kmpl.fnb1621.pos.presentation.printer.PrinterViewModel
import kmpl.fnb1621.pos.presentation.stock.StockHubScreen
import kmpl.fnb1621.pos.presentation.stock.StockHubTab
import kmpl.fnb1621.pos.presentation.stock.StockHubViewModel
import kmpl.fnb1621.pos.presentation.waste.WasteViewModel
import kotlinx.coroutines.launch
import org.koin.compose.koinInject
import org.koin.compose.viewmodel.koinViewModel

private enum class CashierShellTab(val key: String, val label: String) {
    DASHBOARD("dashboard", "Dashboard"),
    PESANAN("pesanan", "Pesanan"),
    ORDER("order", "Order"),
    CLOSING("closing", "Closing"),
    STOK("stok", "Stok"),
}

@Composable
fun CashierMainShell(
    printerViewModel: PrinterViewModel,
    restoreSessionUseCase: RestoreSessionUseCase,
    switchOutletUseCase: SwitchOutletUseCase,
    logoutUseCase: LogoutUseCase,
    onLoggedOut: () -> Unit,
) {
    val dashboardViewModel: DashboardViewModel = koinViewModel()
    val ordersViewModel: OrdersViewModel = koinViewModel()
    val posViewModel: PosViewModel = koinViewModel()
    val closingViewModel: ClosingViewModel = koinViewModel()
    val stockHubViewModel: StockHubViewModel = koinViewModel()
    val opnameViewModel: OpnameViewModel = koinViewModel()
    val wasteViewModel: WasteViewModel = koinViewModel()
    val attendanceViewModel: AttendanceViewModel = koinViewModel()
    val themeController: ThemeController = koinInject()

    val dashboardUiState by dashboardViewModel.uiState.collectAsState()
    val ordersUiState by ordersViewModel.uiState.collectAsState()
    val printerUiState by printerViewModel.uiState.collectAsState()
    val printerConnState by printerViewModel.connectionState.collectAsState()
    val themeMode by themeController.themeMode.collectAsState()

    var selectedTabKey by rememberSaveable { mutableStateOf(CashierShellTab.DASHBOARD.key) }
    var showAttendancePanel by rememberSaveable { mutableStateOf(false) }
    var showPrinterDialog by remember { mutableStateOf(false) }
    var showAccountDialog by remember { mutableStateOf(false) }
    var session by remember { mutableStateOf<StoredSession?>(null) }

    val scope = rememberCoroutineScope()

    val syncAllOutletViewModels: () -> Unit = {
        scope.launch {
            session = restoreSessionUseCase()
            dashboardViewModel.loadInitial()
            ordersViewModel.loadInitial()
            posViewModel.loadPosData()
            closingViewModel.loadWorkspace()
            stockHubViewModel.loadAll()
            opnameViewModel.loadData()
            wasteViewModel.loadData()
            attendanceViewModel.loadWorkspace()
            printerViewModel.syncStationPaperSizeIfUnset()
        }
    }

    LaunchedEffect(Unit) {
        session = restoreSessionUseCase()
        session?.user?.role?.let(closingViewModel::setStaffRole)
        printerViewModel.syncStationPaperSizeIfUnset()
    }

    LaunchedEffect(dashboardViewModel) {
        dashboardViewModel.events.collect { ev ->
            when (ev) {
                DashboardEvent.LoggedOut -> onLoggedOut()
            }
        }
    }

    val activeTab = CashierShellTab.entries.firstOrNull { it.key == selectedTabKey }
        ?: CashierShellTab.DASHBOARD

    val outlets = dashboardUiState.summary?.outlets ?: session?.outlets.orEmpty()
    val outletName = dashboardUiState.summary?.activeOutletName
        ?: dashboardUiState.session?.activeOutletName
        ?: ordersUiState.outletName.ifBlank { session?.activeOutletName ?: "1621 GROUP" }
    val staffName = session?.user?.fullName?.ifBlank { ordersUiState.staffName }
        ?: ordersUiState.staffName.ifBlank { "Staf" }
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
                key = CashierShellTab.DASHBOARD.key,
                label = CashierShellTab.DASHBOARD.label,
                icon = Icons.Outlined.Dashboard,
                selectedIcon = Icons.Rounded.Dashboard,
            ),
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

    BoxWithConstraints(
        modifier = Modifier
            .fillMaxSize()
            .background(FnbColors.PageBackground),
    ) {
        val adaptiveMetrics = resolveFnbAdaptiveMetrics(
            widthDp = maxWidth.value,
            heightDp = maxHeight.value,
        )
        val bottomClearance = adaptiveMetrics.bottomBarClearance

        CompositionLocalProvider(LocalFnbMetrics provides adaptiveMetrics) {
            Box(modifier = Modifier.fillMaxSize()) {
                Column(modifier = Modifier.fillMaxSize()) {
            val todayWib = remember { todayWibYmd() }
            val isDateFiltered = dashboardUiState.startDateWib != todayWib || dashboardUiState.endDateWib != todayWib
            val headerDateText = remember(dashboardUiState.startDateWib, dashboardUiState.endDateWib, todayWib) {
                if (!isDateFiltered) {
                    formatWibFullIndoDate()
                } else if (dashboardUiState.startDateWib == dashboardUiState.endDateWib) {
                    formatYmdToDisplayId(dashboardUiState.startDateWib)
                } else {
                    "${formatYmdToDisplayId(dashboardUiState.startDateWib)} – ${formatYmdToDisplayId(dashboardUiState.endDateWib)}"
                }
            }
            val canFilterDashboardDate = activeTab == CashierShellTab.DASHBOARD && !showAttendancePanel
            // Header Warm Cream / Dark Slate dengan logo 1621 Group, cabang, tanggal WIB & pill menu
            FnbGroupTopBar(
                outletName = outletName,
                isPrinterConnected = printerConnState is PrinterConnectionState.Connected,
                staffName = staffName,
                onPrinterClick = { showPrinterDialog = true },
                onAccountClick = { showAccountDialog = true },
                dateText = headerDateText,
                onDateClick = if (canFilterDashboardDate) {
                    { dashboardViewModel.setShowDateFilterDialog(true) }
                } else {
                    null
                },
                isDateFiltered = canFilterDashboardDate && isDateFiltered,
                outlets = outlets,
                onSelectOutlet = { opt ->
                    scope.launch {
                        switchOutletUseCase(opt.id, opt.name)
                        syncAllOutletViewModels()
                    }
                },
                isDarkMode = FnbColors.isDark,
                onToggleTheme = { themeController.toggleLightDark(FnbColors.isDark) },
            )

            Box(modifier = Modifier.weight(1f).fillMaxWidth()) {
                when (activeTab) {
                    CashierShellTab.DASHBOARD -> {
                        if (showAttendancePanel) {
                            AttendanceScreen(
                                viewModel = attendanceViewModel,
                                onBack = { showAttendancePanel = false },
                                showTopBar = false,
                                bottomBarClearance = bottomClearance,
                            )
                        } else {
                            DashboardScreen(
                                viewModel = dashboardViewModel,
                                printerViewModel = printerViewModel,
                                showTopBar = false,
                                bottomBarClearance = bottomClearance,
                                onOutletSwitched = syncAllOutletViewModels,
                                onOpenOrders = {
                                    selectedTabKey = CashierShellTab.PESANAN.key
                                    ordersViewModel.refresh(showFullLoading = false)
                                },
                                onOpenPos = {
                                    posViewModel.cancelAppendOpenBill()
                                    selectedTabKey = CashierShellTab.ORDER.key
                                    if (posViewModel.uiState.value.catalog == null) {
                                        posViewModel.loadPosData()
                                    }
                                },
                                onOpenClosing = {
                                    closingViewModel.selectSubTab(ClosingSubTab.KAS_SHIFT)
                                    selectedTabKey = CashierShellTab.CLOSING.key
                                    closingViewModel.loadWorkspace()
                                },
                                onOpenStockMenu = {
                                    stockHubViewModel.selectSubTab(
                                        tab = StockHubTab.STOK_MENU,
                                        openWasteInsideOpname = false,
                                    )
                                    selectedTabKey = CashierShellTab.STOK.key
                                    stockHubViewModel.loadMenuStock()
                                },
                                onOpenOpname = {
                                    opnameViewModel.selectPhase(OpnamePhase.GENERAL)
                                    stockHubViewModel.selectSubTab(
                                        tab = StockHubTab.OPNAME,
                                        openWasteInsideOpname = false,
                                    )
                                    selectedTabKey = CashierShellTab.STOK.key
                                    opnameViewModel.loadData()
                                },
                                onOpenAttendance = {
                                    showAttendancePanel = true
                                    attendanceViewModel.loadWorkspace()
                                    if (attendanceViewModel.uiState.value.hasLocationPermission) {
                                        attendanceViewModel.refreshGpsLocation()
                                    }
                                },
                                onLoggedOut = onLoggedOut,
                            )
                        }
                    }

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
                            onBack = { selectedTabKey = CashierShellTab.DASHBOARD.key },
                            showTopBar = false,
                            bottomBarClearance = bottomClearance,
                            onOpenBillAppended = {
                                ordersViewModel.refresh(showFullLoading = false)
                                dashboardViewModel.refreshSummary()
                                selectedTabKey = CashierShellTab.PESANAN.key
                            },
                            onOrderCompleted = {
                                ordersViewModel.refresh(showFullLoading = false)
                                dashboardViewModel.refreshSummary()
                            },
                        )
                    }

                    CashierShellTab.CLOSING -> {
                        ClosingScreen(
                            viewModel = closingViewModel,
                            printerViewModel = printerViewModel,
                            onBack = { selectedTabKey = CashierShellTab.DASHBOARD.key },
                            showTopBar = false,
                            bottomBarClearance = bottomClearance,
                            onShiftStatusUpdated = {
                                ordersViewModel.refresh(showFullLoading = false)
                                dashboardViewModel.refreshSummary()
                            },
                        )
                    }

                    CashierShellTab.STOK -> {
                        StockHubScreen(
                            viewModel = stockHubViewModel,
                            opnameViewModel = opnameViewModel,
                            wasteViewModel = wasteViewModel,
                            printerViewModel = printerViewModel,
                            opnameInitialPhase = OpnamePhase.GENERAL,
                            onBack = { selectedTabKey = CashierShellTab.DASHBOARD.key },
                            bottomBarClearance = bottomClearance,
                        )
                    }
                }
            }
        }

        // Modern Floating Glassbar Bottom Navigation (5 Tab)
        FnbGlassBottomBar(
            items = navItems,
            selectedKey = activeTab.key,
            onSelect = { nextKey ->
                showAttendancePanel = false
                selectedTabKey = nextKey
                when (nextKey) {
                    CashierShellTab.DASHBOARD.key -> dashboardViewModel.refreshSummary()
                    CashierShellTab.PESANAN.key -> ordersViewModel.refresh(showFullLoading = false)
                    CashierShellTab.ORDER.key -> if (posViewModel.uiState.value.catalog == null) posViewModel.loadPosData()
                    CashierShellTab.CLOSING.key -> closingViewModel.loadWorkspace(preserveInputs = true)
                    CashierShellTab.STOK.key -> {
                        stockHubViewModel.refreshActiveTab()
                        opnameViewModel.loadData()
                        wasteViewModel.loadData()
                    }
                }
            },
            modifier = Modifier.align(Alignment.BottomCenter),
        )
            }
        }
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
            themeMode = themeMode,
            onSelectThemeMode = themeController::setThemeMode,
            onSwitchOutlet = { outletId, nextOutletName ->
                scope.launch {
                    switchOutletUseCase(outletId, nextOutletName)
                    syncAllOutletViewModels()
                    showAccountDialog = false
                }
            },
            onOpenPrinter = {
                showAccountDialog = false
                showPrinterDialog = true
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
private fun AccountAndOutletDialog(
    session: StoredSession?,
    staffName: String,
    staffRoleLabel: String,
    outletName: String,
    themeMode: AppThemeMode,
    onSelectThemeMode: (AppThemeMode) -> Unit,
    onSwitchOutlet: (outletId: String, outletName: String) -> Unit,
    onOpenPrinter: () -> Unit,
    onLogout: () -> Unit,
    onDismiss: () -> Unit,
) {
    val outlets = session?.outlets.orEmpty()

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

                Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                    Text(
                        text = "Tampilan Aplikasi",
                        fontSize = 12.sp,
                        fontWeight = FontWeight.SemiBold,
                        color = FnbColors.TextSecondary,
                    )
                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.spacedBy(6.dp),
                    ) {
                        AppThemeMode.entries.forEach { modeOption ->
                            val selected = themeMode == modeOption
                            Box(
                                modifier = Modifier
                                    .weight(1f)
                                    .heightIn(min = 40.dp)
                                    .clip(RoundedCornerShape(10.dp))
                                    .background(
                                        if (selected) FnbColors.SoftBlueTint else FnbColors.SurfaceMuted,
                                    )
                                    .border(
                                        width = 1.dp,
                                        color = if (selected) FnbColors.PrimaryBlue else FnbColors.BorderSlate,
                                        shape = RoundedCornerShape(10.dp),
                                    )
                                    .clickable { onSelectThemeMode(modeOption) }
                                    .padding(horizontal = 6.dp, vertical = 8.dp),
                                contentAlignment = Alignment.Center,
                            ) {
                                Text(
                                    text = modeOption.label,
                                    fontSize = 11.5.sp,
                                    fontWeight = if (selected) FontWeight.Bold else FontWeight.Medium,
                                    color = if (selected) FnbColors.PrimaryBlue else FnbColors.TextPrimary,
                                    maxLines = 1,
                                )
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
