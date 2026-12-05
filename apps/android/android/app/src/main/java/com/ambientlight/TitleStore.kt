package com.ambientlight

import android.content.Context
import android.security.keystore.KeyGenParameterSpec
import android.security.keystore.KeyProperties
import android.util.Base64
import com.facebook.react.bridge.*
import java.security.KeyStore
import javax.crypto.Cipher
import javax.crypto.KeyGenerator
import javax.crypto.SecretKey
import javax.crypto.spec.GCMParameterSpec

class TitleStore(context: ReactApplicationContext) : ReactContextBaseJavaModule(context) {
    private val cache = context.getSharedPreferences("title-cache", Context.MODE_PRIVATE)
    private val secrets = context.getSharedPreferences("title-keys", Context.MODE_PRIVATE)
    private val alias = "ambientlight-title-keys"
    override fun getName() = "TitleStore"

    @ReactMethod fun read(key: String, promise: Promise) = promise.resolve(cache.getString(key, null))
    @ReactMethod fun write(key: String, value: String, promise: Promise) {
        cache.edit().putString(key, value).apply()
        promise.resolve(null)
    }

    private fun encryptionKey(): SecretKey {
        val store = KeyStore.getInstance("AndroidKeyStore").apply { load(null) }
        (store.getKey(alias, null) as? SecretKey)?.let { return it }
        val generator = KeyGenerator.getInstance(KeyProperties.KEY_ALGORITHM_AES, "AndroidKeyStore")
        generator.init(KeyGenParameterSpec.Builder(alias, KeyProperties.PURPOSE_ENCRYPT or KeyProperties.PURPOSE_DECRYPT)
            .setBlockModes(KeyProperties.BLOCK_MODE_GCM)
            .setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE).build())
        return generator.generateKey()
    }

    @ReactMethod fun hasKey(provider: String, promise: Promise) = promise.resolve(secrets.contains(provider))

    @ReactMethod fun saveKey(provider: String, value: String, promise: Promise) {
        try {
            val edit = secrets.edit()
            if (value.isEmpty()) edit.remove(provider) else {
                val cipher = Cipher.getInstance("AES/GCM/NoPadding")
                cipher.init(Cipher.ENCRYPT_MODE, encryptionKey())
                val bytes = cipher.iv + cipher.doFinal(value.toByteArray(Charsets.UTF_8))
                edit.putString(provider, Base64.encodeToString(bytes, Base64.NO_WRAP))
            }
            check(edit.commit())
            promise.resolve(null)
        } catch (_: Exception) { promise.reject("KEY", "Could not save the provider key.") }
    }

    @ReactMethod fun readKey(provider: String, promise: Promise) {
        try {
            val encoded = secrets.getString(provider, null)
            if (encoded == null) { promise.resolve(null); return }
            val bytes = Base64.decode(encoded, Base64.NO_WRAP)
            val cipher = Cipher.getInstance("AES/GCM/NoPadding")
            cipher.init(Cipher.DECRYPT_MODE, encryptionKey(), GCMParameterSpec(128, bytes, 0, 12))
            promise.resolve(String(cipher.doFinal(bytes, 12, bytes.size - 12), Charsets.UTF_8))
        } catch (_: Exception) { promise.reject("KEY", "Replace the saved provider key and try again.") }
    }
}
