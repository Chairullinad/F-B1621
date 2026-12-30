package kmpl.fnb1621.pos.core.config

import kotlin.io.encoding.Base64
import kotlin.io.encoding.ExperimentalEncodingApi

object AppConfig {
    var apiBaseUrl: String = "https://1621fnb.com"
        private set
    var appVersionName: String = "1.0.0"
        private set

    fun initialize(apiBaseUrl: String, appVersionName: String) {
        this.apiBaseUrl = apiBaseUrl.trim().trimEnd('/')
        this.appVersionName = appVersionName
    }

    fun resolveMediaUrl(rawUrl: String?): String? {
        val cleaned = rawUrl?.trim()?.takeIf { it.isNotEmpty() } ?: return null
        if (cleaned.startsWith("http://", ignoreCase = true) ||
            cleaned.startsWith("https://", ignoreCase = true) ||
            cleaned.startsWith("data:image/", ignoreCase = true)
        ) {
            return cleaned
        }
        val normalizedPath = if (cleaned.startsWith("/")) cleaned else "/$cleaned"
        return "$apiBaseUrl$normalizedPath"
    }

    @OptIn(ExperimentalEncodingApi::class)
    private val lenientBase64 = Base64.Mime.withPadding(Base64.PaddingOption.ABSENT_OPTIONAL)

    @OptIn(ExperimentalEncodingApi::class)
    fun resolveImageModel(rawUrl: String?): Any? {
        val resolved = resolveMediaUrl(rawUrl) ?: return null
        if (resolved.startsWith("data:image/", ignoreCase = true)) {
            val marker = "base64,"
            val markerIdx = resolved.indexOf(marker, ignoreCase = true)
            if (markerIdx >= 0) {
                val base64Payload = resolved.substring(markerIdx + marker.length).trim()
                if (base64Payload.isEmpty()) return null
                return runCatching { lenientBase64.decode(base64Payload) }.getOrNull()
            }
            return null
        }
        return resolved
    }
}
