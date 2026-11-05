package bg.koshiyam.app.data.local

import androidx.sqlite.db.SupportSQLiteDatabase
import java.lang.reflect.Proxy
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test

/**
 * JVM preflight for destructive SQL in the 5 -> 6 migration.
 * This is NOT a substitute for an instrumented Room upgrade from an existing
 * signed APK with real grocery pendingSync rows and promo_cache data.
 */
class RecipeCatalogMigrationSqlTest {
    private fun recordedMigrationStatements(): List<String> {
        val statements = mutableListOf<String>()
        val db = Proxy.newProxyInstance(
            SupportSQLiteDatabase::class.java.classLoader,
            arrayOf(SupportSQLiteDatabase::class.java),
        ) { _, method, args ->
            when (method.name) {
                "execSQL" -> {
                    statements.add(requireNotNull(args?.get(0)) as String)
                    null
                }
                "toString" -> "RecordedSQLiteMigration"
                else -> error("Unexpected SQLite operation: ${method.name}")
            }
        } as SupportSQLiteDatabase
        MIGRATION_5_6.migrate(db)
        return statements
    }

    @Test
    fun onlyAddsTablesIndexesAndSyncCursor() {
        assertEquals(5, MIGRATION_5_6.startVersion)
        assertEquals(6, MIGRATION_5_6.endVersion)
        val sql = recordedMigrationStatements().map { it.trimIndent().trim() }
        assertEquals(7, sql.size)
        for (statement in sql) {
            val uppercase = statement.uppercase()
            assertTrue("Only CREATE and INSERT OR IGNORE are permitted", uppercase.startsWith("CREATE ") ||
                uppercase.startsWith("INSERT OR IGNORE "))
            assertTrue("Prior user tables must remain untouched",
                !Regex("\\b(MENUS|GROCERY_ITEMS|PROMO_CACHE)\\b").containsMatchIn(uppercase))
        }
        val joined = sql.joinToString("\n")
        for (table in listOf(
            "recipe_catalog_versions", "recipe_catalog_active",
            "recipe_catalog_events", "recipe_catalog_sync"
        )) assertTrue("Missing recipe catalog table: $table", joined.contains("CREATE TABLE IF NOT EXISTS $table"))
        assertTrue(joined.contains("pendingNextCursor TEXT"))
        assertTrue(joined.contains("committedEpoch INTEGER NOT NULL"))
        assertTrue(joined.contains("VALUES (1, 0, NULL, NULL, 0)"))
    }
}
