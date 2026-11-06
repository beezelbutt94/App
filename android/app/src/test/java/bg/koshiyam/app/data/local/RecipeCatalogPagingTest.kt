package bg.koshiyam.app.data.local

import java.util.Base64
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test

class RecipeCatalogPagingTest {
    private val a = "11111111-1111-4111-8111-111111111111"
    private val b = "22222222-2222-4222-8222-222222222222"
    private val c = "33333333-3333-4333-8333-333333333333"
    private val versionId = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa"

    private fun event(epoch: Long, recipeId: String, snapshot: Long = 3,
                      action: String = "upsert") = RecipeCatalogEventEntity(
        epoch = epoch, recipeId = recipeId, snapshotEpoch = snapshot,
        versionId = if (action == "upsert") versionId else null, action = action,
    )

    private fun cursor(epoch: Long, recipeId: String, snapshot: Long = 3): String =
        Base64.getUrlEncoder().withoutPadding().encodeToString(
            """{"snapshotEpoch":$snapshot,"epoch":$epoch,"recipeId":"$recipeId"}"""
                .toByteArray(Charsets.UTF_8),
        )

    private fun rejects(block: () -> Unit) {
        var rejected = false
        try { block() } catch (_: IllegalArgumentException) { rejected = true }
        assertTrue("Invalid catalog state was accepted", rejected)
    }

    @Test
    fun validatesPagesWithGapsPreventedAndStrictCursorContinuation() {
        val first = event(1, a)
        val second = event(2, b)
        val third = event(3, c, action = "delete")
        validateCatalogPage(listOf(first, second), 0, 3, null, cursor(2, b), null)
        validateCatalogPage(listOf(third), 0, 3, second, null, cursor(2, b))
        validateCompleteSnapshot(listOf(first, second, third), 0, 3)
        assertEquals("delete", third.action)
    }

    @Test
    fun rejectsMissingPagesOrEarlySnapshotCommit() {
        rejects { validateCompleteSnapshot(listOf(event(1, a)), 0, 3) }
        rejects { validateCompleteSnapshot(listOf(event(2, b)), 0, 3) }
        rejects { validateCatalogSequence(listOf(event(1, a), event(3, c)), 0, 3) }
        rejects { validateCatalogPage(listOf(event(3, c)), 0, 3, event(1, a), null, cursor(1, a)) }
    }

    @Test
    fun rejectsDuplicatesAndReorderedEvents() {
        rejects { validateCatalogSequence(listOf(event(1, a), event(1, a)), 0, 3) }
        rejects { validateCatalogSequence(listOf(event(1, b), event(1, a)), 0, 3) }
        rejects { validateCatalogSequence(listOf(event(2, b), event(1, a)), 0, 3) }
        rejects { validateCatalogSequence(listOf(event(1, a), event(2, b, action = "remove")), 0, 3) }
    }

    @Test
    fun permitsEmptySnapshotOnlyWhenAlreadyAtSameEpoch() {
        validateCompleteSnapshot(emptyList(), 3, 3)
        validateCatalogPage(emptyList(), 3, 3, null, null, null)
        rejects { validateCompleteSnapshot(emptyList(), 2, 3) }
        rejects { validateCatalogPage(emptyList(), 2, 3, null, cursor(2, b), null) }
    }

    @Test
    fun supportsIncrementalCatchupAfterLastCommittedEpoch() {
        val pending = event(3, c)
        validateCatalogPage(listOf(pending), 2, 3, null, null, null)
        validateCompleteSnapshot(listOf(pending), 2, 3)
        rejects { validateCatalogSequence(listOf(event(2, b)), 2, 3) }
    }

    @Test
    fun rejectsCursorSkippingOrRepeatingAnEvent() {
        val first = event(1, a)
        rejects { validateCatalogPage(listOf(first), 0, 3, null, cursor(2, b), null) }
        rejects { validateCatalogPage(listOf(first), 0, 3, null, cursor(1, a), cursor(1, a)) }
        rejects { validateCatalogPage(listOf(first), 0, 3, null, "%%%bad", null) }
        rejects { validateCatalogPage(listOf(first), 0, 3, null, "a".repeat(257), null) }
    }

    @Test
    fun rejectsMalformedVersionOrDeletedEventWithVersion() {
        rejects { validateCatalogSequence(listOf(event(1, "not-a-uuid")), 0, 3) }
        rejects { validateCatalogSequence(listOf(event(1, a).copy(versionId = null)), 0, 3) }
        rejects { validateCatalogSequence(listOf(event(1, a, action = "delete").copy(versionId = versionId)), 0, 3) }
        rejects { validateCatalogSequence(listOf(event(1, a).copy(snapshotEpoch = 4)), 0, 3) }
    }

    @Test
    fun rejectsOverlongPages() {
        val repeated = List(101) { event(1, a) }
        rejects { validateCatalogPage(repeated, 0, 3, null, null, null) }
    }
}
