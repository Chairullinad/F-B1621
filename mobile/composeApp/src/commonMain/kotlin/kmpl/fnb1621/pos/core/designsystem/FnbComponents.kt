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
import androidx.compose.foundation.layout.BoxWithConstraints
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
import androidx.compose.material.icons.filled.KeyboardArrowDown
import androidx.compose.material.icons.filled.Person
import androidx.compose.material.icons.outlined.DarkMode
import androidx.compose.material.icons.outlined.LightMode
import androidx.compose.material.icons.rounded.CheckCircle
import androidx.compose.material.icons.rounded.ErrorOutline
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.DropdownMenu
import androidx.compose.material3.DropdownMenuItem
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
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
import kmpl.fnb1621.pos.core.util.formatOutletDisplayName
import kmpl.fnb1621.pos.core.util.formatWibFullIndoDate
import kmpl.fnb1621.pos.domain.model.OutletOption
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
 * Floating Navy Stadium-Pill bottom navigation bar (adaptif HP & Tablet):
 * kapsul Navy melayang penuh dengan pill putih/cream aktif serta badge jumlah pesanan.
 */
@Composable
fun FnbGlassBottomBar(
    items: List<FnbGlassNavItem>,
    selectedKey: String,
    onSelect: (String) -> Unit,
    modifier: Modifier = Modifier,
) {
    val capsuleShape = RoundedCornerShape(999.dp)
    val isDark = FnbColors.isDark
    val barBg = if (isDark) Color(0xFF13203B) else FnbColors.HeroNavy
    val activePillBg = if (isDark) Color(0xFFFDF4E7) else Color.White
    val activeContentColor = FnbColors.DarkNavy
    val inactiveContentColor = Color.White.copy(alpha = 0.86f)
    val barBorderColor = if (isDark) Color.White.copy(alpha = 0.14f) else Color.White.copy(alpha = 0.10f)

    BoxWithConstraints(
        modifier = modifier
            .fillMaxWidth()
            .background(
                Brush.verticalGradient(
                    colors = listOf(
                        Color.Transparent,
                        FnbColors.PageBackground.copy(alpha = 0.78f),
                        FnbColors.PageBackground.copy(alpha = 0.96f),
                    ),
                ),
            )
            .navigationBarsPadding()
            .padding(horizontal = 12.dp, vertical = 10.dp),
        contentAlignment = Alignment.Center,
    ) {
        val isWideTabletBar = maxWidth >= 560.dp

        Surface(
            color = barBg,
            shape = capsuleShape,
            border = BorderStroke(1.dp, barBorderColor),
            shadowElevation = 14.dp,
            modifier = Modifier.then(
                if (isWideTabletBar) Modifier.widthIn(max = 680.dp).fillMaxWidth()
                else Modifier.fillMaxWidth(),
            ),
        ) {
            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .padding(horizontal = if (isWideTabletBar) 8.dp else 6.dp, vertical = 6.dp),
                horizontalArrangement = Arrangement.spacedBy(if (isWideTabletBar) 6.dp else 2.dp),
                verticalAlignment = Alignment.CenterVertically,
            ) {
                items.forEach { item ->
                    val selected = item.key == selectedKey
                    val pillColor by animateColorAsState(
                        targetValue = if (selected) activePillBg else Color.Transparent,
                        animationSpec = tween(durationMillis = 200),
                        label = "navPillBg",
                    )
                    val contentColor by animateColorAsState(
                        targetValue = if (selected) activeContentColor else inactiveContentColor,
                        animationSpec = tween(durationMillis = 180),
                        label = "navContentColor",
                    )
                    val iconScale by animateFloatAsState(
                        targetValue = if (selected) 1.05f else 1.0f,
                        animationSpec = spring(stiffness = Spring.StiffnessMediumLow),
                        label = "navIconScale",
                    )
                    val pillShape = RoundedCornerShape(999.dp)
                    val interactionSource = remember { MutableInteractionSource() }

                    Box(
                        modifier = Modifier
                            .weight(1f)
                            .heightIn(min = if (isWideTabletBar) 44.dp else 52.dp)
                            .clip(pillShape)
                            .background(pillColor, pillShape)
                            .clickable(
                                interactionSource = interactionSource,
                                indication = null,
                            ) { onSelect(item.key) }
                            .padding(
                                horizontal = if (isWideTabletBar) 8.dp else 2.dp,
                                vertical = if (isWideTabletBar) 8.dp else 6.dp,
                            ),
                        contentAlignment = Alignment.Center,
                    ) {
                        if (isWideTabletBar) {
                            Row(
                                verticalAlignment = Alignment.CenterVertically,
                                horizontalArrangement = Arrangement.spacedBy(6.dp),
                            ) {
                                Box(contentAlignment = Alignment.TopEnd) {
                                    Icon(
                                        imageVector = if (selected) item.selectedIcon else item.icon,
                                        contentDescription = item.label,
                                        tint = contentColor,
                                        modifier = Modifier
                                            .size(18.dp)
                                            .scale(iconScale),
                                    )
                                    if (item.badgeCount > 0) {
                                        NavBadgeDot(
                                            count = item.badgeCount,
                                            borderColor = if (selected) activePillBg else barBg,
                                        )
                                    }
                                }
                                Text(
                                    text = item.label,
                                    fontSize = 13.sp,
                                    fontWeight = if (selected) FontWeight.Bold else FontWeight.Medium,
                                    color = contentColor,
                                    maxLines = 1,
                                    overflow = TextOverflow.Ellipsis,
                                )
                            }
                        } else {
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
                                            .size(20.dp)
                                            .scale(iconScale),
                                    )
                                    if (item.badgeCount > 0) {
                                        NavBadgeDot(
                                            count = item.badgeCount,
                                            borderColor = if (selected) activePillBg else barBg,
                                        )
                                    }
                                }
                                Text(
                                    text = item.label,
                                    fontSize = 10.sp,
                                    fontWeight = if (selected) FontWeight.Bold else FontWeight.Medium,
                                    color = contentColor,
                                    maxLines = 1,
                                    overflow = TextOverflow.Ellipsis,
                                )
                            }
                        }
                    }
                }
            }
        }
    }
}

@Composable
private fun NavBadgeDot(
    count: Int,
    borderColor: Color,
) {
    Box(
        modifier = Modifier
            .offset(x = 7.dp, y = (-5).dp)
            .widthIn(min = 16.dp)
            .height(16.dp)
            .clip(CircleShape)
            .background(FnbColors.DangerRed)
            .border(1.5.dp, borderColor, CircleShape)
            .padding(horizontal = 4.dp),
        contentAlignment = Alignment.Center,
    ) {
        Text(
            text = if (count > 99) "99+" else count.toString(),
            fontSize = 8.5.sp,
            fontWeight = FontWeight.ExtraBold,
            color = Color.White,
            maxLines = 1,
        )
    }
}

/**
 * Tombol pill ringkas pengubah tampilan Dark/Light Mode.
 */
@Composable
fun FnbThemeToggleButton(
    isDarkMode: Boolean,
    onToggle: () -> Unit,
    compact: Boolean = false,
    fullPillLabel: Boolean = false,
    modifier: Modifier = Modifier,
) {
    Surface(
        shape = CircleShape,
        color = if (isDarkMode) FnbColors.SurfaceMuted else FnbColors.SurfaceWhite,
        border = BorderStroke(
            width = 1.dp,
            color = if (isDarkMode) FnbColors.BorderSlate else FnbColors.BorderSlate,
        ),
        shadowElevation = if (isDarkMode) 0.dp else 1.dp,
        modifier = modifier
            .heightIn(min = 38.dp)
            .clip(CircleShape)
            .clickable(onClick = onToggle),
    ) {
        Row(
            modifier = Modifier.padding(
                horizontal = if (compact) 10.dp else 14.dp,
                vertical = 8.dp,
            ),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(5.dp),
        ) {
            if (compact || !fullPillLabel) {
                Icon(
                    imageVector = if (isDarkMode) Icons.Outlined.LightMode else Icons.Outlined.DarkMode,
                    contentDescription = if (isDarkMode) "Mode terang" else "Mode gelap",
                    tint = if (isDarkMode) FnbColors.WarningAmber else FnbColors.TextPrimary,
                    modifier = Modifier.size(16.dp),
                )
            }
            if (!compact) {
                Text(
                    text = if (fullPillLabel) {
                        if (isDarkMode) "Mode terang" else "Mode gelap"
                    } else {
                        if (isDarkMode) "Terang" else "Gelap"
                    },
                    fontSize = 12.sp,
                    fontWeight = FontWeight.SemiBold,
                    color = FnbColors.TextPrimary,
                )
            }
        }
    }
}

/**
 * Header Warm Cream / Dark Slate dengan logo 1621 Group, nama cabang, tanggal WIB lengkap,
 * serta 3 pill capsule di kanan (Mode gelap, Printer, dan Akun Staf Navy).
 */
@Composable
fun FnbGroupTopBar(
    outletName: String,
    isPrinterConnected: Boolean,
    staffName: String,
    onPrinterClick: () -> Unit,
    onAccountClick: () -> Unit,
    dateText: String = remember { formatWibFullIndoDate() },
    outlets: List<OutletOption> = emptyList(),
    onSelectOutlet: ((OutletOption) -> Unit)? = null,
    isDarkMode: Boolean = FnbColors.isDark,
    onToggleTheme: (() -> Unit)? = null,
) {
    val displayOutlet = remember(outletName) { formatOutletDisplayName(outletName) }
    var outletMenuOpen by remember { mutableStateOf(false) }
    val canSwitchOutlet = outlets.size > 1 && onSelectOutlet != null

    BoxWithConstraints(
        modifier = Modifier
            .fillMaxWidth()
            .background(FnbColors.PageBackground)
            .statusBarsPadding()
            .padding(horizontal = 16.dp, vertical = 10.dp),
    ) {
        val isTabletHeader = maxWidth >= 660.dp

        Row(
            modifier = Modifier.fillMaxWidth(),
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
                        .height(if (isTabletHeader) 32.dp else 28.dp)
                        .width(if (isTabletHeader) 86.dp else 72.dp),
                )
                Spacer(modifier = Modifier.width(if (isTabletHeader) 12.dp else 8.dp))

                Box {
                    if (isTabletHeader) {
                        Row(
                            verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.spacedBy(10.dp),
                            modifier = Modifier
                                .clip(RoundedCornerShape(10.dp))
                                .then(
                                    if (canSwitchOutlet) Modifier.clickable { outletMenuOpen = true }
                                    else Modifier,
                                )
                                .padding(horizontal = 4.dp, vertical = 4.dp),
                        ) {
                            Text(
                                text = displayOutlet,
                                fontSize = 20.sp,
                                fontWeight = FontWeight.Bold,
                                color = FnbColors.TextPrimary,
                                maxLines = 1,
                                overflow = TextOverflow.Ellipsis,
                            )
                            if (canSwitchOutlet) {
                                Icon(
                                    imageVector = Icons.Default.KeyboardArrowDown,
                                    contentDescription = "Ganti Outlet",
                                    tint = FnbColors.TextSecondary,
                                    modifier = Modifier.size(18.dp),
                                )
                            }
                            Text(
                                text = dateText,
                                fontSize = 12.5.sp,
                                fontWeight = FontWeight.Normal,
                                color = FnbColors.TextSecondary,
                                maxLines = 1,
                                overflow = TextOverflow.Ellipsis,
                            )
                        }
                    } else {
                        Column(
                            modifier = Modifier
                                .clip(RoundedCornerShape(8.dp))
                                .then(
                                    if (canSwitchOutlet) Modifier.clickable { outletMenuOpen = true }
                                    else Modifier,
                                )
                                .padding(horizontal = 2.dp, vertical = 2.dp),
                        ) {
                            Row(verticalAlignment = Alignment.CenterVertically) {
                                Text(
                                    text = displayOutlet,
                                    fontSize = 15.sp,
                                    fontWeight = FontWeight.Bold,
                                    color = FnbColors.TextPrimary,
                                    maxLines = 1,
                                    overflow = TextOverflow.Ellipsis,
                                )
                                if (canSwitchOutlet) {
                                    Icon(
                                        imageVector = Icons.Default.KeyboardArrowDown,
                                        contentDescription = "Ganti Outlet",
                                        tint = FnbColors.TextSecondary,
                                        modifier = Modifier.size(15.dp),
                                    )
                                }
                            }
                            Text(
                                text = dateText,
                                fontSize = 10.5.sp,
                                color = FnbColors.TextSecondary,
                                maxLines = 1,
                                overflow = TextOverflow.Ellipsis,
                            )
                        }
                    }

                    DropdownMenu(
                        expanded = outletMenuOpen,
                        onDismissRequest = { outletMenuOpen = false },
                    ) {
                        outlets.forEach { option ->
                            DropdownMenuItem(
                                text = {
                                    Text(
                                        text = formatOutletDisplayName(option.name),
                                        fontWeight = FontWeight.SemiBold,
                                    )
                                },
                                onClick = {
                                    outletMenuOpen = false
                                    onSelectOutlet?.invoke(option)
                                },
                            )
                        }
                    }
                }
            }

            Spacer(modifier = Modifier.width(8.dp))

            Row(
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(if (isTabletHeader) 8.dp else 6.dp),
            ) {
                if (onToggleTheme != null) {
                    FnbThemeToggleButton(
                        isDarkMode = isDarkMode,
                        onToggle = onToggleTheme,
                        compact = !isTabletHeader,
                        fullPillLabel = true,
                    )
                }

                Surface(
                    shape = CircleShape,
                    color = if (isPrinterConnected) FnbColors.SoftGreenBg else FnbColors.SurfaceWhite,
                    border = BorderStroke(
                        1.dp,
                        if (isPrinterConnected) {
                            FnbColors.SuccessGreen.copy(alpha = 0.45f)
                        } else {
                            FnbColors.BorderSlate
                        },
                    ),
                    shadowElevation = if (isDarkMode) 0.dp else 1.dp,
                    modifier = Modifier
                        .heightIn(min = 38.dp)
                        .clip(CircleShape)
                        .clickable(onClick = onPrinterClick),
                ) {
                    Row(
                        modifier = Modifier.padding(
                            horizontal = if (isTabletHeader) 14.dp else 10.dp,
                            vertical = 8.dp,
                        ),
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.spacedBy(4.dp),
                    ) {
                        if (!isTabletHeader || isPrinterConnected) {
                            Icon(
                                imageVector = if (isPrinterConnected) {
                                    Icons.Default.BluetoothConnected
                                } else {
                                    Icons.Default.Bluetooth
                                },
                                contentDescription = "Printer",
                                tint = if (isPrinterConnected) FnbColors.SuccessGreen else FnbColors.TextPrimary,
                                modifier = Modifier.size(16.dp),
                            )
                        }
                        if (isTabletHeader || isPrinterConnected) {
                            Text(
                                text = if (isPrinterConnected) "BT Siap" else "Printer",
                                fontSize = 12.sp,
                                fontWeight = FontWeight.SemiBold,
                                color = if (isPrinterConnected) FnbColors.SuccessGreen else FnbColors.TextPrimary,
                            )
                        }
                    }
                }

                Surface(
                    shape = CircleShape,
                    color = FnbColors.HeroNavy,
                    shadowElevation = 2.dp,
                    modifier = Modifier
                        .heightIn(min = 38.dp)
                        .clip(CircleShape)
                        .clickable(onClick = onAccountClick),
                ) {
                    Row(
                        modifier = Modifier.padding(
                            horizontal = if (isTabletHeader) 16.dp else 12.dp,
                            vertical = 8.dp,
                        ),
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.spacedBy(4.dp),
                    ) {
                        if (!isTabletHeader) {
                            Icon(
                                imageVector = Icons.Default.Person,
                                contentDescription = null,
                                tint = Color.White,
                                modifier = Modifier.size(14.dp),
                            )
                        }
                        Text(
                            text = staffName.split(" ").firstOrNull()?.takeIf { it.isNotBlank() } ?: "Akun",
                            fontSize = 12.sp,
                            fontWeight = FontWeight.Bold,
                            color = Color.White,
                            maxLines = 1,
                        )
                    }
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
