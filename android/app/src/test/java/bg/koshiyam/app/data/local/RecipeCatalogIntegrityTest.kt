package bg.koshiyam.app.data.local

import java.security.MessageDigest
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test

class RecipeCatalogIntegrityTest {
    private fun sha256(bytes: ByteArray): String =
        MessageDigest.getInstance("SHA-256").digest(bytes).joinToString("") {
            "%02x".format(it)
        }

    private fun rejects(block: () -> Unit) {
        var rejected = false
        try { block() } catch (_: IllegalArgumentException) { rejected = true }
        assertTrue("Unverified recipe payload was accepted", rejected)
    }

    @Test
    fun acceptsRawUtf8BytesWithMatchingHash() {
        val body = """{"schema_version":1,"recipe":{"title_bg":"Леща"},"steps":[]}"""
        val bytes = body.toByteArray(Charsets.UTF_8)
        assertEquals(body, verifiedRecipePayload(bytes, sha256(bytes)))
    }

    @Test
    fun rejectsTamperedBodyEvenWhenParsedJsonHasSameMeaning() {
        val first = """{"a":1,"b":2}""".toByteArray(Charsets.UTF_8)
        val second = """{"b":2,"a":1}""".toByteArray(Charsets.UTF_8)
        rejects { verifiedRecipePayload(second, sha256(first)) }
    }

    @Test
    fun rejectsWrongDigestAndInvalidUtf8() {
        val bytes = """{"recipe":1}""".toByteArray(Charsets.UTF_8)
        rejects { verifiedRecipePayload(bytes, "0".repeat(64)) }
        rejects { verifiedRecipePayload(bytes, "not-a-digest") }
        val invalid = byteArrayOf(0xC3.toByte(), 0x28)
        rejects { verifiedRecipePayload(invalid, sha256(invalid)) }
    }

    @Test
    fun rejectsOversizedOrNonObjectJson() {
        val huge = ByteArray(1_048_577) { '{'.code.toByte() }
        rejects { verifiedRecipePayload(huge, sha256(huge)) }
        val array = "[]".toByteArray(Charsets.UTF_8)
        rejects { verifiedRecipePayload(array, sha256(array)) }
    }
}
