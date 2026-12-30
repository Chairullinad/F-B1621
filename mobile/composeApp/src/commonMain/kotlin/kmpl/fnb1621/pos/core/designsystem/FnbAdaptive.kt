package kmpl.fnb1621.pos.core.designsystem

import androidx.compose.runtime.Composable
import androidx.compose.runtime.Immutable
import androidx.compose.runtime.staticCompositionLocalOf
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.TextUnit
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp

enum class FnbScreenClass {
    PHONE_COMPACT,
    SMALL_TABLET,
    LARGE_TABLET,
}

@Immutable
data class FnbAdaptiveMetrics(
    val screenClass: FnbScreenClass = FnbScreenClass.LARGE_TABLET,
    val screenWidthDp: Int = 1024,
    val screenHeightDp: Int = 720,
    val isCompactHeight: Boolean = false,
    val fontScale: Float = 1f,
    val buttonMinHeight: Dp = 48.dp,
    val compactControlHeight: Dp = 40.dp,
    val fieldMinHeight: Dp = 50.dp,
    val topBarVerticalPadding: Dp = 10.dp,
    val topBarHorizontalPadding: Dp = 16.dp,
    val topBarLogoWidth: Dp = 86.dp,
    val topBarLogoHeight: Dp = 32.dp,
    val topBarTitleSp: TextUnit = 20.sp,
    val bottomBarPillMinHeight: Dp = 44.dp,
    val bottomBarVerticalPadding: Dp = 10.dp,
    val bottomBarClearance: Dp = 100.dp,
    val pagePadding: Dp = 14.dp,
    val cardPadding: Dp = 14.dp,
    val itemGap: Dp = 10.dp,
    val productGridMinSize: Dp = 126.dp,
    val productThumbHeight: Dp = 90.dp,
    val buttonFontSp: TextUnit = 14.sp,
    val titleSp: TextUnit = 16.sp,
    val bodySp: TextUnit = 13.sp,
    val captionSp: TextUnit = 11.sp,
) {
    val isSmallTablet: Boolean get() = screenClass == FnbScreenClass.SMALL_TABLET
    val isPhone: Boolean get() = screenClass == FnbScreenClass.PHONE_COMPACT

    fun spScaled(baseSp: Float): TextUnit = (baseSp * fontScale).sp
}

fun resolveFnbAdaptiveMetrics(
    widthDp: Float,
    heightDp: Float,
): FnbAdaptiveMetrics {
    val w = widthDp.toInt().coerceAtLeast(320)
    val h = heightDp.toInt().coerceAtLeast(320)

    return when {
        widthDp < 600f -> {
            val tightHeight = heightDp < 660f
            FnbAdaptiveMetrics(
                screenClass = FnbScreenClass.PHONE_COMPACT,
                screenWidthDp = w,
                screenHeightDp = h,
                isCompactHeight = tightHeight,
                fontScale = if (tightHeight) 0.92f else 0.96f,
                buttonMinHeight = if (tightHeight) 42.dp else 44.dp,
                compactControlHeight = 38.dp,
                fieldMinHeight = 46.dp,
                topBarVerticalPadding = 8.dp,
                topBarHorizontalPadding = 12.dp,
                topBarLogoWidth = 70.dp,
                topBarLogoHeight = 26.dp,
                topBarTitleSp = 15.sp,
                bottomBarPillMinHeight = 48.dp,
                bottomBarVerticalPadding = 8.dp,
                bottomBarClearance = 88.dp,
                pagePadding = 12.dp,
                cardPadding = 12.dp,
                itemGap = 8.dp,
                productGridMinSize = 116.dp,
                productThumbHeight = 76.dp,
                buttonFontSp = 13.sp,
                titleSp = 15.sp,
                bodySp = 13.sp,
                captionSp = 11.sp,
            )
        }

        widthDp < 900f || heightDp < 650f -> {
            val extraTight = heightDp < 540f || widthDp < 780f
            val scale = if (extraTight) 0.86f else 0.91f
            FnbAdaptiveMetrics(
                screenClass = FnbScreenClass.SMALL_TABLET,
                screenWidthDp = w,
                screenHeightDp = h,
                isCompactHeight = true,
                fontScale = scale,
                buttonMinHeight = if (extraTight) 38.dp else 40.dp,
                compactControlHeight = if (extraTight) 32.dp else 35.dp,
                fieldMinHeight = if (extraTight) 38.dp else 42.dp,
                topBarVerticalPadding = if (extraTight) 5.dp else 7.dp,
                topBarHorizontalPadding = 12.dp,
                topBarLogoWidth = 72.dp,
                topBarLogoHeight = 26.dp,
                topBarTitleSp = if (extraTight) 16.sp else 17.5.sp,
                bottomBarPillMinHeight = if (extraTight) 36.dp else 40.dp,
                bottomBarVerticalPadding = if (extraTight) 5.dp else 7.dp,
                bottomBarClearance = if (extraTight) 64.dp else 74.dp,
                pagePadding = if (extraTight) 8.dp else 10.dp,
                cardPadding = if (extraTight) 9.dp else 11.dp,
                itemGap = if (extraTight) 6.dp else 8.dp,
                productGridMinSize = if (extraTight) 100.dp else 110.dp,
                productThumbHeight = if (extraTight) 58.dp else 68.dp,
                buttonFontSp = if (extraTight) 12.sp else 13.sp,
                titleSp = if (extraTight) 13.5.sp else 14.5.sp,
                bodySp = if (extraTight) 11.5.sp else 12.5.sp,
                captionSp = 10.sp,
            )
        }

        else -> {
            FnbAdaptiveMetrics(
                screenClass = FnbScreenClass.LARGE_TABLET,
                screenWidthDp = w,
                screenHeightDp = h,
                isCompactHeight = false,
                fontScale = 1f,
                buttonMinHeight = 48.dp,
                compactControlHeight = 42.dp,
                fieldMinHeight = 52.dp,
                topBarVerticalPadding = 10.dp,
                topBarHorizontalPadding = 16.dp,
                topBarLogoWidth = 86.dp,
                topBarLogoHeight = 32.dp,
                topBarTitleSp = 20.sp,
                bottomBarPillMinHeight = 44.dp,
                bottomBarVerticalPadding = 10.dp,
                bottomBarClearance = 100.dp,
                pagePadding = 14.dp,
                cardPadding = 14.dp,
                itemGap = 10.dp,
                productGridMinSize = 126.dp,
                productThumbHeight = 92.dp,
                buttonFontSp = 14.sp,
                titleSp = 16.sp,
                bodySp = 13.sp,
                captionSp = 11.sp,
            )
        }
    }
}

val LocalFnbMetrics = staticCompositionLocalOf { FnbAdaptiveMetrics() }

@Composable
fun currentFnbMetrics(): FnbAdaptiveMetrics = LocalFnbMetrics.current
