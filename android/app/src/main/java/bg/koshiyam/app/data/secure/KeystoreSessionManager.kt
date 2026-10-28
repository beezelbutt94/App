package bg.koshiyam.app.data.secure

import android.content.Context
import android.security.keystore.KeyGenParameterSpec
import android.security.keystore.KeyProperties
import android.util.Base64
import android.util.Log
import io.github.jan.supabase.auth.SessionManager
import io.github.jan.supabase.auth.SettingsSessionManager
import io.github.jan.supabase.auth.user.UserSession
import kotlinx.serialization.json.Json
import java.security.KeyStore
import javax.crypto.Cipher
import javax.crypto.KeyGenerator
import javax.crypto.SecretKey
import javax.crypto.spec.GCMParameterSpec

/**
 * AES-256-GCM with a key that never leaves the Android Keystore. Values are stored as base64(iv ‖ ciphertext).
 * If the key is gone (app data restored to another device, keystore reset), [decrypt] returns null and the
 * caller treats the value as missing.
 */
class KeystoreCipher(private val alias: String) {
    private fun key(): SecretKey {
        val store = KeyStore.getInstance(KEYSTORE).apply { load(null) }
        (store.getEntry(alias, null) as? KeyStore.SecretKeyEntry)?.let { return it.secretKey }
        return KeyGenerator.getInstance(KeyProperties.KEY_ALGORITHM_AES, KEYSTORE).apply {
            init(
                KeyGenParameterSpec.Builder(alias, KeyProperties.PURPOSE_ENCRYPT or KeyProperties.PURPOSE_DECRYPT)
                    .setBlockModes(KeyProperties.BLOCK_MODE_GCM)
                    .setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE)
                    .setKeySize(256)
                    .build(),
            )
        }.generateKey()
    }

    fun encrypt(plain: String): String {
        val cipher = Cipher.getInstance(TRANSFORMATION).apply { init(Cipher.ENCRYPT_MODE, key()) }
        val sealed = cipher.iv + cipher.doFinal(plain.toByteArray(Charsets.UTF_8))
        return Base64.encodeToString(sealed, Base64.NO_WRAP)
    }

    fun decrypt(stored: String): String? = runCatching {
        val sealed = Base64.decode(stored, Base64.NO_WRAP)
        val cipher = Cipher.getInstance(TRANSFORMATION).apply {
            init(Cipher.DECRYPT_MODE, key(), GCMParameterSpec(TAG_BITS, sealed, 0, IV_BYTES))
        }
        String(cipher.doFinal(sealed, IV_BYTES, sealed.size - IV_BYTES), Charsets.UTF_8)
    }.onFailure { Log.w("KeystoreCipher", "cannot decrypt $alias value", it) }.getOrNull()

    private companion object {
        const val KEYSTORE = "AndroidKeyStore"
        const val TRANSFORMATION = "AES/GCM/NoPadding"
        const val IV_BYTES = 12
        const val TAG_BITS = 128
    }
}

/**
 * Supabase session (access and refresh tokens) encrypted with a Keystore key instead of the library's
 * plain-text SharedPreferences. A session saved by an older app version is moved over on first load.
 */
class KeystoreSessionManager(context: Context, private val json: Json) : SessionManager {
    private val prefs = context.getSharedPreferences("secure_session", Context.MODE_PRIVATE)
    private val cipher = KeystoreCipher("koshiyam_session")
    private val legacy = SettingsSessionManager()

    override suspend fun saveSession(session: UserSession) {
        prefs.edit().putString(KEY, cipher.encrypt(json.encodeToString(UserSession.serializer(), session))).apply()
    }

    override suspend fun loadSession(): UserSession? {
        val stored = prefs.getString(KEY, null)
        if (stored == null) {
            val old = runCatching { legacy.loadSession() }.getOrNull() ?: return null
            saveSession(old)
            runCatching { legacy.deleteSession() }
            return old
        }
        val plain = cipher.decrypt(stored) ?: return null.also { deleteSession() }
        return runCatching { json.decodeFromString(UserSession.serializer(), plain) }.getOrNull()
    }

    override suspend fun deleteSession() {
        prefs.edit().remove(KEY).apply()
        runCatching { legacy.deleteSession() }
    }

    private companion object {
        const val KEY = "session"
    }
}
