package bg.koshiyam.app.data.remote

import bg.koshiyam.app.data.MenuRepository
import io.ktor.client.engine.mock.MockEngine
import io.ktor.client.engine.mock.respond
import io.ktor.client.plugins.HttpTimeoutCapability
import io.ktor.client.request.HttpRequestData
import io.ktor.http.HttpHeaders
import io.ktor.http.HttpStatusCode
import io.ktor.http.headers
import java.io.File
import java.time.Duration
import java.time.Instant
import java.time.ZoneOffset
import java.time.format.DateTimeFormatter
import kotlin.math.abs
import kotlinx.coroutines.runBlocking
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test

class BackendApiTest {
    private class Answer(val status: Int, val body: String, val date: Instant? = null, val type: String = "application/json")

    private val requests = mutableListOf<HttpRequestData>()
    @Volatile private var answer = Answer(200, """{"ok":true}""")
    @Volatile private var token: String? = "access-token"

    private val api = BackendApi({ token }, MockEngine { request ->
        synchronized(requests) { requests += request }
        val a = answer
        respond(a.body, HttpStatusCode.fromValue(a.status), headers {
            append(HttpHeaders.ContentType, a.type)
            a.date?.let { append(HttpHeaders.Date, DateTimeFormatter.RFC_1123_DATE_TIME.format(it.atOffset(ZoneOffset.UTC))) }
        })
    })

    private fun failure(block: suspend () -> Unit): ApiException = runBlocking {
        try {
            block()
        } catch (e: ApiException) {
            return@runBlocking e
        }
        throw AssertionError("expected the call to be refused")
    }

    /** How far the API's clock is from this machine's, in seconds. */
    private fun clockAhead(): Long = Duration.between(Instant.now(), api.clock.now()).seconds

    private fun assertClockAhead(expectedSeconds: Long) =
        assertTrue("the clock is ${clockAhead()} s ahead, expected about $expectedSeconds", abs(clockAhead() - expectedSeconds) <= 5)

    private val hourBehind: Instant get() = Instant.now().minusSeconds(3600)

    @Test
    fun anAnswerFromTheApiSetsTheClock() = runBlocking<Unit> {
        assertClockAhead(0)
        answer = Answer(200, """{"min_version_code":1}""", date = hourBehind)
        api.getPublic("/api/version")
        assertClockAhead(-3600)
    }

    @Test
    fun aPageThatIsNotTheApisDoesNotSetTheClock() {
        // A captive portal answers every address with its own page, and its own idea of the time.
        answer = Answer(200, "<html>Sign in to this network</html>", date = hourBehind, type = "text/html")
        assertEquals("bad_response", failure { api.getPublic("/api/version") }.code)
        assertClockAhead(0)

        answer = Answer(200, "[]", date = hourBehind)
        assertEquals("bad_response", failure { api.getPublic("/api/version") }.code)
        assertClockAhead(0)
    }

    @Test
    fun aRefusalFromTheApiSetsTheClockAndAnErrorPageDoesNot() {
        answer = Answer(409, """{"error":{"code":"already_generating","message":"A plan is already being generated"}}""", date = hourBehind)
        val refused = failure { api.post("/api/plan/generate") }
        assertEquals(409, refused.status)
        assertEquals("already_generating", refused.code)
        assertClockAhead(-3600)

        answer = Answer(502, "<html>Bad gateway</html>", date = Instant.now().plusSeconds(5 * 3600), type = "text/html")
        assertEquals("http_502", failure { api.post("/api/plan/generate") }.code)
        assertClockAhead(-3600)
    }

    @Test
    fun aSlowEndpointGetsTheTimeItNeedsAndTheOthersTheUsualLimit() = runBlocking<Unit> {
        api.post("/api/menus/swap", timeoutMillis = MenuRepository.SWAP_TIMEOUT_MS)
        api.post("/api/plan/generate")
        val (swap, generate) = synchronized(requests) { requests.toList() }
        assertEquals(125_000L, swap.getCapabilityOrNull(HttpTimeoutCapability)?.requestTimeoutMillis)
        assertEquals(60_000L, generate.getCapabilityOrNull(HttpTimeoutCapability)?.requestTimeoutMillis)
        assertEquals("Bearer access-token", swap.headers[HttpHeaders.Authorization])
    }

    @Test
    fun theAppWaitsForASwapLongerThanTheServerMayWorkOnIt() {
        var dir: File? = File("").absoluteFile
        while (dir != null && !File(dir, "backend/api/menus/swap.ts").isFile) dir = dir.parentFile
        val source = File(checkNotNull(dir) { "the repository's backend folder was not found" }, "backend/api/menus/swap.ts").readText()
        val serverSeconds = checkNotNull(Regex("""export const config = \{ maxDuration: (\d+) \}""").find(source)) {
            "the swap endpoint no longer states its time limit the way this test reads it"
        }.groupValues[1].toLong()
        assertTrue(
            "the app gives up after ${MenuRepository.SWAP_TIMEOUT_MS} ms, the server may work for $serverSeconds s",
            MenuRepository.SWAP_TIMEOUT_MS > serverSeconds * 1000,
        )
    }

    @Test
    fun nobodySignedInSendsNothing() {
        token = null
        val refused = failure { api.post("/api/plan/generate") }
        assertEquals(401, refused.status)
        assertEquals("unauthenticated", refused.code)
        assertTrue(synchronized(requests) { requests.isEmpty() })
    }
}
