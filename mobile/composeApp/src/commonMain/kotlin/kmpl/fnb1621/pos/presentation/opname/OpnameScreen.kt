package kmpl.fnb1621.pos.presentation.opname

import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.background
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
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Check
import androidx.compose.material.icons.filled.Close
import androidx.compose.material.icons.filled.History
import androidx.compose.material.icons.filled.Inventory
import androidx.compose.material.icons.filled.Refresh
import androidx.compose.material.icons.filled.Search
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.FilterChip
import androidx.compose.material3.FilterChipDefaults
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.LinearProgressIndicator
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Surface
import androidx.compose.material3.Switch
import androidx.compose.material3.SwitchDefaults
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.remember
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import kmpl.fnb1621.pos.core.designsystem.FnbColors
import kmpl.fnb1621.pos.core.designsystem.FnbMessageBanner
import kmpl.fnb1621.pos.core.designsystem.FnbOutlinedButton
import kmpl.fnb1621.pos.core.designsystem.FnbPrimaryButton
import kmpl.fnb1621.pos.core.designsystem.FnbStatusBadge
import kmpl.fnb1621.pos.core.designsystem.FnbTopAppBar
import kmpl.fnb1621.pos.core.util.formatIsoToWibDateTime
import kmpl.fnb1621.pos.core.util.formatRupiah
import kmpl.fnb1621.pos.domain.model.IngredientItem
import kmpl.fnb1621.pos.domain.model.OpnamePhase
import kmpl.fnb1621.pos.domain.model.StockOpnameRecord

@Composable
fun OpnameScreen(
    initialPhase: OpnamePhase,
    viewModel: OpnameViewModel,
    onBack: () -> Unit,
    showTopBar: Boolean = true,
    bottomBarClearance: Dp = 0.dp,
) {
    LaunchedEffect(initialPhase) {
        viewModel.selectInitialPhaseIfNeeded(initialPhase)
    }

    val uiState by viewModel.uiState.collectAsState()
    val pageData = uiState.pageData
    val ingredients = pageData?.ingredients.orEmpty()
    val categories = remember(ingredients) {
        listOf("Semua") + ingredients.map { it.category }.distinct().sorted()
    }
    val filteredIngredients = remember(ingredients, uiState.selectedCategory, uiState.searchQuery) {
        ingredients.filter { item ->
            val catOk = uiState.selectedCategory == "Semua" || item.category == uiState.selectedCategory
            val q = uiState.searchQuery.trim()
            val qOk = q.isEmpty() ||
                item.name.contains(q, ignoreCase = true) ||
                item.category.contains(q, ignoreCase = true)
            catOk && qOk
        }
    }

    val filledCount = uiState.physicalCountsInput.size
    val totalCount = ingredients.size

    Column(
        modifier = Modifier
            .fillMaxSize()
            .background(FnbColors.PageBackground),
    ) {
        if (showTopBar) {
            FnbTopAppBar(
                title = "Stock Opname",
                subtitle = "${uiState.activePhase.label} • Blind Count",
                onBack = onBack,
                actions = {
                    if ((pageData?.unsyncedCount ?: 0) > 0) {
                        FnbStatusBadge(
                            text = "${pageData?.unsyncedCount} Unsynced",
                            backgroundColor = FnbColors.SoftAmberBg,
                            textColor = FnbColors.WarningAmber,
                        )
                    }
                    IconButton(
                        onClick = { viewModel.loadData() },
                        modifier = Modifier.size(44.dp),
                    ) {
                        Icon(
                            imageVector = Icons.Default.Refresh,
                            contentDescription = "Muat Ulang",
                            tint = FnbColors.PrimaryBlue,
                        )
                    }
                },
            )
        }

        // Phase Switcher + Tab Bar (Opname Awal / Opname Akhir & Input / Riwayat)
        Surface(
            color = FnbColors.SurfaceWhite,
            border = BorderStroke(1.dp, FnbColors.BorderSlate),
            modifier = Modifier.fillMaxWidth(),
        ) {
            Column(
                modifier = Modifier.padding(horizontal = 14.dp, vertical = 10.dp),
                verticalArrangement = Arrangement.spacedBy(8.dp),
            ) {
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.spacedBy(8.dp),
                ) {
                    listOf(OpnamePhase.OPENING, OpnamePhase.CLOSING).forEach { phase ->
                        val selected = uiState.activePhase == phase
                        FilterChip(
                            selected = selected,
                            onClick = { viewModel.selectPhase(phase) },
                            label = {
                                Text(
                                    text = phase.label,
                                    fontWeight = if (selected) FontWeight.Bold else FontWeight.Medium,
                                )
                            },
                            colors = FilterChipDefaults.filterChipColors(
                                selectedContainerColor = FnbColors.PrimaryBlue,
                                selectedLabelColor = Color.White,
                            ),
                            modifier = Modifier.weight(1f),
                        )
                    }
                }

                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.spacedBy(8.dp),
                ) {
                    FilterChip(
                        selected = uiState.activeTab == OpnameTab.INPUT,
                        onClick = { viewModel.selectTab(OpnameTab.INPUT) },
                        leadingIcon = {
                            Icon(Icons.Default.Inventory, contentDescription = null, modifier = Modifier.size(16.dp))
                        },
                        label = { Text("Hitung Fisik ($filledCount/$totalCount)") },
                        colors = FilterChipDefaults.filterChipColors(
                            selectedContainerColor = FnbColors.SoftBlueTint,
                            selectedLabelColor = FnbColors.PrimaryBlueDark,
                            selectedLeadingIconColor = FnbColors.PrimaryBlueDark,
                        ),
                    )
                    FilterChip(
                        selected = uiState.activeTab == OpnameTab.HISTORY,
                        onClick = { viewModel.selectTab(OpnameTab.HISTORY) },
                        leadingIcon = {
                            Icon(Icons.Default.History, contentDescription = null, modifier = Modifier.size(16.dp))
                        },
                        label = { Text("Riwayat (${pageData?.opnames?.size ?: 0})") },
                        colors = FilterChipDefaults.filterChipColors(
                            selectedContainerColor = FnbColors.SoftBlueTint,
                            selectedLabelColor = FnbColors.PrimaryBlueDark,
                            selectedLeadingIconColor = FnbColors.PrimaryBlueDark,
                        ),
                    )
                }
            }
        }

        uiState.feedbackMessage?.let { msg ->
            Box(modifier = Modifier.padding(horizontal = 14.dp, vertical = 8.dp)) {
                FnbMessageBanner(
                    message = msg,
                    isError = uiState.isError,
                    onDismiss = viewModel::clearFeedback,
                )
            }
        }

        if (uiState.isLoading && pageData == null) {
            Box(modifier = Modifier.fillMaxSize(), contentAlignment = Alignment.Center) {
                CircularProgressIndicator(color = FnbColors.PrimaryBlue)
            }
            return@Column
        }

        when (uiState.activeTab) {
            OpnameTab.INPUT -> {
                OpnameInputContent(
                    uiState = uiState,
                    categories = categories,
                    filteredIngredients = filteredIngredients,
                    filledCount = filledCount,
                    totalCount = totalCount,
                    bottomBarClearance = bottomBarClearance,
                    onSearchChanged = viewModel::onSearchQueryChanged,
                    onCategorySelected = viewModel::onCategorySelected,
                    onCountChanged = viewModel::onCountInputChanged,
                    onNotesChanged = viewModel::onNotesChanged,
                    onSignatureChanged = viewModel::onSignatureChanged,
                    onAutoApproveChanged = viewModel::onAutoApproveChanged,
                    onClear = viewModel::clearAllInputs,
                    onSubmit = viewModel::submitOpname,
                )
            }
            OpnameTab.HISTORY -> {
                OpnameHistoryContent(
                    opnames = pageData?.opnames.orEmpty(),
                    canApprove = pageData?.canAutoApprove == true,
                    reviewingOpnameId = uiState.reviewingOpnameId,
                    bottomBarClearance = bottomBarClearance,
                    onReview = viewModel::reviewOpname,
                )
            }
        }
    }
}

@Composable
private fun OpnameInputContent(
    uiState: OpnameUiState,
    categories: List<String>,
    filteredIngredients: List<IngredientItem>,
    filledCount: Int,
    totalCount: Int,
    bottomBarClearance: Dp,
    onSearchChanged: (String) -> Unit,
    onCategorySelected: (String) -> Unit,
    onCountChanged: (String, String) -> Unit,
    onNotesChanged: (String) -> Unit,
    onSignatureChanged: (String) -> Unit,
    onAutoApproveChanged: (Boolean) -> Unit,
    onClear: () -> Unit,
    onSubmit: () -> Unit,
) {
    val progress = if (totalCount > 0) filledCount.toFloat() / totalCount.toFloat() else 0f

    LazyColumn(
        modifier = Modifier.fillMaxSize(),
        contentPadding = PaddingValues(
            start = 14.dp,
            end = 14.dp,
            top = 14.dp,
            bottom = 14.dp + bottomBarClearance,
        ),
        verticalArrangement = Arrangement.spacedBy(10.dp),
    ) {
        item {
            Surface(
                color = FnbColors.SurfaceWhite,
                shape = RoundedCornerShape(14.dp),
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
                        verticalAlignment = Alignment.CenterVertically,
                    ) {
                        Text(
                            text = "Mode Blind Count (${uiState.activePhase.label})",
                            fontSize = 14.sp,
                            fontWeight = FontWeight.Bold,
                            color = FnbColors.TextPrimary,
                        )
                        Text(
                            text = "$filledCount / $totalCount diisi",
                            fontSize = 12.sp,
                            fontWeight = FontWeight.SemiBold,
                            color = FnbColors.PrimaryBlue,
                        )
                    }
                    LinearProgressIndicator(
                        progress = { progress },
                        color = FnbColors.PrimaryBlue,
                        trackColor = FnbColors.SoftBlueTint,
                        modifier = Modifier.fillMaxWidth().height(7.dp),
                    )
                    Text(
                        text = "Masukkan jumlah fisik aktual di gudang/bar. Sistem menyembunyikan stok teoritis selama hitung buta agar akurat.",
                        fontSize = 12.sp,
                        color = FnbColors.TextSecondary,
                    )

                    OutlinedTextField(
                        value = uiState.searchQuery,
                        onValueChange = onSearchChanged,
                        leadingIcon = { Icon(Icons.Default.Search, contentDescription = null) },
                        placeholder = { Text("Cari nama bahan baku...") },
                        singleLine = true,
                        shape = RoundedCornerShape(12.dp),
                        modifier = Modifier.fillMaxWidth(),
                    )

                    Row(
                        modifier = Modifier
                            .fillMaxWidth()
                            .horizontalScroll(rememberScrollState()),
                        horizontalArrangement = Arrangement.spacedBy(8.dp),
                    ) {
                        categories.forEach { cat ->
                            FilterChip(
                                selected = uiState.selectedCategory == cat,
                                onClick = { onCategorySelected(cat) },
                                label = { Text(cat, fontSize = 12.sp) },
                            )
                        }
                    }
                }
            }
        }

        if (filteredIngredients.isEmpty()) {
            item {
                Surface(
                    color = FnbColors.SurfaceWhite,
                    shape = RoundedCornerShape(14.dp),
                    modifier = Modifier.fillMaxWidth(),
                ) {
                    Text(
                        text = "Tidak ada bahan baku sesuai pencarian.",
                        fontSize = 13.sp,
                        color = FnbColors.TextMuted,
                        modifier = Modifier.padding(20.dp),
                    )
                }
            }
        } else {
            items(filteredIngredients, key = { it.id }) { ingredient ->
                val countValue = uiState.physicalCountsInput[ingredient.id].orEmpty()
                Surface(
                    color = FnbColors.SurfaceWhite,
                    shape = RoundedCornerShape(14.dp),
                    border = BorderStroke(
                        1.dp,
                        if (countValue.isNotBlank()) FnbColors.PrimaryBlue else FnbColors.BorderSlate,
                    ),
                    modifier = Modifier.fillMaxWidth(),
                ) {
                    Row(
                        modifier = Modifier
                            .fillMaxWidth()
                            .padding(horizontal = 14.dp, vertical = 12.dp),
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.spacedBy(10.dp),
                    ) {
                        Column(modifier = Modifier.weight(1f)) {
                            Text(
                                text = ingredient.name,
                                fontSize = 14.sp,
                                fontWeight = FontWeight.Bold,
                                color = FnbColors.TextPrimary,
                                maxLines = 2,
                                overflow = TextOverflow.Ellipsis,
                            )
                            Text(
                                text = "${ingredient.category} • Satuan: ${ingredient.unit}",
                                fontSize = 12.sp,
                                color = FnbColors.TextSecondary,
                            )
                        }
                        OutlinedTextField(
                            value = countValue,
                            onValueChange = { onCountChanged(ingredient.id, it) },
                            label = { Text("Fisik (${ingredient.unit})") },
                            singleLine = true,
                            keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Decimal),
                            shape = RoundedCornerShape(10.dp),
                            modifier = Modifier.width(126.dp),
                        )
                    }
                }
            }
        }

        // Submit Form Section
        item {
            Surface(
                color = FnbColors.SurfaceWhite,
                shape = RoundedCornerShape(16.dp),
                border = BorderStroke(1.dp, FnbColors.BorderSlate),
                modifier = Modifier.fillMaxWidth(),
            ) {
                Column(
                    modifier = Modifier.padding(16.dp),
                    verticalArrangement = Arrangement.spacedBy(12.dp),
                ) {
                    Text(
                        text = "Konfirmasi Pengiriman ${uiState.activePhase.label}",
                        fontSize = 15.sp,
                        fontWeight = FontWeight.Bold,
                        color = FnbColors.TextPrimary,
                    )

                    OutlinedTextField(
                        value = uiState.digitalSignature,
                        onValueChange = onSignatureChanged,
                        label = { Text("Nama Pemeriksa / TTD Digital") },
                        singleLine = true,
                        shape = RoundedCornerShape(12.dp),
                        modifier = Modifier.fillMaxWidth(),
                    )

                    OutlinedTextField(
                        value = uiState.notes,
                        onValueChange = onNotesChanged,
                        label = { Text("Catatan Opname (Opsional)") },
                        minLines = 2,
                        maxLines = 3,
                        shape = RoundedCornerShape(12.dp),
                        modifier = Modifier.fillMaxWidth(),
                    )

                    if (uiState.pageData?.canAutoApprove == true) {
                        Row(
                            modifier = Modifier.fillMaxWidth(),
                            horizontalArrangement = Arrangement.SpaceBetween,
                            verticalAlignment = Alignment.CenterVertically,
                        ) {
                            Column(modifier = Modifier.weight(1f)) {
                                Text(
                                    text = "Langsung Setujui (Auto-Approve)",
                                    fontSize = 13.sp,
                                    fontWeight = FontWeight.SemiBold,
                                    color = FnbColors.TextPrimary,
                                )
                                Text(
                                    text = "Stok langsung disesuaikan tanpa menunggu persetujuan.",
                                    fontSize = 11.sp,
                                    color = FnbColors.TextSecondary,
                                )
                            }
                            Switch(
                                checked = uiState.autoApprove,
                                onCheckedChange = onAutoApproveChanged,
                                colors = SwitchDefaults.colors(checkedTrackColor = FnbColors.PrimaryBlue),
                            )
                        }
                    }

                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.spacedBy(10.dp),
                    ) {
                        FnbOutlinedButton(
                            text = "Reset Input",
                            onClick = onClear,
                            modifier = Modifier.weight(0.35f),
                        )
                        FnbPrimaryButton(
                            text = "Kirim ${uiState.activePhase.label} ($filledCount)",
                            onClick = onSubmit,
                            loading = uiState.isSubmitting,
                            enabled = filledCount > 0,
                            modifier = Modifier.weight(0.65f),
                        )
                    }
                }
            }
            Spacer(modifier = Modifier.height(16.dp))
        }
    }
}

@Composable
private fun OpnameHistoryContent(
    opnames: List<StockOpnameRecord>,
    canApprove: Boolean,
    reviewingOpnameId: String?,
    bottomBarClearance: Dp,
    onReview: (opnameId: String, approve: Boolean) -> Unit,
) {
    if (opnames.isEmpty()) {
        Box(
            modifier = Modifier.fillMaxSize().padding(24.dp),
            contentAlignment = Alignment.Center,
        ) {
            Text(
                text = "Belum ada riwayat Stock Opname.",
                fontSize = 14.sp,
                color = FnbColors.TextMuted,
            )
        }
        return
    }

    LazyColumn(
        modifier = Modifier.fillMaxSize(),
        contentPadding = PaddingValues(
            start = 14.dp,
            end = 14.dp,
            top = 14.dp,
            bottom = 14.dp + bottomBarClearance,
        ),
        verticalArrangement = Arrangement.spacedBy(10.dp),
    ) {
        items(opnames, key = { it.id }) { rec ->
            val (statusBg, statusTextColor, statusLabel) = when (rec.status.lowercase()) {
                "approved" -> Triple(FnbColors.SoftGreenBg, FnbColors.SuccessGreen, "Disetujui")
                "rejected" -> Triple(FnbColors.SoftRedBg, FnbColors.DangerRed, "Ditolak")
                else -> Triple(FnbColors.SoftAmberBg, FnbColors.WarningAmber, "Menunggu Approval")
            }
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
                        Column(modifier = Modifier.weight(1f)) {
                            Text(
                                text = "#${rec.opnameNo}",
                                fontSize = 14.sp,
                                fontWeight = FontWeight.Bold,
                                color = FnbColors.TextPrimary,
                            )
                            Text(
                                text = formatIsoToWibDateTime(rec.createdAt),
                                fontSize = 11.sp,
                                color = FnbColors.TextSecondary,
                            )
                        }
                        Row(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                            FnbStatusBadge(
                                text = rec.phase.label,
                                backgroundColor = FnbColors.SoftBlueTint,
                                textColor = FnbColors.PrimaryBlueDark,
                            )
                            FnbStatusBadge(
                                text = statusLabel,
                                backgroundColor = statusBg,
                                textColor = statusTextColor,
                            )
                        }
                    }

                    HorizontalDivider(color = FnbColors.DividerSlate)

                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.SpaceBetween,
                    ) {
                        Text(
                            text = "Pemeriksa: ${rec.submittedByName}",
                            fontSize = 12.sp,
                            color = FnbColors.TextSecondary,
                        )
                        Text(
                            text = "Selisih Nilai: ${formatRupiah(rec.totalVarianceAmount)}",
                            fontSize = 12.sp,
                            fontWeight = FontWeight.Bold,
                            color = if (rec.totalVarianceAmount == 0L) FnbColors.SuccessGreen else FnbColors.WarningAmber,
                        )
                    }

                    rec.notes?.takeIf { it.isNotBlank() }?.let { note ->
                        Text(
                            text = "Catatan: $note",
                            fontSize = 12.sp,
                            color = FnbColors.TextSecondary,
                        )
                    }

                    if (canApprove && rec.status.equals("pending", ignoreCase = true)) {
                        val isBusy = reviewingOpnameId == rec.id
                        Row(
                            modifier = Modifier.fillMaxWidth(),
                            horizontalArrangement = Arrangement.spacedBy(10.dp),
                        ) {
                            FnbOutlinedButton(
                                text = "Tolak",
                                onClick = { onReview(rec.id, false) },
                                enabled = !isBusy,
                                accentColor = FnbColors.DangerRed,
                                modifier = Modifier.weight(1f),
                            )
                            FnbPrimaryButton(
                                text = "Setujui",
                                onClick = { onReview(rec.id, true) },
                                loading = isBusy,
                                containerColor = FnbColors.SuccessGreen,
                                modifier = Modifier.weight(1f),
                            )
                        }
                    }
                }
            }
        }
    }
}
