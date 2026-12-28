package kmpl.fnb1621.pos.presentation.waste

import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.background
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
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.KeyboardArrowDown
import androidx.compose.material.icons.filled.Refresh
import androidx.compose.material.icons.filled.Search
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
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.compose.ui.window.Dialog
import kmpl.fnb1621.pos.core.designsystem.FnbColors
import kmpl.fnb1621.pos.core.designsystem.FnbMessageBanner
import kmpl.fnb1621.pos.core.designsystem.FnbOutlinedButton
import kmpl.fnb1621.pos.core.designsystem.FnbPrimaryButton
import kmpl.fnb1621.pos.core.designsystem.FnbStatusBadge
import kmpl.fnb1621.pos.core.designsystem.FnbTopAppBar
import kmpl.fnb1621.pos.core.util.formatIsoToWibDateTime
import kmpl.fnb1621.pos.core.util.formatRupiah
import kmpl.fnb1621.pos.domain.model.IngredientItem
import kmpl.fnb1621.pos.domain.model.WasteReason
import kotlin.math.roundToLong

@Composable
fun WasteScreen(
    viewModel: WasteViewModel,
    onBack: () -> Unit,
    showTopBar: Boolean = true,
    bottomBarClearance: Dp = 0.dp,
) {
    val uiState by viewModel.uiState.collectAsState()
    val pageData = uiState.pageData
    val ingredients = pageData?.ingredients.orEmpty()
    val logs = pageData?.wasteLogs.orEmpty()
    var showIngredientPicker by remember { mutableStateOf(false) }

    val selectedIngredient = uiState.selectedIngredient
    val qtyVal = uiState.qtyInput.replace(',', '.').toDoubleOrNull() ?: 0.0
    val estimatedLoss = if (selectedIngredient != null && qtyVal > 0.0) {
        (qtyVal * selectedIngredient.unitCost.toDouble()).roundToLong()
    } else 0L

    Column(
        modifier = Modifier
            .fillMaxSize()
            .background(FnbColors.PageBackground),
    ) {
        if (showTopBar) {
            FnbTopAppBar(
                title = "Barang Rusak (Waste)",
                subtitle = "Catat bahan baku rusak / kedaluwarsa & potong stok otomatis",
                onBack = onBack,
                actions = {
                    IconButton(
                        onClick = viewModel::loadData,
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

        if (uiState.isLoading && pageData == null) {
            Box(modifier = Modifier.fillMaxSize(), contentAlignment = Alignment.Center) {
                CircularProgressIndicator(color = FnbColors.PrimaryBlue)
            }
            return@Column
        }

        LazyColumn(
            modifier = Modifier.fillMaxSize(),
            contentPadding = PaddingValues(
                start = 16.dp,
                end = 16.dp,
                top = 16.dp,
                bottom = 16.dp + bottomBarClearance,
            ),
            verticalArrangement = Arrangement.spacedBy(12.dp),
        ) {
            uiState.feedbackMessage?.let { msg ->
                item {
                    FnbMessageBanner(
                        message = msg,
                        isError = uiState.isError,
                        onDismiss = viewModel::clearFeedback,
                    )
                }
            }

            // Form Pencatatan Barang Rusak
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
                            text = "Catat Barang Rusak Baru",
                            fontSize = 15.sp,
                            fontWeight = FontWeight.Bold,
                            color = FnbColors.TextPrimary,
                        )

                        // Selector Bahan Baku
                        Surface(
                            color = FnbColors.SoftBlueTint,
                            shape = RoundedCornerShape(12.dp),
                            border = BorderStroke(1.dp, FnbColors.SoftBlueBorder),
                            modifier = Modifier
                                .fillMaxWidth()
                                .clickable { showIngredientPicker = true },
                        ) {
                            Row(
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .padding(horizontal = 14.dp, vertical = 12.dp),
                                verticalAlignment = Alignment.CenterVertically,
                                horizontalArrangement = Arrangement.SpaceBetween,
                            ) {
                                Column(modifier = Modifier.weight(1f)) {
                                    Text(
                                        text = "Bahan Baku Terpilih",
                                        fontSize = 11.sp,
                                        color = FnbColors.TextSecondary,
                                    )
                                    Text(
                                        text = selectedIngredient?.name ?: "Pilih Bahan Baku...",
                                        fontSize = 15.sp,
                                        fontWeight = FontWeight.Bold,
                                        color = FnbColors.PrimaryBlueDark,
                                    )
                                    if (selectedIngredient != null) {
                                        Text(
                                            text = "Stok sistem: ${selectedIngredient.currentStock} ${selectedIngredient.unit} • HPP: ${formatRupiah(selectedIngredient.unitCost)}/${selectedIngredient.unit}",
                                            fontSize = 11.sp,
                                            color = FnbColors.TextSecondary,
                                        )
                                    }
                                }
                                Icon(
                                    imageVector = Icons.Default.KeyboardArrowDown,
                                    contentDescription = "Pilih",
                                    tint = FnbColors.PrimaryBlueDark,
                                )
                            }
                        }

                        OutlinedTextField(
                            value = uiState.qtyInput,
                            onValueChange = viewModel::onQtyChanged,
                            label = {
                                Text("Kuantitas Rusak (${selectedIngredient?.unit ?: "satuan"})")
                            },
                            singleLine = true,
                            keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Decimal),
                            shape = RoundedCornerShape(12.dp),
                            modifier = Modifier.fillMaxWidth(),
                        )

                        Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
                            Text(
                                text = "Alasan Kerusakan",
                                fontSize = 12.sp,
                                fontWeight = FontWeight.SemiBold,
                                color = FnbColors.TextSecondary,
                            )
                            Row(
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .horizontalScroll(rememberScrollState()),
                                horizontalArrangement = Arrangement.spacedBy(8.dp),
                            ) {
                                WasteReason.entries.forEach { reason ->
                                    FilterChip(
                                        selected = uiState.selectedReason == reason,
                                        onClick = { viewModel.selectReason(reason) },
                                        label = { Text(reason.label, fontSize = 12.sp) },
                                        colors = FilterChipDefaults.filterChipColors(
                                            selectedContainerColor = FnbColors.DangerRed,
                                            selectedLabelColor = Color.White,
                                        ),
                                    )
                                }
                            }
                        }

                        OutlinedTextField(
                            value = uiState.notes,
                            onValueChange = viewModel::onNotesChanged,
                            label = { Text("Keterangan Tambahan (Opsional)") },
                            placeholder = { Text("Misal: Tumpah saat prep bar shift pagi") },
                            minLines = 2,
                            maxLines = 3,
                            shape = RoundedCornerShape(12.dp),
                            modifier = Modifier.fillMaxWidth(),
                        )

                        if (estimatedLoss > 0L) {
                            Surface(
                                color = FnbColors.SoftRedBg,
                                shape = RoundedCornerShape(10.dp),
                                modifier = Modifier.fillMaxWidth(),
                            ) {
                                Row(
                                    modifier = Modifier.padding(horizontal = 12.dp, vertical = 8.dp),
                                    horizontalArrangement = Arrangement.SpaceBetween,
                                ) {
                                    Text(
                                        text = "Estimasi Nilai Kerugian HPP",
                                        fontSize = 12.sp,
                                        color = FnbColors.DangerRed,
                                        fontWeight = FontWeight.Medium,
                                    )
                                    Text(
                                        text = formatRupiah(estimatedLoss),
                                        fontSize = 13.sp,
                                        fontWeight = FontWeight.Bold,
                                        color = FnbColors.DangerRed,
                                    )
                                }
                            }
                        }

                        FnbPrimaryButton(
                            text = "Simpan Pencatatan Barang Rusak",
                            onClick = viewModel::submitWaste,
                            loading = uiState.isSubmitting,
                            enabled = selectedIngredient != null && qtyVal > 0.0,
                            containerColor = FnbColors.DangerRed,
                            modifier = Modifier.fillMaxWidth(),
                        )
                    }
                }
            }

            // Header Riwayat
            item {
                Text(
                    text = "Riwayat Barang Rusak (${logs.size})",
                    fontSize = 15.sp,
                    fontWeight = FontWeight.Bold,
                    color = FnbColors.TextPrimary,
                    modifier = Modifier.padding(top = 4.dp),
                )
            }

            if (logs.isEmpty()) {
                item {
                    Surface(
                        color = FnbColors.SurfaceWhite,
                        shape = RoundedCornerShape(14.dp),
                        modifier = Modifier.fillMaxWidth(),
                    ) {
                        Text(
                            text = "Belum ada catatan barang rusak.",
                            fontSize = 13.sp,
                            color = FnbColors.TextMuted,
                            modifier = Modifier.padding(20.dp),
                        )
                    }
                }
            } else {
                items(logs, key = { it.id }) { log ->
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
                                    text = log.ingredientName,
                                    fontSize = 14.sp,
                                    fontWeight = FontWeight.Bold,
                                    color = FnbColors.TextPrimary,
                                    modifier = Modifier.weight(1f),
                                )
                                FnbStatusBadge(
                                    text = log.reason,
                                    backgroundColor = FnbColors.SoftRedBg,
                                    textColor = FnbColors.DangerRed,
                                )
                            }

                            Row(
                                modifier = Modifier.fillMaxWidth(),
                                horizontalArrangement = Arrangement.SpaceBetween,
                            ) {
                                Text(
                                    text = "Qty: ${log.qty} ${log.unit}",
                                    fontSize = 13.sp,
                                    fontWeight = FontWeight.SemiBold,
                                    color = FnbColors.TextPrimary,
                                )
                                Text(
                                    text = formatRupiah(log.costAmount),
                                    fontSize = 13.sp,
                                    fontWeight = FontWeight.Bold,
                                    color = FnbColors.DangerRed,
                                )
                            }

                            log.notes?.takeIf { it.isNotBlank() }?.let { note ->
                                Text(
                                    text = "Catatan: $note",
                                    fontSize = 12.sp,
                                    color = FnbColors.TextSecondary,
                                )
                            }

                            HorizontalDivider(color = FnbColors.DividerSlate)

                            Text(
                                text = "Dicatat oleh ${log.recordedByName} • ${formatIsoToWibDateTime(log.createdAt)}",
                                fontSize = 11.sp,
                                color = FnbColors.TextMuted,
                            )
                        }
                    }
                }
            }

            item { Spacer(modifier = Modifier.height(16.dp)) }
        }
    }

    if (showIngredientPicker) {
        IngredientPickerDialog(
            ingredients = ingredients,
            searchQuery = uiState.searchIngredient,
            onSearchChanged = viewModel::onSearchIngredientChanged,
            selectedId = selectedIngredient?.id,
            onSelect = { item ->
                viewModel.selectIngredient(item)
                showIngredientPicker = false
            },
            onDismiss = { showIngredientPicker = false },
        )
    }
}

@Composable
private fun IngredientPickerDialog(
    ingredients: List<IngredientItem>,
    searchQuery: String,
    onSearchChanged: (String) -> Unit,
    selectedId: String?,
    onSelect: (IngredientItem) -> Unit,
    onDismiss: () -> Unit,
) {
    val filtered = remember(ingredients, searchQuery) {
        val q = searchQuery.trim()
        if (q.isEmpty()) ingredients
        else ingredients.filter {
            it.name.contains(q, ignoreCase = true) ||
                it.category.contains(q, ignoreCase = true)
        }
    }

    Dialog(onDismissRequest = onDismiss) {
        Surface(
            color = FnbColors.SurfaceWhite,
            shape = RoundedCornerShape(18.dp),
            modifier = Modifier
                .fillMaxWidth()
                .heightIn(max = 580.dp),
        ) {
            Column(
                modifier = Modifier.padding(16.dp),
                verticalArrangement = Arrangement.spacedBy(10.dp),
            ) {
                Text(
                    text = "Pilih Bahan Baku",
                    fontSize = 17.sp,
                    fontWeight = FontWeight.Bold,
                    color = FnbColors.TextPrimary,
                )
                OutlinedTextField(
                    value = searchQuery,
                    onValueChange = onSearchChanged,
                    leadingIcon = { Icon(Icons.Default.Search, contentDescription = null) },
                    placeholder = { Text("Cari bahan baku...") },
                    singleLine = true,
                    shape = RoundedCornerShape(12.dp),
                    modifier = Modifier.fillMaxWidth(),
                )
                LazyColumn(
                    modifier = Modifier.weight(1f, fill = false),
                    verticalArrangement = Arrangement.spacedBy(6.dp),
                ) {
                    items(filtered, key = { it.id }) { item ->
                        val isSelected = item.id == selectedId
                        Surface(
                            color = if (isSelected) FnbColors.SoftBlueTint else FnbColors.SurfaceMuted,
                            shape = RoundedCornerShape(10.dp),
                            border = BorderStroke(
                                1.dp,
                                if (isSelected) FnbColors.PrimaryBlue else FnbColors.BorderSlate,
                            ),
                            modifier = Modifier
                                .fillMaxWidth()
                                .clickable { onSelect(item) },
                        ) {
                            Row(
                                modifier = Modifier.padding(horizontal = 12.dp, vertical = 10.dp),
                                horizontalArrangement = Arrangement.SpaceBetween,
                                verticalAlignment = Alignment.CenterVertically,
                            ) {
                                Column(modifier = Modifier.weight(1f)) {
                                    Text(
                                        text = item.name,
                                        fontSize = 13.sp,
                                        fontWeight = FontWeight.Bold,
                                        color = FnbColors.TextPrimary,
                                    )
                                    Text(
                                        text = "${item.category} • Stok: ${item.currentStock} ${item.unit}",
                                        fontSize = 11.sp,
                                        color = FnbColors.TextSecondary,
                                    )
                                }
                                Text(
                                    text = "${formatRupiah(item.unitCost)}/${item.unit}",
                                    fontSize = 11.sp,
                                    fontWeight = FontWeight.SemiBold,
                                    color = FnbColors.PrimaryBlueDark,
                                )
                            }
                        }
                    }
                }
                FnbOutlinedButton(
                    text = "Tutup",
                    onClick = onDismiss,
                    modifier = Modifier.fillMaxWidth(),
                )
            }
        }
    }
}
