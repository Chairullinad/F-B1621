package kmpl.fnb1621.pos.core.network

import io.ktor.client.HttpClient
import io.ktor.client.request.HttpRequestBuilder
import io.ktor.client.request.delete
import io.ktor.client.request.get
import io.ktor.client.request.header
import io.ktor.client.request.patch
import io.ktor.client.request.post
import io.ktor.client.request.put
import io.ktor.client.request.setBody
import io.ktor.client.statement.HttpResponse
import io.ktor.client.statement.bodyAsText
import io.ktor.http.ContentType
import io.ktor.http.HttpHeaders
import io.ktor.http.HttpStatusCode
import io.ktor.http.contentType
import kmpl.fnb1621.pos.core.config.AppConfig
import kmpl.fnb1621.pos.core.storage.SessionStorage
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock
import kotlinx.serialization.Serializable
import kotlinx.serialization.encodeToString

@Serializable
data class ApiErrorEnvelope(
    val ok: Boolean = false,
    val message: String? = null,
)

@Serializable
private data class RefreshRequestPayload(val refreshToken: String)

@Serializable
private data class RefreshResponsePayload(
    val ok: Boolean = false,
    val accessToken: String? = null,
    val refreshToken: String? = null,
    val expiresAt: Long? = null,
    val message: String? = null,
)

class MobileApiClient(
    val httpClient: HttpClient,
    private val sessionStorage: SessionStorage,
) {
    val json = HttpClientFactory.sharedJson
    private val refreshMutex = Mutex()

    suspend inline fun <reified Res> get(
        path: String,
        authorized: Boolean = true,
        noinline builder: HttpRequestBuilder.() -> Unit = {},
    ): ApiResult<Res> = executeWithRetry(authorized) { accessToken, activeOutletId ->
        httpClient.get(buildUrl(path)) {
            if (authorized && accessToken != null) {
                header(HttpHeaders.Authorization, "Bearer $accessToken")
            }
            if (authorized && activeOutletId != null) {
                header("X-Outlet-Id", activeOutletId)
            }
            builder()
        }
    }

    suspend inline fun <reified Req, reified Res> post(
        path: String,
        body: Req,
        authorized: Boolean = true,
    ): ApiResult<Res> = executeWithRetry(authorized) { accessToken, activeOutletId ->
        httpClient.post(buildUrl(path)) {
            contentType(ContentType.Application.Json)
            if (authorized && accessToken != null) {
                header(HttpHeaders.Authorization, "Bearer $accessToken")
            }
            if (authorized && activeOutletId != null) {
                header("X-Outlet-Id", activeOutletId)
            }
            setBody(json.encodeToString(body))
        }
    }

    suspend inline fun <reified Req, reified Res> put(
        path: String,
        body: Req,
        authorized: Boolean = true,
    ): ApiResult<Res> = executeWithRetry(authorized) { accessToken, activeOutletId ->
        httpClient.put(buildUrl(path)) {
            contentType(ContentType.Application.Json)
            if (authorized && accessToken != null) {
                header(HttpHeaders.Authorization, "Bearer $accessToken")
            }
            if (authorized && activeOutletId != null) {
                header("X-Outlet-Id", activeOutletId)
            }
            setBody(json.encodeToString(body))
        }
    }

    suspend inline fun <reified Req, reified Res> patch(
        path: String,
        body: Req,
        authorized: Boolean = true,
    ): ApiResult<Res> = executeWithRetry(authorized) { accessToken, activeOutletId ->
        httpClient.patch(buildUrl(path)) {
            contentType(ContentType.Application.Json)
            if (authorized && accessToken != null) {
                header(HttpHeaders.Authorization, "Bearer $accessToken")
            }
            if (authorized && activeOutletId != null) {
                header("X-Outlet-Id", activeOutletId)
            }
            setBody(json.encodeToString(body))
        }
    }

    suspend inline fun <reified Res> delete(
        path: String,
        authorized: Boolean = true,
        noinline builder: HttpRequestBuilder.() -> Unit = {},
    ): ApiResult<Res> = executeWithRetry(authorized) { accessToken, activeOutletId ->
        httpClient.delete(buildUrl(path)) {
            if (authorized && accessToken != null) {
                header(HttpHeaders.Authorization, "Bearer $accessToken")
            }
            if (authorized && activeOutletId != null) {
                header("X-Outlet-Id", activeOutletId)
            }
            builder()
        }
    }

    fun buildUrl(path: String): String {
        val cleanPath = if (path.startsWith("/")) path else "/$path"
        return "${AppConfig.apiBaseUrl}$cleanPath"
    }

    suspend inline fun <reified Res> executeWithRetry(
        authorized: Boolean,
        noinline requestCall: suspend (accessToken: String?, activeOutletId: String?) -> HttpResponse,
    ): ApiResult<Res> {
        return when (val bodyResult = performRequestWithRetry(authorized, requestCall)) {
            is ApiResult.Success -> {
                try {
                    ApiResult.Success(json.decodeFromString<Res>(bodyResult.data))
                } catch (ex: Throwable) {
                    ApiResult.Error(
                        message = "Format respons server tidak sesuai: ${ex.message ?: "Parse error"}",
                        statusCode = null,
                    )
                }
            }
            is ApiResult.Error -> bodyResult
        }
    }

    suspend fun performRequestWithRetry(
        authorized: Boolean,
        requestCall: suspend (accessToken: String?, activeOutletId: String?) -> HttpResponse,
    ): ApiResult<String> {
        return try {
            val session = if (authorized) sessionStorage.readSession() else null
            var response = requestCall(session?.accessToken, session?.activeOutletId)

            if (authorized && response.status == HttpStatusCode.Unauthorized && session != null) {
                val refreshed = tryRefreshAccessToken(session.refreshToken)
                if (refreshed != null) {
                    response = requestCall(refreshed, session.activeOutletId)
                }
            }

            val rawBody = response.bodyAsText()
            if (response.status.value in 200..299) {
                ApiResult.Success(rawBody)
            } else {
                val errEnvelope = runCatching {
                    json.decodeFromString<ApiErrorEnvelope>(rawBody)
                }.getOrNull()
                ApiResult.Error(
                    message = errEnvelope?.message?.takeIf { it.isNotBlank() }
                        ?: "Permintaan gagal (${response.status.value}).",
                    statusCode = response.status.value,
                )
            }
        } catch (ex: Throwable) {
            ApiResult.Error(
                message = "Tidak dapat terhubung ke server (${AppConfig.apiBaseUrl}): ${ex.message ?: "Network error"}",
                statusCode = null,
            )
        }
    }

    suspend fun tryRefreshAccessToken(currentRefreshToken: String): String? {
        return refreshMutex.withLock {
            val stored = sessionStorage.readSession() ?: return@withLock null
            if (stored.refreshToken != currentRefreshToken && stored.accessToken.isNotBlank()) {
                return@withLock stored.accessToken
            }
            return@withLock try {
                val response = httpClient.post(buildUrl("/api/mobile/auth/refresh")) {
                    contentType(ContentType.Application.Json)
                    setBody(json.encodeToString(RefreshRequestPayload(currentRefreshToken)))
                }
                if (response.status.value !in 200..299) return@withLock null
                val dto = json.decodeFromString<RefreshResponsePayload>(response.bodyAsText())
                if (!dto.ok || dto.accessToken.isNullOrBlank() || dto.refreshToken.isNullOrBlank()) {
                    null
                } else {
                    sessionStorage.saveSession(
                        stored.copy(
                            accessToken = dto.accessToken,
                            refreshToken = dto.refreshToken,
                            expiresAtEpochSeconds = dto.expiresAt,
                        ),
                    )
                    dto.accessToken
                }
            } catch (_: Throwable) {
                null
            }
        }
    }
}
