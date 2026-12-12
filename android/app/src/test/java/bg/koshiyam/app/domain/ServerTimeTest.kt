package bg.koshiyam.app.domain

import bg.koshiyam.app.data.remote.MenuDto
import java.time.Instant
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

class ServerTimeTest {
    @Test
    fun readsEveryShapeTheServerSends() {
        val expected = Instant.parse("2026-12-06T10:00:00.123456Z")
        val shapes = listOf(
            "2026-12-06T10:00:00.123456+00:00", // the database API
            "2026-12-06T10:00:00.123456Z",
            "2026-12-06 10:00:00.123456+00", // the database's own text form
            "2026-12-06 10:00:00.123456+00:00",
            "2026-12-06T10:00:00.123456", // no zone means UTC
            "2026-12-06T12:00:00.123456+02:00",
            "2026-12-06T05:00:00.123456-05:00",
            "  2026-12-06T10:00:00.123456Z ",
        )
        for (text in shapes) assertEquals(text, expected, ServerTime.parse(text))
        assertEquals(Instant.parse("2026-12-06T10:00:00Z"), ServerTime.parse("2026-12-06T10:00:00+00:00"))
    }

    @Test
    fun anythingElseIsNotATime() {
        for (text in listOf(null, "", "   ", "yesterday", "2026-13-40T10:00:00Z", "2026-12-06", "2026-12-06T10:00:00+0")) {
            assertNull(text, ServerTime.parse(text))
        }
    }

    @Test
    fun theRefundWindowReadsTheDatabasesTimestamps() {
        val now = Instant.parse("2026-11-02T12:00:00Z")
        assertTrue(Billing.withinRefundWindow("2026-11-01T12:30:00.654321+00:00", null, now))
        assertTrue(Billing.withinRefundWindow("2026-11-01 12:30:00+00", null, now))
        assertTrue(Billing.withinRefundWindow("2026-11-01T14:30:00+02:00", null, now))
        assertTrue(Billing.withinRefundWindow("2026-11-01 12:30:00", null, now))
        assertFalse("47 hours and 59 minutes are inside, 48 hours and a minute are not", Billing.withinRefundWindow("2026-10-31T11:59:00+00:00", null, now))
        assertFalse(Billing.withinRefundWindow("not a date", null, now))
    }

    @Test
    fun untilAnAnswerWasSeenTheClockIsThePhones() {
        val phone = Instant.parse("2026-12-06T12:30:00Z")
        assertEquals(phone, ServerClock { phone }.now())
    }

    @Test
    fun theClockFollowsTheServerAndKeepsRunning() {
        var phone = Instant.parse("2026-12-06T12:30:00Z") // set half an hour ahead
        val clock = ServerClock { phone }
        clock.observe("Sun, 06 Dec 2026 12:00:00 GMT")
        assertEquals(Instant.parse("2026-12-06T12:00:00Z"), clock.now())
        phone = phone.plusSeconds(90)
        assertEquals(Instant.parse("2026-12-06T12:01:30Z"), clock.now())

        // A later answer corrects it again, for a phone whose clock was changed meanwhile.
        phone = Instant.parse("2026-12-06T09:00:00Z")
        clock.observe("Sun, 06 Dec 2026 12:05:00 GMT")
        assertEquals(Instant.parse("2026-12-06T12:05:00Z"), clock.now())
    }

    @Test
    fun aDateThatCannotBeReadChangesNothing() {
        val phone = Instant.parse("2026-12-06T12:30:00Z")
        val clock = ServerClock { phone }
        clock.observe("Sun, 06 Dec 2026 12:00:00 GMT")
        for (header in listOf(null, "", "tomorrow", "2026-12-06T12:00:00Z", "Mon, 06 Dec 2026 12:00:00 GMT")) clock.observe(header)
        assertEquals(Instant.parse("2026-12-06T12:00:00Z"), clock.now())
    }

    @Test
    fun aPhoneClockSetAheadDoesNotMakeARunningGenerationLookStopped() {
        val menu = MenuDto(id = "m", status = "generating", startDate = "2026-12-06", days = 7, budgetEur = 80.0, createdAt = "2026-12-06T12:00:00.123456+00:00")
        val phone = Instant.parse("2026-12-06T12:31:00Z") // half an hour ahead of the server, one minute into the run
        val clock = ServerClock { phone }
        assertFalse("by the phone's own clock the run looks 31 minutes old", menu.isGenerating(phone))
        clock.observe("Sun, 06 Dec 2026 12:01:00 GMT")
        assertTrue(menu.isGenerating(clock.now()))
    }
}
