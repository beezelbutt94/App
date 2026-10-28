package bg.koshiyam.app.data.remote

import android.content.Context
import bg.koshiyam.app.BuildConfig
import bg.koshiyam.app.data.secure.KeystoreSessionManager
import io.github.jan.supabase.SupabaseClient
import io.github.jan.supabase.auth.Auth
import io.github.jan.supabase.auth.auth
import io.github.jan.supabase.createSupabaseClient
import io.github.jan.supabase.postgrest.Postgrest
import io.github.jan.supabase.realtime.Realtime
import io.ktor.client.HttpClient
import io.ktor.client.engine.okhttp.OkHttp
import io.ktor.client.plugins.HttpTimeout
import io.ktor.client.request.bearerAuth
import io.ktor.client.request.get
import io.ktor.client.request.post
import io.ktor.client.request.setBody
import io.ktor.client.statement.HttpResponse
import io.ktor.client.statement.bodyAsText
import io.ktor.http.ContentType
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

/** A structured error from the КоШиЯм API, e.g. code = "budget_too_low" with details. */
class ApiException(val status: Int, val code: String, override val message: String, val details: JsonElement?) : Exception(message)

/** Calls the Vercel backend with the user's Supabase access token. */
class BackendApi(private val supabase: SupabaseClient) {
    private val http = HttpClient(OkHttp) {
        install(HttpTimeout) {
            requestTimeoutMillis = 60_000
            connectTimeoutMillis = 15_000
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

    suspend fun post(path: String, body: JsonObject = JsonObject(emptyMap())): JsonObject {
        val token = supabase.auth.currentSessionOrNull()?.accessToken
            ?: throw ApiException(401, "unauthenticated", "Sign in first", null)
        val response: HttpResponse = http.post("${BuildConfig.API_BASE_URL}$path") {
            bearerAuth(token)
            contentType(ContentType.Application.Json)
            setBody(body.toString())
        }
        return parse(response)
    }

    private suspend fun parse(response: HttpResponse): JsonObject {
        val text = response.bodyAsText()
        if (!response.status.isSuccess()) {
            val error = runCatching { AppJson.decodeFromString(ApiErrorBody.serializer(), text).error }.getOrNull()
            throw ApiException(response.status.value, error?.code ?: "http_${response.status.value}", error?.message ?: text.take(300), error?.details)
        }
        // A proxy or captive portal can answer 200 with an HTML page: report it instead of crashing on a cast.
        return runCatching { AppJson.parseToJsonElement(text) as? JsonObject }.getOrNull()
            ?: throw ApiException(response.status.value, "bad_response", "Unexpected response from the server", null)
    }
}
