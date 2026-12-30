package kmpl.fnb1621.pos

import kmpl.fnb1621.pos.core.config.AppConfig
import kotlin.test.AfterTest
import kotlin.test.Test
import kotlin.test.assertContentEquals
import kotlin.test.assertEquals
import kotlin.test.assertIs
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
    fun resolveMediaUrl_joins_relative_paths_and_preserves_data_uri() {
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
        val dataUri = "data:image/png;base64,SGVsbG8="
        assertEquals(dataUri, AppConfig.resolveMediaUrl(dataUri))
        val decoded = AppConfig.resolveImageModel(dataUri)
        assertIs<ByteArray>(decoded)
        assertContentEquals(byteArrayOf(72, 101, 108, 108, 111), decoded)
        assertEquals("https://1621fnb.com/logo-saiko.png", AppConfig.resolveImageModel("/logo-saiko.png"))
        assertNull(AppConfig.resolveMediaUrl("   "))
    }
}
