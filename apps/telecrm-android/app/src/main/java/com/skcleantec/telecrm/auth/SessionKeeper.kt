package com.skcleantec.telecrm.auth

import android.content.Context
import com.skcleantec.telecrm.api.ApiClient

/**
 * 앱 로그인 유지 — 로그인 때 받은 토큰은 7일이면 끝나는데, 앱은 그 뒤에도 로그인된 것처럼 보여
 * 미소 딱지·고객 조회 같은 요청이 조용히 401 로 실패했다.
 * 앱을 열 때마다(하루 한 번) 아직 살아 있는 토큰을 30일짜리로 바꿔 둔다.
 */
object SessionKeeper {
    private const val RENEW_EVERY_MS = 24L * 60 * 60 * 1000
    private const val RETRY_GAP_MS = 10L * 60 * 1000

    fun renewIfDue(context: Context, force: Boolean = false, onDone: ((Boolean) -> Unit)? = null) {
        val app = context.applicationContext
        val store = TokenStore.get(app)
        val token = store.getToken() ?: run { onDone?.invoke(false); return }
        val now = System.currentTimeMillis()
        if (!force && now - store.tokenRenewedAt() < RENEW_EVERY_MS) return
        if (now - store.renewTriedAt() < RETRY_GAP_MS) {
            onDone?.invoke(false)
            return
        }
        store.markRenewTried()
        Thread {
            val res = ApiClient.fromContext(app).renewSession(token)
            val fresh = res.getOrNull()
            if (fresh != null) store.updateToken(fresh)
            onDone?.invoke(fresh != null)
        }.start()
    }
}
