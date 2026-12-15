package bg.koshiyam.app.ui.screens

import bg.koshiyam.app.data.remote.MenuDto
import java.io.IOException
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.cancelAndJoin
import kotlinx.coroutines.launch
import kotlinx.coroutines.test.advanceTimeBy
import kotlinx.coroutines.test.advanceUntilIdle
import kotlinx.coroutines.test.currentTime
import kotlinx.coroutines.test.runTest
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test

/** Waiting for a plan this phone asked for. Time here is virtual: the tests do not sleep. */
@OptIn(ExperimentalCoroutinesApi::class)
class AwaitGenerationTest {
    // Created long ago by any clock: the wait follows the server's status, not an age the phone works out.
    private fun menu(status: String) =
        MenuDto(id = "m", status = status, startDate = "2026-12-06", days = 7, budgetEur = 80.0, createdAt = "2020-01-01T00:00:00+00:00")

    @Test
    fun waitsForAsLongAsTheServerSaysThePlanIsBeingMade() = runTest {
        var checks = 0
        awaitGeneration {
            checks += 1
            if (checks < 5) menu("generating") else menu("ready")
        }
        assertEquals(5, checks)
        assertEquals(25_000, currentTime)
    }

    @Test
    fun aPlanThatFailedEndsTheWaitToo() = runTest {
        var checks = 0
        awaitGeneration {
            checks += 1
            menu("failed")
        }
        assertEquals(1, checks)
    }

    @Test
    fun aCheckThatFailsOrFindsNoMenuIsSimplyTriedAgain() = runTest {
        var checks = 0
        awaitGeneration {
            checks += 1
            when (checks) {
                1 -> throw IOException("no connection")
                2 -> null
                else -> menu("ready")
            }
        }
        assertEquals(3, checks)
    }

    @Test
    fun givesUpAfterItsChecks() = runTest {
        var checks = 0
        awaitGeneration {
            checks += 1
            menu("generating")
        }
        assertEquals(40, checks)
        assertEquals(200_000, currentTime)
    }

    @Test
    fun leavingEndsTheWait() = runTest {
        var checks = 0
        val waiting = launch {
            awaitGeneration {
                checks += 1
                menu("generating")
            }
        }
        advanceTimeBy(12_000)
        waiting.cancelAndJoin()
        advanceUntilIdle()
        assertEquals(2, checks)
    }

    @Test
    fun aCheckThatWasCancelledIsNotTakenForOneThatFailed() = runTest {
        var checks = 0
        val waiting = launch {
            awaitGeneration {
                checks += 1
                throw CancellationException("left")
            }
        }
        advanceUntilIdle()
        assertEquals("not tried forty times", 1, checks)
        assertTrue(waiting.isCancelled)
    }
}
