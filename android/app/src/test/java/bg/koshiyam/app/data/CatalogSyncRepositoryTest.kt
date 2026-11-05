package bg.koshiyam.app.data

import bg.koshiyam.app.data.local.RecipeCatalogEventEntity
import bg.koshiyam.app.data.local.RecipeCatalogSyncEntity
import bg.koshiyam.app.data.local.RecipeCatalogVersionEntity
import bg.koshiyam.app.data.local.validateCatalogPage
import bg.koshiyam.app.data.local.validateCompleteSnapshot
import bg.koshiyam.app.data.local.verifiedRecipePayload
import bg.koshiyam.app.data.local.requireRecipeVersionIdentity
import bg.koshiyam.app.data.remote.CatalogVersionBody
import java.security.MessageDigest
import java.util.Base64
import kotlinx.coroutines.test.runTest
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class CatalogSyncRepositoryTest {
    private val a = "11111111-1111-4111-8111-111111111111"
    private val b = "22222222-2222-4222-8222-222222222222"
    private val c = "33333333-3333-4333-8333-333333333333"
    private val av = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa"
    private val bv = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb"

    private fun cursor(epoch: Long, recipeId: String): String =
        Base64.getUrlEncoder().withoutPadding().encodeToString(
            """{"snapshotEpoch":3,"epoch":$epoch,"recipeId":"$recipeId"}""".toByteArray(Charsets.UTF_8)
        )

    private fun body(versionId: String, recipeId: String): CatalogVersionBody {
        val raw = """
            {"recipe":{"id":"$versionId","recipe_id":"$recipeId","published_at":"2026-11-05T08:00:00Z"},
             "ingredients":[{"ingredient_id":"tomatoes"}],
             "steps":[{"instruction_bg":"Приготви"}],
             "nutrition":{"complete":true,"verified":true}}
        """.trimIndent().toByteArray(Charsets.UTF_8)
        val digest = MessageDigest.getInstance("SHA-256").digest(raw)
            .joinToString("") { "%02x".format(it) }
        return CatalogVersionBody(raw, digest)
    }

    private fun first() = CatalogPageWire(1, 3, listOf(
        CatalogChangeWire(1, a, av, "upsert"),
    ), cursor(1, a))

    private fun last() = CatalogPageWire(1, 3, listOf(
        CatalogChangeWire(2, b, bv, "upsert"),
        CatalogChangeWire(3, c, null, "delete"),
    ), null)

    private class FakeStore : CatalogLocalStore {
        var sync = RecipeCatalogSyncEntity()
        val pending = mutableListOf<RecipeCatalogEventEntity>()
        val cached = mutableMapOf<String, RecipeCatalogVersionEntity>()
        val active = mutableMapOf<String, String>()
        var promotionCount = 0

        override suspend fun state() = sync

        override suspend fun beginSnapshot(epoch: Long) {
            require(epoch >= sync.committedEpoch)
            pending.clear()
            sync = sync.copy(pendingSnapshotEpoch = epoch,
                pendingNextCursor = null, allPagesReceived = false)
        }

        override suspend fun stagePage(epoch: Long, requestCursor: String?, nextCursor: String?,
                                       events: List<RecipeCatalogEventEntity>) {
            require(sync.pendingSnapshotEpoch == epoch && !sync.allPagesReceived)
            require(sync.pendingNextCursor == requestCursor)
            validateCatalogPage(events, sync.committedEpoch, epoch, pending.lastOrNull(),
                nextCursor, requestCursor)
            pending.addAll(events)
            sync = sync.copy(pendingNextCursor = nextCursor, allPagesReceived = nextCursor == null)
        }

        override suspend fun events(epoch: Long) = pending.filter { it.snapshotEpoch == epoch }

        override suspend fun version(versionId: String) = cached[versionId]

        override suspend fun cacheVersion(versionId: String, recipeId: String, body: ByteArray, sha256: String) {
            val text = verifiedRecipePayload(body, sha256)
            requireRecipeVersionIdentity(text, versionId, recipeId)
            val old = cached[versionId]
            require(old == null || old.recipeId == recipeId && old.sha256 == sha256 && old.contentJson == text)
            cached[versionId] = RecipeCatalogVersionEntity(versionId, recipeId, text, sha256)
        }

        override suspend fun promoteSnapshot(epoch: Long) {
            require(sync.pendingSnapshotEpoch == epoch && sync.allPagesReceived &&
                sync.pendingNextCursor == null)
            validateCompleteSnapshot(pending, sync.committedEpoch, epoch)
            val next = active.toMutableMap() // Mimics single Room transaction visibility.
            for (event in pending) {
                if (event.action == "delete") {
                    next.remove(event.recipeId)
                } else {
                    val v = requireNotNull(cached[requireNotNull(event.versionId)])
                    require(v.recipeId == event.recipeId)
                    next[event.recipeId] = v.versionId
                }
            }
            active.clear()
            active.putAll(next)
            pending.clear()
            sync = sync.copy(committedEpoch = epoch, pendingSnapshotEpoch = null,
                pendingNextCursor = null, allPagesReceived = false)
            promotionCount += 1
        }
    }

    private class FakeTransport(private val initial: CatalogPageWire,
                                private val continuation: CatalogPageWire) : CatalogTransport {
        var failNextPage = false
        var failVersion = false
        var firstCalls = 0
        var nextCalls = 0
        val bodies = mutableMapOf<String, CatalogVersionBody>()

        override suspend fun changes(sinceEpoch: Long?, cursor: String?): CatalogPageWire {
            if (cursor == null) {
                require(sinceEpoch == 0L)
                firstCalls += 1
                return initial
            }
            nextCalls += 1
            if (failNextPage) error("Temporary network outage")
            return continuation
        }

        override suspend fun version(versionId: String): CatalogVersionBody {
            if (failVersion) error("Temporary version download outage")
            return requireNotNull(bodies[versionId])
        }
    }

    private suspend fun expectFailure(block: suspend () -> Unit) {
        var failed = false
        try { block() } catch (_: IllegalArgumentException) { failed = true }
        catch (_: IllegalStateException) { failed = true }
        assertTrue("Expected fail-closed sync error", failed)
    }

    @Test
    fun completesTwoPagesWithVerifiedVersionsAndTombstone() = runTest {
        val store = FakeStore()
        store.active[c] = "old-version"
        val remote = FakeTransport(first(), last())
        remote.bodies[av] = body(av, a)
        remote.bodies[bv] = body(bv, b)
        val result = CatalogSyncRepository(remote, store).syncOnce()
        assertEquals(3L, result)
        assertEquals(3L, store.sync.committedEpoch)
        assertEquals(mapOf(a to av, b to bv), store.active)
        assertTrue(store.pending.isEmpty())
        assertEquals(1, store.promotionCount)
    }

    @Test
    fun resumesAfterFailedSecondPageWithoutChangingVisibleRecipes() = runTest {
        val store = FakeStore()
        val remote = FakeTransport(first(), last())
        remote.bodies[av] = body(av, a)
        remote.bodies[bv] = body(bv, b)
        remote.failNextPage = true
        expectFailure { CatalogSyncRepository(remote, store).syncOnce() }
        assertEquals(0L, store.sync.committedEpoch)
        assertEquals(cursor(1, a), store.sync.pendingNextCursor)
        assertTrue(store.active.isEmpty())
        remote.failNextPage = false
        assertEquals(3L, CatalogSyncRepository(remote, store).syncOnce())
        assertEquals(1, remote.firstCalls)
        assertEquals(mapOf(a to av, b to bv), store.active)
    }

    @Test
    fun retriesMissingImmutableVersionWithoutReplayingPages() = runTest {
        val store = FakeStore()
        val remote = FakeTransport(first(), last())
        remote.bodies[av] = body(av, a)
        remote.bodies[bv] = body(bv, b)
        remote.failVersion = true
        expectFailure { CatalogSyncRepository(remote, store).syncOnce() }
        assertTrue(store.sync.allPagesReceived)
        assertEquals(0L, store.sync.committedEpoch)
        assertTrue(store.active.isEmpty())
        remote.failVersion = false
        assertEquals(3L, CatalogSyncRepository(remote, store).syncOnce())
        assertEquals(1, remote.firstCalls)
        assertEquals(1, remote.nextCalls)
        assertEquals(1, store.promotionCount)
    }

    @Test
    fun rejectsUnexpectedSnapshotOnResumedCursorWithoutAdvancingEpoch() = runTest {
        val store = FakeStore()
        val changed = last().copy(snapshotEpoch = 4)
        val remote = FakeTransport(first(), changed)
        expectFailure { CatalogSyncRepository(remote, store).syncOnce() }
        assertEquals(0L, store.sync.committedEpoch)
        assertEquals(cursor(1, a), store.sync.pendingNextCursor)
        assertFalse(store.sync.allPagesReceived)
    }
}
