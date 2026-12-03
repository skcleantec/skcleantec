package com.skcleantec.telecrm.auth

import android.content.Context
import androidx.security.crypto.EncryptedSharedPreferences
import androidx.security.crypto.MasterKey

class TokenStore private constructor(context: Context) {
    private val prefs = EncryptedSharedPreferences.create(
        context.applicationContext,
        PREFS_NAME,
        MasterKey.Builder(context.applicationContext).setKeyScheme(MasterKey.KeyScheme.AES256_GCM).build(),
        EncryptedSharedPreferences.PrefKeyEncryptionScheme.AES256_SIV,
        EncryptedSharedPreferences.PrefValueEncryptionScheme.AES256_GCM,
    )

    fun getToken(): String? = prefs.getString(KEY_TOKEN, null)?.takeIf { it.isNotBlank() }

    fun saveSession(
        token: String,
        tenantSlug: String,
        loginId: String,
        userName: String?,
        userId: String?,
        apiBaseUrl: String,
    ) {
        prefs.edit()
            .putString(KEY_TOKEN, token)
            .putString(KEY_TENANT_SLUG, tenantSlug)
            .putString(KEY_LOGIN_ID, loginId)
            .putString(KEY_USER_NAME, userName)
            .putString(KEY_USER_ID, userId)
            .putString(KEY_API_BASE_URL, apiBaseUrl)
            .apply()
    }

    fun updateToken(token: String) {
        prefs.edit().putString(KEY_TOKEN, token).putLong("token_renewed_at", System.currentTimeMillis()).apply()
    }

    fun tokenRenewedAt(): Long = prefs.getLong("token_renewed_at", 0L)

    fun markRenewTried() {
        prefs.edit().putLong("token_renew_tried_at", System.currentTimeMillis()).apply()
    }

    fun renewTriedAt(): Long = prefs.getLong("token_renew_tried_at", 0L)

    fun getApiBaseUrl(): String? = prefs.getString(KEY_API_BASE_URL, null)?.takeIf { it.isNotBlank() }

    fun saveApiBaseUrl(apiBaseUrl: String) {
        prefs.edit().putString(KEY_API_BASE_URL, apiBaseUrl).apply()
    }

    fun getTenantSlug(): String? = prefs.getString(KEY_TENANT_SLUG, null)

    fun getLoginId(): String? = prefs.getString(KEY_LOGIN_ID, null)

    fun getUserName(): String? = prefs.getString(KEY_USER_NAME, null)

    fun getUserId(): String? = prefs.getString(KEY_USER_ID, null)

    /** 저장된 userId 없으면 JWT에서 복구 (구버전 로그인 세션) */
    fun resolveUserId(): String? =
        getUserId()?.takeIf { it.isNotBlank() } ?: JwtUserId.fromToken(getToken())

    fun clearSession() {
        val apiBaseUrl = getApiBaseUrl()
        val tenantSlug = getTenantSlug()
        val loginId = getLoginId()
        prefs.edit().clear().apply()
        apiBaseUrl?.let { saveApiBaseUrl(it) }
        tenantSlug?.let { prefs.edit().putString(KEY_TENANT_SLUG, it).apply() }
        loginId?.let { prefs.edit().putString(KEY_LOGIN_ID, it).apply() }
    }

    fun clear() {
        prefs.edit().clear().apply()
    }

    companion object {
        private const val PREFS_NAME = "telecrm_secure_session"
        private const val KEY_TOKEN = "jwt"
        private const val KEY_TENANT_SLUG = "tenant_slug"
        private const val KEY_LOGIN_ID = "login_id"
        private const val KEY_USER_NAME = "user_name"
        private const val KEY_USER_ID = "user_id"
        private const val KEY_API_BASE_URL = "api_base_url"

        @Volatile
        private var instance: TokenStore? = null

        /** EncryptedSharedPreferences 초기화는 무겁 — 앱 전역 싱글톤 */
        fun get(context: Context): TokenStore {
            val appContext = context.applicationContext
            return instance ?: synchronized(this) {
                instance ?: TokenStore(appContext).also { instance = it }
            }
        }
    }
}
