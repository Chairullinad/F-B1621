package kmpl.fnb1621.pos.core.config

object AppConfig {
    var apiBaseUrl: String = "https://f-b1621.vercel.app"
        private set
    var appVersionName: String = "1.0.0"
        private set

    fun initialize(apiBaseUrl: String, appVersionName: String) {
        this.apiBaseUrl = apiBaseUrl.trim().trimEnd('/')
        this.appVersionName = appVersionName
    }

    fun resolveMediaUrl(rawUrl: String?): String? {
        val cleaned = rawUrl?.trim()?.takeIf { it.isNotEmpty() } ?: return null
        if (cleaned.startsWith("http://") || cleaned.startsWith("https://")) {
            return cleaned
        }
        val normalizedPath = if (cleaned.startsWith("/")) cleaned else "/$cleaned"
        return "$apiBaseUrl$normalizedPath"
    }
}
