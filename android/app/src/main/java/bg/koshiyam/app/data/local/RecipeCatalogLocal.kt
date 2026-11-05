package bg.koshiyam.app.data.local

import androidx.room.Dao
import androidx.room.Entity
import androidx.room.Index
import androidx.room.Insert
import androidx.room.OnConflictStrategy
import androidx.room.PrimaryKey
import androidx.room.Query
import androidx.room.Transaction
import androidx.room.migration.Migration
import androidx.sqlite.db.SupportSQLiteDatabase
import java.nio.ByteBuffer
import java.nio.charset.CharacterCodingException
import java.nio.charset.CodingErrorAction
import java.security.MessageDigest
import java.util.Base64
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.JsonArray

/**
 * An immutable published recipe version downloaded through the authenticated catalog API.
 * Retain old versions for previously saved offline menus even after a newer version is active.
 * The raw JSON text is verified byte-for-byte against x-koshiyam-content-sha256.
 */
@Entity(tableName = "recipe_catalog_versions", indices = [Index("recipeId")])
data class RecipeCatalogVersionEntity(
    @PrimaryKey val versionId: String,
    val recipeId: String,
    val contentJson: String,
    val sha256: String,
)

/** Only active versions appear in new meal selection; historical versions remain cached. */
@Entity(tableName = "recipe_catalog_active")
data class RecipeCatalogActiveEntity(
    @PrimaryKey val recipeId: String,
    val versionId: String,
)

/**
 * Durable download staging: no event mutates the visible recipe list until all
 * pages and immutable version bodies of a pinned snapshot have been verified.
 */
@Entity(tableName = "recipe_catalog_events", primaryKeys = ["epoch", "recipeId"], indices = [Index("snapshotEpoch")])
data class RecipeCatalogEventEntity(
    val epoch: Long,
    val recipeId: String,
    val snapshotEpoch: Long,
    val versionId: String?,
    val action: String, // upsert | delete; strictly validated by the future synchronizer
)

/** One-row, rollback-safe cursor. Only a verified atomic promotion may advance it. */
@Entity(tableName = "recipe_catalog_sync")
data class RecipeCatalogSyncEntity(
    @PrimaryKey val id: Int = 1,
    val committedEpoch: Long = 0,
    val pendingSnapshotEpoch: Long? = null,
    /** Cursor returned by the most recently committed page; null for the first page. */
    val pendingNextCursor: String? = null,
    val allPagesReceived: Boolean = false,
)

/**
 * Verify EXACT response bytes, before parsing or re-serializing JSON.
 * A SHA-256 comparison detects corruption but does not replace HTTPS,
 * active-session authorization or manufacturer-allergen verification.
 */
internal fun verifiedRecipePayload(rawBytes: ByteArray, advertisedSha256: String): String {
    require(rawBytes.size in 2..1_048_576) { "Recipe response size is invalid" }
    require(Regex("[0-9a-f]{64}").matches(advertisedSha256)) { "Invalid catalog response digest" }
    val actual = MessageDigest.getInstance("SHA-256").digest(rawBytes)
    val expected = ByteArray(32) { index ->
        advertisedSha256.substring(index * 2, index * 2 + 2).toInt(16).toByte()
    }
    require(MessageDigest.isEqual(actual, expected)) { "Recipe content integrity check failed" }
    val text = try {
        Charsets.UTF_8.newDecoder()
            .onMalformedInput(CodingErrorAction.REPORT)
            .onUnmappableCharacter(CodingErrorAction.REPORT)
            .decode(ByteBuffer.wrap(rawBytes)).toString()
    } catch (e: CharacterCodingException) {
        throw IllegalArgumentException("Catalog body must be valid UTF-8", e)
    }
    require(Json.parseToJsonElement(text) is JsonObject) { "Invalid catalog JSON payload" }
    return text
}

/** Reject an authenticated-but-mismatched response before caching any version. */
internal fun requireRecipeVersionIdentity(json: String, versionId: String, recipeId: String) {
    val payload = Json.parseToJsonElement(json) as? JsonObject
    val recipe = payload?.get("recipe") as? JsonObject
    val versionInBody = (recipe?.get("id") as? JsonPrimitive)?.content
    val recipeInBody = (recipe?.get("recipe_id") as? JsonPrimitive)?.content
    val publishedAt = (recipe?.get("published_at") as? JsonPrimitive)?.content
    val nutrition = payload?.get("nutrition") as? JsonObject
    val complete = (nutrition?.get("complete") as? JsonPrimitive)?.content
    val verified = (nutrition?.get("verified") as? JsonPrimitive)?.content
    val ingredients = payload?.get("ingredients") as? JsonArray
    val steps = payload?.get("steps") as? JsonArray
    require(
        versionInBody == versionId && recipeInBody == recipeId &&
        !publishedAt.isNullOrBlank() && publishedAt != "null" &&
        complete == "true" && verified == "true" &&
        !ingredients.isNullOrEmpty() && !steps.isNullOrEmpty()
    ) { "Catalog snapshot is incomplete, unverified or has mismatched identity" }
}

/**
 * The server uses commit-ordered epochs; publisher increments exactly once for
 * each upsert or retirement event. Reject missing epochs, duplicate events,
 * noncanonical UUIDs or a pagination cursor that skips the final page row.
 */
private val catalogIdPattern = Regex("[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}")
private val catalogCursorPattern = Regex("[A-Za-z0-9_-]{1,256}")

internal fun validateCatalogSequence(
    events: List<RecipeCatalogEventEntity>,
    committedEpoch: Long,
    snapshotEpoch: Long,
    previous: RecipeCatalogEventEntity? = null,
) {
    require(committedEpoch >= 0 && snapshotEpoch >= committedEpoch &&
            snapshotEpoch < Long.MAX_VALUE) { "Invalid catalog snapshot boundary" }
    var prior = previous
    for (event in events) {
        require(event.snapshotEpoch == snapshotEpoch &&
                event.epoch > committedEpoch && event.epoch <= snapshotEpoch &&
                catalogIdPattern.matches(event.recipeId)) { "Invalid catalog event identity" }
        require(
            (event.action == "upsert" && event.versionId != null &&
                catalogIdPattern.matches(event.versionId)) ||
            (event.action == "delete" && event.versionId == null)
        ) { "Invalid catalog event action or version" }
        if (prior == null) {
            require(event.epoch == committedEpoch + 1) { "Catalog event epoch gap" }
        } else {
            require(
                (event.epoch == prior.epoch && event.recipeId > prior.recipeId) ||
                (prior.epoch < Long.MAX_VALUE && event.epoch == prior.epoch + 1)
            ) { "Catalog event sequence is not continuous and strictly ordered" }
        }
        prior = event
    }
}

/** The opaque server cursor must identify precisely the last staged event. */
internal fun verifyCatalogNextCursor(
    raw: String,
    snapshotEpoch: Long,
    last: RecipeCatalogEventEntity,
) {
    require(catalogCursorPattern.matches(raw)) { "Invalid catalog cursor shape" }
    val decoded = try {
        val bytes = Base64.getUrlDecoder().decode(raw)
        require(Base64.getUrlEncoder().withoutPadding().encodeToString(bytes) == raw)
        val text = Charsets.UTF_8.newDecoder()
            .onMalformedInput(CodingErrorAction.REPORT)
            .decode(ByteBuffer.wrap(bytes)).toString()
        Json.parseToJsonElement(text) as? JsonObject
    } catch (_: Exception) {
        null
    }
    val epoch = (decoded?.get("epoch") as? JsonPrimitive)?.content?.toLongOrNull()
    val snapshot = (decoded?.get("snapshotEpoch") as? JsonPrimitive)?.content?.toLongOrNull()
    val recipeId = (decoded?.get("recipeId") as? JsonPrimitive)?.content
    require(epoch == last.epoch && snapshot == snapshotEpoch && recipeId == last.recipeId &&
            decoded?.size == 3) { "Catalog cursor does not match the final row" }
}

internal fun validateCatalogPage(
    events: List<RecipeCatalogEventEntity>,
    committedEpoch: Long,
    snapshotEpoch: Long,
    previous: RecipeCatalogEventEntity?,
    nextCursor: String?,
    requestCursor: String?,
) {
    require(events.size <= 100) { "Catalog page exceeds server limit" }
    validateCatalogSequence(events, committedEpoch, snapshotEpoch, previous)
    if (nextCursor != null) {
        require(events.isNotEmpty() && nextCursor != requestCursor) {
            "Catalog next page cursor is missing or repeated"
        }
        verifyCatalogNextCursor(nextCursor, snapshotEpoch, events.last())
    }
}

/** Only a complete, gap-free event log may change active recipe pointers. */
internal fun validateCompleteSnapshot(
    events: List<RecipeCatalogEventEntity>,
    committedEpoch: Long,
    snapshotEpoch: Long,
) {
    validateCatalogSequence(events, committedEpoch, snapshotEpoch)
    if (committedEpoch == snapshotEpoch) {
        require(events.isEmpty()) { "Unexpected changes for committed catalog epoch" }
    } else {
        require(events.isNotEmpty() && events.last().epoch == snapshotEpoch) {
            "Catalog snapshot is missing the last published epoch"
        }
    }
}

@Dao
interface RecipeCatalogDao {
    @Query("SELECT committedEpoch FROM recipe_catalog_sync WHERE id = 1")
    suspend fun committedEpoch(): Long?

    @Query("SELECT * FROM recipe_catalog_sync WHERE id = 1")
    suspend fun syncState(): RecipeCatalogSyncEntity?

    @Insert(onConflict = OnConflictStrategy.REPLACE)
    suspend fun saveSyncState(state: RecipeCatalogSyncEntity)

    @Insert(onConflict = OnConflictStrategy.REPLACE)
    suspend fun replaceActiveVersion(item: RecipeCatalogActiveEntity)

    @Query("DELETE FROM recipe_catalog_active WHERE recipeId = :recipeId")
    suspend fun removeActiveRecipe(recipeId: String)

    @Query("DELETE FROM recipe_catalog_active")
    suspend fun clearActiveCatalog()

    @Query("DELETE FROM recipe_catalog_versions")
    suspend fun clearCachedRecipeVersions()

    @Query("SELECT * FROM recipe_catalog_events WHERE snapshotEpoch = :snapshotEpoch ORDER BY epoch DESC, recipeId DESC LIMIT 1")
    suspend fun lastStagedEvent(snapshotEpoch: Long): RecipeCatalogEventEntity?

    @Query("SELECT * FROM recipe_catalog_active ORDER BY recipeId")
    suspend fun activeRecipes(): List<RecipeCatalogActiveEntity>

    @Query("SELECT * FROM recipe_catalog_versions WHERE versionId = :versionId")
    suspend fun cachedVersion(versionId: String): RecipeCatalogVersionEntity?

    @Query("SELECT * FROM recipe_catalog_events WHERE snapshotEpoch = :snapshotEpoch ORDER BY epoch, recipeId")
    suspend fun stagedEvents(snapshotEpoch: Long): List<RecipeCatalogEventEntity>

    @Insert(onConflict = OnConflictStrategy.IGNORE)
    suspend fun insertVersionIfAbsent(version: RecipeCatalogVersionEntity): Long

    @Insert(onConflict = OnConflictStrategy.ABORT)
    suspend fun stageEvent(event: RecipeCatalogEventEntity)

    @Query("DELETE FROM recipe_catalog_events")
    suspend fun discardStaging()

    /**
     * Begin a new complete snapshot. This intentionally discards any previous
     * incomplete staging without modifying active recipes or the committed epoch.
     * To RESUME after a crash, read syncState() and use pendingNextCursor instead.
     */
    /**
     * Explicit recovery for a corrupt/missing local catalog. This clears ONLY
     * recipe tables and resets the sync epoch so the transport can start from
     * since_epoch=0. It never modifies saved menus, offline grocery ticks,
     * promo cache or household preferences.
     */
    @Transaction
    suspend fun resetCatalogForRebuild() {
        discardStaging()
        clearActiveCatalog()
        clearCachedRecipeVersions()
        saveSyncState(RecipeCatalogSyncEntity())
    }

    @Transaction
    suspend fun beginSnapshot(snapshotEpoch: Long) {
        val state = requireNotNull(syncState()) { "Recipe catalog sync row is missing" }
        require(snapshotEpoch >= state.committedEpoch && snapshotEpoch >= 0) {
            "Cannot stage an older recipe catalog snapshot"
        }
        discardStaging()
        saveSyncState(state.copy(
            pendingSnapshotEpoch = snapshotEpoch,
            pendingNextCursor = null,
            allPagesReceived = false,
        ))
    }

    /** One atomic page: records and server-returned cursor advance together. */
    @Transaction
    suspend fun stagePage(
        snapshotEpoch: Long,
        requestCursor: String?,
        nextCursor: String?,
        events: List<RecipeCatalogEventEntity>,
    ) {
        val state = requireNotNull(syncState()) { "Recipe catalog sync row is missing" }
        require(state.pendingSnapshotEpoch == snapshotEpoch && !state.allPagesReceived) {
            "Catalog page does not belong to an open snapshot"
        }
        require(state.pendingNextCursor == requestCursor) {
            "Out-of-order catalog page cursor"
        }
        val previous = lastStagedEvent(snapshotEpoch)
        validateCatalogPage(events, state.committedEpoch, snapshotEpoch, previous, nextCursor, requestCursor)
        events.forEach { stageEvent(it) }
        saveSyncState(state.copy(
            pendingNextCursor = nextCursor,
            allPagesReceived = nextCursor == null,
        ))
    }

    /**
     * All active pointers, deletion tombstones and the committed sync epoch are
     * promoted in ONE Room transaction. Missing/incorrect version bodies abort
     * the entire operation without changing the previous visible catalog.
     */
    @Transaction
    suspend fun promoteSnapshot(snapshotEpoch: Long) {
        val state = requireNotNull(syncState()) { "Recipe catalog sync row is missing" }
        require(state.pendingSnapshotEpoch == snapshotEpoch &&
                state.allPagesReceived && state.pendingNextCursor == null) {
            "Recipe catalog download has not completed"
        }
        val events = stagedEvents(snapshotEpoch)
        validateCompleteSnapshot(events, state.committedEpoch, snapshotEpoch)
        for (event in events) {
            when (event.action) {
                "upsert" -> {
                    val version = requireNotNull(cachedVersion(event.versionId!!)) {
                        "A published catalog version has not been downloaded"
                    }
                    require(version.recipeId == event.recipeId) {
                        "Catalog change does not match the cached recipe identity"
                    }
                    // Detect disk corruption before making a cached version visible.
                    // Any mismatch aborts this entire Room transaction.
                    verifiedRecipePayload(version.contentJson.toByteArray(Charsets.UTF_8), version.sha256)
                    requireRecipeVersionIdentity(version.contentJson, version.versionId, event.recipeId)
                    replaceActiveVersion(RecipeCatalogActiveEntity(event.recipeId, version.versionId))
                }
                "delete" -> removeActiveRecipe(event.recipeId)
                else -> error("Invalid catalog event action")
            }
        }
        saveSyncState(state.copy(
            committedEpoch = snapshotEpoch,
            pendingSnapshotEpoch = null,
            pendingNextCursor = null,
            allPagesReceived = false,
        ))
        discardStaging()
    }

    /**
     * A repeated immutable version must have exactly the same digest and recipe identity.
     * This only caches verified content; it must NOT modify the committed cursor.
     */
    @Transaction
    suspend fun cacheVerifiedVersion(versionId: String, recipeId: String, body: ByteArray, sha256: String) {
        val text = verifiedRecipePayload(body, sha256)
        requireRecipeVersionIdentity(text, versionId, recipeId)
        val existing = cachedVersion(versionId)
        if (existing != null) {
            require(existing.recipeId == recipeId && existing.sha256 == sha256 && existing.contentJson == text) {
                "Immutable catalog version identity conflict"
            }
        } else {
            insertVersionIfAbsent(RecipeCatalogVersionEntity(versionId, recipeId, text, sha256))
        }
    }
}

/** Room 5 -> 6: additive recipe catalogue cache; preserve menus, pending grocery ticks and promo metadata. */
val MIGRATION_5_6 = object : Migration(5, 6) {
    override fun migrate(db: SupportSQLiteDatabase) {
        db.execSQL("""
            CREATE TABLE IF NOT EXISTS recipe_catalog_versions (
                versionId TEXT NOT NULL PRIMARY KEY,
                recipeId TEXT NOT NULL,
                contentJson TEXT NOT NULL,
                sha256 TEXT NOT NULL
            )
        """.trimIndent())
        db.execSQL("CREATE INDEX IF NOT EXISTS index_recipe_catalog_versions_recipeId ON recipe_catalog_versions(recipeId)")
        db.execSQL("""
            CREATE TABLE IF NOT EXISTS recipe_catalog_active (
                recipeId TEXT NOT NULL PRIMARY KEY,
                versionId TEXT NOT NULL
            )
        """.trimIndent())
        db.execSQL("""
            CREATE TABLE IF NOT EXISTS recipe_catalog_events (
                epoch INTEGER NOT NULL,
                recipeId TEXT NOT NULL,
                snapshotEpoch INTEGER NOT NULL,
                versionId TEXT,
                action TEXT NOT NULL,
                PRIMARY KEY(epoch, recipeId)
            )
        """.trimIndent())
        db.execSQL("CREATE INDEX IF NOT EXISTS index_recipe_catalog_events_snapshotEpoch ON recipe_catalog_events(snapshotEpoch)")
        db.execSQL("""
            CREATE TABLE IF NOT EXISTS recipe_catalog_sync (
                id INTEGER NOT NULL PRIMARY KEY,
                committedEpoch INTEGER NOT NULL,
                pendingSnapshotEpoch INTEGER,
                pendingNextCursor TEXT,
                allPagesReceived INTEGER NOT NULL
            )
        """.trimIndent())
        db.execSQL("""
            INSERT OR IGNORE INTO recipe_catalog_sync
              (id, committedEpoch, pendingSnapshotEpoch, pendingNextCursor, allPagesReceived)
            VALUES (1, 0, NULL, NULL, 0)
        """.trimIndent())
    }
}
