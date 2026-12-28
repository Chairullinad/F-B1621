package kmpl.fnb1621.pos.presentation.opname

import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.gestures.detectDragGestures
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
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.BasicTextField
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.History
import androidx.compose.material.icons.filled.Inventory
import androidx.compose.material.icons.filled.Refresh
import androidx.compose.material.icons.filled.Search
import androidx.compose.material.icons.outlined.DeleteSweep
import androidx.compose.material.icons.outlined.VisibilityOff
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.FilterChip
import androidx.compose.material3.FilterChipDefaults
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.OutlinedTextFieldDefaults
import androidx.compose.material3.Surface
import androidx.compose.material3.Switch
import androidx.compose.material3.SwitchDefaults
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateListOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.SolidColor
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.StrokeJoin
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.style.TextAlign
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
    initialPhase: OpnamePhase = OpnamePhase.GENERAL,
    viewModel: OpnameViewModel,
    onBack: () -> Unit,
    showTopBar: Boolean = true,
    bottomBarClearance: Dp = 0.dp,
    onOpenWaste: (() -> Unit)? = null,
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
                subtitle = "Mode Blind Count",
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

        // Kontrol tunggal Stock Opname: Hitung Fisik (Blind Count), Riwayat, & Pintasan Waste
        Surface(
            color = FnbColors.SurfaceWhite,
            border = BorderStroke(1.dp, FnbColors.BorderSlate),
            modifier = Modifier.fillMaxWidth(),
        ) {
            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .horizontalScroll(rememberScrollState())
                    .padding(horizontal = 12.dp, vertical = 8.dp),
                horizontalArrangement = Arrangement.spacedBy(8.dp),
                verticalAlignment = Alignment.CenterVertically,
            ) {
                FilterChip(
                    selected = uiState.activeTab == OpnameTab.INPUT,
                    onClick = { viewModel.selectTab(OpnameTab.INPUT) },
                    leadingIcon = {
                        Icon(Icons.Default.Inventory, contentDescription = null, modifier = Modifier.size(16.dp))
                    },
                    label = {
                        Text(
                            text = "Hitung Fisik ($filledCount/$totalCount)",
                            fontSize = 12.sp,
                            fontWeight = if (uiState.activeTab == OpnameTab.INPUT) FontWeight.Bold else FontWeight.Medium,
                        )
                    },
                    colors = FilterChipDefaults.filterChipColors(
                        selectedContainerColor = FnbColors.PrimaryBlue,
                        selectedLabelColor = Color.White,
                        selectedLeadingIconColor = Color.White,
                    ),
                )

                FilterChip(
                    selected = uiState.activeTab == OpnameTab.HISTORY,
                    onClick = { viewModel.selectTab(OpnameTab.HISTORY) },
                    leadingIcon = {
                        Icon(Icons.Default.History, contentDescription = null, modifier = Modifier.size(16.dp))
                    },
                    label = { Text("Riwayat (${pageData?.opnames?.size ?: 0})", fontSize = 12.sp) },
                    colors = FilterChipDefaults.filterChipColors(
                        selectedContainerColor = FnbColors.SoftBlueTint,
                        selectedLabelColor = FnbColors.PrimaryBlueDark,
                        selectedLeadingIconColor = FnbColors.PrimaryBlueDark,
                    ),
                )

                if (onOpenWaste != null) {
                    FilterChip(
                        selected = false,
                        onClick = onOpenWaste,
                        leadingIcon = {
                            Icon(Icons.Outlined.DeleteSweep, contentDescription = null, modifier = Modifier.size(16.dp))
                        },
                        label = { Text("Barang Rusak", fontSize = 12.sp) },
                        colors = FilterChipDefaults.filterChipColors(
                            containerColor = FnbColors.SoftRedBg,
                            labelColor = FnbColors.DangerRed,
                            iconColor = FnbColors.DangerRed,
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
    val signatureStrokes = remember { mutableStateListOf<List<Offset>>() }
    var signatureError by remember { mutableStateOf<String?>(null) }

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
        // Banner Mode Blind Count (Gambar 6)
        item {
            val isDark = FnbColors.isDark
            val amberTitleColor = if (isDark) Color(0xFFFDE68A) else Color(0xFF78350F)
            val amberSubColor = if (isDark) Color(0xFFFCD34D) else Color(0xFF92400E)
            Surface(
                color = FnbColors.SoftAmberBg,
                shape = RoundedCornerShape(14.dp),
                border = BorderStroke(1.dp, FnbColors.WarningAmber.copy(alpha = 0.45f)),
                modifier = Modifier.fillMaxWidth(),
            ) {
                Row(
                    modifier = Modifier.padding(horizontal = 14.dp, vertical = 12.dp),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(10.dp),
                ) {
                    Icon(
                        imageVector = Icons.Outlined.VisibilityOff,
                        contentDescription = null,
                        tint = amberTitleColor,
                        modifier = Modifier.size(22.dp),
                    )
                    Column(modifier = Modifier.weight(1f)) {
                        Text(
                            text = "Mode Blind Count",
                            fontSize = 14.sp,
                            fontWeight = FontWeight.Bold,
                            color = amberTitleColor,
                        )
                        Text(
                            text = "Stok sistem disembunyikan",
                            fontSize = 12.sp,
                            color = amberSubColor,
                        )
                    }
                    FnbStatusBadge(
                        text = "$filledCount/$totalCount",
                        backgroundColor = if (isDark) FnbColors.SurfaceMuted else Color.White,
                        textColor = amberTitleColor,
                    )
                }
            }
        }

        // Filter & Pencarian ringkas
        if (categories.size > 2 || uiState.searchQuery.isNotBlank() || totalCount > 6) {
            item {
                Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                    OutlinedTextField(
                        value = uiState.searchQuery,
                        onValueChange = onSearchChanged,
                        leadingIcon = { Icon(Icons.Default.Search, contentDescription = null) },
                        placeholder = { Text("Cari bahan baku...") },
                        singleLine = true,
                        shape = RoundedCornerShape(12.dp),
                        colors = OutlinedTextFieldDefaults.colors(
                            focusedContainerColor = FnbColors.SurfaceWhite,
                            unfocusedContainerColor = FnbColors.SurfaceWhite,
                        ),
                        modifier = Modifier.fillMaxWidth(),
                    )
                    if (categories.size > 2) {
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
        }

        // Card Tabel Blind Count (BAHAN BAKU | SAT | FISIK) sesuai Gambar 6
        item {
            Surface(
                color = FnbColors.SurfaceWhite,
                shape = RoundedCornerShape(16.dp),
                border = BorderStroke(1.dp, FnbColors.BorderSlate),
                modifier = Modifier.fillMaxWidth(),
            ) {
                Column(modifier = Modifier.fillMaxWidth()) {
                    // Header Kolom Tabel
                    Row(
                        modifier = Modifier
                            .fillMaxWidth()
                            .padding(horizontal = 16.dp, vertical = 12.dp),
                        verticalAlignment = Alignment.CenterVertically,
                    ) {
                        Text(
                            text = "BAHAN BAKU",
                            fontSize = 11.sp,
                            fontWeight = FontWeight.Bold,
                            letterSpacing = 0.6.sp,
                            color = FnbColors.TextSecondary,
                            modifier = Modifier.weight(1f),
                        )
                        Text(
                            text = "SAT",
                            fontSize = 11.sp,
                            fontWeight = FontWeight.Bold,
                            letterSpacing = 0.6.sp,
                            color = FnbColors.TextSecondary,
                            textAlign = TextAlign.Center,
                            modifier = Modifier.width(56.dp),
                        )
                        Text(
                            text = "FISIK",
                            fontSize = 11.sp,
                            fontWeight = FontWeight.Bold,
                            letterSpacing = 0.6.sp,
                            color = FnbColors.TextSecondary,
                            textAlign = TextAlign.End,
                            modifier = Modifier.width(120.dp),
                        )
                    }
                    HorizontalDivider(color = FnbColors.BorderSlate)

                    if (filteredIngredients.isEmpty()) {
                        Text(
                            text = "Tidak ada bahan baku sesuai pencarian.",
                            fontSize = 13.sp,
                            color = FnbColors.TextMuted,
                            modifier = Modifier.padding(18.dp),
                        )
                    } else {
                        filteredIngredients.forEachIndexed { index, ingredient ->
                            val countValue = uiState.physicalCountsInput[ingredient.id].orEmpty()
                            Row(
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .padding(horizontal = 16.dp, vertical = 10.dp),
                                verticalAlignment = Alignment.CenterVertically,
                                horizontalArrangement = Arrangement.spacedBy(8.dp),
                            ) {
                                Column(modifier = Modifier.weight(1f)) {
                                    Text(
                                        text = ingredient.name,
                                        fontSize = 14.sp,
                                        fontWeight = FontWeight.SemiBold,
                                        color = FnbColors.TextPrimary,
                                        maxLines = 2,
                                        overflow = TextOverflow.Ellipsis,
                                    )
                                }
                                Text(
                                    text = ingredient.unit,
                                    fontSize = 13.sp,
                                    color = FnbColors.TextSecondary,
                                    textAlign = TextAlign.Center,
                                    modifier = Modifier.width(56.dp),
                                )
                                CompactDecimalCellInput(
                                    value = countValue,
                                    onValueChange = { onCountChanged(ingredient.id, it) },
                                    modifier = Modifier.width(120.dp),
                                )
                            }
                            if (index < filteredIngredients.lastIndex) {
                                HorizontalDivider(
                                    color = FnbColors.DividerSlate,
                                    modifier = Modifier.padding(horizontal = 16.dp),
                                )
                            }
                        }
                    }
                }
            }
        }

        // Card Konfirmasi: Nama Pemeriksa + TTD Digital Canvas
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
                        text = "Nama Pemeriksa",
                        fontSize = 12.sp,
                        fontWeight = FontWeight.SemiBold,
                        color = FnbColors.TextSecondary,
                    )
                    OutlinedTextField(
                        value = uiState.digitalSignature,
                        onValueChange = onSignatureChanged,
                        placeholder = { Text("Masukkan nama pemeriksa...") },
                        singleLine = true,
                        shape = RoundedCornerShape(12.dp),
                        modifier = Modifier.fillMaxWidth(),
                    )

                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.SpaceBetween,
                        verticalAlignment = Alignment.CenterVertically,
                    ) {
                        Text(
                            text = "TTD Digital (wajib)",
                            fontSize = 12.sp,
                            fontWeight = FontWeight.SemiBold,
                            color = FnbColors.TextSecondary,
                        )
                        if (signatureStrokes.isNotEmpty()) {
                            Text(
                                text = "Hapus TTD",
                                fontSize = 12.sp,
                                fontWeight = FontWeight.SemiBold,
                                color = FnbColors.DangerRed,
                                modifier = Modifier
                                    .clip(RoundedCornerShape(6.dp))
                                    .clickable {
                                        signatureStrokes.clear()
                                        signatureError = null
                                    }
                                    .padding(horizontal = 8.dp, vertical = 4.dp),
                            )
                        }
                    }

                    DigitalSignaturePad(
                        strokes = signatureStrokes,
                        onStrokeAdded = { stroke ->
                            signatureStrokes.add(stroke)
                            signatureError = null
                        },
                        onStrokeUpdated = { stroke ->
                            if (signatureStrokes.isEmpty()) {
                                signatureStrokes.add(stroke)
                            } else {
                                signatureStrokes[signatureStrokes.lastIndex] = stroke
                            }
                            signatureError = null
                        },
                    )

                    signatureError?.let { err ->
                        Text(
                            text = err,
                            fontSize = 12.sp,
                            fontWeight = FontWeight.Medium,
                            color = FnbColors.DangerRed,
                        )
                    }

                    OutlinedTextField(
                        value = uiState.notes,
                        onValueChange = onNotesChanged,
                        label = { Text("Catatan Opname (Opsional)") },
                        minLines = 1,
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
                }
            }
        }

        // Tombol Hijau Full Width: Submit Stock Opname (Gambar 6)
        item {
            Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                FnbPrimaryButton(
                    text = "Submit Stock Opname",
                    onClick = {
                        when {
                            uiState.digitalSignature.trim().length < 2 -> {
                                signatureError = "Nama pemeriksa wajib diisi minimal 2 karakter."
                            }
                            signatureStrokes.isEmpty() -> {
                                signatureError = "Mohon tanda tangan pada kotak TTD Digital terlebih dahulu."
                            }
                            else -> {
                                signatureError = null
                                onSubmit()
                            }
                        }
                    },
                    loading = uiState.isSubmitting,
                    enabled = filledCount > 0,
                    containerColor = FnbColors.SuccessGreen,
                    modifier = Modifier.fillMaxWidth(),
                )
                if (filledCount > 0) {
                    FnbOutlinedButton(
                        text = "Reset Input Fisik ($filledCount)",
                        onClick = {
                            signatureStrokes.clear()
                            signatureError = null
                            onClear()
                        },
                        modifier = Modifier.fillMaxWidth(),
                    )
                }
            }
            Spacer(modifier = Modifier.height(10.dp))
        }
    }
}

@Composable
private fun CompactDecimalCellInput(
    value: String,
    onValueChange: (String) -> Unit,
    modifier: Modifier = Modifier,
) {
    val hasValue = value.isNotBlank()
    Box(
        modifier = modifier
            .height(44.dp)
            .clip(RoundedCornerShape(10.dp))
            .background(FnbColors.SurfaceMuted)
            .border(
                width = 1.dp,
                color = if (hasValue) FnbColors.PrimaryBlue else FnbColors.BorderSlate,
                shape = RoundedCornerShape(10.dp),
            )
            .padding(horizontal = 12.dp),
        contentAlignment = Alignment.CenterEnd,
    ) {
        if (value.isEmpty()) {
            Text(
                text = "0",
                fontSize = 14.sp,
                color = FnbColors.TextMuted,
                textAlign = TextAlign.End,
                modifier = Modifier.fillMaxWidth(),
            )
        }
        BasicTextField(
            value = value,
            onValueChange = onValueChange,
            singleLine = true,
            keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Decimal),
            cursorBrush = SolidColor(FnbColors.PrimaryBlue),
            textStyle = TextStyle(
                fontSize = 14.sp,
                fontWeight = FontWeight.SemiBold,
                color = FnbColors.TextPrimary,
                textAlign = TextAlign.End,
            ),
            modifier = Modifier.fillMaxWidth(),
        )
    }
}

@Composable
private fun DigitalSignaturePad(
    strokes: List<List<Offset>>,
    onStrokeAdded: (List<Offset>) -> Unit,
    onStrokeUpdated: (List<Offset>) -> Unit,
) {
    var activePoints by remember { mutableStateOf<List<Offset>>(emptyList()) }

    val stripeColor = FnbColors.BorderSlate.copy(alpha = 0.45f)
    val inkColor = FnbColors.TextPrimary

    Box(
        modifier = Modifier
            .fillMaxWidth()
            .height(118.dp)
            .clip(RoundedCornerShape(12.dp))
            .background(FnbColors.SurfaceMuted)
            .border(
                width = 1.dp,
                color = if (strokes.isNotEmpty()) FnbColors.PrimaryBlue.copy(alpha = 0.6f) else FnbColors.BorderSlate,
                shape = RoundedCornerShape(12.dp),
            )
            .pointerInput(Unit) {
                detectDragGestures(
                    onDragStart = { startOffset ->
                        val initial = listOf(startOffset)
                        activePoints = initial
                        onStrokeAdded(initial)
                    },
                    onDrag = { change, _ ->
                        change.consume()
                        val updated = activePoints + change.position
                        activePoints = updated
                        onStrokeUpdated(updated)
                    },
                    onDragEnd = {
                        activePoints = emptyList()
                    },
                    onDragCancel = {
                        activePoints = emptyList()
                    },
                )
            },
        contentAlignment = Alignment.Center,
    ) {
        Canvas(modifier = Modifier.fillMaxSize()) {
            // Pola garis diagonal halus di latar area tanda tangan
            val step = 28.dp.toPx()
            val w = size.width
            val h = size.height
            var x = -h
            while (x < w + h) {
                drawLine(
                    color = stripeColor,
                    start = Offset(x, h),
                    end = Offset(x + h, 0f),
                    strokeWidth = 6.dp.toPx(),
                )
                x += step
            }

            // Garis tanda tangan pengguna
            strokes.forEach { pts ->
                if (pts.size >= 2) {
                    val path = Path().apply {
                        moveTo(pts.first().x, pts.first().y)
                        for (i in 1 until pts.size) {
                            lineTo(pts[i].x, pts[i].y)
                        }
                    }
                    drawPath(
                        path = path,
                        color = inkColor,
                        style = Stroke(
                            width = 3.dp.toPx(),
                            cap = StrokeCap.Round,
                            join = StrokeJoin.Round,
                        ),
                    )
                } else if (pts.size == 1) {
                    drawCircle(
                        color = inkColor,
                        radius = 2.dp.toPx(),
                        center = pts.first(),
                    )
                }
            }
        }

        if (strokes.isEmpty()) {
            Text(
                text = "Sentuh untuk tanda tangan",
                fontSize = 13.sp,
                color = FnbColors.TextMuted,
            )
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
