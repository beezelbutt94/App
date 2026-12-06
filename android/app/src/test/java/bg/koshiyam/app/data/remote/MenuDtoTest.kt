package bg.koshiyam.app.data.remote

import java.time.Instant
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

class MenuDtoTest {
    private fun menu(status: String, createdAt: String) =
        MenuDto(id = "m", status = status, startDate = "2026-12-06", days = 7, budgetEur = 80.0, createdAt = createdAt)

    private val now = Instant.parse("2026-12-06T12:00:00Z")

    @Test
    fun aRecentGeneratingMenuIsStillGenerating() {
        assertTrue(menu("generating", "2026-12-06T11:55:00.123456+00:00").isGenerating(now))
    }

    @Test
    fun aGeneratingMenuOlderThanTenMinutesWasStoppedAndIsNotWaitedFor() {
        assertFalse(menu("generating", "2026-12-06T11:49:59+00:00").isGenerating(now))
    }

    @Test
    fun otherStatusesAreNeverGenerating() {
        assertFalse(menu("ready", "2026-12-06T11:59:00+00:00").isGenerating(now))
        assertFalse(menu("failed", "2026-12-06T11:59:00+00:00").isGenerating(now))
    }

    @Test
    fun onlyTheSignedInOwnersMenuIdGoesOnASupportTicket() {
        val owners = menu("ready", "2026-12-06T11:59:00+00:00").copy(userId = "owner")
        assertEquals("m", owners.idForSupportTicket("owner"))
        assertNull("a household member reports the recipe without the owner's menu", owners.idForSupportTicket("member"))
        assertNull("signed out", owners.idForSupportTicket(null))
        assertNull("a menu cached before user_id was stored", menu("ready", "2026-12-06T11:59:00+00:00").idForSupportTicket("owner"))
    }

    @Test
    fun anUnreadableTimestampKeepsWaiting() {
        assertTrue(menu("generating", "not a date").isGenerating(now))
    }
}
