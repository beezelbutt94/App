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

@Dao
interface RecipeCatalogDao {
    @Query("SELECT committedEpoch FROM recipe_catalog_sync WHERE id = 1")
    suspend fun committedEpoch(): Long?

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
                allPagesReceived INTEGER NOT NULL
            )
        """.trimIndent())
        db.execSQL("""
            INSERT OR IGNORE INTO recipe_catalog_sync
              (id, committedEpoch, pendingSnapshotEpoch, allPagesReceived)
            VALUES (1, 0, NULL, 0)
        """.trimIndent())
    }
}
