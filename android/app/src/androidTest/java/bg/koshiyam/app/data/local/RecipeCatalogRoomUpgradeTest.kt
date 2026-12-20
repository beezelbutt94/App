package bg.koshiyam.app.data.local

import android.content.Context
import androidx.room.Room
import androidx.room.testing.MigrationTestHelper
import androidx.sqlite.db.SupportSQLiteDatabase
import androidx.test.core.app.ApplicationProvider
import androidx.test.ext.junit.runners.AndroidJUnit4
import androidx.test.platform.app.InstrumentationRegistry
import java.security.MessageDigest
import kotlinx.coroutines.runBlocking
import kotlinx.coroutines.flow.first
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith

/**
 * Real SQLite/Room upgrade using the checked-in v3 schema and existing production
 * migrations. No network, server or production data is accessed.
 */
@RunWith(AndroidJUnit4::class)
class RecipeCatalogRoomUpgradeTest {
    @get:Rule val helper = MigrationTestHelper(
        InstrumentationRegistry.getInstrumentation(), AppDatabase::class.java,
    )
    private val context: Context get() = ApplicationProvider.getApplicationContext()

    @Test fun replacementDropsRemovedRowsAndPreservesOfflineChanges() = runBlocking {
        val db = Room.inMemoryDatabaseBuilder(context, AppDatabase::class.java).build()
        try {
            val dao = db.grocery()
            val row = GroceryItemEntity("one", "a", "tomatoes", "Домати", null, 1, "2026-11-05",
                1, 0.89, 0.89, 1.29, true, "high", "2026-11-06", "vegetables", false)
            dao.replaceForMenu("a", listOf(row, row.copy(id = "removed")))
            dao.setChecked("one", true)
            dao.replaceForMenu("a", listOf(row))
            assertTrue(dao.forMenu("a").first().single().checked)
            dao.markSynced("one", false)
            dao.applyRemoteCheck("one", false)
            assertTrue(dao.pending().single().checked)
            dao.replaceForMenu("b", emptyList())
            assertEquals("one", dao.pending().single().id)
            assertTrue(dao.dueOn("2026-11-06").isEmpty())
            dao.markSynced("one", true)
            dao.replaceForMenu("b", emptyList())
            assertTrue(dao.pending().isEmpty())
            assertTrue(dao.forMenu("a").first().isEmpty())
        } finally {
            db.close()
        }
    }

    private fun seedVersion3(name: String): SupportSQLiteDatabase =
        helper.createDatabase(name, 3).apply {
            execSQL("""INSERT INTO menus (id,status,json,createdAt)
                VALUES ('menu-offline','ready','{"days":[]}','2026-11-04T12:00:00Z')""")
            execSQL("""INSERT INTO grocery_items (
                id,menuId,ingredientId,displayName,storeName,trip,shopOn,packs,
                unitPriceEur,costEur,regularCostEur,isPromo,risk,cookBy,category,
                checked,pendingSync,loyaltyUnitPriceEur,soldByWeight
            ) VALUES (
                'checked-offline','menu-offline','tomatoes','Домати','Lidl',1,'2026-11-05',1,
                0.89,0.89,1.29,1,'high',NULL,'vegetables',1,1,NULL,0
            )""")
        }

    private fun readInt(db: SupportSQLiteDatabase, sql: String): Int =
        db.query(sql).use { cursor ->
            assertTrue(sql, cursor.moveToFirst())
            cursor.getInt(0)
        }

    private fun readText(db: SupportSQLiteDatabase, sql: String): String =
        db.query(sql).use { cursor ->
            assertTrue(sql, cursor.moveToFirst())
            cursor.getString(0)
        }

    @Test fun v3ToV6PreservesUnsyncedShoppingDataAndCreatesRecipeCache() {
        val name = "catalog-from-v3.db"
        seedVersion3(name).close()
        helper.runMigrationsAndValidate(
            name, 6, true, MIGRATION_3_4, MIGRATION_4_5, MIGRATION_5_6,
        ).use { migrated ->
            assertEquals(1, readInt(migrated, "SELECT pendingSync FROM grocery_items WHERE id='checked-offline'"))
            assertEquals(1, readInt(migrated, "SELECT checked FROM grocery_items WHERE id='checked-offline'"))
            assertEquals("menu-offline", readText(migrated, "SELECT id FROM menus LIMIT 1"))
            assertEquals(0, readInt(migrated, "SELECT committedEpoch FROM recipe_catalog_sync WHERE id=1"))
            assertEquals(0, readInt(migrated, "SELECT COUNT(*) FROM recipe_catalog_active"))
        }
    }

    @Test fun v5ToV6PreservesPromotionsAndPendingTicksWithExactSchemaValidation() {
        val name = "catalog-from-v5.db"
        val existing = seedVersion3(name)
        MIGRATION_3_4.migrate(existing)
        MIGRATION_4_5.migrate(existing)
        existing.execSQL("""INSERT INTO promo_cache (
            id,productId,title,imageUrl,validFrom,validUntil,observedAt,
            storeId,storeName,regularPriceEur,promoPriceEur
        ) VALUES ('promo1','product1','Домати',NULL,'2026-11-01','2026-11-10',
            '2026-11-05T05:00:00Z','lidl','Lidl',1.29,0.89)""")
        existing.version = 5
        existing.close()
        helper.runMigrationsAndValidate(name, 6, true, MIGRATION_5_6).use { migrated ->
            assertEquals(1, readInt(migrated, "SELECT pendingSync FROM grocery_items WHERE id='checked-offline'"))
            assertEquals(1, readInt(migrated, "SELECT checked FROM grocery_items WHERE id='checked-offline'"))
            assertEquals("Lidl", readText(migrated, "SELECT storeName FROM promo_cache WHERE id='promo1'"))
            assertEquals(0.89, migrated.query("SELECT promoPriceEur FROM promo_cache WHERE id='promo1'")
                .use { c -> assertTrue(c.moveToFirst()); c.getDouble(0) }, 0.001)
            assertEquals(0, readInt(migrated, "SELECT COUNT(*) FROM recipe_catalog_versions"))
        }
    }

    @Test fun failedPromotionRollsBackVisibleCatalogAndRetainsPendingShoppingTicks() = runBlocking {
        val name = "catalog-atomic-promote.db"
        seedVersion3(name).close()
        helper.runMigrationsAndValidate(name, 6, true,
            MIGRATION_3_4, MIGRATION_4_5, MIGRATION_5_6).close()
        val room = Room.databaseBuilder(context, AppDatabase::class.java, name).build()
        try {
            val dao = room.recipeCatalog()
            val recipeId = "11111111-1111-4111-8111-111111111111"
            val versionId = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa"
            dao.replaceActiveVersion(RecipeCatalogActiveEntity("existing", "old-version"))
            dao.beginSnapshot(1)
            dao.stagePage(1, null, null,
                listOf(RecipeCatalogEventEntity(1, recipeId, 1, versionId, "upsert")))
            var blocked = false
            try { dao.promoteSnapshot(1) } catch (_: IllegalArgumentException) { blocked = true }
            assertTrue("Missing immutable version must abort promotion", blocked)
            assertEquals(0L, dao.committedEpoch())
            assertEquals(listOf(RecipeCatalogActiveEntity("existing", "old-version")),
                dao.activeRecipes())

            val json = """{"recipe":{"id":"$versionId","recipe_id":"$recipeId",
                "published_at":"2026-11-05T08:00:00Z"},"ingredients":[{"ingredient_id":"tomatoes"}],
                "steps":[{"instruction_bg":"Нарежи"}],"nutrition":{"complete":true,"verified":true}}"""
            val digest = MessageDigest.getInstance("SHA-256").digest(json.toByteArray())
                .joinToString("") { "%02x".format(it) }
            dao.cacheVerifiedVersion(versionId, recipeId, json.toByteArray(), digest)
            dao.promoteSnapshot(1)
            assertEquals(1L, dao.committedEpoch())
            assertEquals(2, dao.activeRecipes().size)
            assertFalse(dao.syncState()?.allPagesReceived ?: true)
            assertEquals(1, room.grocery().pending().size)
        } finally {
            room.close()
        }
    }
}
