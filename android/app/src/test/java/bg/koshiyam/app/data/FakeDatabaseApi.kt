package bg.koshiyam.app.data

import bg.koshiyam.app.data.remote.AppJson
import io.github.jan.supabase.SupabaseClient
import io.github.jan.supabase.createSupabaseClient
import io.github.jan.supabase.postgrest.Postgrest
import io.github.jan.supabase.serializer.KotlinXSerializer
import io.ktor.client.engine.mock.MockEngine
import io.ktor.client.engine.mock.respond
import io.ktor.client.engine.mock.toByteArray
import io.ktor.http.HttpHeaders
import io.ktor.http.HttpMethod
import io.ktor.http.HttpStatusCode
import io.ktor.http.Url
import io.ktor.http.headersOf
import java.io.IOException
import java.util.concurrent.ConcurrentHashMap
import kotlinx.coroutines.CompletableDeferred
import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonNull
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive
import kotlinx.serialization.json.put

/**
 * The database's REST API as the app's settings and store-picker code uses it, kept in memory. The real Supabase
 * client talks to it, so a test sees the requests the app really sends and gets answers shaped like PostgREST's:
 * `eq` and `in` filters, the `select` list, the row's `updated_at` moved by every write (the database has a trigger
 * for that), a duplicate key, a column this database does not have, and the store functions.
 */
class FakeDatabaseApi {
    /** One request the app sent. [table] is the path after `/rest/v1/`; [query] is the query string as it went over the wire. */
    data class Call(val method: String, val table: String, val query: String, val rows: List<JsonObject>) {
        override fun toString() = "$method $table"
    }

    private val lock = Any()
    private val preferences = mutableMapOf<String, JsonObject>()
    private val storeRows = mutableListOf<JsonObject>()
    private val recorded = mutableListOf<Call>()
    private val consentRows = mutableListOf<JsonObject>()
    private val held = ConcurrentHashMap<String, CompletableDeferred<Unit>>()
    private var writes = 0

    /** Columns this database does not have: a write that names one is refused, as by PostgREST's schema cache. */
    @Volatile var missingColumns: Set<String> = emptySet()

    /** How many of the next reads of `preferences` are answered with a server error. */
    @Volatile var failReads = 0

    /** Writes to `preferences` are answered with a server error. */
    @Volatile var failWrites = false

    /** Consent documents whose record cannot be stored. */
    @Volatile var failConsents: Set<String> = emptySet()

    /** No connection: every request fails before it is answered. */
    @Volatile var offline = false

    /** Runs once, right after the next read of `preferences` was answered: something else writing in between. */
    @Volatile var afterNextRead: (() -> Unit)? = null

    val client: SupabaseClient = createSupabaseClient("https://example.supabase.co", "anon-key") {
        defaultSerializer = KotlinXSerializer(AppJson)
        httpEngine = MockEngine { request ->
            if (offline) throw IOException("no connection")
            val text = request.body.toByteArray().decodeToString()
            val rows = when (val body = text.takeIf { it.isNotBlank() }?.let(AppJson::parseToJsonElement)) {
                null -> emptyList()
                is JsonArray -> body.map { it.jsonObject }
                else -> listOf(body.jsonObject)
            }
            val path = request.url.encodedPath.removePrefix("/rest/v1/")
            synchronized(lock) { recorded += Call(request.method.value, path, request.url.encodedQuery, rows) }
            held[path]?.await()
            val representation = request.headers[HttpHeaders.Prefer].orEmpty().contains("return=representation")
            val (status, answer) = synchronized(lock) { answer(request.method, path, request.url, rows, representation) }
            respond(answer, status, headersOf(HttpHeaders.ContentType, "application/json"))
        }
        install(Postgrest)
    }

    fun calls(): List<Call> = synchronized(lock) { recorded.toList() }

    /**
     * Requests to [path] (e.g. "rpc/nearest_stores") are received but not answered until the returned value is
     * completed: a slow connection.
     */
    fun hold(path: String): CompletableDeferred<Unit> = CompletableDeferred<Unit>().also { held[path] = it }

    /** A store the picker can find. */
    fun store(id: String, city: String = "Варна", lat: Double? = 43.2, lng: Double? = 27.9): Unit = synchronized(lock) {
        storeRows += buildJsonObject {
            put("id", id)
            put("chain_code", "lidl")
            put("name", "Lidl $id")
            put("city", city)
            lat?.let { put("lat", it) }
            lng?.let { put("lng", it) }
        }
    }

    /** The requests that change the `preferences` table. */
    fun writes(): List<Call> = calls().filter { it.table == "preferences" && it.method != "GET" }

    fun consents(): List<JsonObject> = synchronized(lock) { consentRows.toList() }

    fun row(userId: String): JsonObject? = synchronized(lock) { preferences[userId] }

    /** A household that already has its settings. */
    fun seed(userId: String, vararg columns: Pair<String, JsonElement>): JsonObject = synchronized(lock) {
        val row = buildJsonObject {
            put("user_id", userId)
            put("diet", "omnivore")
            put("budget_eur", 60)
            columns.forEach { (name, value) -> put(name, value) }
            put("updated_at", nextTimestamp())
        }
        preferences[userId] = row
        row
    }

    /** Something else (another screen, the web) writes the row. */
    fun change(userId: String, vararg columns: Pair<String, JsonElement>): Unit = synchronized(lock) {
        val row = checkNotNull(preferences[userId]) { "no row for $userId" }
        preferences[userId] = JsonObject(row + columns + ("updated_at" to JsonPrimitive(nextTimestamp())))
    }

    private fun nextTimestamp(): String {
        writes += 1
        return "2026-12-06T10:%02d:%02d.123456+00:00".format(writes / 60, writes % 60)
    }

    private fun answer(method: HttpMethod, table: String, url: Url, rows: List<JsonObject>, representation: Boolean): Pair<HttpStatusCode, String> {
        val arguments = rows.singleOrNull().orEmpty()
        return when {
            table == "preferences" && method == HttpMethod.Get -> read(url)
            table == "preferences" && method == HttpMethod.Patch -> update(url, rows.single(), representation)
            table == "preferences" && method == HttpMethod.Post -> insert(url, rows, representation)
            table == "consents" && method == HttpMethod.Post -> consent(rows)
            table == "stores" && method == HttpMethod.Get -> HttpStatusCode.OK to selected(matching(storeRows, url), url)
            table == "rpc/store_cities" -> HttpStatusCode.OK to cities()
            table == "rpc/nearest_stores" -> HttpStatusCode.OK to JsonArray(
                storeRows.filter { "lat" in it && "lng" in it }.take(arguments["p_limit"]?.jsonPrimitive?.content?.toInt() ?: 25),
            ).toString()
            table == "rpc/match_nearest_store" -> HttpStatusCode.OK to "[]"
            table == "rpc/stores_in_city" -> HttpStatusCode.OK to JsonArray(storeRows.filter { it["city"] == arguments["p_city"] }).toString()
            else -> HttpStatusCode.NotFound to error("PGRST205", "Could not find the table 'public.$table' in the schema cache")
        }
    }

    private fun cities(): String = JsonArray(
        storeRows.groupBy { it.getValue("city").jsonPrimitive.content }.map { (city, stores) ->
            buildJsonObject {
                put("city", city)
                put("stores", stores.size)
                put("lat", 43.2)
                put("lng", 27.9)
            }
        },
    ).toString()

    private fun read(url: Url): Pair<HttpStatusCode, String> {
        if (failReads > 0) {
            failReads -= 1
            return failure()
        }
        val answer = HttpStatusCode.OK to selected(matching(preferences.values, url), url)
        afterNextRead?.let { hook ->
            afterNextRead = null
            hook()
        }
        return answer
    }

    private fun update(url: Url, columns: JsonObject, representation: Boolean): Pair<HttpStatusCode, String> {
        if (failWrites) return failure()
        unknownColumn(columns)?.let { return it }
        val updated = matching(preferences.values.toList(), url).map { row ->
            JsonObject(row + columns + ("updated_at" to JsonPrimitive(nextTimestamp()))).also { preferences[it.userId()] = it }
        }
        return if (representation) HttpStatusCode.OK to selected(updated, url) else HttpStatusCode.NoContent to ""
    }

    private fun insert(url: Url, rows: List<JsonObject>, representation: Boolean): Pair<HttpStatusCode, String> {
        if (failWrites) return failure()
        rows.forEach { row -> unknownColumn(row)?.let { return it } }
        if (rows.any { it.userId() in preferences }) {
            return HttpStatusCode.Conflict to error("23505", "duplicate key value violates unique constraint \"preferences_pkey\"")
        }
        val inserted = rows.map { row ->
            JsonObject(row + ("updated_at" to JsonPrimitive(nextTimestamp()))).also { preferences[it.userId()] = it }
        }
        return HttpStatusCode.Created to if (representation) selected(inserted, url) else ""
    }

    private fun consent(rows: List<JsonObject>): Pair<HttpStatusCode, String> {
        if (rows.any { it["document"]?.jsonPrimitive?.content in failConsents }) return failure()
        consentRows += rows
        return HttpStatusCode.Created to ""
    }

    /** The rows every filter in the query string accepts. The code under test filters with `eq` and `in` only. */
    private fun matching(rows: Collection<JsonObject>, url: Url): List<JsonObject> {
        val filters = url.parameters.entries().filter { it.key != "select" }
        return rows.filter { row ->
            filters.all { (column, conditions) ->
                val value = (row[column] as? JsonPrimitive)?.content
                conditions.all { condition ->
                    when {
                        condition.startsWith("eq.") -> value == condition.removePrefix("eq.")
                        condition.startsWith("in.(") && condition.endsWith(")") ->
                            value in condition.removePrefix("in.(").removeSuffix(")").split(',').map { it.trim().removeSurrounding("\"") }
                        else -> error("a filter this fake does not know: $column=$condition")
                    }
                }
            }
        }
    }

    private fun selected(rows: List<JsonObject>, url: Url): String {
        val columns = url.parameters["select"]?.split(',')?.map { it.trim() } ?: listOf("*")
        return JsonArray(rows.map { row -> if ("*" in columns) row else JsonObject(row.filterKeys { it in columns }) }).toString()
    }

    private fun unknownColumn(columns: JsonObject): Pair<HttpStatusCode, String>? =
        columns.keys.firstOrNull { it in missingColumns }?.let { column ->
            HttpStatusCode.BadRequest to error("PGRST204", "Could not find the '$column' column of 'preferences' in the schema cache")
        }

    private fun failure() = HttpStatusCode.InternalServerError to error("XX000", "the database is not answering")

    private fun error(code: String, message: String): String = buildJsonObject {
        put("code", code)
        put("details", JsonNull)
        put("hint", JsonNull)
        put("message", message)
    }.toString()

    private fun JsonObject.userId(): String = getValue("user_id").jsonPrimitive.content
}
