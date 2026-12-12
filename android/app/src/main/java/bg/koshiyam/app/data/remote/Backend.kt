package bg.koshiyam.app.data.remote

import android.content.Context
import bg.koshiyam.app.BuildConfig
import bg.koshiyam.app.data.secure.KeystoreSessionManager
import bg.koshiyam.app.domain.ServerClock
import io.github.jan.supabase.SupabaseClient
import io.github.jan.supabase.auth.Auth
import io.github.jan.supabase.auth.auth
import io.github.jan.supabase.createSupabaseClient
import io.github.jan.supabase.postgrest.Postgrest
import io.github.jan.supabase.realtime.Realtime
import io.ktor.client.call.body
import io.ktor.client.HttpClient
import io.ktor.client.engine.HttpClientEngine
import io.ktor.client.engine.okhttp.OkHttp
import io.ktor.client.plugins.HttpTimeout
import io.ktor.client.plugins.timeout
import io.ktor.client.request.bearerAuth
import io.ktor.client.request.get
import io.ktor.client.request.post
import io.ktor.client.request.setBody
import io.ktor.client.statement.HttpResponse
import io.ktor.client.statement.bodyAsText
import io.ktor.http.ContentType
import io.ktor.http.HttpHeaders
import io.ktor.http.contentType
import io.ktor.http.isSuccess
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonObject

val AppJson = Json {
    ignoreUnknownKeys = true
    explicitNulls = false
    encodeDefaults = true
}

fun createSupabase(context: Context): SupabaseClient = createSupabaseClient(BuildConfig.SUPABASE_URL, BuildConfig.SUPABASE_ANON_KEY) {
    defaultSerializer = io.github.jan.supabase.serializer.KotlinXSerializer(AppJson)
    install(Auth) {
        scheme = "koshiyam"
        host = "auth"
        sessionManager = KeystoreSessionManager(context, AppJson)
    }
    install(Postgrest)
    install(Realtime) // live shopping list shared by a household
}

/** How long the app waits for an answer, and for the next byte of one, unless a call asks for more. */
private const val REQUEST_TIMEOUT_MS = 60_000L

/** A structured error from the КоШиЯм API, e.g. code = "budget_too_low" with details. */
class ApiException(val status: Int, val code: String, override val message: String, val details: JsonElement?) : Exception(message)

/** Raw, independently verifiable bytes and the digest sent in the HTTP header. */
data class CatalogVersionBody(val bytes: ByteArray, val sha256: String)

/**
 * Calls the Vercel backend with the user's Supabase access token. [accessToken] answers null while nobody is signed
 * in; [engine] is the HTTP transport, replaced in tests.
 */
class BackendApi(private val accessToken: () -> String?, engine: HttpClientEngine = OkHttp.create()) {
    constructor(supabase: SupabaseClient) : this({ supabase.auth.currentSessionOrNull()?.accessToken })

    /** The server's time, learnt from the answers below. */
    val clock = ServerClock()

    private val http = HttpClient(engine) {
        install(HttpTimeout) {
            requestTimeoutMillis = REQUEST_TIMEOUT_MS
            connectTimeoutMillis = 15_000
            // The transport has a limit of its own, ten seconds without a byte, and it applies unless this one is
            // set. The server says nothing while it works on a swap or an online search, often for longer.
            socketTimeoutMillis = REQUEST_TIMEOUT_MS
        }
        expectSuccess = false
    }

    /** Public endpoints that need no session (e.g. the version check). */
    suspend fun getPublic(path: String): JsonObject = parse(http.get("${BuildConfig.API_BASE_URL}$path"))

    /** Public endpoints that take a body without a session (account creation). */
    suspend fun postPublic(path: String, body: JsonObject): JsonObject {
        val response: HttpResponse = http.post("${BuildConfig.API_BASE_URL}$path") {
            contentType(ContentType.Application.Json)
            setBody(body.toString())
        }
        return parse(response)
    }

    /**
     * [timeoutMillis] is for an endpoint that may answer later than the usual limit: giving up before the server
     * does would report a failure for a change the server then still makes.
     */
    suspend fun post(path: String, body: JsonObject = JsonObject(emptyMap()), timeoutMillis: Long? = null): JsonObject {
        val token = token()
        val response: HttpResponse = http.post("${BuildConfig.API_BASE_URL}$path") {
            bearerAuth(token)
            contentType(ContentType.Application.Json)
            setBody(body.toString())
            if (timeoutMillis != null) timeout {
                requestTimeoutMillis = timeoutMillis
                socketTimeoutMillis = timeoutMillis
            }
        }
        return parse(response)
    }

    /** Authenticated, read-only recipe API. Does not enable catalog sync by itself. */
    suspend fun getCatalogJson(path: String): JsonObject {
        require(path.startsWith("/api/catalog/") && !path.contains("..") && !path.contains("//")) {
            "Only recipe catalog endpoints are allowed"
        }
        val token = token()
        return parse(http.get("${BuildConfig.API_BASE_URL}$path") { bearerAuth(token) })
    }

    /** Keep the exact response bytes for SHA-256 verification before JSON parsing. */
    suspend fun getCatalogVersion(versionId: String): CatalogVersionBody {
        require(Regex("[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}")
            .matches(versionId)) { "Invalid recipe version identifier" }
        val token = token()
        val response = http.get("${BuildConfig.API_BASE_URL}/api/catalog/version?version_id=$versionId") {
            bearerAuth(token)
        }
        if (!response.status.isSuccess()) {
            parse(response) // Throws structured ApiException; never cache the error body.
            error("Unexpected catalog response")
        }
        val advertised = response.headers["x-koshiyam-content-sha256"]
            ?: throw ApiException(502, "missing_digest", "Catalog version digest is missing", null)
        val bytes = response.body<ByteArray>()
        require(bytes.size in 2..1_048_576) { "Catalog version response is too large or empty" }
        return CatalogVersionBody(bytes, advertised)
    }

    private fun token(): String = accessToken() ?: throw ApiException(401, "unauthenticated", "Sign in first", null)

    private suspend fun parse(response: HttpResponse): JsonObject {
        val text = response.bodyAsText()
        if (!response.status.isSuccess()) {
            val error = runCatching { AppJson.decodeFromString(ApiErrorBody.serializer(), text).error }.getOrNull()
            if (error != null) clock.observe(response.headers[HttpHeaders.Date])
            throw ApiException(response.status.value, error?.code ?: "http_${response.status.value}", error?.message ?: text.take(300), error?.details)
        }
        // A proxy or captive portal can answer 200 with an HTML page: report it instead of crashing on a cast.
        val json = runCatching { AppJson.parseToJsonElement(text) as? JsonObject }.getOrNull()
            ?: throw ApiException(response.status.value, "bad_response", "Unexpected response from the server", null)
        // Only an answer that is recognisably ours sets the clock, never a portal's page.
        clock.observe(response.headers[HttpHeaders.Date])
        return json
    }
}
