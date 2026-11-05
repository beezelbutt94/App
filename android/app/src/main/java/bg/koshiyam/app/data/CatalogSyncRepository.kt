package bg.koshiyam.app.data

import bg.koshiyam.app.data.local.RecipeCatalogDao
import bg.koshiyam.app.data.local.RecipeCatalogEventEntity
import bg.koshiyam.app.data.local.RecipeCatalogSyncEntity
import bg.koshiyam.app.data.local.RecipeCatalogVersionEntity
import bg.koshiyam.app.data.remote.AppJson
import bg.koshiyam.app.data.remote.BackendApi
import bg.koshiyam.app.data.remote.CatalogVersionBody
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock
import kotlinx.serialization.SerialName
import kotlinx.serialization.Serializable

/** Exact wire model served by /api/catalog/changes, with a pinned snapshot epoch. */
@Serializable
data class CatalogChangeWire(
    val epoch: Long,
    @SerialName("recipe_id") val recipeId: String,
    @SerialName("recipe_version_id") val versionId: String? = null,
    val action: String,
)

@Serializable
data class CatalogPageWire(
    @SerialName("schema_version") val schemaVersion: Int,
    @SerialName("snapshot_epoch") val snapshotEpoch: Long,
    val items: List<CatalogChangeWire>,
    @SerialName("next_cursor") val nextCursor: String? = null,
)

interface CatalogTransport {
    suspend fun changes(sinceEpoch: Long?, cursor: String?): CatalogPageWire
    suspend fun version(versionId: String): CatalogVersionBody
}

/** Uses the existing revocation-aware Supabase token and disabled-by-default backend catalog. */
class BackendCatalogTransport(private val api: BackendApi) : CatalogTransport {
    override suspend fun changes(sinceEpoch: Long?, cursor: String?): CatalogPageWire {
        require((sinceEpoch == null) != (cursor == null)) { "Specify exactly one catalog position" }
        val path = if (cursor != null) {
            require(Regex("[A-Za-z0-9_-]{1,256}").matches(cursor)) { "Invalid server cursor" }
            "/api/catalog/changes?cursor=" + cursor
        } else {
            require(sinceEpoch != null && sinceEpoch >= 0)
            "/api/catalog/changes?since_epoch=" + sinceEpoch
        }
        return AppJson.decodeFromJsonElement(CatalogPageWire.serializer(), api.getCatalogJson(path))
    }

    override suspend fun version(versionId: String): CatalogVersionBody =
        api.getCatalogVersion(versionId)
}

/** Inert adapter; future WorkManager integration requires a separate explicit release gate. */
interface CatalogLocalStore {
    suspend fun state(): RecipeCatalogSyncEntity
    suspend fun beginSnapshot(epoch: Long)
    suspend fun stagePage(epoch: Long, requestCursor: String?, nextCursor: String?,
                          events: List<RecipeCatalogEventEntity>)
    suspend fun events(epoch: Long): List<RecipeCatalogEventEntity>
    suspend fun version(versionId: String): RecipeCatalogVersionEntity?
    suspend fun cacheVersion(versionId: String, recipeId: String, body: ByteArray, sha256: String)
    suspend fun promoteSnapshot(epoch: Long)
}

class RoomCatalogLocalStore(private val dao: RecipeCatalogDao) : CatalogLocalStore {
    override suspend fun state(): RecipeCatalogSyncEntity =
        requireNotNull(dao.syncState()) { "Catalog sync state row missing" }

    override suspend fun beginSnapshot(epoch: Long) = dao.beginSnapshot(epoch)
    override suspend fun stagePage(
        epoch: Long, requestCursor: String?, nextCursor: String?,
        events: List<RecipeCatalogEventEntity>,
    ) = dao.stagePage(epoch, requestCursor, nextCursor, events)

    override suspend fun events(epoch: Long): List<RecipeCatalogEventEntity> = dao.stagedEvents(epoch)

    override suspend fun version(versionId: String): RecipeCatalogVersionEntity? = dao.cachedVersion(versionId)

    override suspend fun cacheVersion(
        versionId: String, recipeId: String, body: ByteArray, sha256: String,
    ) = dao.cacheVerifiedVersion(versionId, recipeId, body, sha256)

    override suspend fun promoteSnapshot(epoch: Long) = dao.promoteSnapshot(epoch)
}

/**
 * Explicitly invoked authenticated sync; there is NO scheduled worker or UI call.
 * Failure leaves staged events and cursor for next resume, preserving the active catalog.
 * Promotion is atomic in RecipeCatalogDao, not implemented with separate HTTP writes.
 */
class CatalogSyncRepository(
    private val transport: CatalogTransport,
    private val store: CatalogLocalStore,
) {
    private val mutex = Mutex()

    suspend fun syncOnce(): Long = mutex.withLock {
        val old = store.state()
        var snapshotEpoch = old.pendingSnapshotEpoch
        if (snapshotEpoch == null || (!old.allPagesReceived && old.pendingNextCursor == null)) {
            // Crash after beginning a snapshot but before its first committed page:
            // fetch fresh, reset ONLY staging, and pin the new server snapshot.
            val first = transport.changes(old.committedEpoch, null)
            require(first.schemaVersion == 1 && first.snapshotEpoch >= old.committedEpoch) {
                "Incompatible or outdated catalog protocol"
            }
            store.beginSnapshot(first.snapshotEpoch)
            stage(first, requestCursor = null, expectedSnapshot = first.snapshotEpoch)
            snapshotEpoch = first.snapshotEpoch
        }
        requireNotNull(snapshotEpoch) { "Missing catalog snapshot" }
        var current = store.state()
        while (!current.allPagesReceived) {
            val cursor = requireNotNull(current.pendingNextCursor) {
                "Incomplete catalog page cursor"
            }
            val page = transport.changes(null, cursor)
            stage(page, cursor, snapshotEpoch)
            current = store.state()
        }
        val needed = store.events(snapshotEpoch).asSequence()
            .filter { it.action == "upsert" }
            .map { requireNotNull(it.versionId) to it.recipeId }.distinct().toList()
        for ((versionId, recipeId) in needed) {
            val local = store.version(versionId)
            if (local != null) {
                require(local.recipeId == recipeId) { "Catalog version points at another recipe" }
            } else {
                val verified = transport.version(versionId)
                store.cacheVersion(versionId, recipeId, verified.bytes, verified.sha256)
            }
        }
        store.promoteSnapshot(snapshotEpoch)
        snapshotEpoch
    }

    private suspend fun stage(page: CatalogPageWire, requestCursor: String?, expectedSnapshot: Long) {
        require(page.schemaVersion == 1 && page.snapshotEpoch == expectedSnapshot) {
            "Catalog snapshot changed mid-download"
        }
        val events = page.items.map {
            RecipeCatalogEventEntity(it.epoch, it.recipeId, page.snapshotEpoch, it.versionId, it.action)
        }
        store.stagePage(expectedSnapshot, requestCursor, page.nextCursor, events)
    }
}
