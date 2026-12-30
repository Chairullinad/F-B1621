package kmpl.fnb1621.pos

import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import kmpl.fnb1621.pos.core.designsystem.FnbScreenClass
import kmpl.fnb1621.pos.core.designsystem.resolveFnbAdaptiveMetrics
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertFalse
import kotlin.test.assertTrue

class FnbAdaptiveMetricsTest {

    @Test
    fun resolveMetrics_detects_phone_compact_correctly() {
        val phone = resolveFnbAdaptiveMetrics(widthDp = 390f, heightDp = 844f)
        assertEquals(FnbScreenClass.PHONE_COMPACT, phone.screenClass)
        assertTrue(phone.isPhone)
        assertFalse(phone.isSmallTablet)
        assertEquals(44.dp, phone.buttonMinHeight)
        assertEquals(88.dp, phone.bottomBarClearance)
    }

    @Test
    fun resolveMetrics_scales_down_buttons_fonts_and_thumbs_for_small_landscape_tablet() {
        val extraTightTab = resolveFnbAdaptiveMetrics(widthDp = 840f, heightDp = 520f)
        val midSmallTab = resolveFnbAdaptiveMetrics(widthDp = 960f, heightDp = 600f)
        val largeTab = resolveFnbAdaptiveMetrics(widthDp = 1280f, heightDp = 800f)

        assertEquals(FnbScreenClass.SMALL_TABLET, extraTightTab.screenClass)
        assertEquals(FnbScreenClass.SMALL_TABLET, midSmallTab.screenClass)
        assertEquals(FnbScreenClass.LARGE_TABLET, largeTab.screenClass)

        assertTrue(extraTightTab.isSmallTablet)
        assertTrue(extraTightTab.isCompactHeight)
        assertTrue(extraTightTab.fontScale < largeTab.fontScale)
        assertTrue(extraTightTab.buttonMinHeight < largeTab.buttonMinHeight)
        assertTrue(extraTightTab.bottomBarClearance < largeTab.bottomBarClearance)
        assertTrue(extraTightTab.productThumbHeight < largeTab.productThumbHeight)
        assertTrue(extraTightTab.fieldMinHeight < largeTab.fieldMinHeight)
        assertTrue(extraTightTab.spScaled(14f).value < 14.sp.value)
    }
}
