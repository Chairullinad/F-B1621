package kmpl.fnb1621.pos.presentation.dashboard

import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.ExitToApp
import androidx.compose.material.icons.automirrored.filled.FactCheck
import androidx.compose.material.icons.filled.Bluetooth
import androidx.compose.material.icons.filled.BluetoothConnected
import androidx.compose.material.icons.filled.CalendarMonth
import androidx.compose.material.icons.filled.DeleteSweep
import androidx.compose.material.icons.filled.Inventory
import androidx.compose.material.icons.filled.KeyboardArrowDown
import androidx.compose.material.icons.filled.LockClock
import androidx.compose.material.icons.filled.Person
import androidx.compose.material.icons.filled.PointOfSale
import androidx.compose.material.icons.filled.Search
import androidx.compose.material.icons.filled.Storefront
import androidx.compose.material.icons.filled.SwapHoriz
import androidx.compose.material3.DropdownMenu
import androidx.compose.material3.DropdownMenuItem
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.OutlinedButton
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
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.compose.ui.window.Dialog
import kmpl.fnb1621.pos.core.designsystem.FnbColors
import kmpl.fnb1621.pos.core.designsystem.FnbMessageBanner
import kmpl.fnb1621.pos.core.designsystem.FnbOutlinedButton
import kmpl.fnb1621.pos.core.designsystem.FnbPrimaryButton
import kmpl.fnb1621.pos.core.designsystem.FnbStatusBadge
import kmpl.fnb1621.pos.core.printer.PrinterConnectionState
import kmpl.fnb1621.pos.core.util.formatRupiah
import kmpl.fnb1621.pos.core.util.formatYmdToDisplayId
import kmpl.fnb1621.pos.core.util.todayWibYmd
import kmpl.fnb1621.pos.domain.model.OpnamePhase
import kmpl.fnb1621.pos.domain.model.OutletOption
import kmpl.fnb1621.pos.presentation.printer.PrinterSettingsDialog
import kmpl.fnb1621.pos.presentation.printer.PrinterViewModel
import kmpl.fnb1621.pos.resources.Res
import kmpl.fnb1621.pos.resources.logo_1621_group
import kotlinx.datetime.Clock
import kotlinx.datetime.DateTimeUnit
import kotlinx.datetime.TimeZone
import kotlinx.datetime.minus
import kotlinx.datetime.toLocalDateTime
import org.jetbrains.compose.resources.painterResource

private data class DashboardMenuAction(
    val id: String,
    val title: String,
    val subtitle: String,
    val icon: ImageVector,
    val badgeText: String? = null,
    val onClick: () -> Unit,
)

/**
 * Dashboard Menu meniru layout Drive HP (04.jpg: Ringkasan Penjualan + 4-kolom grid ikon)
 * & Tablet (tablet-root/03.png: Split-Screen Ringkasan di kiri, Menu Horizontal di kanan)
 * dengan tema biru & aset brand web f&b1621.
 */
@Composable
fun DashboardScreen(
    viewModel: DashboardViewModel,
    printerViewModel: PrinterViewModel,
    onOpenPos: () -> Unit,
    onOpenHandover: () -> Unit,
    onOpenOpname: (OpnamePhase) -> Unit,
    onOpenWaste: () -> Unit,
    onOpenClosing: () -> Unit,
    onLoggedOut: () -> Unit,
    showTopBar: Boolean = true,
    bottomBarClearance: Dp = 0.dp,
    onOutletSwitched: (() -> Unit)? = null,
) {
    val uiState by viewModel.uiState.collectAsState()
    val printerConnState by printerViewModel.connectionState.collectAsState()
    var showPrinterModal by remember { mutableStateOf(false) }

    LaunchedEffect(viewModel) {
        viewModel.events.collect { ev ->
            when (ev) {
                DashboardEvent.LoggedOut -> onLoggedOut()
            }
        }
    }

    val summary = uiState.summary
    val perms = summary?.permissions ?: uiState.session?.permissions
    val outletName = summary?.activeOutletName ?: uiState.session?.activeOutletName ?: "1621 GROUP"
    val pendingOrders = summary?.pendingOrdersCount ?: 0

    val menuItems = remember(perms, pendingOrders) {
        buildList {
            if (perms?.canPos != false) {
                add(
                    DashboardMenuAction(
                        id = "pos",
                        title = "POS Kasir",
                        subtitle = "Pilih menu, bayar & cetak struk",
                        icon = Icons.Default.PointOfSale,
                        badgeText = if (pendingOrders > 0) "$pendingOrders" else null,
                        onClick = onOpenPos,
                    ),
                )
            }
            if (perms?.canHandover != false) {
                add(
                    DashboardMenuAction(
                        id = "handover",
                        title = "Operan Kasir",
                        subtitle = "Modal awal & serah terima shift",
                        icon = Icons.Default.SwapHoriz,
                        onClick = onOpenHandover,
                    ),
                )
            }
            if (perms?.canOpname != false) {
                add(
                    DashboardMenuAction(
                        id = "opname_opening",
                        title = "Opname Awal",
                        subtitle = "Hitung fisik stok awal shift",
                        icon = Icons.Default.Inventory,
                        onClick = { onOpenOpname(OpnamePhase.OPENING) },
                    ),
                )
                add(
                    DashboardMenuAction(
                        id = "opname_closing",
                        title = "Opname Akhir",
                        subtitle = "Hitung fisik stok akhir shift",
                        icon = Icons.AutoMirrored.Filled.FactCheck,
                        onClick = { onOpenOpname(OpnamePhase.CLOSING) },
                    ),
                )
            }
            if (perms?.canWaste != false) {
                add(
                    DashboardMenuAction(
                        id = "waste",
                        title = "Barang Rusak",
                        subtitle = "Catat bahan rusak / expired",
                        icon = Icons.Default.DeleteSweep,
                        onClick = onOpenWaste,
                    ),
                )
            }
            if (perms?.canClosing != false) {
                add(
                    DashboardMenuAction(
                        id = "closing",
                        title = "Closing Shift",
                        subtitle = "Rekap kas akhir & cetak tutup shift",
                        icon = Icons.Default.LockClock,
                        onClick = onOpenClosing,
                    ),
                )
            }
            add(
                DashboardMenuAction(
                    id = "printer",
                    title = "Printer BT",
                    subtitle = "Bluetooth Classic SPP thermal",
                    icon = Icons.Default.Bluetooth,
                    onClick = { showPrinterModal = true },
                ),
            )
        }
    }

    Column(
        modifier = Modifier
            .fillMaxSize()
            .background(FnbColors.PageBackground),
    ) {
        if (showTopBar) {
            // Header Ala Drive (Soft Blue Gradient Header + Logo 1621 Group + Printer + Akun)
            DashboardHeaderBar(
                outletName = outletName,
                printerState = printerConnState,
                staffName = uiState.session?.user?.fullName ?: "Staf",
                onPrinterClick = { showPrinterModal = true },
                onAccountClick = { viewModel.setShowAccountDialog(true) },
            )
        }

        uiState.errorMessage?.let { err ->
            Box(modifier = Modifier.padding(horizontal = 16.dp, vertical = 8.dp)) {
                FnbMessageBanner(message = err, isError = true)
            }
        }

        BoxWithConstraints(modifier = Modifier.weight(1f).fillMaxWidth()) {
            val isTablet = maxWidth >= 720.dp

            if (isTablet) {
                // Layout Tablet Split-Screen ala Drive tablet-root/03.png
                Row(
                    modifier = Modifier
                        .fillMaxSize()
                        .padding(horizontal = 16.dp),
                    horizontalArrangement = Arrangement.spacedBy(16.dp),
                ) {
                    Column(
                        modifier = Modifier
                            .weight(0.37f)
                            .fillMaxHeight()
                            .verticalScroll(rememberScrollState())
                            .padding(top = 16.dp, bottom = 16.dp + bottomBarClearance),
                        verticalArrangement = Arrangement.spacedBy(12.dp),
                    ) {
                        SalesSummaryCard(
                            uiState = uiState,
                            onSelectOutlet = { outlet ->
                                viewModel.selectOutlet(outlet, onOutletSwitched)
                            },
                            onOpenDatePicker = { viewModel.setShowDateFilterDialog(true) },
                            onRefresh = viewModel::refreshSummary,
                        )
                        ActiveShiftStatusCard(uiState = uiState)
                    }

                    Column(
                        modifier = Modifier
                            .weight(0.63f)
                            .fillMaxHeight()
                            .verticalScroll(rememberScrollState())
                            .padding(top = 16.dp, bottom = 16.dp + bottomBarClearance),
                        verticalArrangement = Arrangement.spacedBy(12.dp),
                    ) {
                        Surface(
                            color = FnbColors.SoftBlueTint,
                            shape = RoundedCornerShape(12.dp),
                            border = BorderStroke(1.dp, FnbColors.SoftBlueBorder),
                            modifier = Modifier.fillMaxWidth(),
                        ) {
                            Row(
                                modifier = Modifier.padding(horizontal = 14.dp, vertical = 10.dp),
                                verticalAlignment = Alignment.CenterVertically,
                                horizontalArrangement = Arrangement.SpaceBetween,
                            ) {
                                Text(
                                    text = "Pilih Modul Operasional POS & Inventori",
                                    fontSize = 13.sp,
                                    fontWeight = FontWeight.SemiBold,
                                    color = FnbColors.PrimaryBlueDark,
                                )
                                Text(
                                    text = outletName,
                                    fontSize = 12.sp,
                                    fontWeight = FontWeight.Bold,
                                    color = FnbColors.PrimaryBlue,
                                )
                            }
                        }

                        TabletMenuCardsGrid(menuItems = menuItems)
                    }
                }
            } else {
                // Layout Handphone Portrait ala Drive 04.jpg
                Column(
                    modifier = Modifier
                        .fillMaxSize()
                        .verticalScroll(rememberScrollState())
                        .padding(
                            start = 16.dp,
                            end = 16.dp,
                            top = 16.dp,
                            bottom = 16.dp + bottomBarClearance,
                        ),
                    verticalArrangement = Arrangement.spacedBy(16.dp),
                ) {
                    SalesSummaryCard(
                        uiState = uiState,
                        onSelectOutlet = { outlet ->
                            viewModel.selectOutlet(outlet, onOutletSwitched)
                        },
                        onOpenDatePicker = { viewModel.setShowDateFilterDialog(true) },
                        onRefresh = viewModel::refreshSummary,
                    )

                    PhoneMenuIconGrid(menuItems = menuItems)

                    ActiveShiftStatusCard(uiState = uiState)
                }
            }
        }
    }

    if (showPrinterModal) {
        PrinterSettingsDialog(
            viewModel = printerViewModel,
            outletName = outletName,
            onDismiss = { showPrinterModal = false },
        )
    }

    if (uiState.showAccountDialog) {
        AccountInfoDialog(
            uiState = uiState,
            onDismiss = { viewModel.setShowAccountDialog(false) },
            onLogout = viewModel::logout,
        )
    }

    if (uiState.showDateFilterDialog) {
        DashboardDateFilterDialog(
            startYmd = uiState.startDateWib,
            endYmd = uiState.endDateWib,
            onApply = viewModel::applyDateRange,
            onResetToday = viewModel::resetToToday,
            onDismiss = { viewModel.setShowDateFilterDialog(false) },
        )
    }
}

@Composable
private fun DashboardHeaderBar(
    outletName: String,
    printerState: PrinterConnectionState,
    staffName: String,
    onPrinterClick: () -> Unit,
    onAccountClick: () -> Unit,
) {
    val headerGradient = Brush.horizontalGradient(
        colors = listOf(FnbColors.SoftBlueTint, Color.White, FnbColors.SoftBlueTint),
    )
    Surface(shadowElevation = 2.dp, color = Color.White) {
        Row(
            modifier = Modifier
                .fillMaxWidth()
                .background(headerGradient)
                .padding(horizontal = 14.dp, vertical = 10.dp),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.SpaceBetween,
        ) {
            Row(
                verticalAlignment = Alignment.CenterVertically,
                modifier = Modifier.weight(1f),
            ) {
                Image(
                    painter = painterResource(Res.drawable.logo_1621_group),
                    contentDescription = "1621 Group",
                    contentScale = ContentScale.Fit,
                    modifier = Modifier.height(34.dp).width(92.dp),
                )
                Spacer(modifier = Modifier.width(8.dp))
                Text(
                    text = outletName,
                    fontSize = 13.sp,
                    fontWeight = FontWeight.Bold,
                    color = FnbColors.DarkNavy,
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis,
                )
            }

            Row(
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(8.dp),
            ) {
                val printerConnected = printerState is PrinterConnectionState.Connected
                Surface(
                    shape = RoundedCornerShape(10.dp),
                    color = if (printerConnected) FnbColors.SoftGreenBg else FnbColors.SoftBlueTint,
                    border = BorderStroke(
                        1.dp,
                        if (printerConnected) FnbColors.SuccessGreen.copy(alpha = 0.4f) else FnbColors.SoftBlueBorder,
                    ),
                    modifier = Modifier.clickable(onClick = onPrinterClick),
                ) {
                    Row(
                        modifier = Modifier.padding(horizontal = 10.dp, vertical = 8.dp),
                        verticalAlignment = Alignment.CenterVertically,
                    ) {
                        Icon(
                            imageVector = if (printerConnected) {
                                Icons.Default.BluetoothConnected
                            } else {
                                Icons.Default.Bluetooth
                            },
                            contentDescription = "Printer",
                            tint = if (printerConnected) FnbColors.SuccessGreen else FnbColors.PrimaryBlue,
                            modifier = Modifier.size(16.dp),
                        )
                        Spacer(modifier = Modifier.width(4.dp))
                        Text(
                            text = if (printerConnected) "BT Siap" else "Printer",
                            fontSize = 11.sp,
                            fontWeight = FontWeight.Bold,
                            color = if (printerConnected) FnbColors.SuccessGreen else FnbColors.PrimaryBlue,
                        )
                    }
                }

                OutlinedButton(
                    onClick = onAccountClick,
                    shape = RoundedCornerShape(10.dp),
                    border = BorderStroke(1.dp, FnbColors.PrimaryBlue),
                ) {
                    Icon(
                        imageVector = Icons.Default.Person,
                        contentDescription = null,
                        tint = FnbColors.PrimaryBlue,
                        modifier = Modifier.size(16.dp),
                    )
                    Spacer(modifier = Modifier.width(4.dp))
                    Text(
                        text = staffName.split(" ").firstOrNull() ?: "Akun",
                        fontSize = 12.sp,
                        fontWeight = FontWeight.Bold,
                        color = FnbColors.PrimaryBlue,
                        maxLines = 1,
                    )
                }
            }
        }
    }
}

@Composable
private fun SalesSummaryCard(
    uiState: DashboardUiState,
    onSelectOutlet: (OutletOption) -> Unit,
    onOpenDatePicker: () -> Unit,
    onRefresh: () -> Unit,
) {
    val summary = uiState.summary
    val outlets = summary?.outlets ?: uiState.session?.outlets.orEmpty()
    val currentOutletName = summary?.activeOutletName ?: uiState.session?.activeOutletName ?: "1621 GROUP"
    var outletDropdownOpen by remember { mutableStateOf(false) }

    Surface(
        color = FnbColors.SurfaceWhite,
        shape = RoundedCornerShape(16.dp),
        border = BorderStroke(1.dp, FnbColors.BorderSlate),
        shadowElevation = 1.dp,
        modifier = Modifier.fillMaxWidth(),
    ) {
        Column(
            modifier = Modifier.padding(16.dp),
            verticalArrangement = Arrangement.spacedBy(12.dp),
        ) {
            Text(
                text = "Ringkasan Penjualan",
                fontSize = 16.sp,
                fontWeight = FontWeight.Bold,
                color = FnbColors.TextPrimary,
                textAlign = TextAlign.Center,
                modifier = Modifier.fillMaxWidth(),
            )

            // Selector Outlet (meniru dropdown gerai di Drive 04.jpg)
            Box {
                Surface(
                    shape = RoundedCornerShape(12.dp),
                    border = BorderStroke(1.dp, FnbColors.BorderSlate),
                    color = FnbColors.SurfaceMuted,
                    modifier = Modifier
                        .fillMaxWidth()
                        .clickable(enabled = outlets.size > 1) {
                            outletDropdownOpen = true
                        },
                ) {
                    Row(
                        modifier = Modifier.padding(horizontal = 12.dp, vertical = 10.dp),
                        verticalAlignment = Alignment.CenterVertically,
                    ) {
                        Box(
                            modifier = Modifier
                                .size(34.dp)
                                .background(FnbColors.SoftBlueTint, RoundedCornerShape(8.dp)),
                            contentAlignment = Alignment.Center,
                        ) {
                            Icon(
                                imageVector = Icons.Default.Storefront,
                                contentDescription = null,
                                tint = FnbColors.PrimaryBlue,
                                modifier = Modifier.size(20.dp),
                            )
                        }
                        Spacer(modifier = Modifier.width(10.dp))
                        Column(modifier = Modifier.weight(1f)) {
                            Text(
                                text = currentOutletName,
                                fontSize = 14.sp,
                                fontWeight = FontWeight.Bold,
                                color = FnbColors.TextPrimary,
                            )
                            Text(
                                text = summary?.periodLabel ?: "Hari Ini (WIB)",
                                fontSize = 11.sp,
                                color = FnbColors.TextSecondary,
                            )
                        }
                        if (outlets.size > 1) {
                            Icon(
                                imageVector = Icons.Default.KeyboardArrowDown,
                                contentDescription = "Pilih Outlet",
                                tint = FnbColors.PrimaryBlue,
                            )
                        }
                    }
                }

                DropdownMenu(
                    expanded = outletDropdownOpen,
                    onDismissRequest = { outletDropdownOpen = false },
                ) {
                    outlets.forEach { outlet ->
                        DropdownMenuItem(
                            text = { Text(outlet.name, fontWeight = FontWeight.Medium) },
                            onClick = {
                                outletDropdownOpen = false
                                onSelectOutlet(outlet)
                            },
                        )
                    }
                }
            }

            // Date picker row + Refresh/Search icon button
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.spacedBy(8.dp),
                verticalAlignment = Alignment.CenterVertically,
            ) {
                Surface(
                    shape = RoundedCornerShape(10.dp),
                    border = BorderStroke(1.dp, FnbColors.BorderSlate),
                    color = FnbColors.SurfaceWhite,
                    modifier = Modifier
                        .weight(1f)
                        .clickable(onClick = onOpenDatePicker),
                ) {
                    Row(
                        modifier = Modifier.padding(horizontal = 12.dp, vertical = 11.dp),
                        verticalAlignment = Alignment.CenterVertically,
                    ) {
                        Icon(
                            imageVector = Icons.Default.CalendarMonth,
                            contentDescription = null,
                            tint = FnbColors.PrimaryBlue,
                            modifier = Modifier.size(18.dp),
                        )
                        Spacer(modifier = Modifier.width(8.dp))
                        val rangeText = if (uiState.startDateWib == uiState.endDateWib) {
                            "${formatYmdToDisplayId(uiState.startDateWib)} (Hari Ini)"
                        } else {
                            "${formatYmdToDisplayId(uiState.startDateWib)} - ${formatYmdToDisplayId(uiState.endDateWib)}"
                        }
                        Text(
                            text = rangeText,
                            fontSize = 12.sp,
                            fontWeight = FontWeight.Medium,
                            color = FnbColors.TextSecondary,
                            maxLines = 1,
                            overflow = TextOverflow.Ellipsis,
                        )
                    }
                }

                Surface(
                    shape = RoundedCornerShape(10.dp),
                    border = BorderStroke(1.dp, FnbColors.BorderSlate),
                    color = FnbColors.SurfaceWhite,
                    modifier = Modifier
                        .size(44.dp)
                        .clickable(onClick = onRefresh),
                ) {
                    Box(contentAlignment = Alignment.Center) {
                        Icon(
                            imageVector = Icons.Default.Search,
                            contentDescription = "Muat Data",
                            tint = FnbColors.PrimaryBlue,
                        )
                    }
                }
            }

            // 3 Metric Rows (Penjualan, Transaksi, Produk Terjual) ala Drive 04.jpg
            val showKpi = summary?.permissions?.canDashboardSummary != false
            KpiSummaryRow(
                label = "Penjualan",
                value = if (showKpi) formatRupiah(summary?.totalSales ?: 0L) else "Terkunci",
            )
            KpiSummaryRow(
                label = "Transaksi",
                value = if (showKpi) "${summary?.totalTransactions ?: 0}" else "-",
            )
            KpiSummaryRow(
                label = "Produk Terjual",
                value = if (showKpi) "${summary?.totalProductsSold ?: 0}" else "-",
            )
        }
    }
}

@Composable
private fun KpiSummaryRow(label: String, value: String) {
    Row(
        modifier = Modifier.fillMaxWidth(),
        horizontalArrangement = Arrangement.SpaceBetween,
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Text(
            text = label,
            fontSize = 14.sp,
            color = FnbColors.TextPrimary,
        )
        Box(
            modifier = Modifier
                .background(FnbColors.SoftBlueTint, RoundedCornerShape(8.dp))
                .padding(horizontal = 10.dp, vertical = 5.dp),
        ) {
            Text(
                text = value,
                fontSize = 13.sp,
                fontWeight = FontWeight.Bold,
                color = FnbColors.PrimaryBlueDark,
            )
        }
    }
}

@Composable
private fun PhoneMenuIconGrid(menuItems: List<DashboardMenuAction>) {
    val rows = menuItems.chunked(4)
    Column(verticalArrangement = Arrangement.spacedBy(14.dp)) {
        rows.forEach { rowItems ->
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.spacedBy(8.dp),
            ) {
                rowItems.forEach { item ->
                    Column(
                        modifier = Modifier
                            .weight(1f)
                            .clickable(onClick = item.onClick)
                            .padding(vertical = 4.dp),
                        horizontalAlignment = Alignment.CenterHorizontally,
                    ) {
                        Box {
                            Surface(
                                shape = RoundedCornerShape(14.dp),
                                color = FnbColors.SoftBlueTint,
                                border = BorderStroke(1.dp, FnbColors.SoftBlueBorder),
                                modifier = Modifier.size(56.dp),
                            ) {
                                Box(contentAlignment = Alignment.Center) {
                                    Icon(
                                        imageVector = item.icon,
                                        contentDescription = item.title,
                                        tint = FnbColors.PrimaryBlue,
                                        modifier = Modifier.size(28.dp),
                                    )
                                }
                            }
                            item.badgeText?.let { badge ->
                                Surface(
                                    color = FnbColors.DangerRed,
                                    shape = RoundedCornerShape(999.dp),
                                    modifier = Modifier
                                        .align(Alignment.TopEnd)
                                        .padding(2.dp),
                                ) {
                                    Text(
                                        text = badge,
                                        color = Color.White,
                                        fontSize = 10.sp,
                                        fontWeight = FontWeight.Bold,
                                        modifier = Modifier.padding(horizontal = 5.dp, vertical = 1.dp),
                                    )
                                }
                            }
                        }
                        Spacer(modifier = Modifier.height(6.dp))
                        Text(
                            text = item.title,
                            fontSize = 12.sp,
                            fontWeight = FontWeight.SemiBold,
                            color = FnbColors.TextPrimary,
                            textAlign = TextAlign.Center,
                            maxLines = 2,
                            overflow = TextOverflow.Ellipsis,
                        )
                    }
                }
                repeat(4 - rowItems.size) {
                    Spacer(modifier = Modifier.weight(1f))
                }
            }
        }
    }
}

@Composable
private fun TabletMenuCardsGrid(menuItems: List<DashboardMenuAction>) {
    val rows = menuItems.chunked(2)
    Column(verticalArrangement = Arrangement.spacedBy(12.dp)) {
        rows.forEach { pair ->
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.spacedBy(12.dp),
            ) {
                pair.forEach { item ->
                    Surface(
                        color = FnbColors.SurfaceWhite,
                        shape = RoundedCornerShape(14.dp),
                        border = BorderStroke(1.dp, FnbColors.BorderSlate),
                        shadowElevation = 1.dp,
                        modifier = Modifier
                            .weight(1f)
                            .clickable(onClick = item.onClick),
                    ) {
                        Row(
                            modifier = Modifier.padding(16.dp),
                            verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.SpaceBetween,
                        ) {
                            Column(modifier = Modifier.weight(1f)) {
                                Row(
                                    verticalAlignment = Alignment.CenterVertically,
                                    horizontalArrangement = Arrangement.spacedBy(6.dp),
                                ) {
                                    Text(
                                        text = item.title,
                                        fontSize = 15.sp,
                                        fontWeight = FontWeight.Bold,
                                        color = FnbColors.TextPrimary,
                                    )
                                    item.badgeText?.let { badge ->
                                        FnbStatusBadge(
                                            text = badge,
                                            backgroundColor = FnbColors.DangerRed,
                                            textColor = Color.White,
                                        )
                                    }
                                }
                                Spacer(modifier = Modifier.height(4.dp))
                                Text(
                                    text = item.subtitle,
                                    fontSize = 12.sp,
                                    color = FnbColors.TextSecondary,
                                    maxLines = 2,
                                )
                            }
                            Spacer(modifier = Modifier.width(12.dp))
                            Box(
                                modifier = Modifier
                                    .size(48.dp)
                                    .background(FnbColors.SoftBlueTint, RoundedCornerShape(12.dp)),
                                contentAlignment = Alignment.Center,
                            ) {
                                Icon(
                                    imageVector = item.icon,
                                    contentDescription = item.title,
                                    tint = FnbColors.PrimaryBlue,
                                    modifier = Modifier.size(26.dp),
                                )
                            }
                        }
                    }
                }
                if (pair.size == 1) {
                    Spacer(modifier = Modifier.weight(1f))
                }
            }
        }
    }
}

@Composable
private fun ActiveShiftStatusCard(uiState: DashboardUiState) {
    val shift = uiState.summary?.activeShift
    Surface(
        color = FnbColors.SurfaceWhite,
        shape = RoundedCornerShape(14.dp),
        border = BorderStroke(1.dp, FnbColors.BorderSlate),
        modifier = Modifier.fillMaxWidth(),
    ) {
        Column(
            modifier = Modifier.padding(14.dp),
            verticalArrangement = Arrangement.spacedBy(6.dp),
        ) {
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.SpaceBetween,
                verticalAlignment = Alignment.CenterVertically,
            ) {
                Text(
                    text = "Status Shift Kasir",
                    fontSize = 13.sp,
                    fontWeight = FontWeight.Bold,
                    color = FnbColors.TextPrimary,
                )
                FnbStatusBadge(
                    text = if (shift?.hasDraft == true) "Draft Shift Aktif" else "Shift Baru",
                    backgroundColor = FnbColors.SoftBlueTint,
                    textColor = FnbColors.PrimaryBlue,
                )
            }
            Text(
                text = "Modal Awal: ${formatRupiah(shift?.openingCash ?: 0L)} • Kasir In: ${shift?.shiftInCashierName ?: "-"}",
                fontSize = 12.sp,
                color = FnbColors.TextSecondary,
            )
        }
    }
}

@Composable
private fun AccountInfoDialog(
    uiState: DashboardUiState,
    onDismiss: () -> Unit,
    onLogout: () -> Unit,
) {
    val user = uiState.session?.user
    Dialog(onDismissRequest = onDismiss) {
        Surface(
            shape = RoundedCornerShape(16.dp),
            color = FnbColors.SurfaceWhite,
            modifier = Modifier.fillMaxWidth(),
        ) {
            Column(
                modifier = Modifier.padding(18.dp),
                verticalArrangement = Arrangement.spacedBy(10.dp),
            ) {
                Text(
                    text = "Profil Staf",
                    fontSize = 16.sp,
                    fontWeight = FontWeight.Bold,
                    color = FnbColors.TextPrimary,
                )
                HorizontalDivider(color = FnbColors.DividerSlate)
                Text(text = "Nama: ${user?.fullName ?: "-"}", fontSize = 14.sp)
                Text(text = "Email: ${user?.email ?: "-"}", fontSize = 13.sp, color = FnbColors.TextSecondary)
                Text(
                    text = "Role: ${user?.role?.uppercase() ?: "-"}",
                    fontSize = 13.sp,
                    fontWeight = FontWeight.SemiBold,
                    color = FnbColors.PrimaryBlue,
                )
                Spacer(modifier = Modifier.height(6.dp))
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.spacedBy(8.dp),
                ) {
                    FnbOutlinedButton(
                        text = "Tutup",
                        onClick = onDismiss,
                        modifier = Modifier.weight(1f),
                    )
                    FnbPrimaryButton(
                        text = "Keluar",
                        onClick = onLogout,
                        containerColor = FnbColors.DangerRed,
                        modifier = Modifier.weight(1f),
                    )
                }
            }
        }
    }
}

@Composable
private fun DashboardDateFilterDialog(
    startYmd: String,
    endYmd: String,
    onApply: (String, String) -> Unit,
    onResetToday: () -> Unit,
    onDismiss: () -> Unit,
) {
    var draftStart by remember(startYmd) { mutableStateOf(startYmd) }
    var draftEnd by remember(endYmd) { mutableStateOf(endYmd) }

    val todayDate = remember {
        Clock.System.now().toLocalDateTime(TimeZone.of("Asia/Jakarta")).date
    }
    val todayStr = remember { todayWibYmd() }
    val sevenDaysStart = remember {
        val d = todayDate.minus(6, DateTimeUnit.DAY)
        "${d.year}-${d.monthNumber.toString().padStart(2, '0')}-${d.dayOfMonth.toString().padStart(2, '0')}"
    }
    val monthStart = remember {
        "${todayStr.take(8)}01"
    }

    Dialog(onDismissRequest = onDismiss) {
        Surface(
            shape = RoundedCornerShape(16.dp),
            color = FnbColors.SurfaceWhite,
            modifier = Modifier.fillMaxWidth(),
        ) {
            Column(
                modifier = Modifier.padding(18.dp),
                verticalArrangement = Arrangement.spacedBy(12.dp),
            ) {
                Text(
                    text = "Filter Tanggal Ringkasan (WIB)",
                    fontSize = 16.sp,
                    fontWeight = FontWeight.Bold,
                    color = FnbColors.TextPrimary,
                )

                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.spacedBy(6.dp),
                ) {
                    FnbOutlinedButton(
                        text = "Hari Ini",
                        onClick = onResetToday,
                        modifier = Modifier.weight(1f),
                    )
                    FnbOutlinedButton(
                        text = "7 Hari",
                        onClick = { onApply(sevenDaysStart, todayStr) },
                        modifier = Modifier.weight(1f),
                    )
                    FnbOutlinedButton(
                        text = "Bulan Ini",
                        onClick = { onApply(monthStart, todayStr) },
                        modifier = Modifier.weight(1f),
                    )
                }

                OutlinedTextField(
                    value = draftStart,
                    onValueChange = { draftStart = it },
                    label = { Text("Dari (YYYY-MM-DD)") },
                    singleLine = true,
                    modifier = Modifier.fillMaxWidth(),
                )
                OutlinedTextField(
                    value = draftEnd,
                    onValueChange = { draftEnd = it },
                    label = { Text("Sampai (YYYY-MM-DD)") },
                    singleLine = true,
                    modifier = Modifier.fillMaxWidth(),
                )

                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.spacedBy(8.dp),
                ) {
                    FnbOutlinedButton(
                        text = "Batal",
                        onClick = onDismiss,
                        modifier = Modifier.weight(1f),
                    )
                    FnbPrimaryButton(
                        text = "Terapkan",
                        onClick = { onApply(draftStart.trim(), draftEnd.trim()) },
                        modifier = Modifier.weight(1f),
                    )
                }
            }
        }
    }
}
