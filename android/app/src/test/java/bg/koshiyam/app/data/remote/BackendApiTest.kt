package bg.koshiyam.app.data.remote

import bg.koshiyam.app.data.MenuRepository
import io.ktor.client.engine.mock.MockEngine
import io.ktor.client.engine.mock.respond
import io.ktor.client.engine.okhttp.OkHttp
import io.ktor.client.plugins.HttpTimeoutCapability
import io.ktor.client.request.HttpRequestData
import io.ktor.http.HttpHeaders
import io.ktor.http.HttpStatusCode
import io.ktor.http.headers
import java.io.File
import java.net.InetAddress
import java.net.ServerSocket
import java.net.Socket
import java.time.Duration
import java.time.Instant
import java.time.ZoneOffset
import java.time.format.DateTimeFormatter
import kotlin.concurrent.thread
import kotlin.math.abs
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.async
import kotlinx.coroutines.runBlocking
import kotlinx.serialization.json.JsonPrimitive
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test

/** A server on this machine that reads each request, says nothing for [silenceMillis], then names the path asked. */
private class SlowServer(private val silenceMillis: Long) : AutoCloseable {
    private val listening = ServerSocket(0, 5, InetAddress.getByName("127.0.0.1"))
    val port: Int get() = listening.localPort

    private val accepting = thread(isDaemon = true) {
        while (!listening.isClosed) {
            val client = runCatching { listening.accept() }.getOrNull() ?: break
            thread(isDaemon = true) { runCatching { client.use(::answer) } }
        }
    }

    private fun answer(client: Socket) {
        val input = client.getInputStream().bufferedReader(Charsets.ISO_8859_1)
        val path = input.readLine().orEmpty().split(' ').getOrElse(1) { "" }
        var bodyLength = 0
        while (true) {
            val line = input.readLine() ?: break
            if (line.isEmpty()) break
            if (line.startsWith("content-length:", ignoreCase = true)) bodyLength = line.substringAfter(':').trim().toInt()
        }
        // Read the body too: closing with unread bytes resets the connection and can lose the answer.
        val body = CharArray(bodyLength)
        var read = 0
        while (read < bodyLength) read += input.read(body, read, bodyLength - read).also { if (it < 0) return }
        Thread.sleep(silenceMillis)
        val json = """{"path":"$path"}"""
        client.getOutputStream().apply {
            write("HTTP/1.1 200 OK\r\nContent-Type: application/json\r\nContent-Length: ${json.length}\r\nConnection: close\r\n\r\n$json".toByteArray(Charsets.ISO_8859_1))
            flush()
        }
    }

    override fun close() {
        listening.close()
        accepting.join(1_000)
    }
}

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
        val swapLimits = swap.getCapabilityOrNull(HttpTimeoutCapability)
        val usualLimits = generate.getCapabilityOrNull(HttpTimeoutCapability)
        assertEquals(125_000L, swapLimits?.requestTimeoutMillis)
        assertEquals(60_000L, usualLimits?.requestTimeoutMillis)
        // The wait for the next byte is a limit of its own. Left unset, the transport's ten seconds apply.
        assertEquals(125_000L, swapLimits?.socketTimeoutMillis)
        assertEquals(60_000L, usualLimits?.socketTimeoutMillis)
        assertEquals("Bearer access-token", swap.headers[HttpHeaders.Authorization])
    }

    @Test
    fun anAnswerThatComesAfterMoreThanTenSilentSecondsIsStillHeard() {
        // Asked of the real transport, because the ten-second limit is its own and a stand-in has none: the server
        // says nothing while it works on a swap or an online search, and both may take longer than that.
        SlowServer(silenceMillis = 11_000).use { server ->
            val overTheNetwork = BackendApi({ "access-token" }, OkHttp.create {
                addInterceptor { chain ->
                    val asked = chain.request()
                    chain.proceed(asked.newBuilder().url("http://127.0.0.1:${server.port}${asked.url.encodedPath}").build())
                }
            })
            runBlocking {
                val search = async(Dispatchers.IO) { overTheNetwork.post("/api/products/search-online") }
                val swap = async(Dispatchers.IO) {
                    overTheNetwork.post("/api/menus/swap", timeoutMillis = MenuRepository.SWAP_TIMEOUT_MS)
                }
                assertEquals(JsonPrimitive("/api/products/search-online"), search.await()["path"])
                assertEquals(JsonPrimitive("/api/menus/swap"), swap.await()["path"])
            }
        }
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
