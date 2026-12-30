package kmpl.fnb1621.pos.presentation.attendance

import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.clickable
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.rounded.Close
import androidx.compose.material.icons.rounded.MyLocation
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.OutlinedTextFieldDefaults
import androidx.compose.material3.Surface
import androidx.compose.material3.Switch
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.compose.ui.window.Dialog
import kmpl.fnb1621.pos.core.designsystem.FnbColors
import kmpl.fnb1621.pos.core.designsystem.FnbMessageBanner
import kmpl.fnb1621.pos.core.designsystem.FnbOutlinedButton
import kmpl.fnb1621.pos.core.designsystem.FnbPrimaryButton
import kmpl.fnb1621.pos.core.util.formatOutletDisplayName
import kmpl.fnb1621.pos.domain.model.OutletOption

@Composable
fun AttendanceLocationEditorDialog(
    uiState: AttendanceUiState,
    outlets: List<OutletOption>,
    onOutletChanged: (String?) -> Unit,
    onNameChanged: (String) -> Unit,
    onCodeChanged: (String) -> Unit,
    onAddressChanged: (String) -> Unit,
    onMapsInputChanged: (String) -> Unit,
    onExtractMaps: () -> Unit,
    onUseCurrentGps: () -> Unit,
    onLatChanged: (String) -> Unit,
    onLngChanged: (String) -> Unit,
    onRadiusChanged: (String) -> Unit,
    onSelectRadiusPreset: (Int) -> Unit,
    onActiveChanged: (Boolean) -> Unit,
    onSave: () -> Unit,
    onDismiss: () -> Unit,
) {
    val fieldColors = OutlinedTextFieldDefaults.colors(
        focusedBorderColor = FnbColors.PrimaryBlue,
        unfocusedBorderColor = FnbColors.BorderSlate,
        focusedTextColor = FnbColors.TextPrimary,
        unfocusedTextColor = FnbColors.TextPrimary,
        focusedLabelColor = FnbColors.PrimaryBlue,
        unfocusedLabelColor = FnbColors.TextSecondary,
    )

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
                    .padding(18.dp),
                verticalArrangement = Arrangement.spacedBy(12.dp),
            ) {
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.SpaceBetween,
                ) {
                    Column(modifier = Modifier.weight(1f)) {
                        Text(
                            text = if (uiState.editingLocationId == null) {
                                "Tambah Lokasi & Radius GPS"
                            } else {
                                "Edit Lokasi Absensi"
                            },
                            fontSize = 17.sp,
                            fontWeight = FontWeight.Bold,
                            color = FnbColors.TextPrimary,
                        )
                        Text(
                            text = "Tentukan koordinat titik cabang dan jarak radius izin absen.",
                            fontSize = 12.sp,
                            color = FnbColors.TextSecondary,
                        )
                    }
                    IconButton(
                        onClick = onDismiss,
                        modifier = Modifier.size(44.dp),
                    ) {
                        Icon(
                            imageVector = Icons.Rounded.Close,
                            contentDescription = "Tutup",
                            tint = FnbColors.TextSecondary,
                        )
                    }
                }

                if (!uiState.locFormError.isNullOrBlank()) {
                    FnbMessageBanner(message = uiState.locFormError, isError = true)
                }

                Text(
                    text = "Berlaku untuk Cabang",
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
                    FilterChipItem(
                        label = "Semua Cabang",
                        selected = uiState.locOutletId == null,
                        onClick = { onOutletChanged(null) },
                    )
                    outlets.forEach { outlet ->
                        FilterChipItem(
                            label = formatOutletDisplayName(outlet.name),
                            selected = uiState.locOutletId == outlet.id,
                            onClick = { onOutletChanged(outlet.id) },
                        )
                    }
                }

                OutlinedTextField(
                    value = uiState.locName,
                    onValueChange = onNameChanged,
                    label = { Text("Nama Lokasi *") },
                    placeholder = { Text("Contoh: Latte Space Pusat") },
                    singleLine = true,
                    colors = fieldColors,
                    shape = RoundedCornerShape(12.dp),
                    modifier = Modifier.fillMaxWidth(),
                )

                OutlinedTextField(
                    value = uiState.locCode,
                    onValueChange = onCodeChanged,
                    label = { Text("Kode Lokasi (Opsional)") },
                    placeholder = { Text("Contoh: LATTE-01") },
                    singleLine = true,
                    colors = fieldColors,
                    shape = RoundedCornerShape(12.dp),
                    modifier = Modifier.fillMaxWidth(),
                )

                OutlinedTextField(
                    value = uiState.locAddress,
                    onValueChange = onAddressChanged,
                    label = { Text("Alamat Lengkap (Opsional)") },
                    placeholder = { Text("Jl. Contoh No. 16...") },
                    maxLines = 2,
                    colors = fieldColors,
                    shape = RoundedCornerShape(12.dp),
                    modifier = Modifier.fillMaxWidth(),
                )

                Surface(
                    color = FnbColors.SoftBlueTint,
                    shape = RoundedCornerShape(14.dp),
                    border = BorderStroke(1.dp, FnbColors.SoftBlueBorder),
                    modifier = Modifier.fillMaxWidth(),
                ) {
                    Column(
                        modifier = Modifier.padding(12.dp),
                        verticalArrangement = Arrangement.spacedBy(8.dp),
                    ) {
                        Text(
                            text = "Isi Koordinat Cepat",
                            fontSize = 12.sp,
                            fontWeight = FontWeight.Bold,
                            color = FnbColors.PrimaryBlue,
                        )
                        FnbOutlinedButton(
                            text = if (uiState.isSamplingGps) {
                                "Mengambil Sinyal GPS..."
                            } else {
                                "Ambil GPS Perangkat Saat Ini"
                            },
                            enabled = !uiState.isSamplingGps,
                            onClick = onUseCurrentGps,
                            modifier = Modifier.fillMaxWidth(),
                        )
                        Row(
                            verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.spacedBy(8.dp),
                        ) {
                            OutlinedTextField(
                                value = uiState.locMapsInput,
                                onValueChange = onMapsInputChanged,
                                label = { Text("Link Google Maps / Lat,Lng") },
                                singleLine = true,
                                colors = fieldColors,
                                shape = RoundedCornerShape(10.dp),
                                modifier = Modifier.weight(1f),
                            )
                            FnbPrimaryButton(
                                text = "Ekstrak",
                                onClick = onExtractMaps,
                            )
                        }
                    }
                }

                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.spacedBy(8.dp),
                ) {
                    OutlinedTextField(
                        value = uiState.locLatInput,
                        onValueChange = onLatChanged,
                        label = { Text("Latitude *") },
                        singleLine = true,
                        keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Decimal),
                        colors = fieldColors,
                        shape = RoundedCornerShape(12.dp),
                        modifier = Modifier.weight(1f),
                    )
                    OutlinedTextField(
                        value = uiState.locLngInput,
                        onValueChange = onLngChanged,
                        label = { Text("Longitude *") },
                        singleLine = true,
                        keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Decimal),
                        colors = fieldColors,
                        shape = RoundedCornerShape(12.dp),
                        modifier = Modifier.weight(1f),
                    )
                }

                Text(
                    text = "Radius Izin Absensi (10 - 5.000 meter)",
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
                    val activeRadius = uiState.locRadiusInput.toIntOrNull()
                    ATTENDANCE_RADIUS_PRESETS.forEach { preset ->
                        FilterChipItem(
                            label = "$preset m",
                            selected = activeRadius == preset,
                            onClick = { onSelectRadiusPreset(preset) },
                        )
                    }
                }
                OutlinedTextField(
                    value = uiState.locRadiusInput,
                    onValueChange = onRadiusChanged,
                    label = { Text("Radius Manual (meter) *") },
                    singleLine = true,
                    keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Number),
                    colors = fieldColors,
                    shape = RoundedCornerShape(12.dp),
                    modifier = Modifier.fillMaxWidth(),
                )

                Row(
                    modifier = Modifier
                        .fillMaxWidth()
                        .heightIn(min = 48.dp)
                        .clickable { onActiveChanged(!uiState.locIsActive) }
                        .padding(vertical = 4.dp),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.SpaceBetween,
                ) {
                    Column(modifier = Modifier.weight(1f)) {
                        Text(
                            text = "Lokasi Aktif untuk Absensi",
                            fontSize = 14.sp,
                            fontWeight = FontWeight.SemiBold,
                            color = FnbColors.TextPrimary,
                        )
                        Text(
                            text = "Matikan jika cabang sedang renovasi / nonaktif sementara.",
                            fontSize = 11.sp,
                            color = FnbColors.TextSecondary,
                        )
                    }
                    Switch(
                        checked = uiState.locIsActive,
                        onCheckedChange = onActiveChanged,
                    )
                }

                Spacer(modifier = Modifier.height(4.dp))
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.spacedBy(10.dp),
                ) {
                    FnbOutlinedButton(
                        text = "Batal",
                        onClick = onDismiss,
                        modifier = Modifier.weight(1f),
                    )
                    FnbPrimaryButton(
                        text = "Simpan Lokasi",
                        onClick = onSave,
                        loading = uiState.isSavingLocation,
                        modifier = Modifier.weight(1.3f),
                    )
                }
            }
        }
    }
}

@Composable
private fun FilterChipItem(
    label: String,
    selected: Boolean,
    onClick: () -> Unit,
) {
    Surface(
        shape = RoundedCornerShape(999.dp),
        color = if (selected) FnbColors.PrimaryBlue else FnbColors.SurfaceMuted,
        border = BorderStroke(1.dp, if (selected) FnbColors.PrimaryBlue else FnbColors.BorderSlate),
        modifier = Modifier
            .heightIn(min = 40.dp)
            .clickable(onClick = onClick),
    ) {
        Row(
            modifier = Modifier.padding(horizontal = 14.dp, vertical = 8.dp),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            if (selected) {
                Icon(
                    imageVector = Icons.Rounded.MyLocation,
                    contentDescription = null,
                    tint = Color.White,
                    modifier = Modifier.size(14.dp),
                )
                Spacer(modifier = Modifier.width(6.dp))
            }
            Text(
                text = label,
                fontSize = 12.sp,
                fontWeight = FontWeight.SemiBold,
                color = if (selected) Color.White else FnbColors.TextPrimary,
            )
        }
    }
}
