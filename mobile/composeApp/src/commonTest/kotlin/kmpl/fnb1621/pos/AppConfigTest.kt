package kmpl.fnb1621.pos

import kmpl.fnb1621.pos.core.config.AppConfig
import kotlin.test.AfterTest
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertNull

class AppConfigTest {

    @AfterTest
    fun resetAppConfig() {
        AppConfig.initialize(
            apiBaseUrl = "https://1621fnb.com",
            appVersionName = "1.0.0",
        )
    }

    @Test
    fun appConfig_defaults_to_1621fnb_and_trims_trailing_slash() {
        assertEquals("https://1621fnb.com", AppConfig.apiBaseUrl)

        AppConfig.initialize(
            apiBaseUrl = "  https://1621fnb.com/  ",
            appVersionName = "1.0.1",
        )
        assertEquals("https://1621fnb.com", AppConfig.apiBaseUrl)
        assertEquals("1.0.1", AppConfig.appVersionName)
    }

    @Test
    fun resolveMediaUrl_joins_relative_paths_without_double_slash() {
        AppConfig.initialize("https://1621fnb.com/", "1.0.0")
        assertEquals(
            "https://1621fnb.com/uploads/menu.jpg",
            AppConfig.resolveMediaUrl("/uploads/menu.jpg"),
        )
        assertEquals(
            "https://1621fnb.com/uploads/menu.jpg",
            AppConfig.resolveMediaUrl("uploads/menu.jpg"),
        )
        assertEquals(
            "https://cdn.example.com/item.png",
            AppConfig.resolveMediaUrl("https://cdn.example.com/item.png"),
        )
        assertNull(AppConfig.resolveMediaUrl("   "))
    }
}
