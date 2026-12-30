package kmpl.fnb1621.pos.presentation.dashboard

import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.IntrinsicSize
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
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.LocationOn
import androidx.compose.material.icons.automirrored.outlined.FactCheck
import androidx.compose.material.icons.automirrored.outlined.ReceiptLong
import androidx.compose.material.icons.outlined.Inventory2
import androidx.compose.material.icons.outlined.LocalCafe
import androidx.compose.material.icons.outlined.RamenDining
import androidx.compose.material.icons.outlined.Restaurant
import androidx.compose.material.icons.outlined.Schedule
import androidx.compose.material.icons.outlined.ShoppingCart
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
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
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.compose.ui.window.Dialog
import kmpl.fnb1621.pos.core.designsystem.FnbColors
import kmpl.fnb1621.pos.core.designsystem.FnbGroupTopBar
import kmpl.fnb1621.pos.core.designsystem.FnbMessageBanner
import kmpl.fnb1621.pos.core.designsystem.FnbOutlinedButton
import kmpl.fnb1621.pos.core.designsystem.FnbPrimaryButton
import kmpl.fnb1621.pos.core.designsystem.FnbStatusBadge
import kmpl.fnb1621.pos.core.designsystem.ThemeController
import kmpl.fnb1621.pos.core.printer.PrinterConnectionState
import kmpl.fnb1621.pos.core.util.formatOutletDisplayName
import kmpl.fnb1621.pos.core.util.formatRupiah
import kmpl.fnb1621.pos.core.util.formatYmdToDisplayId
import kmpl.fnb1621.pos.core.util.todayWibYmd
import kmpl.fnb1621.pos.presentation.printer.PrinterSettingsDialog
import kmpl.fnb1621.pos.presentation.printer.PrinterViewModel
import kotlinx.datetime.Clock
import kotlinx.datetime.DateTimeUnit
import kotlinx.datetime.TimeZone
import kotlinx.datetime.minus
import kotlinx.datetime.toLocalDateTime
import org.koin.compose.koinInject

private data class BentoModuleItem(
    val id: String,
    val title: String,
    val subtitle: String,
    val icon: ImageVector,
    val badgeText: String? = null,
    val onClick: () -> Unit,
)

/**
 * Dashboard Bento Warm Cream & Deep Midnight Navy (adaptif HP 390px & Tablet Landscape).
 */
@Composable
fun DashboardScreen(
    viewModel: DashboardViewModel,
    printerViewModel: PrinterViewModel,
    onOpenOrders: () -> Unit,
    onOpenPos: () -> Unit,
    onOpenClosing: () -> Unit,
    onOpenStockMenu: () -> Unit,
    onOpenOpname: () -> Unit,
    onLoggedOut: () -> Unit,
    showTopBar: Boolean = true,
    bottomBarClearance: Dp = 0.dp,
    onOutletSwitched: (() -> Unit)? = null,
    onOpenAttendance: () -> Unit = {},
) {
    val uiState by viewModel.uiState.collectAsState()
    val printerConnState by printerViewModel.connectionState.collectAsState()
    val themeController: ThemeController = koinInject()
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
    val rawOutletName = summary?.activeOutletName ?: uiState.session?.activeOutletName ?: "1621 Group"
    val displayOutletName = remember(rawOutletName) { formatOutletDisplayName(rawOutletName) }
    val outlets = summary?.outlets ?: uiState.session?.outlets.orEmpty()
    val pendingOrders = summary?.pendingOrdersCount ?: 0

    val bentoModules = remember(perms, pendingOrders) {
        buildList {
            if (perms?.canPos != false) {
                add(
                    BentoModuleItem(
                        id = "orders",
                        title = "PESANAN",
                        subtitle = "Antrean, klaim QRIS & riwayat struk",
                        icon = Icons.AutoMirrored.Outlined.ReceiptLong,
                        badgeText = if (pendingOrders > 0) "$pendingOrders" else null,
                        onClick = onOpenOrders,
                    ),
                )
            }
            if (perms?.canPos != false || perms?.canOpname != false) {
                add(
                    BentoModuleItem(
                        id = "stock_menu",
                        title = "STOK & KIRIMAN",
                        subtitle = "Ketersediaan menu, kiriman & request",
                        icon = Icons.Outlined.Inventory2,
                        onClick = onOpenStockMenu,
                    ),
                )
            }
            if (perms?.canClosing != false || perms?.canHandover != false) {
                add(
                    BentoModuleItem(
                        id = "closing",
                        title = "CLOSING SHIFT",
                        subtitle = "Kas, riwayat & pembukuan",
                        icon = Icons.Outlined.Schedule,
                        onClick = onOpenClosing,
                    ),
                )
            }
            if (perms?.canOpname != false) {
                add(
                    BentoModuleItem(
                        id = "stock_opname",
                        title = "STOCK OPNAME",
                        subtitle = "Blind count & TTD digital",
                        icon = Icons.AutoMirrored.Outlined.FactCheck,
                        onClick = onOpenOpname,
                    ),
                )
            }
            if (perms?.canAttendance != false) {
                add(
                    BentoModuleItem(
                        id = "attendance_gps",
                        title = "ABSENSI GPS",
                        subtitle = "Check-in & pulang anti-fake GPS",
                        icon = Icons.Outlined.LocationOn,
                        onClick = onOpenAttendance,
                    ),
                )
            }
        }
    }

    Column(
        modifier = Modifier
            .fillMaxSize()
            .background(FnbColors.PageBackground),
    ) {
        if (showTopBar) {
            FnbGroupTopBar(
                outletName = rawOutletName,
                isPrinterConnected = printerConnState is PrinterConnectionState.Connected,
                staffName = uiState.session?.user?.fullName ?: "Staf",
                onPrinterClick = { showPrinterModal = true },
                onAccountClick = { viewModel.setShowAccountDialog(true) },
                outlets = outlets,
                onSelectOutlet = { outlet -> viewModel.selectOutlet(outlet, onOutletSwitched) },
                isDarkMode = FnbColors.isDark,
                onToggleTheme = { themeController.toggleLightDark(FnbColors.isDark) },
            )
        }

        uiState.errorMessage?.let { err ->
            Box(modifier = Modifier.padding(horizontal = 16.dp, vertical = 6.dp)) {
                FnbMessageBanner(message = err, isError = true)
            }
        }

        BoxWithConstraints(modifier = Modifier.weight(1f).fillMaxWidth()) {
            val isTablet = maxWidth >= 720.dp

            Column(
                modifier = Modifier
                    .fillMaxSize()
                    .verticalScroll(rememberScrollState())
                    .padding(
                        start = 16.dp,
                        end = 16.dp,
                        top = 6.dp,
                        bottom = 16.dp + bottomBarClearance,
                    ),
                verticalArrangement = Arrangement.spacedBy(if (isTablet) 16.dp else 14.dp),
            ) {
                // Baris KPI Atas (4 Kartu di Tablet / 2x2 di HP)
                DashboardKpiStrip(
                    uiState = uiState,
                    isTablet = isTablet,
                    onOpenDateFilter = { viewModel.setShowDateFilterDialog(true) },
                    onOpenShiftClosing = onOpenClosing,
                )

                // Area Bento Utama (Hero Navy + 4 Kartu Putih Modul)
                if (isTablet) {
                    Row(
                        modifier = Modifier
                            .fillMaxWidth()
                            .height(IntrinsicSize.Min),
                        horizontalArrangement = Arrangement.spacedBy(16.dp),
                    ) {
                        HeroPosBentoCard(
                            outletName = displayOutletName,
                            canOpenPos = perms?.canPos != false,
                            onOpenPos = onOpenPos,
                            modifier = Modifier
                                .weight(0.46f)
                                .fillMaxHeight()
                                .heightIn(min = 320.dp),
                        )

                        BentoModuleGrid(
                            modules = bentoModules,
                            modifier = Modifier.weight(0.54f),
                        )
                    }
                } else {
                    HeroPosBentoCard(
                        outletName = displayOutletName,
                        canOpenPos = perms?.canPos != false,
                        onOpenPos = onOpenPos,
                        modifier = Modifier
                            .fillMaxWidth()
                            .heightIn(min = 216.dp),
                    )

                    BentoModuleGrid(
                        modules = bentoModules,
                        modifier = Modifier.fillMaxWidth(),
                    )
                }
            }
        }
    }

    if (showPrinterModal) {
        PrinterSettingsDialog(
            viewModel = printerViewModel,
            outletName = rawOutletName,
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
private fun DashboardKpiStrip(
    uiState: DashboardUiState,
    isTablet: Boolean,
    onOpenDateFilter: () -> Unit,
    onOpenShiftClosing: () -> Unit,
) {
    val summary = uiState.summary
    val showKpi = summary?.permissions?.canDashboardSummary != false
    val shift = summary?.activeShift
    val salesLabel = if (uiState.startDateWib == uiState.endDateWib) {
        "Penjualan hari ini"
    } else {
        "Penjualan (${formatYmdToDisplayId(uiState.startDateWib)}–${formatYmdToDisplayId(uiState.endDateWib)})"
    }
    val salesValue = if (showKpi) formatRupiah(summary?.totalSales ?: 0L) else "Terkunci"
    val txValue = if (showKpi) "${summary?.totalTransactions ?: 0}" else "-"
    val prodValue = if (showKpi) "${summary?.totalProductsSold ?: 0}" else "-"

    if (isTablet) {
        Row(
            modifier = Modifier
                .fillMaxWidth()
                .height(IntrinsicSize.Min),
            horizontalArrangement = Arrangement.spacedBy(14.dp),
        ) {
            KpiMetricCard(
                label = salesLabel,
                value = salesValue,
                onClick = onOpenDateFilter,
                modifier = Modifier.weight(1f).fillMaxHeight(),
            )
            KpiMetricCard(
                label = "Transaksi",
                value = txValue,
                onClick = onOpenDateFilter,
                modifier = Modifier.weight(1f).fillMaxHeight(),
            )
            KpiMetricCard(
                label = "Produk terjual",
                value = prodValue,
                onClick = onOpenDateFilter,
                modifier = Modifier.weight(1f).fillMaxHeight(),
            )
            ShiftStatusHeroStripCard(
                hasDraft = shift?.hasDraft == true,
                openingCash = shift?.openingCash ?: 0L,
                cashierInName = shift?.shiftInCashierName ?: "-",
                onClick = onOpenShiftClosing,
                modifier = Modifier.weight(1.15f).fillMaxHeight(),
            )
        }
    } else {
        Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
            Row(
                modifier = Modifier.fillMaxWidth().height(IntrinsicSize.Min),
                horizontalArrangement = Arrangement.spacedBy(10.dp),
            ) {
                KpiMetricCard(
                    label = salesLabel,
                    value = salesValue,
                    onClick = onOpenDateFilter,
                    modifier = Modifier.weight(1f).fillMaxHeight(),
                )
                KpiMetricCard(
                    label = "Transaksi",
                    value = txValue,
                    onClick = onOpenDateFilter,
                    modifier = Modifier.weight(1f).fillMaxHeight(),
                )
            }
            Row(
                modifier = Modifier.fillMaxWidth().height(IntrinsicSize.Min),
                horizontalArrangement = Arrangement.spacedBy(10.dp),
            ) {
                KpiMetricCard(
                    label = "Produk terjual",
                    value = prodValue,
                    onClick = onOpenDateFilter,
                    modifier = Modifier.weight(1f).fillMaxHeight(),
                )
                ShiftStatusHeroStripCard(
                    hasDraft = shift?.hasDraft == true,
                    openingCash = shift?.openingCash ?: 0L,
                    cashierInName = shift?.shiftInCashierName ?: "-",
                    onClick = onOpenShiftClosing,
                    modifier = Modifier.weight(1f).fillMaxHeight(),
                )
            }
        }
    }
}

@Composable
private fun KpiMetricCard(
    label: String,
    value: String,
    onClick: () -> Unit,
    modifier: Modifier = Modifier,
) {
    Surface(
        color = FnbColors.SurfaceWhite,
        shape = RoundedCornerShape(18.dp),
        border = BorderStroke(1.dp, FnbColors.BorderSlate),
        shadowElevation = if (FnbColors.isDark) 0.dp else 1.dp,
        modifier = modifier
            .clip(RoundedCornerShape(18.dp))
            .clickable(onClick = onClick),
    ) {
        Column(
            modifier = Modifier.padding(horizontal = 16.dp, vertical = 14.dp),
            verticalArrangement = Arrangement.spacedBy(6.dp),
        ) {
            Text(
                text = label,
                fontSize = 12.sp,
                color = FnbColors.TextSecondary,
                maxLines = 1,
                overflow = TextOverflow.Ellipsis,
            )
            Text(
                text = value,
                fontSize = 23.sp,
                fontWeight = FontWeight.ExtraBold,
                color = FnbColors.TextPrimary,
                maxLines = 1,
                overflow = TextOverflow.Ellipsis,
            )
        }
    }
}

@Composable
private fun ShiftStatusHeroStripCard(
    hasDraft: Boolean,
    openingCash: Long,
    cashierInName: String,
    onClick: () -> Unit,
    modifier: Modifier = Modifier,
) {
    Surface(
        color = FnbColors.HeroNavy,
        shape = RoundedCornerShape(18.dp),
        shadowElevation = 2.dp,
        modifier = modifier
            .clip(RoundedCornerShape(18.dp))
            .clickable(onClick = onClick),
    ) {
        Column(
            modifier = Modifier.padding(horizontal = 16.dp, vertical = 14.dp),
            verticalArrangement = Arrangement.spacedBy(3.dp),
        ) {
            Text(
                text = if (hasDraft) "Draft shift aktif" else "Shift baru",
                fontSize = 14.sp,
                fontWeight = FontWeight.Bold,
                color = FnbColors.HeroNavyText,
                maxLines = 1,
            )
            Text(
                text = "Modal awal: ${formatRupiah(openingCash)}",
                fontSize = 11.5.sp,
                color = FnbColors.HeroNavyText.copy(alpha = 0.85f),
                maxLines = 1,
                overflow = TextOverflow.Ellipsis,
            )
            Text(
                text = "Kasir in: $cashierInName",
                fontSize = 11.5.sp,
                color = FnbColors.HeroNavyText.copy(alpha = 0.85f),
                maxLines = 1,
                overflow = TextOverflow.Ellipsis,
            )
        }
    }
}

@Composable
private fun HeroPosBentoCard(
    outletName: String,
    canOpenPos: Boolean,
    onOpenPos: () -> Unit,
    modifier: Modifier = Modifier,
) {
    val creamCircle = Color(0xFFFDF4E7)
    val navyColor = Color(0xFF081E52)
    val outletIcon = when {
        outletName.contains("kaiteki", ignoreCase = true) -> Icons.Outlined.RamenDining
        outletName.contains("seiko", ignoreCase = true) -> Icons.Outlined.Restaurant
        else -> Icons.Outlined.LocalCafe
    }

    Surface(
        color = FnbColors.HeroNavy,
        shape = RoundedCornerShape(24.dp),
        shadowElevation = 4.dp,
        modifier = modifier,
    ) {
        Column(
            modifier = Modifier
                .fillMaxSize()
                .padding(24.dp),
            verticalArrangement = Arrangement.SpaceBetween,
        ) {
            // Bagian Atas: Emblem Cabang + Nama Cabang + Sparkle Hias
            Row(
                modifier = Modifier.fillMaxWidth(),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(16.dp),
            ) {
                Box(
                    modifier = Modifier.size(72.dp),
                    contentAlignment = Alignment.Center,
                ) {
                    Canvas(modifier = Modifier.fillMaxSize()) {
                        val r = size.minDimension * 0.42f
                        drawCircle(color = creamCircle, radius = r)
                        drawArc(
                            color = creamCircle.copy(alpha = 0.72f),
                            startAngle = -28f,
                            sweepAngle = 218f,
                            useCenter = false,
                            style = Stroke(width = 2.4.dp.toPx(), cap = StrokeCap.Round),
                        )
                    }
                    Icon(
                        imageVector = outletIcon,
                        contentDescription = outletName,
                        tint = navyColor,
                        modifier = Modifier.size(32.dp),
                    )
                }

                Column(modifier = Modifier.weight(1f)) {
                    val splitName = outletName.split(" ")
                    val formattedDisplay = if (splitName.size >= 2) {
                        "${splitName.first()}\n${splitName.drop(1).joinToString(" ")}"
                    } else {
                        outletName
                    }
                    Text(
                        text = formattedDisplay,
                        fontSize = 27.sp,
                        lineHeight = 30.sp,
                        fontFamily = FontFamily.Serif,
                        fontWeight = FontWeight.Medium,
                        color = creamCircle,
                        maxLines = 2,
                        overflow = TextOverflow.Ellipsis,
                    )
                }

                // Bintang Sparkle 4-sudut dekoratif seperti di mockup
                Canvas(modifier = Modifier.size(32.dp)) {
                    val w = size.width
                    val h = size.height
                    val cx = w / 2f
                    val cy = h / 2f
                    val star = Path().apply {
                        moveTo(cx, 0f)
                        quadraticTo(cx, cy, w, cy)
                        quadraticTo(cx, cy, cx, h)
                        quadraticTo(cx, cy, 0f, cy)
                        quadraticTo(cx, cy, cx, 0f)
                        close()
                    }
                    drawPath(path = star, color = creamCircle)
                }
            }

            Spacer(modifier = Modifier.height(18.dp))

            // Bagian Bawah: Tagline + Tombol Pill Putih "Buka kasir"
            Column(verticalArrangement = Arrangement.spacedBy(18.dp)) {
                Text(
                    text = "Pilih menu, open bill, bayar & cetak struk",
                    fontSize = 14.sp,
                    color = FnbColors.HeroNavyText.copy(alpha = 0.88f),
                )

                if (canOpenPos) {
                    Button(
                        onClick = onOpenPos,
                        shape = CircleShape,
                        colors = ButtonDefaults.buttonColors(
                            containerColor = creamCircle,
                            contentColor = navyColor,
                        ),
                        contentPadding = PaddingValues(horizontal = 22.dp, vertical = 12.dp),
                        modifier = Modifier.heightIn(min = 48.dp),
                    ) {
                        Icon(
                            imageVector = Icons.Outlined.ShoppingCart,
                            contentDescription = null,
                            modifier = Modifier.size(18.dp),
                        )
                        Spacer(modifier = Modifier.width(8.dp))
                        Text(
                            text = "Buka kasir",
                            fontSize = 14.sp,
                            fontWeight = FontWeight.Bold,
                        )
                    }
                }
            }
        }
    }
}

@Composable
private fun BentoModuleGrid(
    modules: List<BentoModuleItem>,
    modifier: Modifier = Modifier,
) {
    val rows = modules.chunked(2)
    Column(
        modifier = modifier,
        verticalArrangement = Arrangement.spacedBy(14.dp),
    ) {
        rows.forEach { pair ->
            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .height(IntrinsicSize.Min),
                horizontalArrangement = Arrangement.spacedBy(14.dp),
            ) {
                pair.forEach { item ->
                    BentoModuleCard(
                        item = item,
                        modifier = Modifier
                            .weight(1f)
                            .fillMaxHeight()
                            .heightIn(min = 152.dp),
                    )
                }
                if (pair.size == 1) {
                    Spacer(modifier = Modifier.weight(1f))
                }
            }
        }
    }
}

@Composable
private fun BentoModuleCard(
    item: BentoModuleItem,
    modifier: Modifier = Modifier,
) {
    Surface(
        color = FnbColors.SurfaceWhite,
        shape = RoundedCornerShape(22.dp),
        border = BorderStroke(1.dp, FnbColors.BorderSlate),
        shadowElevation = if (FnbColors.isDark) 0.dp else 1.dp,
        modifier = modifier
            .clip(RoundedCornerShape(22.dp))
            .clickable(onClick = item.onClick),
    ) {
        Column(
            modifier = Modifier
                .fillMaxSize()
                .padding(18.dp),
            verticalArrangement = Arrangement.SpaceBetween,
        ) {
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.SpaceBetween,
                verticalAlignment = Alignment.Top,
            ) {
                Box(
                    modifier = Modifier
                        .size(44.dp)
                        .clip(RoundedCornerShape(12.dp))
                        .background(FnbColors.WarmCreamTile),
                    contentAlignment = Alignment.Center,
                ) {
                    Icon(
                        imageVector = item.icon,
                        contentDescription = item.title,
                        tint = FnbColors.TextPrimary,
                        modifier = Modifier.size(21.dp),
                    )
                }

                item.badgeText?.let { badge ->
                    FnbStatusBadge(
                        text = badge,
                        backgroundColor = FnbColors.DangerRed,
                        textColor = Color.White,
                    )
                }
            }

            Spacer(modifier = Modifier.height(14.dp))

            Column(verticalArrangement = Arrangement.spacedBy(4.dp)) {
                Text(
                    text = item.title,
                    fontSize = 14.sp,
                    fontWeight = FontWeight.ExtraBold,
                    letterSpacing = 0.4.sp,
                    color = FnbColors.TextPrimary,
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis,
                )
                Text(
                    text = item.subtitle,
                    fontSize = 12.sp,
                    color = FnbColors.TextSecondary,
                    maxLines = 2,
                    overflow = TextOverflow.Ellipsis,
                )
            }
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
            shape = RoundedCornerShape(18.dp),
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
                Text(text = "Nama: ${user?.fullName ?: "-"}", fontSize = 14.sp, color = FnbColors.TextPrimary)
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
            shape = RoundedCornerShape(18.dp),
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
