package kmpl.fnb1621.pos.core.designsystem

import androidx.compose.animation.animateColorAsState
import androidx.compose.animation.core.Spring
import androidx.compose.animation.core.animateFloatAsState
import androidx.compose.animation.core.spring
import androidx.compose.animation.core.tween
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.RowScope
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.offset
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.ArrowBack
import androidx.compose.material.icons.filled.Bluetooth
import androidx.compose.material.icons.filled.BluetoothConnected
import androidx.compose.material.icons.filled.Person
import androidx.compose.material.icons.outlined.DarkMode
import androidx.compose.material.icons.outlined.LightMode
import androidx.compose.material.icons.rounded.CheckCircle
import androidx.compose.material.icons.rounded.ErrorOutline
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.remember
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.scale
import androidx.compose.ui.draw.shadow
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.compose.ui.window.Dialog
import kmpl.fnb1621.pos.resources.Res
import kmpl.fnb1621.pos.resources.logo_1621_group
import org.jetbrains.compose.resources.painterResource

@Composable
fun FnbTopAppBar(
    title: String,
    subtitle: String? = null,
    onBack: (() -> Unit)? = null,
    actions: @Composable RowScope.() -> Unit = {},
) {
    Surface(
        color = FnbColors.SurfaceWhite,
        shadowElevation = 1.dp,
    ) {
        Row(
            modifier = Modifier
                .fillMaxWidth()
                .heightIn(min = 58.dp)
                .padding(horizontal = 12.dp, vertical = 8.dp),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            if (onBack != null) {
                IconButton(
                    onClick = onBack,
                    modifier = Modifier.size(44.dp),
                ) {
                    Icon(
                        imageVector = Icons.AutoMirrored.Filled.ArrowBack,
                        contentDescription = "Kembali",
                        tint = FnbColors.PrimaryBlue,
                    )
                }
                Spacer(modifier = Modifier.width(4.dp))
            }
            Column(modifier = Modifier.weight(1f)) {
                Text(
                    text = title,
                    fontSize = 18.sp,
                    fontWeight = FontWeight.Bold,
                    color = FnbColors.TextPrimary,
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis,
                )
                if (!subtitle.isNullOrBlank()) {
                    Text(
                        text = subtitle,
                        fontSize = 12.sp,
                        color = FnbColors.TextSecondary,
                        maxLines = 1,
                        overflow = TextOverflow.Ellipsis,
                    )
                }
            }
            Row(
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(6.dp),
                content = actions,
            )
        }
    }
}

@Composable
fun FnbPrimaryButton(
    text: String,
    onClick: () -> Unit,
    modifier: Modifier = Modifier,
    enabled: Boolean = true,
    loading: Boolean = false,
    containerColor: Color = FnbColors.PrimaryBlue,
) {
    Button(
        onClick = onClick,
        enabled = enabled && !loading,
        modifier = modifier.heightIn(min = 48.dp),
        shape = RoundedCornerShape(12.dp),
        colors = ButtonDefaults.buttonColors(
            containerColor = containerColor,
            contentColor = Color.White,
            disabledContainerColor = FnbColors.BorderSlate,
            disabledContentColor = FnbColors.TextMuted,
        ),
        contentPadding = PaddingValues(horizontal = 18.dp, vertical = 12.dp),
    ) {
        if (loading) {
            CircularProgressIndicator(
                modifier = Modifier.size(18.dp),
                strokeWidth = 2.dp,
                color = Color.White,
            )
            Spacer(modifier = Modifier.width(8.dp))
        }
        Text(
            text = text,
            fontSize = 14.sp,
            fontWeight = FontWeight.Bold,
            maxLines = 1,
            overflow = TextOverflow.Ellipsis,
        )
    }
}

@Composable
fun FnbOutlinedButton(
    text: String,
    onClick: () -> Unit,
    modifier: Modifier = Modifier,
    enabled: Boolean = true,
    accentColor: Color = FnbColors.PrimaryBlue,
) {
    OutlinedButton(
        onClick = onClick,
        enabled = enabled,
        modifier = modifier.heightIn(min = 48.dp),
        shape = RoundedCornerShape(12.dp),
        border = BorderStroke(
            width = 1.dp,
            color = if (enabled) accentColor else FnbColors.BorderSlate,
        ),
        colors = ButtonDefaults.outlinedButtonColors(
            contentColor = accentColor,
            disabledContentColor = FnbColors.TextMuted,
        ),
        contentPadding = PaddingValues(horizontal = 16.dp, vertical = 12.dp),
    ) {
        Text(
            text = text,
            fontSize = 14.sp,
            fontWeight = FontWeight.SemiBold,
            maxLines = 1,
            overflow = TextOverflow.Ellipsis,
        )
    }
}

@Composable
fun FnbStatusBadge(
    text: String,
    backgroundColor: Color = FnbColors.SoftBlueTint,
    textColor: Color = FnbColors.PrimaryBlue,
    onClick: (() -> Unit)? = null,
) {
    val clickableMod = if (onClick != null) {
        Modifier.clickable(onClick = onClick)
    } else {
        Modifier
    }
    Box(
        modifier = Modifier
            .background(backgroundColor, RoundedCornerShape(999.dp))
            .then(clickableMod)
            .padding(horizontal = 10.dp, vertical = 5.dp),
        contentAlignment = Alignment.Center,
    ) {
        Text(
            text = text,
            fontSize = 11.sp,
            fontWeight = FontWeight.Bold,
            color = textColor,
            maxLines = 1,
            overflow = TextOverflow.Ellipsis,
        )
    }
}

@Composable
fun FnbMessageBanner(
    message: String,
    isError: Boolean = true,
    onDismiss: (() -> Unit)? = null,
) {
    Surface(
        color = if (isError) FnbColors.SoftRedBg else FnbColors.SoftGreenBg,
        shape = RoundedCornerShape(12.dp),
        border = BorderStroke(
            1.dp,
            if (isError) FnbColors.DangerRed.copy(alpha = 0.35f)
            else FnbColors.SuccessGreen.copy(alpha = 0.35f),
        ),
        modifier = Modifier.fillMaxWidth(),
    ) {
        Row(
            modifier = Modifier.padding(horizontal = 14.dp, vertical = 10.dp),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.SpaceBetween,
        ) {
            Text(
                text = message,
                modifier = Modifier.weight(1f),
                fontSize = 13.sp,
                fontWeight = FontWeight.Medium,
                color = if (isError) FnbColors.DangerRed else FnbColors.SuccessGreen,
            )
            if (onDismiss != null) {
                Spacer(modifier = Modifier.width(8.dp))
                Text(
                    text = "Tutup",
                    fontSize = 12.sp,
                    fontWeight = FontWeight.Bold,
                    color = FnbColors.TextSecondary,
                    modifier = Modifier
                        .clickable(onClick = onDismiss)
                        .padding(4.dp),
                )
            }
        }
    }
}

data class FnbGlassNavItem(
    val key: String,
    val label: String,
    val icon: ImageVector,
    val selectedIcon: ImageVector = icon,
    val badgeCount: Int = 0,
)

/**
 * Floating frosted-glass bottom navigation bar dengan kapsul melayang,
 * border specular halus, bayangan lembut, indikator pill aktif beranimasi,
 * serta badge notifikasi jumlah pesanan menunggu.
 */
@Composable
fun FnbGlassBottomBar(
    items: List<FnbGlassNavItem>,
    selectedKey: String,
    onSelect: (String) -> Unit,
    modifier: Modifier = Modifier,
) {
    val capsuleShape = RoundedCornerShape(28.dp)
    val isDark = FnbColors.isDark
    val glassBgColors = if (isDark) {
        listOf(
            Color(0xFF162238).copy(alpha = 0.94f),
            Color(0xFF0F172A).copy(alpha = 0.90f),
        )
    } else {
        listOf(
            Color.White.copy(alpha = 0.92f),
            Color(0xFFF1F7FF).copy(alpha = 0.86f),
        )
    }
    val glassBorderColors = if (isDark) {
        listOf(
            Color.White.copy(alpha = 0.16f),
            FnbColors.SoftBlueBorder.copy(alpha = 0.55f),
            FnbColors.BorderSlate.copy(alpha = 0.85f),
        )
    } else {
        listOf(
            Color.White.copy(alpha = 0.96f),
            FnbColors.SoftBlueBorder.copy(alpha = 0.70f),
            FnbColors.BorderSlate.copy(alpha = 0.65f),
        )
    }
    val specularAlpha = if (isDark) 0.20f else 0.95f

    Box(
        modifier = modifier
            .fillMaxWidth()
            .background(
                Brush.verticalGradient(
                    colors = listOf(
                        Color.Transparent,
                        FnbColors.PageBackground.copy(alpha = 0.72f),
                        FnbColors.PageBackground.copy(alpha = 0.96f),
                    ),
                ),
            )
            .navigationBarsPadding()
            .padding(
                horizontal = if (items.size >= 5) 10.dp else 14.dp,
                vertical = 10.dp,
            ),
        contentAlignment = Alignment.Center,
    ) {
        Box(
            modifier = Modifier
                .fillMaxWidth()
                .shadow(
                    elevation = 20.dp,
                    shape = capsuleShape,
                    ambientColor = FnbColors.PrimaryBlue.copy(alpha = 0.22f),
                    spotColor = Color.Black.copy(alpha = if (isDark) 0.45f else 0.16f),
                )
                .clip(capsuleShape)
                .background(brush = Brush.verticalGradient(colors = glassBgColors))
                .border(
                    width = 1.2.dp,
                    brush = Brush.verticalGradient(colors = glassBorderColors),
                    shape = capsuleShape,
                ),
        ) {
            // Highlight specular tipis di sisi atas kapsul kaca
            Box(
                modifier = Modifier
                    .fillMaxWidth()
                    .height(1.dp)
                    .padding(horizontal = 24.dp)
                    .background(
                        Brush.horizontalGradient(
                            colors = listOf(
                                Color.Transparent,
                                Color.White.copy(alpha = specularAlpha),
                                Color.Transparent,
                            ),
                        ),
                    ),
            )

            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .padding(horizontal = 5.dp, vertical = 6.dp),
                horizontalArrangement = Arrangement.spacedBy(2.dp),
                verticalAlignment = Alignment.CenterVertically,
            ) {
                items.forEach { item ->
                    val selected = item.key == selectedKey
                    val pillColor by animateColorAsState(
                        targetValue = if (selected) {
                            FnbColors.PrimaryBlue.copy(alpha = 0.13f)
                        } else {
                            Color.Transparent
                        },
                        animationSpec = tween(durationMillis = 220),
                        label = "glassPillBg",
                    )
                    val pillBorderColor by animateColorAsState(
                        targetValue = if (selected) {
                            FnbColors.PrimaryBlue.copy(alpha = 0.24f)
                        } else {
                            Color.Transparent
                        },
                        animationSpec = tween(durationMillis = 220),
                        label = "glassPillBorder",
                    )
                    val contentColor by animateColorAsState(
                        targetValue = if (selected) FnbColors.PrimaryBlue else FnbColors.TextSecondary,
                        animationSpec = tween(durationMillis = 180),
                        label = "glassNavContent",
                    )
                    val iconScale by animateFloatAsState(
                        targetValue = if (selected) 1.08f else 1.0f,
                        animationSpec = spring(stiffness = Spring.StiffnessMediumLow),
                        label = "glassNavScale",
                    )
                    val pillShape = RoundedCornerShape(22.dp)
                    val interactionSource = remember { MutableInteractionSource() }

                    Box(
                        modifier = Modifier
                            .weight(1f)
                            .heightIn(min = 56.dp)
                            .clip(pillShape)
                            .background(pillColor, pillShape)
                            .border(1.dp, pillBorderColor, pillShape)
                            .clickable(
                                interactionSource = interactionSource,
                                indication = null,
                            ) { onSelect(item.key) }
                            .padding(vertical = 6.dp, horizontal = 2.dp),
                        contentAlignment = Alignment.Center,
                    ) {
                        Column(
                            horizontalAlignment = Alignment.CenterHorizontally,
                            verticalArrangement = Arrangement.spacedBy(3.dp),
                        ) {
                            Box(contentAlignment = Alignment.TopEnd) {
                                Icon(
                                    imageVector = if (selected) item.selectedIcon else item.icon,
                                    contentDescription = item.label,
                                    tint = contentColor,
                                    modifier = Modifier
                                        .size(22.dp)
                                        .scale(iconScale),
                                )
                                if (item.badgeCount > 0) {
                                    Box(
                                        modifier = Modifier
                                            .offset(x = 8.dp, y = (-4).dp)
                                            .widthIn(min = 17.dp)
                                            .height(17.dp)
                                            .clip(CircleShape)
                                            .background(FnbColors.DangerRed)
                                            .border(1.5.dp, Color.White, CircleShape)
                                            .padding(horizontal = 4.dp),
                                        contentAlignment = Alignment.Center,
                                    ) {
                                        Text(
                                            text = if (item.badgeCount > 99) "99+" else item.badgeCount.toString(),
                                            fontSize = 9.sp,
                                            fontWeight = FontWeight.ExtraBold,
                                            color = Color.White,
                                            maxLines = 1,
                                        )
                                    }
                                }
                            }
                            Text(
                                text = item.label,
                                fontSize = if (items.size >= 5) 10.5.sp else 11.sp,
                                fontWeight = if (selected) FontWeight.Bold else FontWeight.Medium,
                                color = contentColor,
                                maxLines = 1,
                                overflow = TextOverflow.Ellipsis,
                            )
                            Box(
                                modifier = Modifier
                                    .width(if (selected) 16.dp else 0.dp)
                                    .height(2.5.dp)
                                    .clip(CircleShape)
                                    .background(
                                        if (selected) FnbColors.PrimaryBlue else Color.Transparent,
                                    ),
                            )
                        }
                    }
                }
            }
        }
    }
}

/**
 * Tombol ringkas pengubah tampilan Dark/Light Mode.
 */
@Composable
fun FnbThemeToggleButton(
    isDarkMode: Boolean,
    onToggle: () -> Unit,
    compact: Boolean = false,
    modifier: Modifier = Modifier,
) {
    Surface(
        shape = RoundedCornerShape(10.dp),
        color = if (isDarkMode) FnbColors.SoftAmberBg else FnbColors.SurfaceMuted,
        border = BorderStroke(
            width = 1.dp,
            color = if (isDarkMode) FnbColors.WarningAmber.copy(alpha = 0.45f) else FnbColors.BorderSlate,
        ),
        modifier = modifier
            .heightIn(min = 36.dp)
            .clickable(onClick = onToggle),
    ) {
        Row(
            modifier = Modifier.padding(horizontal = if (compact) 9.dp else 10.dp, vertical = 8.dp),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(4.dp),
        ) {
            Icon(
                imageVector = if (isDarkMode) Icons.Outlined.LightMode else Icons.Outlined.DarkMode,
                contentDescription = if (isDarkMode) "Beralih ke Mode Terang" else "Beralih ke Mode Gelap",
                tint = if (isDarkMode) FnbColors.WarningAmber else FnbColors.TextSecondary,
                modifier = Modifier.size(16.dp),
            )
            if (!compact) {
                Text(
                    text = if (isDarkMode) "Terang" else "Gelap",
                    fontSize = 11.sp,
                    fontWeight = FontWeight.Bold,
                    color = if (isDarkMode) FnbColors.WarningAmber else FnbColors.TextPrimary,
                )
            }
        }
    }
}

/**
 * Header gradasi biru halus ala 1621 Group (adaptif Light & Dark Mode):
 * logo 1621 Group + nama outlet aktif, tombol Tema, tombol Printer Bluetooth, serta tombol akun staf.
 */
@Composable
fun FnbGroupTopBar(
    outletName: String,
    isPrinterConnected: Boolean,
    staffName: String,
    onPrinterClick: () -> Unit,
    onAccountClick: () -> Unit,
    isDarkMode: Boolean = FnbColors.isDark,
    onToggleTheme: (() -> Unit)? = null,
) {
    val headerGradient = Brush.horizontalGradient(
        colors = listOf(FnbColors.SoftBlueTint, FnbColors.SurfaceWhite, FnbColors.SoftBlueTint),
    )
    Surface(shadowElevation = 2.dp, color = FnbColors.SurfaceWhite) {
        Row(
            modifier = Modifier
                .fillMaxWidth()
                .background(headerGradient)
                .statusBarsPadding()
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
                    modifier = Modifier
                        .height(34.dp)
                        .width(92.dp),
                )
                Spacer(modifier = Modifier.width(8.dp))
                Text(
                    text = outletName,
                    fontSize = 13.sp,
                    fontWeight = FontWeight.Bold,
                    color = FnbColors.TextPrimary,
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis,
                )
            }

            Row(
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(8.dp),
            ) {
                if (onToggleTheme != null) {
                    FnbThemeToggleButton(
                        isDarkMode = isDarkMode,
                        onToggle = onToggleTheme,
                        compact = true,
                    )
                }

                Surface(
                    shape = RoundedCornerShape(10.dp),
                    color = if (isPrinterConnected) FnbColors.SoftGreenBg else FnbColors.SoftBlueTint,
                    border = BorderStroke(
                        1.dp,
                        if (isPrinterConnected) {
                            FnbColors.SuccessGreen.copy(alpha = 0.4f)
                        } else {
                            FnbColors.SoftBlueBorder
                        },
                    ),
                    modifier = Modifier.clickable(onClick = onPrinterClick),
                ) {
                    Row(
                        modifier = Modifier.padding(horizontal = 10.dp, vertical = 8.dp),
                        verticalAlignment = Alignment.CenterVertically,
                    ) {
                        Icon(
                            imageVector = if (isPrinterConnected) {
                                Icons.Default.BluetoothConnected
                            } else {
                                Icons.Default.Bluetooth
                            },
                            contentDescription = "Printer",
                            tint = if (isPrinterConnected) FnbColors.SuccessGreen else FnbColors.PrimaryBlue,
                            modifier = Modifier.size(16.dp),
                        )
                        Spacer(modifier = Modifier.width(4.dp))
                        Text(
                            text = if (isPrinterConnected) "BT Siap" else "Printer",
                            fontSize = 11.sp,
                            fontWeight = FontWeight.Bold,
                            color = if (isPrinterConnected) FnbColors.SuccessGreen else FnbColors.PrimaryBlue,
                        )
                    }
                }

                OutlinedButton(
                    onClick = onAccountClick,
                    shape = RoundedCornerShape(10.dp),
                    border = BorderStroke(1.dp, FnbColors.PrimaryBlue),
                    contentPadding = PaddingValues(horizontal = 12.dp, vertical = 8.dp),
                    modifier = Modifier.heightIn(min = 36.dp),
                ) {
                    Icon(
                        imageVector = Icons.Default.Person,
                        contentDescription = null,
                        tint = FnbColors.PrimaryBlue,
                        modifier = Modifier.size(16.dp),
                    )
                    Spacer(modifier = Modifier.width(4.dp))
                    Text(
                        text = staffName.split(" ").firstOrNull()?.takeIf { it.isNotBlank() } ?: "Akun",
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

/**
 * Pop-up konfirmasi hasil aksi krusial (BERHASIL hijau / GAGAL merah).
 */
@Composable
fun FnbActionFeedbackDialog(
    title: String,
    message: String,
    isSuccess: Boolean,
    detailLines: List<String> = emptyList(),
    onDismiss: () -> Unit,
    primaryActionLabel: String = "Mengerti",
    onPrimaryAction: (() -> Unit)? = null,
) {
    val accent = if (isSuccess) FnbColors.SuccessGreen else FnbColors.DangerRed
    val softBg = if (isSuccess) FnbColors.SoftGreenBg else FnbColors.SoftRedBg

    Dialog(onDismissRequest = onDismiss) {
        Surface(
            shape = RoundedCornerShape(20.dp),
            color = FnbColors.SurfaceWhite,
            modifier = Modifier.fillMaxWidth(),
        ) {
            Column(
                modifier = Modifier.padding(20.dp),
                horizontalAlignment = Alignment.CenterHorizontally,
                verticalArrangement = Arrangement.spacedBy(12.dp),
            ) {
                Box(
                    modifier = Modifier
                        .size(56.dp)
                        .clip(CircleShape)
                        .background(softBg),
                    contentAlignment = Alignment.Center,
                ) {
                    Icon(
                        imageVector = if (isSuccess) {
                            Icons.Rounded.CheckCircle
                        } else {
                            Icons.Rounded.ErrorOutline
                        },
                        contentDescription = null,
                        tint = accent,
                        modifier = Modifier.size(32.dp),
                    )
                }
                FnbStatusBadge(
                    text = if (isSuccess) "BERHASIL" else "GAGAL",
                    backgroundColor = softBg,
                    textColor = accent,
                )
                Text(
                    text = title,
                    fontSize = 17.sp,
                    fontWeight = FontWeight.Bold,
                    color = FnbColors.TextPrimary,
                    textAlign = TextAlign.Center,
                )
                Text(
                    text = message,
                    fontSize = 13.sp,
                    color = FnbColors.TextSecondary,
                    textAlign = TextAlign.Center,
                )
                if (detailLines.isNotEmpty()) {
                    HorizontalDivider(color = FnbColors.DividerSlate)
                    Surface(
                        color = FnbColors.SurfaceMuted,
                        shape = RoundedCornerShape(12.dp),
                        modifier = Modifier.fillMaxWidth(),
                    ) {
                        Column(
                            modifier = Modifier.padding(12.dp),
                            verticalArrangement = Arrangement.spacedBy(4.dp),
                        ) {
                            detailLines.forEach { line ->
                                Text(
                                    text = line,
                                    fontSize = 12.sp,
                                    color = FnbColors.TextPrimary,
                                )
                            }
                        }
                    }
                }
                Spacer(modifier = Modifier.height(2.dp))
                if (onPrimaryAction != null) {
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
                            text = primaryActionLabel,
                            onClick = onPrimaryAction,
                            containerColor = accent,
                            modifier = Modifier.weight(1f),
                        )
                    }
                } else {
                    FnbPrimaryButton(
                        text = primaryActionLabel,
                        onClick = onDismiss,
                        containerColor = accent,
                        modifier = Modifier.fillMaxWidth(),
                    )
                }
            }
        }
    }
}
