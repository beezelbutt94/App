package bg.koshiyam.app.domain

import java.time.Duration
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

/** When the background check looks again for a plan that is still being generated. */
class PlanPollTest {
    private val minute = Duration.ofMinutes(1)

    @Test
    fun aPlanThisPhoneAskedForIsFollowedByItsStatusWhateverThePhonesClockSays() {
        // A wall clock set ahead calls the run stale (freshByClock = false) from its first second.
        assertTrue(PlanPoll.again("generating", attempt = 0, sinceAsked = minute, freshByClock = false))
        assertTrue(PlanPoll.again("generating", attempt = 4, sinceAsked = Duration.ZERO, freshByClock = false))
        assertTrue(PlanPoll.again("generating", attempt = 9, sinceAsked = PlanPoll.FOLLOW_FOR, freshByClock = false))
    }

    @Test
    fun aRunThatWasStoppedOnTheServerIsNotWaitedForAllDay() {
        // No run outlives the API function: long after the request, "generating" is a row that was left behind,
        // also when a wall clock set back still calls it fresh.
        assertFalse(PlanPoll.again("generating", attempt = 5, sinceAsked = PlanPoll.FOLLOW_FOR.plusSeconds(1), freshByClock = true))
        assertFalse(PlanPoll.again("generating", attempt = 5, sinceAsked = Duration.ofHours(6), freshByClock = true))
    }

    @Test
    fun theRegularSyncGoesByTheTenMinuteRule() {
        // Nobody on this phone asked: the plan was started elsewhere, or is a row that was left behind.
        assertTrue(PlanPoll.again("generating", attempt = 0, sinceAsked = null, freshByClock = true))
        assertFalse(PlanPoll.again("generating", attempt = 0, sinceAsked = null, freshByClock = false))
    }

    @Test
    fun afterARestartOfThePhoneTheTenMinuteRuleDecides() {
        // The counter the request was stamped with started again from zero: "since" comes out negative.
        val unknown = Duration.ofMinutes(-90)
        assertTrue(PlanPoll.again("generating", attempt = 1, sinceAsked = unknown, freshByClock = true))
        assertFalse(PlanPoll.again("generating", attempt = 1, sinceAsked = unknown, freshByClock = false))
    }

    @Test
    fun aPlanThatEndedOrTooManyChecksEndTheWait() {
        for (status in listOf("ready", "failed", null)) {
            assertFalse(status, PlanPoll.again(status, attempt = 0, sinceAsked = minute, freshByClock = true))
        }
        assertFalse(PlanPoll.again("generating", attempt = PlanPoll.MAX_ATTEMPTS, sinceAsked = minute, freshByClock = true))
        assertTrue(PlanPoll.again("generating", attempt = PlanPoll.MAX_ATTEMPTS - 1, sinceAsked = minute, freshByClock = true))
    }
}
