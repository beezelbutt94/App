package bg.koshiyam.app.data.local

import android.content.Context
import androidx.room.ColumnInfo
import androidx.room.Dao
import androidx.room.Database
import androidx.room.Entity
import androidx.room.Index
import androidx.room.Insert
import androidx.room.OnConflictStrategy
import androidx.room.PrimaryKey
import androidx.room.Query
import androidx.room.Room
import androidx.room.RoomDatabase
import androidx.room.Transaction
import androidx.room.migration.Migration
import androidx.sqlite.db.SupportSQLiteDatabase
import kotlinx.coroutines.flow.Flow

/** The latest plan, kept whole as JSON so the menu works offline in the supermarket. */
@Entity(tableName = "menus")
data class MenuEntity(
    @PrimaryKey val id: String,
    val status: String,
    val json: String,
    val createdAt: String,
)

@Entity(tableName = "grocery_items", indices = [Index("menuId"), Index("cookBy")])
data class GroceryItemEntity(
    @PrimaryKey val id: String,
    val menuId: String,
    val ingredientId: String,
    val displayName: String,
    val storeName: String?,
    val trip: Int,
    val shopOn: String,
    val packs: Int,
    val unitPriceEur: Double,
    val costEur: Double,
    val regularCostEur: Double,
    val isPromo: Boolean,
    val risk: String,
    val cookBy: String?,
    val category: String,
    val checked: Boolean,
    /** Ticked offline; pushed to Supabase by [bg.koshiyam.app.work.SyncWorker]. */
    val pendingSync: Boolean = false,
    val loyaltyUnitPriceEur: Double? = null,
    /** Weighed per kg: the name already carries the weight to buy ("КАРТОФИ · 6,6 кг"), so no "N ×" in front. */
    @ColumnInfo(defaultValue = "0") val soldByWeight: Boolean = false,
)

@Dao
interface MenuDao {
    @Query("SELECT * FROM menus ORDER BY createdAt DESC LIMIT 1")
    fun latest(): Flow<MenuEntity?>

    @Query("SELECT * FROM menus ORDER BY createdAt DESC LIMIT 1")
    suspend fun latestOnce(): MenuEntity?

    @Insert(onConflict = OnConflictStrategy.REPLACE)
    suspend fun upsert(menu: MenuEntity)

    @Query("DELETE FROM menus WHERE id != :keepId")
    suspend fun deleteAllExcept(keepId: String)

    @Query("DELETE FROM menus")
    suspend fun clear()
}

@Dao
interface GroceryDao {
    @Query("SELECT * FROM grocery_items WHERE menuId = :menuId ORDER BY trip, category, displayName")
    fun forMenu(menuId: String): Flow<List<GroceryItemEntity>>

    @Query("SELECT * FROM grocery_items WHERE cookBy = :date AND risk = 'high'")
    suspend fun dueOn(date: String): List<GroceryItemEntity>

    @Query("SELECT * FROM grocery_items WHERE pendingSync = 1")
    suspend fun pending(): List<GroceryItemEntity>

    @Query("UPDATE grocery_items SET checked = :checked, pendingSync = 1 WHERE id = :id")
    suspend fun setChecked(id: String, checked: Boolean)

    /** Clears the flag only if the row still holds the pushed value: a tick made while the push ran stays queued. */
    @Query("UPDATE grocery_items SET pendingSync = 0 WHERE id = :id AND checked = :checked")
    suspend fun markSynced(id: String, checked: Boolean)

    /** A tick made on another phone in the household; a local tick not synced yet wins. */
    @Query("UPDATE grocery_items SET checked = :checked WHERE id = :id AND pendingSync = 0")
    suspend fun applyRemoteCheck(id: String, checked: Boolean)

    @Insert(onConflict = OnConflictStrategy.REPLACE)
    suspend fun upsertAll(items: List<GroceryItemEntity>)

    @Query("DELETE FROM grocery_items")
    suspend fun clear()

    /**
     * Replace the cached list with the server's list of this menu. A line the server no longer has leaves the phone:
     * swapping a meal takes ingredients off the week, and the lines of an earlier menu go with it. Checks the user
     * made offline that are not synced yet are kept on the lines that remain.
     */
    @Transaction
    suspend fun replaceForMenu(menuId: String, items: List<GroceryItemEntity>) {
        val local = pending().associateBy { it.id }
        clear()
        upsertAll(items.filter { it.menuId == menuId }
            .map { remote -> local[remote.id]?.let { remote.copy(checked = it.checked, pendingSync = true) } ?: remote })
    }
}

/** Optional promotion metadata cache. Never confuse promotion expiry with food expiry or menu retention. */
@Entity(tableName = "promo_cache", indices = [Index("validUntil")])
data class PromoCacheEntity(
    @PrimaryKey val id: String,
    val productId: String,
    val title: String,
    val imageUrl: String?,
    @ColumnInfo(defaultValue = "''") val storeId: String = "",
    @ColumnInfo(defaultValue = "''") val storeName: String = "",
    @ColumnInfo(defaultValue = "0") val regularPriceEur: Double = 0.0,
    @ColumnInfo(defaultValue = "0") val promoPriceEur: Double = 0.0,
    val validFrom: String,
    val validUntil: String,
    val observedAt: String,
)

@Dao
interface PromoCacheDao {
    @Query("SELECT * FROM promo_cache WHERE validFrom <= :today AND validUntil >= :today AND promoPriceEur > 0 ORDER BY promoPriceEur ASC LIMIT 20")
    fun active(today: String): Flow<List<PromoCacheEntity>>

    @Insert(onConflict = OnConflictStrategy.REPLACE)
    suspend fun upsertAll(items: List<PromoCacheEntity>)

    @Query("DELETE FROM promo_cache WHERE validUntil < :today")
    suspend fun deleteExpired(today: String): Int

    @Query("SELECT imageUrl FROM promo_cache WHERE validUntil >= :today AND imageUrl IS NOT NULL")
    suspend fun activeImageUrls(today: String): List<String>

    @Query("DELETE FROM promo_cache")
    suspend fun clear()

    /** A successful, authoritative server snapshot replaces revoked/removed promos atomically.
     * If the HTTP fetch fails this is never called, so existing offline cache remains.
     */
    @Transaction
    suspend fun replaceSnapshot(items: List<PromoCacheEntity>) {
        clear()
        upsertAll(items)
    }
}

@Database(entities = [MenuEntity::class, GroceryItemEntity::class, PromoCacheEntity::class, RecipeCatalogVersionEntity::class, RecipeCatalogActiveEntity::class, RecipeCatalogEventEntity::class, RecipeCatalogSyncEntity::class], version = 6, exportSchema = true)
abstract class AppDatabase : RoomDatabase() {
    abstract fun menus(): MenuDao
    abstract fun grocery(): GroceryDao
    abstract fun promotions(): PromoCacheDao
    abstract fun recipeCatalog(): RecipeCatalogDao

    companion object {
        fun create(context: Context): AppDatabase =
            Room.databaseBuilder(context, AppDatabase::class.java, "koshiyam.db")
                .addMigrations(MIGRATION_1_2, MIGRATION_2_3, MIGRATION_3_4, MIGRATION_4_5, MIGRATION_5_6)
                // No destructive fallback: grocery checks and future offline operations are user data.
                .build()
    }
}

/** 1 → 2: loyalty-card price per pack on shopping-list items. */
val MIGRATION_1_2 = object : Migration(1, 2) {
    override fun migrate(db: SupportSQLiteDatabase) {
        db.execSQL("ALTER TABLE grocery_items ADD COLUMN loyaltyUnitPriceEur REAL")
    }
}

/** 2 → 3: goods bought by weight. */
val MIGRATION_2_3 = object : Migration(2, 3) {
    override fun migrate(db: SupportSQLiteDatabase) {
        db.execSQL("ALTER TABLE grocery_items ADD COLUMN soldByWeight INTEGER NOT NULL DEFAULT 0")
    }
}

/** 3 → 4: isolated expiring promotion metadata; preserve offline shopping ticks and menus. */
val MIGRATION_3_4 = object : Migration(3, 4) {
    override fun migrate(db: SupportSQLiteDatabase) {
        db.execSQL("""
            CREATE TABLE IF NOT EXISTS promo_cache (
                id TEXT NOT NULL PRIMARY KEY,
                productId TEXT NOT NULL,
                title TEXT NOT NULL,
                imageUrl TEXT,
                validFrom TEXT NOT NULL,
                validUntil TEXT NOT NULL,
                observedAt TEXT NOT NULL
            )
        """.trimIndent())
        db.execSQL("CREATE INDEX IF NOT EXISTS index_promo_cache_validUntil ON promo_cache(validUntil)")
    }
}

/** 4 → 5: verified store and price metadata, without destroying offline user data. */
val MIGRATION_4_5 = object : Migration(4, 5) {
    override fun migrate(db: SupportSQLiteDatabase) {
        db.execSQL("ALTER TABLE promo_cache ADD COLUMN storeId TEXT NOT NULL DEFAULT ''")
        db.execSQL("ALTER TABLE promo_cache ADD COLUMN storeName TEXT NOT NULL DEFAULT ''")
        db.execSQL("ALTER TABLE promo_cache ADD COLUMN regularPriceEur REAL NOT NULL DEFAULT 0")
        db.execSQL("ALTER TABLE promo_cache ADD COLUMN promoPriceEur REAL NOT NULL DEFAULT 0")
    }
}
