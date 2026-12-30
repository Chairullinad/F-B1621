package kmpl.fnb1621.pos.presentation.attendance

import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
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
import androidx.compose.material.icons.automirrored.rounded.ArrowBack
import androidx.compose.material.icons.automirrored.rounded.Login
import androidx.compose.material.icons.automirrored.rounded.Logout
import androidx.compose.material.icons.outlined.AddLocationAlt
import androidx.compose.material.icons.outlined.DeleteOutline
import androidx.compose.material.icons.outlined.EditLocation
import androidx.compose.material.icons.outlined.GpsFixed
import androidx.compose.material.icons.outlined.History
import androidx.compose.material.icons.outlined.LocationOn
import androidx.compose.material.icons.outlined.Refresh
import androidx.compose.material.icons.outlined.Schedule
import androidx.compose.material.icons.outlined.Shield
import androidx.compose.material.icons.rounded.CheckCircle
import androidx.compose.material.icons.rounded.GpsOff
import androidx.compose.material.icons.rounded.LocationSearching
import androidx.compose.material.icons.rounded.WarningAmber
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.OutlinedTextFieldDefaults
import androidx.compose.material3.Surface
import androidx.compose.material3.Switch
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
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.compose.ui.window.Dialog
import kmpl.fnb1621.pos.core.designsystem.FnbActionFeedbackDialog
import kmpl.fnb1621.pos.core.designsystem.FnbColors
import kmpl.fnb1621.pos.core.designsystem.FnbMessageBanner
import kmpl.fnb1621.pos.core.designsystem.FnbOutlinedButton
import kmpl.fnb1621.pos.core.designsystem.FnbPrimaryButton
import kmpl.fnb1621.pos.core.designsystem.FnbStatusBadge
import kmpl.fnb1621.pos.core.designsystem.FnbTopAppBar
import kmpl.fnb1621.pos.core.designsystem.currentFnbMetrics
import kmpl.fnb1621.pos.core.location.rememberLocationPermissionRequester
import kmpl.fnb1621.pos.core.util.formatIsoToWibDateTime
import kmpl.fnb1621.pos.core.util.formatIsoToWibTime
import kmpl.fnb1621.pos.core.util.formatOutletDisplayName
import kmpl.fnb1621.pos.core.util.formatYmdToDisplayId
import kmpl.fnb1621.pos.domain.model.AttendanceLocation
import kmpl.fnb1621.pos.domain.model.AttendanceRecord
import kmpl.fnb1621.pos.domain.model.AttendanceWorkspaceData
import kmpl.fnb1621.pos.domain.model.FakeGpsSecurityLog
import kotlin.math.roundToInt

@Composable
fun AttendanceScreen(
    viewModel: AttendanceViewModel,
    onBack: () -> Unit,
    showTopBar: Boolean = true,
    bottomBarClearance: Dp = 0.dp,
) {
    val uiState by viewModel.uiState.collectAsState()
    var pendingClockActionAfterPermission by remember { mutableStateOf<String?>(null) }
    val requestLocationPermission = rememberLocationPermissionRequester { granted ->
        viewModel.onPermissionResult(granted)
        val pending = pendingClockActionAfterPermission
        pendingClockActionAfterPermission = null
        if (granted) {
            when (pending) {
                "in" -> viewModel.submitClockIn()
                "out" -> viewModel.submitClockOut()
            }
        }
    }

    LaunchedEffect(Unit) {
        viewModel.syncPermissionState()
        if (uiState.hasLocationPermission && uiState.currentLocation == null) {
            viewModel.refreshGpsLocation()
        }
    }

    val ws = uiState.workspace
    val availableTabs = if (ws?.canManageLocations == true) {
        AttendanceSubTab.entries
    } else {
        listOf(AttendanceSubTab.PRESENSI)
    }

    Column(
        modifier = Modifier
            .fillMaxSize()
            .background(FnbColors.PageBackground),
    ) {
        if (showTopBar) {
            FnbTopAppBar(
                title = "Absensi GPS Staf",
                subtitle = "Check-in & pulang berbasis GPS tanpa kamera",
                onBack = onBack,
                actions = {
                    IconButton(
                        onClick = {
                            if (uiState.hasLocationPermission) {
                                viewModel.refreshGpsLocation()
                            } else {
                                requestLocationPermission()
                            }
                        },
                        modifier = Modifier.size(44.dp),
                    ) {
                        Icon(
                            imageVector = Icons.Outlined.Refresh,
                            contentDescription = "Segarkan GPS",
                            tint = FnbColors.PrimaryBlue,
                        )
                    }
                },
            )
        } else {
            // Sub-header rapi saat tampil di dalam CashierMainShell
            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .padding(horizontal = 16.dp, vertical = 10.dp),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.SpaceBetween,
            ) {
                Row(
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(10.dp),
                    modifier = Modifier.weight(1f),
                ) {
                    Surface(
                        shape = CircleShape,
                        color = FnbColors.SurfaceWhite,
                        border = BorderStroke(1.dp, FnbColors.BorderSlate),
                        modifier = Modifier
                            .size(44.dp)
                            .clip(CircleShape)
                            .clickable(onClick = onBack),
                    ) {
                        Box(contentAlignment = Alignment.Center) {
                            Icon(
                                imageVector = Icons.AutoMirrored.Rounded.ArrowBack,
                                contentDescription = "Kembali ke Dashboard",
                                tint = FnbColors.TextPrimary,
                                modifier = Modifier.size(20.dp),
                            )
                        }
                    }
                    Column {
                        Text(
                            text = "Absensi GPS Staf",
                            fontSize = 18.sp,
                            fontWeight = FontWeight.Bold,
                            color = FnbColors.TextPrimary,
                        )
                        Text(
                            text = "Khusus GPS real-time • Proteksi Anti-Fake GPS aktif",
                            fontSize = 12.sp,
                            color = FnbColors.TextSecondary,
                            maxLines = 1,
                            overflow = TextOverflow.Ellipsis,
                        )
                    }
                }
                Surface(
                    shape = RoundedCornerShape(999.dp),
                    color = FnbColors.SurfaceWhite,
                    border = BorderStroke(1.dp, FnbColors.BorderSlate),
                    modifier = Modifier
                        .heightIn(min = 44.dp)
                        .clip(RoundedCornerShape(999.dp))
                        .clickable {
                            if (uiState.hasLocationPermission) {
                                viewModel.refreshGpsLocation()
                            } else {
                                requestLocationPermission()
                            }
                        },
                ) {
                    Row(
                        modifier = Modifier.padding(horizontal = 14.dp, vertical = 10.dp),
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.spacedBy(6.dp),
                    ) {
                        if (uiState.isSamplingGps) {
                            CircularProgressIndicator(
                                modifier = Modifier.size(16.dp),
                                strokeWidth = 2.dp,
                                color = FnbColors.PrimaryBlue,
                            )
                        } else {
                            Icon(
                                imageVector = Icons.Outlined.GpsFixed,
                                contentDescription = null,
                                tint = FnbColors.PrimaryBlue,
                                modifier = Modifier.size(16.dp),
                            )
                        }
                        Text(
                            text = "Cek GPS",
                            fontSize = 12.sp,
                            fontWeight = FontWeight.Bold,
                            color = FnbColors.TextPrimary,
                        )
                    }
                }
            }
        }

        if (availableTabs.size > 1) {
            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .horizontalScroll(rememberScrollState())
                    .padding(horizontal = 16.dp, vertical = 6.dp),
                horizontalArrangement = Arrangement.spacedBy(8.dp),
            ) {
                availableTabs.forEach { tab ->
                    val selected = tab == uiState.activeTab
                    Surface(
                        shape = RoundedCornerShape(999.dp),
                        color = if (selected) FnbColors.HeroNavy else FnbColors.SurfaceWhite,
                        border = BorderStroke(
                            1.dp,
                            if (selected) FnbColors.HeroNavy else FnbColors.BorderSlate,
                        ),
                        modifier = Modifier
                            .heightIn(min = 44.dp)
                            .clip(RoundedCornerShape(999.dp))
                            .clickable { viewModel.selectTab(tab) },
                    ) {
                        Box(
                            modifier = Modifier.padding(horizontal = 16.dp, vertical = 10.dp),
                            contentAlignment = Alignment.Center,
                        ) {
                            Text(
                                text = tab.label,
                                fontSize = 13.sp,
                                fontWeight = FontWeight.Bold,
                                color = if (selected) Color.White else FnbColors.TextPrimary,
                            )
                        }
                    }
                }
            }
        }

        BoxWithConstraints(
            modifier = Modifier
                .weight(1f)
                .fillMaxWidth(),
        ) {
            val isWideTablet = maxWidth >= 720.dp

            Column(
                modifier = Modifier
                    .fillMaxSize()
                    .verticalScroll(rememberScrollState())
                    .padding(horizontal = 16.dp, vertical = 10.dp),
                verticalArrangement = Arrangement.spacedBy(14.dp),
            ) {
                if (!uiState.bannerMessage.isNullOrBlank()) {
                    FnbMessageBanner(
                        message = uiState.bannerMessage!!,
                        isError = uiState.bannerIsError,
                        onDismiss = viewModel::dismissBanner,
                    )
                }

                if (uiState.isLoading && ws == null) {
                    Surface(
                        shape = RoundedCornerShape(22.dp),
                        color = FnbColors.SurfaceWhite,
                        border = BorderStroke(1.dp, FnbColors.BorderSlate),
                        modifier = Modifier.fillMaxWidth(),
                    ) {
                        Row(
                            modifier = Modifier.padding(24.dp),
                            verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.spacedBy(12.dp),
                        ) {
                            CircularProgressIndicator(
                                modifier = Modifier.size(22.dp),
                                strokeWidth = 2.5.dp,
                                color = FnbColors.PrimaryBlue,
                            )
                            Text(
                                text = "Memuat data absensi & titik koordinat GPS...",
                                fontSize = 14.sp,
                                color = FnbColors.TextSecondary,
                            )
                        }
                    }
                } else if (ws?.schemaMissing == true) {
                    FnbMessageBanner(
                        message = ws.schemaMessage
                            ?: "Migrasi database absensi GPS belum dijalankan pada server.",
                        isError = true,
                    )
                } else if (ws != null) {
                    when (uiState.activeTab) {
                        AttendanceSubTab.PRESENSI -> {
                            PresensiGpsContent(
                                uiState = uiState,
                                workspace = ws,
                                isWideTablet = isWideTablet,
                                onRequestPermission = requestLocationPermission,
                                onRefreshGps = viewModel::refreshGpsLocation,
                                onNotesChanged = viewModel::onClockNotesChanged,
                                onClockIn = {
                                    if (!uiState.hasLocationPermission) {
                                        pendingClockActionAfterPermission = "in"
                                        requestLocationPermission()
                                    } else {
                                        viewModel.submitClockIn()
                                    }
                                },
                                onClockOut = {
                                    if (!uiState.hasLocationPermission) {
                                        pendingClockActionAfterPermission = "out"
                                        requestLocationPermission()
                                    } else {
                                        viewModel.submitClockOut()
                                    }
                                },
                            )
                        }

                        AttendanceSubTab.LOKASI -> {
                            LocationsManagementContent(
                                uiState = uiState,
                                workspace = ws,
                                onOpenAdd = viewModel::openCreateLocationDialog,
                                onEditLocation = viewModel::openEditLocationDialog,
                                onToggleLocation = viewModel::toggleLocationActive,
                                onRequestDelete = viewModel::requestDeleteLocation,
                            )
                        }

                        AttendanceSubTab.REKAP -> {
                            RekapSecurityContent(
                                uiState = uiState,
                                workspace = ws,
                                onSelectOutletFilter = viewModel::selectRekapOutletFilter,
                                onRefresh = { viewModel.loadWorkspace() },
                            )
                        }
                    }
                }

                Spacer(modifier = Modifier.height(bottomBarClearance + 24.dp))
            }
        }
    }

    if (uiState.showLocationDialog && ws != null) {
        AttendanceLocationEditorDialog(
            uiState = uiState,
            outlets = ws.outlets,
            onOutletChanged = viewModel::onLocOutletChanged,
            onNameChanged = viewModel::onLocNameChanged,
            onCodeChanged = viewModel::onLocCodeChanged,
            onAddressChanged = viewModel::onLocAddressChanged,
            onMapsInputChanged = viewModel::onLocMapsInputChanged,
            onExtractMaps = viewModel::extractMapsCoordinates,
            onUseCurrentGps = viewModel::fillDialogCoordsFromCurrentGps,
            onLatChanged = viewModel::onLocLatChanged,
            onLngChanged = viewModel::onLocLngChanged,
            onRadiusChanged = viewModel::onLocRadiusChanged,
            onSelectRadiusPreset = viewModel::selectLocRadiusPreset,
            onActiveChanged = viewModel::onLocActiveChanged,
            onSave = viewModel::saveLocation,
            onDismiss = viewModel::dismissLocationDialog,
        )
    }

    uiState.pendingDeleteLocation?.let { target ->
        Dialog(onDismissRequest = viewModel::dismissDeleteLocationConfirm) {
            Surface(
                shape = RoundedCornerShape(20.dp),
                color = FnbColors.SurfaceWhite,
                modifier = Modifier.fillMaxWidth(),
            ) {
                Column(
                    modifier = Modifier.padding(20.dp),
                    verticalArrangement = Arrangement.spacedBy(12.dp),
                ) {
                    Text(
                        text = "Hapus Lokasi Absensi?",
                        fontSize = 17.sp,
                        fontWeight = FontWeight.Bold,
                        color = FnbColors.TextPrimary,
                    )
                    Text(
                        text = "Lokasi \"${target.name}\" (radius ${target.radiusMeters} m) akan dinonaktifkan dan diarsipkan. Karyawan tidak bisa absen di titik ini lagi.",
                        fontSize = 13.sp,
                        color = FnbColors.TextSecondary,
                    )
                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.spacedBy(8.dp),
                    ) {
                        FnbOutlinedButton(
                            text = "Batal",
                            onClick = viewModel::dismissDeleteLocationConfirm,
                            modifier = Modifier.weight(1f),
                        )
                        FnbPrimaryButton(
                            text = "Hapus Lokasi",
                            onClick = viewModel::confirmDeleteLocation,
                            containerColor = FnbColors.DangerRed,
                            modifier = Modifier.weight(1f),
                        )
                    }
                }
            }
        }
    }

    uiState.clockVerifyPrompt?.let { prompt ->
        AttendanceLocationVerifyDialog(
            prompt = prompt,
            isRecheckingGps = uiState.isVerifyingPromptGps,
            isSubmitting = uiState.isSubmittingClock,
            hasActiveLocations = ws?.activeLocations?.isNotEmpty() == true,
            onRecheckGps = viewModel::recheckPromptLocation,
            onConfirm = viewModel::confirmPendingClockSubmission,
            onDismiss = viewModel::dismissClockVerifyPrompt,
        )
    }

    uiState.feedbackPopup?.let { popup ->
        FnbActionFeedbackDialog(
            title = popup.title,
            message = popup.message,
            isSuccess = popup.isSuccess,
            detailLines = popup.detailLines,
            onDismiss = viewModel::dismissPopup,
        )
    }
}

@Composable
private fun AttendanceLocationVerifyDialog(
    prompt: AttendanceClockVerifyPrompt,
    isRecheckingGps: Boolean,
    isSubmitting: Boolean,
    hasActiveLocations: Boolean,
    onRecheckGps: () -> Unit,
    onConfirm: () -> Unit,
    onDismiss: () -> Unit,
) {
    val metrics = currentFnbMetrics()
    val nearest = prompt.nearestMatch
    val isTrusted = prompt.integrity.isTrusted
    val isInsideRadius = isTrusted && nearest?.isWithinRadius == true
    val actionTitle = if (prompt.isClockOut) "Absen Pulang" else "Absen Masuk"

    val accent = when {
        isInsideRadius -> FnbColors.SuccessGreen
        !isTrusted -> FnbColors.DangerRed
        else -> FnbColors.WarningAmber
    }
    val softBg = when {
        isInsideRadius -> FnbColors.SoftGreenBg
        !isTrusted -> FnbColors.SoftRedBg
        else -> FnbColors.SoftAmberBg
    }
    val badgeText = when {
        isInsideRadius -> "LOKASI SUDAH BETUL"
        !isTrusted -> "GPS BELUM VALID"
        !hasActiveLocations -> "BELUM ADA TITIK LOKASI"
        else -> "DI LUAR RADIUS LOKASI"
    }
    val headlineQuestion = when {
        isInsideRadius -> "Apakah lokasi $actionTitle Anda sudah betul?"
        !isTrusted -> "Sinyal GPS belum terverifikasi untuk $actionTitle"
        !hasActiveLocations -> "Owner belum menambahkan titik lokasi aktif"
        else -> "Lokasi Anda belum berada di dalam radius $actionTitle"
    }
    val statusExplain = when {
        isInsideRadius ->
            "Anda berada di area ${nearest!!.location.name} (${formatDistanceLabelMeters(nearest.distanceMeters)} dari pusat radius, batas ${nearest.location.radiusMeters} m). Tekan tombol konfirmasi di bawah bila sudah sesuai."
        !isTrusted ->
            prompt.integrity.blockingReason ?: "Aktifkan GPS presisi tinggi dan coba cek ulang lokasi."
        !hasActiveLocations ->
            "Hubungi Owner untuk mendaftarkan lokasi & radius absensi cabang terlebih dahulu."
        nearest != null ->
            "Lokasi Anda saat ini berjarak ${formatDistanceLabelMeters(nearest.distanceMeters)} dari ${nearest.location.name} (maksimal ${nearest.location.radiusMeters} m). Bergeser ke area cabang lalu tekan Cek Ulang GPS."
        else -> "Belum ada titik lokasi cabang yang cocok dengan posisi Anda."
    }

    Dialog(onDismissRequest = onDismiss) {
        Surface(
            shape = RoundedCornerShape(22.dp),
            color = FnbColors.SurfaceWhite,
            modifier = Modifier.fillMaxWidth(),
        ) {
            Column(
                modifier = Modifier
                    .fillMaxWidth()
                    .verticalScroll(rememberScrollState())
                    .padding(if (metrics.isSmallTablet) 16.dp else 20.dp),
                horizontalAlignment = Alignment.CenterHorizontally,
                verticalArrangement = Arrangement.spacedBy(10.dp),
            ) {
                Box(
                    modifier = Modifier
                        .size(if (metrics.isSmallTablet) 48.dp else 56.dp)
                        .clip(CircleShape)
                        .background(softBg),
                    contentAlignment = Alignment.Center,
                ) {
                    Icon(
                        imageVector = if (isInsideRadius) Icons.Rounded.CheckCircle else Icons.Rounded.WarningAmber,
                        contentDescription = null,
                        tint = accent,
                        modifier = Modifier.size(if (metrics.isSmallTablet) 28.dp else 32.dp),
                    )
                }

                FnbStatusBadge(
                    text = badgeText,
                    backgroundColor = softBg,
                    textColor = accent,
                )

                Text(
                    text = "Verifikasi Lokasi $actionTitle",
                    fontSize = metrics.titleSp,
                    fontWeight = FontWeight.Bold,
                    color = FnbColors.TextPrimary,
                    textAlign = TextAlign.Center,
                )

                Text(
                    text = headlineQuestion,
                    fontSize = metrics.bodySp,
                    fontWeight = FontWeight.SemiBold,
                    color = FnbColors.TextPrimary,
                    textAlign = TextAlign.Center,
                )

                Text(
                    text = statusExplain,
                    fontSize = metrics.captionSp,
                    color = FnbColors.TextSecondary,
                    textAlign = TextAlign.Center,
                )

                Surface(
                    shape = RoundedCornerShape(14.dp),
                    color = FnbColors.SurfaceMuted,
                    border = BorderStroke(1.dp, FnbColors.BorderSlate),
                    modifier = Modifier.fillMaxWidth(),
                ) {
                    Column(
                        modifier = Modifier.padding(12.dp),
                        verticalArrangement = Arrangement.spacedBy(4.dp),
                    ) {
                        if (prompt.isClockOut && !prompt.openSessionLocationName.isNullOrBlank()) {
                            Text(
                                text = "Sesi Masuk: ${formatIsoToWibTime(prompt.openSessionClockInAt)} di ${prompt.openSessionLocationName}",
                                fontSize = metrics.captionSp,
                                fontWeight = FontWeight.SemiBold,
                                color = FnbColors.PrimaryBlue,
                            )
                        }
                        if (nearest != null) {
                            Text(
                                text = "Titik Lokasi: ${nearest.location.name} (Jarak ${formatDistanceLabelMeters(nearest.distanceMeters)} / Radius ${nearest.location.radiusMeters} m)",
                                fontSize = metrics.captionSp,
                                fontWeight = FontWeight.Bold,
                                color = FnbColors.TextPrimary,
                            )
                        }
                        prompt.location?.let { loc ->
                            Text(
                                text = "Koordinat GPS: ${formatCoordinateSixDecimals(loc.latitude)}, ${formatCoordinateSixDecimals(loc.longitude)} (±${loc.accuracy.roundToInt()} m)",
                                fontSize = metrics.captionSp,
                                color = FnbColors.TextSecondary,
                            )
                        }
                    }
                }

                FnbOutlinedButton(
                    text = if (isRecheckingGps) "Mengambil Ulang GPS..." else "Cek Ulang GPS",
                    enabled = !isRecheckingGps && !isSubmitting,
                    onClick = onRecheckGps,
                    modifier = Modifier.fillMaxWidth(),
                )

                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.spacedBy(8.dp),
                ) {
                    FnbOutlinedButton(
                        text = "Batal",
                        enabled = !isSubmitting,
                        onClick = onDismiss,
                        modifier = Modifier.weight(0.9f),
                    )
                    FnbPrimaryButton(
                        text = if (prompt.isClockOut) "Benar, Absen Pulang" else "Benar, Absen Masuk",
                        onClick = onConfirm,
                        enabled = isInsideRadius && !isRecheckingGps && !isSubmitting,
                        loading = isSubmitting,
                        containerColor = if (prompt.isClockOut) FnbColors.DangerRed else FnbColors.SuccessGreen,
                        modifier = Modifier.weight(1.3f),
                    )
                }
            }
        }
    }
}

@Composable
private fun PresensiGpsContent(
    uiState: AttendanceUiState,
    workspace: AttendanceWorkspaceData,
    isWideTablet: Boolean,
    onRequestPermission: () -> Unit,
    onRefreshGps: () -> Unit,
    onNotesChanged: (String) -> Unit,
    onClockIn: () -> Unit,
    onClockOut: () -> Unit,
) {
    val sensorCard: @Composable (Modifier) -> Unit = { mod ->
        GpsSensorBentoCard(
            uiState = uiState,
            workspace = workspace,
            onRequestPermission = onRequestPermission,
            onRefreshGps = onRefreshGps,
            modifier = mod,
        )
    }

    val clockActionCard: @Composable (Modifier) -> Unit = { mod ->
        ClockActionBentoCard(
            uiState = uiState,
            workspace = workspace,
            onNotesChanged = onNotesChanged,
            onClockIn = onClockIn,
            onClockOut = onClockOut,
            modifier = mod,
        )
    }

    if (isWideTablet) {
        Row(
            modifier = Modifier.fillMaxWidth(),
            horizontalArrangement = Arrangement.spacedBy(14.dp),
            verticalAlignment = Alignment.Top,
        ) {
            sensorCard(Modifier.weight(1.05f))
            clockActionCard(Modifier.weight(1f))
        }
    } else {
        Column(
            modifier = Modifier.fillMaxWidth(),
            verticalArrangement = Arrangement.spacedBy(14.dp),
        ) {
            sensorCard(Modifier.fillMaxWidth())
            clockActionCard(Modifier.fillMaxWidth())
        }
    }

    // Riwayat presensi saya
    Surface(
        shape = RoundedCornerShape(22.dp),
        color = FnbColors.SurfaceWhite,
        border = BorderStroke(1.dp, FnbColors.BorderSlate),
        modifier = Modifier.fillMaxWidth(),
    ) {
        Column(
            modifier = Modifier.padding(16.dp),
            verticalArrangement = Arrangement.spacedBy(10.dp),
        ) {
            Row(
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(8.dp),
            ) {
                Icon(
                    imageVector = Icons.Outlined.History,
                    contentDescription = null,
                    tint = FnbColors.PrimaryBlue,
                    modifier = Modifier.size(18.dp),
                )
                Text(
                    text = "Riwayat Presensi Saya",
                    fontSize = 15.sp,
                    fontWeight = FontWeight.Bold,
                    color = FnbColors.TextPrimary,
                )
            }
            if (workspace.myRecords.isEmpty()) {
                Text(
                    text = "Belum ada riwayat absensi GPS pada rentang tanggal ini.",
                    fontSize = 13.sp,
                    color = FnbColors.TextSecondary,
                )
            } else {
                workspace.myRecords.take(14).forEachIndexed { index, rec ->
                    if (index > 0) HorizontalDivider(color = FnbColors.DividerSlate)
                    AttendanceRecordRowCard(record = rec, showEmployeeName = false)
                }
            }
        }
    }
}

@Composable
private fun GpsSensorBentoCard(
    uiState: AttendanceUiState,
    workspace: AttendanceWorkspaceData,
    onRequestPermission: () -> Unit,
    onRefreshGps: () -> Unit,
    modifier: Modifier = Modifier,
) {
    val report = uiState.integrityReport
    val loc = uiState.currentLocation
    val nearest = uiState.nearestMatches.firstOrNull()
    val isMockBlocked = report != null && !report.isTrusted

    val cardBg = if (isMockBlocked) FnbColors.SoftRedBg else FnbColors.HeroNavy
    val primaryText = if (isMockBlocked) FnbColors.DangerRed else FnbColors.HeroNavyText
    val secondaryText = if (isMockBlocked) FnbColors.DangerRed.copy(alpha = 0.85f) else FnbColors.HeroNavyText.copy(alpha = 0.80f)

    Surface(
        shape = RoundedCornerShape(22.dp),
        color = cardBg,
        border = if (isMockBlocked) BorderStroke(1.5.dp, FnbColors.DangerRed.copy(alpha = 0.55f)) else null,
        shadowElevation = if (isMockBlocked) 0.dp else 4.dp,
        modifier = modifier,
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
                Row(
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(10.dp),
                    modifier = Modifier.weight(1f),
                ) {
                    Box(
                        modifier = Modifier
                            .size(44.dp)
                            .clip(RoundedCornerShape(14.dp))
                            .background(
                                if (isMockBlocked) FnbColors.DangerRed.copy(alpha = 0.14f)
                                else Color.White.copy(alpha = 0.14f),
                            ),
                        contentAlignment = Alignment.Center,
                    ) {
                        Icon(
                            imageVector = when {
                                isMockBlocked -> Icons.Rounded.WarningAmber
                                !uiState.hasLocationPermission || !uiState.isLocationServiceEnabled -> Icons.Rounded.GpsOff
                                else -> Icons.Outlined.GpsFixed
                            },
                            contentDescription = null,
                            tint = primaryText,
                            modifier = Modifier.size(24.dp),
                        )
                    }
                    Column {
                        Text(
                            text = if (isMockBlocked) "ANOMALI / FAKE GPS" else "SENSOR GPS & GEOFENCE",
                            fontSize = 11.sp,
                            fontWeight = FontWeight.Bold,
                            color = secondaryText,
                            letterSpacing = 0.7.sp,
                        )
                        Text(
                            text = when {
                                !uiState.hasLocationPermission -> "Izin Lokasi Belum Aktif"
                                !uiState.isLocationServiceEnabled -> "GPS Perangkat Mati"
                                uiState.isSamplingGps -> "Mengunci Sinyal Satelit GPS..."
                                isMockBlocked -> "Spoofing / Mock Terdeteksi"
                                loc != null -> "Sinyal GPS Terverifikasi Asli"
                                else -> "Menunggu Pengambilan GPS"
                            },
                            fontSize = 16.sp,
                            fontWeight = FontWeight.Bold,
                            color = primaryText,
                        )
                    }
                }
                FnbStatusBadge(
                    text = if (isMockBlocked) "DIBLOKIR" else if (loc != null) "GPS VALID" else "STANDBY",
                    backgroundColor = when {
                        isMockBlocked -> FnbColors.DangerRed
                        loc != null -> FnbColors.SuccessGreen
                        else -> Color.White.copy(alpha = 0.18f)
                    },
                    textColor = Color.White,
                )
            }

            if (isMockBlocked) {
                Surface(
                    shape = RoundedCornerShape(12.dp),
                    color = FnbColors.SurfaceWhite,
                    modifier = Modifier.fillMaxWidth(),
                ) {
                    Text(
                        text = report?.blockingReason ?: "Fake GPS ditolak.",
                        fontSize = 13.sp,
                        fontWeight = FontWeight.SemiBold,
                        color = FnbColors.DangerRed,
                        modifier = Modifier.padding(12.dp),
                    )
                }
            } else if (loc != null) {
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.spacedBy(8.dp),
                ) {
                    Surface(
                        shape = RoundedCornerShape(12.dp),
                        color = Color.White.copy(alpha = 0.12f),
                        modifier = Modifier.weight(1f),
                    ) {
                        Column(modifier = Modifier.padding(10.dp)) {
                            Text(
                                text = "KOORDINAT LIVE",
                                fontSize = 10.sp,
                                fontWeight = FontWeight.Bold,
                                color = secondaryText,
                            )
                            Text(
                                text = "${formatCoordinateSixDecimals(loc.latitude)}, ${formatCoordinateSixDecimals(loc.longitude)}",
                                fontSize = 12.sp,
                                fontWeight = FontWeight.SemiBold,
                                color = primaryText,
                            )
                        }
                    }
                    Surface(
                        shape = RoundedCornerShape(12.dp),
                        color = Color.White.copy(alpha = 0.12f),
                    ) {
                        Column(modifier = Modifier.padding(horizontal = 12.dp, vertical = 10.dp)) {
                            Text(
                                text = "AKURASI",
                                fontSize = 10.sp,
                                fontWeight = FontWeight.Bold,
                                color = secondaryText,
                            )
                            Text(
                                text = "±${loc.accuracy.roundToInt()} m (${loc.provider.uppercase()})",
                                fontSize = 12.sp,
                                fontWeight = FontWeight.Bold,
                                color = primaryText,
                            )
                        }
                    }
                }
            }

            // Geofence terdekat
            if (workspace.activeLocations.isEmpty()) {
                Surface(
                    shape = RoundedCornerShape(12.dp),
                    color = Color.White.copy(alpha = 0.12f),
                    modifier = Modifier.fillMaxWidth(),
                ) {
                    Text(
                        text = "Owner belum menambahkan titik lokasi & radius absensi yang aktif.",
                        fontSize = 12.sp,
                        color = primaryText,
                        modifier = Modifier.padding(12.dp),
                    )
                }
            } else if (nearest != null) {
                val badgeBg = if (nearest.isWithinRadius) FnbColors.SuccessGreen else FnbColors.WarningAmber
                Surface(
                    shape = RoundedCornerShape(14.dp),
                    color = if (isMockBlocked) FnbColors.SurfaceWhite else Color.White.copy(alpha = 0.13f),
                    modifier = Modifier.fillMaxWidth(),
                ) {
                    Row(
                        modifier = Modifier.padding(12.dp),
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.SpaceBetween,
                    ) {
                        Column(modifier = Modifier.weight(1f)) {
                            Text(
                                text = "Titik Terdekat: ${nearest.location.name}",
                                fontSize = 13.sp,
                                fontWeight = FontWeight.Bold,
                                color = primaryText,
                            )
                            Text(
                                text = "Jarak Anda ${formatDistanceLabelMeters(nearest.distanceMeters)} • Batas radius ${nearest.location.radiusMeters} m",
                                fontSize = 12.sp,
                                color = secondaryText,
                            )
                        }
                        FnbStatusBadge(
                            text = if (nearest.isWithinRadius) "DALAM RADIUS" else "LUAR RADIUS",
                            backgroundColor = badgeBg,
                            textColor = Color.White,
                        )
                    }
                }
            }

            if (!uiState.hasLocationPermission) {
                FnbPrimaryButton(
                    text = "Izinkan Akses Lokasi GPS",
                    onClick = onRequestPermission,
                    containerColor = FnbColors.AccentSkyBlue,
                    modifier = Modifier.fillMaxWidth(),
                )
            } else {
                Surface(
                    shape = RoundedCornerShape(12.dp),
                    color = if (isMockBlocked) FnbColors.SurfaceWhite else Color.White,
                    modifier = Modifier
                        .fillMaxWidth()
                        .heightIn(min = 48.dp)
                        .clip(RoundedCornerShape(12.dp))
                        .clickable(enabled = !uiState.isSamplingGps, onClick = onRefreshGps),
                ) {
                    Row(
                        modifier = Modifier.padding(horizontal = 16.dp, vertical = 12.dp),
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.Center,
                    ) {
                        if (uiState.isSamplingGps) {
                            CircularProgressIndicator(
                                modifier = Modifier.size(16.dp),
                                strokeWidth = 2.dp,
                                color = FnbColors.DarkNavy,
                            )
                            Spacer(modifier = Modifier.width(8.dp))
                            Text(
                                text = "Mengambil Koordinat GPS...",
                                fontSize = 13.sp,
                                fontWeight = FontWeight.Bold,
                                color = FnbColors.DarkNavy,
                            )
                        } else {
                            Icon(
                                imageVector = Icons.Rounded.LocationSearching,
                                contentDescription = null,
                                tint = FnbColors.DarkNavy,
                                modifier = Modifier.size(18.dp),
                            )
                            Spacer(modifier = Modifier.width(8.dp))
                            Text(
                                text = "Perbarui Sinyal GPS Sekarang",
                                fontSize = 13.sp,
                                fontWeight = FontWeight.Bold,
                                color = FnbColors.DarkNavy,
                            )
                        }
                    }
                }
            }
        }
    }
}

@Composable
private fun ClockActionBentoCard(
    uiState: AttendanceUiState,
    workspace: AttendanceWorkspaceData,
    onNotesChanged: (String) -> Unit,
    onClockIn: () -> Unit,
    onClockOut: () -> Unit,
    modifier: Modifier = Modifier,
) {
    val openSession = workspace.activeOpenSession
    val completedSession = workspace.todayCompletedSession

    Surface(
        shape = RoundedCornerShape(22.dp),
        color = FnbColors.SurfaceWhite,
        border = BorderStroke(1.dp, FnbColors.BorderSlate),
        modifier = modifier,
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
                        text = "STATUS PRESENSI HARI INI",
                        fontSize = 11.sp,
                        fontWeight = FontWeight.Bold,
                        color = FnbColors.TextSecondary,
                        letterSpacing = 0.6.sp,
                    )
                    Text(
                        text = formatYmdToDisplayId(workspace.todayWibDate),
                        fontSize = 17.sp,
                        fontWeight = FontWeight.Bold,
                        color = FnbColors.TextPrimary,
                    )
                }
                FnbStatusBadge(
                    text = when {
                        openSession != null -> "SEDANG BEKERJA"
                        completedSession != null -> "SUDAH PULANG"
                        else -> "BELUM ABSEN"
                    },
                    backgroundColor = when {
                        openSession != null -> FnbColors.SoftGreenBg
                        completedSession != null -> FnbColors.SoftBlueTint
                        else -> FnbColors.SoftAmberBg
                    },
                    textColor = when {
                        openSession != null -> FnbColors.SuccessGreen
                        completedSession != null -> FnbColors.PrimaryBlue
                        else -> FnbColors.WarningAmber
                    },
                )
            }

            if (openSession != null) {
                Surface(
                    shape = RoundedCornerShape(14.dp),
                    color = FnbColors.SoftGreenBg,
                    border = BorderStroke(1.dp, FnbColors.SuccessGreen.copy(alpha = 0.3f)),
                    modifier = Modifier.fillMaxWidth(),
                ) {
                    Column(
                        modifier = Modifier.padding(12.dp),
                        verticalArrangement = Arrangement.spacedBy(4.dp),
                    ) {
                        Text(
                            text = "Masuk pada ${formatIsoToWibTime(openSession.clockInAt)} di ${openSession.clockInLocationName}",
                            fontSize = 13.sp,
                            fontWeight = FontWeight.Bold,
                            color = FnbColors.SuccessGreen,
                        )
                        Text(
                            text = "Tanggal sesi: ${formatYmdToDisplayId(openSession.attendanceDate)} • Jarak ${openSession.clockInDistanceMeters} m",
                            fontSize = 12.sp,
                            color = FnbColors.TextPrimary,
                        )
                    }
                }
            } else if (completedSession != null) {
                Surface(
                    shape = RoundedCornerShape(14.dp),
                    color = FnbColors.SoftBlueTint,
                    border = BorderStroke(1.dp, FnbColors.SoftBlueBorder),
                    modifier = Modifier.fillMaxWidth(),
                ) {
                    Column(
                        modifier = Modifier.padding(12.dp),
                        verticalArrangement = Arrangement.spacedBy(4.dp),
                    ) {
                        Text(
                            text = "Shift Hari Ini Selesai (${completedSession.durationLabel})",
                            fontSize = 13.sp,
                            fontWeight = FontWeight.Bold,
                            color = FnbColors.PrimaryBlue,
                        )
                        Text(
                            text = "Masuk ${formatIsoToWibTime(completedSession.clockInAt)} (${completedSession.clockInLocationName}) → Pulang ${formatIsoToWibTime(completedSession.clockOutAt)} (${completedSession.clockOutLocationName ?: "-"})",
                            fontSize = 12.sp,
                            color = FnbColors.TextPrimary,
                        )
                    }
                }
            }

            if (openSession != null || completedSession == null) {
                OutlinedTextField(
                    value = uiState.clockNotes,
                    onValueChange = onNotesChanged,
                    label = { Text("Catatan Shift / Presensi (Opsional)") },
                    placeholder = { Text("Contoh: Shift pagi di kasir depan...") },
                    maxLines = 2,
                    colors = OutlinedTextFieldDefaults.colors(
                        focusedBorderColor = FnbColors.PrimaryBlue,
                        unfocusedBorderColor = FnbColors.BorderSlate,
                        focusedTextColor = FnbColors.TextPrimary,
                        unfocusedTextColor = FnbColors.TextPrimary,
                    ),
                    shape = RoundedCornerShape(12.dp),
                    modifier = Modifier.fillMaxWidth(),
                )

                if (openSession != null) {
                    FnbPrimaryButton(
                        text = when {
                            uiState.isSubmittingClock -> "Menyimpan Absen Pulang..."
                            uiState.isVerifyingPromptGps -> "Memeriksa Lokasi GPS..."
                            else -> "Absen Pulang GPS"
                        },
                        onClick = onClockOut,
                        loading = uiState.isSubmittingClock || uiState.isVerifyingPromptGps,
                        enabled = workspace.canClockAttendance &&
                            !uiState.isSubmittingClock &&
                            !uiState.isVerifyingPromptGps,
                        containerColor = FnbColors.DangerRed,
                        modifier = Modifier.fillMaxWidth(),
                    )
                } else {
                    FnbPrimaryButton(
                        text = when {
                            uiState.isSubmittingClock -> "Menyimpan Absen Masuk..."
                            uiState.isVerifyingPromptGps -> "Memeriksa Lokasi GPS..."
                            else -> "Absen Masuk GPS"
                        },
                        onClick = onClockIn,
                        loading = uiState.isSubmittingClock || uiState.isVerifyingPromptGps,
                        enabled = workspace.canClockAttendance &&
                            !uiState.isSubmittingClock &&
                            !uiState.isVerifyingPromptGps,
                        containerColor = FnbColors.SuccessGreen,
                        modifier = Modifier.fillMaxWidth(),
                    )
                }
            }

            Row(
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(6.dp),
            ) {
                Icon(
                    imageVector = Icons.Outlined.Shield,
                    contentDescription = null,
                    tint = FnbColors.TextMuted,
                    modifier = Modifier.size(15.dp),
                )
                Text(
                    text = "Khusus GPS tanpa kamera • Fake GPS / selisih koordinat berlebih otomatis diblokir & dicatat.",
                    fontSize = 11.sp,
                    color = FnbColors.TextSecondary,
                )
            }
        }
    }
}

@Composable
private fun LocationsManagementContent(
    uiState: AttendanceUiState,
    workspace: AttendanceWorkspaceData,
    onOpenAdd: () -> Unit,
    onEditLocation: (AttendanceLocation) -> Unit,
    onToggleLocation: (AttendanceLocation) -> Unit,
    onRequestDelete: (AttendanceLocation) -> Unit,
) {
    Surface(
        shape = RoundedCornerShape(22.dp),
        color = FnbColors.SurfaceWhite,
        border = BorderStroke(1.dp, FnbColors.BorderSlate),
        modifier = Modifier.fillMaxWidth(),
    ) {
        Row(
            modifier = Modifier
                .fillMaxWidth()
                .padding(16.dp),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.SpaceBetween,
        ) {
            Column(modifier = Modifier.weight(1f)) {
                Text(
                    text = "Titik Lokasi & Radius GPS",
                    fontSize = 16.sp,
                    fontWeight = FontWeight.Bold,
                    color = FnbColors.TextPrimary,
                )
                Text(
                    text = "${workspace.activeLocations.size} lokasi aktif dari total ${workspace.allLocations.size} lokasi terdaftar.",
                    fontSize = 12.sp,
                    color = FnbColors.TextSecondary,
                )
            }
            Spacer(modifier = Modifier.width(10.dp))
            FnbPrimaryButton(
                text = "+ Tambah Lokasi",
                onClick = onOpenAdd,
            )
        }
    }

    if (workspace.allLocations.isEmpty()) {
        Surface(
            shape = RoundedCornerShape(20.dp),
            color = FnbColors.SurfaceWhite,
            border = BorderStroke(1.dp, FnbColors.BorderSlate),
            modifier = Modifier.fillMaxWidth(),
        ) {
            Column(
                modifier = Modifier.padding(24.dp),
                horizontalAlignment = Alignment.CenterHorizontally,
                verticalArrangement = Arrangement.spacedBy(8.dp),
            ) {
                Icon(
                    imageVector = Icons.Outlined.AddLocationAlt,
                    contentDescription = null,
                    tint = FnbColors.PrimaryBlue,
                    modifier = Modifier.size(34.dp),
                )
                Text(
                    text = "Belum ada lokasi absensi GPS",
                    fontSize = 15.sp,
                    fontWeight = FontWeight.Bold,
                    color = FnbColors.TextPrimary,
                )
                Text(
                    text = "Tekan \"+ Tambah Lokasi\" untuk menentukan titik koordinat cabang dan radius absensi karyawan.",
                    fontSize = 13.sp,
                    color = FnbColors.TextSecondary,
                )
            }
        }
    } else {
        workspace.allLocations.forEach { loc ->
            Surface(
                shape = RoundedCornerShape(20.dp),
                color = FnbColors.SurfaceWhite,
                border = BorderStroke(1.dp, FnbColors.BorderSlate),
                modifier = Modifier.fillMaxWidth(),
            ) {
                Column(
                    modifier = Modifier.padding(16.dp),
                    verticalArrangement = Arrangement.spacedBy(10.dp),
                ) {
                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.SpaceBetween,
                        verticalAlignment = Alignment.Top,
                    ) {
                        Column(modifier = Modifier.weight(1f)) {
                            Row(
                                verticalAlignment = Alignment.CenterVertically,
                                horizontalArrangement = Arrangement.spacedBy(6.dp),
                            ) {
                                Text(
                                    text = loc.name,
                                    fontSize = 15.sp,
                                    fontWeight = FontWeight.Bold,
                                    color = FnbColors.TextPrimary,
                                )
                                FnbStatusBadge(
                                    text = "Radius ${loc.radiusMeters} m",
                                    backgroundColor = FnbColors.SoftBlueTint,
                                    textColor = FnbColors.PrimaryBlue,
                                )
                            }
                            Text(
                                text = (loc.outletName?.let { formatOutletDisplayName(it) } ?: "Semua Cabang") +
                                    " • Kode ${loc.code}",
                                fontSize = 12.sp,
                                color = FnbColors.TextSecondary,
                            )
                            if (!loc.address.isNullOrBlank()) {
                                Text(
                                    text = loc.address,
                                    fontSize = 12.sp,
                                    color = FnbColors.TextMuted,
                                )
                            }
                            Text(
                                text = "GPS: ${formatCoordinateSixDecimals(loc.latitude)}, ${formatCoordinateSixDecimals(loc.longitude)}",
                                fontSize = 12.sp,
                                fontWeight = FontWeight.Medium,
                                color = FnbColors.TextSecondary,
                            )
                        }
                        Switch(
                            checked = loc.isActive,
                            enabled = uiState.togglingLocationId != loc.id,
                            onCheckedChange = { onToggleLocation(loc) },
                        )
                    }
                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.spacedBy(8.dp),
                    ) {
                        FnbOutlinedButton(
                            text = "Edit Lokasi",
                            onClick = { onEditLocation(loc) },
                            modifier = Modifier.weight(1f),
                        )
                        FnbOutlinedButton(
                            text = if (uiState.deletingLocationId == loc.id) "Menghapus..." else "Hapus",
                            onClick = { onRequestDelete(loc) },
                            enabled = uiState.deletingLocationId != loc.id,
                            accentColor = FnbColors.DangerRed,
                            modifier = Modifier.weight(0.8f),
                        )
                    }
                }
            }
        }
    }
}

@Composable
private fun RekapSecurityContent(
    uiState: AttendanceUiState,
    workspace: AttendanceWorkspaceData,
    onSelectOutletFilter: (String?) -> Unit,
    onRefresh: () -> Unit,
) {
    // Filter outlet chips untuk rekap Owner
    Row(
        modifier = Modifier
            .fillMaxWidth()
            .horizontalScroll(rememberScrollState()),
        horizontalArrangement = Arrangement.spacedBy(8.dp),
    ) {
        RekapChip(
            label = "Semua Cabang",
            selected = uiState.selectedRekapOutletId == null,
            onClick = { onSelectOutletFilter(null) },
        )
        workspace.outlets.forEach { outlet ->
            RekapChip(
                label = formatOutletDisplayName(outlet.name),
                selected = uiState.selectedRekapOutletId == outlet.id,
                onClick = { onSelectOutletFilter(outlet.id) },
            )
        }
    }

    // Rekap Absensi Tim
    Surface(
        shape = RoundedCornerShape(22.dp),
        color = FnbColors.SurfaceWhite,
        border = BorderStroke(1.dp, FnbColors.BorderSlate),
        modifier = Modifier.fillMaxWidth(),
    ) {
        Column(
            modifier = Modifier.padding(16.dp),
            verticalArrangement = Arrangement.spacedBy(10.dp),
        ) {
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.SpaceBetween,
                verticalAlignment = Alignment.CenterVertically,
            ) {
                Column(modifier = Modifier.weight(1f)) {
                    Text(
                        text = "Rekap Kehadiran Staf",
                        fontSize = 15.sp,
                        fontWeight = FontWeight.Bold,
                        color = FnbColors.TextPrimary,
                    )
                    Text(
                        text = "${formatYmdToDisplayId(workspace.startDateYmd)} – ${formatYmdToDisplayId(workspace.endDateYmd)}",
                        fontSize = 12.sp,
                        color = FnbColors.TextSecondary,
                    )
                }
                FnbOutlinedButton(text = "Muat Ulang", onClick = onRefresh)
            }
            if (workspace.teamRecords.isEmpty()) {
                Text(
                    text = "Belum ada data kehadiran tim pada rentang ini.",
                    fontSize = 13.sp,
                    color = FnbColors.TextSecondary,
                )
            } else {
                workspace.teamRecords.take(30).forEachIndexed { idx, rec ->
                    if (idx > 0) HorizontalDivider(color = FnbColors.DividerSlate)
                    AttendanceRecordRowCard(record = rec, showEmployeeName = true)
                }
            }
        }
    }

    // Log Proteksi Anti-Fake GPS
    Surface(
        shape = RoundedCornerShape(22.dp),
        color = FnbColors.SurfaceWhite,
        border = BorderStroke(
            1.dp,
            if (workspace.securityLogs.isNotEmpty()) FnbColors.DangerRed.copy(alpha = 0.35f)
            else FnbColors.BorderSlate,
        ),
        modifier = Modifier.fillMaxWidth(),
    ) {
        Column(
            modifier = Modifier.padding(16.dp),
            verticalArrangement = Arrangement.spacedBy(10.dp),
        ) {
            Row(
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(8.dp),
            ) {
                Icon(
                    imageVector = Icons.Outlined.Shield,
                    contentDescription = null,
                    tint = if (workspace.securityLogs.isNotEmpty()) FnbColors.DangerRed else FnbColors.SuccessGreen,
                    modifier = Modifier.size(18.dp),
                )
                Text(
                    text = "Log Proteksi Anti-Fake GPS (${workspace.securityLogs.size})",
                    fontSize = 15.sp,
                    fontWeight = FontWeight.Bold,
                    color = FnbColors.TextPrimary,
                )
            }
            if (workspace.securityLogs.isEmpty()) {
                Row(
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(8.dp),
                ) {
                    Icon(
                        imageVector = Icons.Rounded.CheckCircle,
                        contentDescription = null,
                        tint = FnbColors.SuccessGreen,
                        modifier = Modifier.size(16.dp),
                    )
                    Text(
                        text = "Aman — belum ada percobaan Fake GPS atau anomali koordinat tercatat.",
                        fontSize = 13.sp,
                        color = FnbColors.SuccessGreen,
                    )
                }
            } else {
                workspace.securityLogs.take(25).forEachIndexed { idx, log ->
                    if (idx > 0) HorizontalDivider(color = FnbColors.DividerSlate)
                    SecurityLogItemRow(log = log)
                }
            }
        }
    }
}

@Composable
private fun AttendanceRecordRowCard(
    record: AttendanceRecord,
    showEmployeeName: Boolean,
) {
    Column(
        modifier = Modifier
            .fillMaxWidth()
            .padding(vertical = 6.dp),
        verticalArrangement = Arrangement.spacedBy(4.dp),
    ) {
        Row(
            modifier = Modifier.fillMaxWidth(),
            horizontalArrangement = Arrangement.SpaceBetween,
            verticalAlignment = Alignment.CenterVertically,
        ) {
            Column(modifier = Modifier.weight(1f)) {
                Text(
                    text = if (showEmployeeName) {
                        "${record.employeeName} (${record.employeeRole.uppercase()})"
                    } else {
                        formatYmdToDisplayId(record.attendanceDate)
                    },
                    fontSize = 14.sp,
                    fontWeight = FontWeight.Bold,
                    color = FnbColors.TextPrimary,
                )
                if (showEmployeeName) {
                    Text(
                        text = formatYmdToDisplayId(record.attendanceDate),
                        fontSize = 11.sp,
                        color = FnbColors.TextSecondary,
                    )
                }
            }
            FnbStatusBadge(
                text = if (record.clockOutAt == null) "AKTIF" else record.durationLabel,
                backgroundColor = if (record.clockOutAt == null) FnbColors.SoftGreenBg else FnbColors.SoftBlueTint,
                textColor = if (record.clockOutAt == null) FnbColors.SuccessGreen else FnbColors.PrimaryBlue,
            )
        }
        Row(
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(6.dp),
        ) {
            Icon(
                imageVector = Icons.AutoMirrored.Rounded.Login,
                contentDescription = null,
                tint = FnbColors.SuccessGreen,
                modifier = Modifier.size(14.dp),
            )
            Text(
                text = "Masuk ${formatIsoToWibTime(record.clockInAt)} • ${record.clockInLocationName} (${record.clockInDistanceMeters} m)",
                fontSize = 12.sp,
                color = FnbColors.TextPrimary,
            )
        }
        if (record.clockOutAt != null) {
            Row(
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(6.dp),
            ) {
                Icon(
                    imageVector = Icons.AutoMirrored.Rounded.Logout,
                    contentDescription = null,
                    tint = FnbColors.DangerRed,
                    modifier = Modifier.size(14.dp),
                )
                Text(
                    text = "Pulang ${formatIsoToWibTime(record.clockOutAt)} • ${record.clockOutLocationName ?: "-"} (${record.clockOutDistanceMeters ?: 0} m)",
                    fontSize = 12.sp,
                    color = FnbColors.TextSecondary,
                )
            }
        }
        Text(
            text = "Kanal: ${record.sourceChannel.uppercase()} • ${record.outletName?.let { formatOutletDisplayName(it) } ?: "Lintas Cabang"}",
            fontSize = 11.sp,
            color = FnbColors.TextMuted,
        )
    }
}

@Composable
private fun SecurityLogItemRow(log: FakeGpsSecurityLog) {
    Column(
        modifier = Modifier
            .fillMaxWidth()
            .padding(vertical = 6.dp),
        verticalArrangement = Arrangement.spacedBy(4.dp),
    ) {
        Row(
            modifier = Modifier.fillMaxWidth(),
            horizontalArrangement = Arrangement.SpaceBetween,
            verticalAlignment = Alignment.CenterVertically,
        ) {
            Text(
                text = log.employeeName ?: "Staf (${log.role})",
                fontSize = 13.sp,
                fontWeight = FontWeight.Bold,
                color = FnbColors.DangerRed,
            )
            Text(
                text = formatIsoToWibDateTime(log.createdAt),
                fontSize = 11.sp,
                color = FnbColors.TextSecondary,
            )
        }
        Text(
            text = log.reason,
            fontSize = 12.sp,
            color = FnbColors.TextPrimary,
        )
        Text(
            text = "IP ${log.ip} • ${log.device.take(48)}",
            fontSize = 11.sp,
            color = FnbColors.TextMuted,
        )
    }
}

@Composable
private fun RekapChip(
    label: String,
    selected: Boolean,
    onClick: () -> Unit,
) {
    Surface(
        shape = RoundedCornerShape(999.dp),
        color = if (selected) FnbColors.PrimaryBlue else FnbColors.SurfaceWhite,
        border = BorderStroke(1.dp, if (selected) FnbColors.PrimaryBlue else FnbColors.BorderSlate),
        modifier = Modifier
            .heightIn(min = 40.dp)
            .clip(RoundedCornerShape(999.dp))
            .clickable(onClick = onClick),
    ) {
        Box(
            modifier = Modifier.padding(horizontal = 14.dp, vertical = 8.dp),
            contentAlignment = Alignment.Center,
        ) {
            Text(
                text = label,
                fontSize = 12.sp,
                fontWeight = FontWeight.SemiBold,
                color = if (selected) Color.White else FnbColors.TextPrimary,
            )
        }
    }
}
