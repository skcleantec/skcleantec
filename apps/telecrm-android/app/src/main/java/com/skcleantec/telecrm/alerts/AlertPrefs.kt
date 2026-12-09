package com.skcleantec.telecrm.alerts

import android.content.Context

/**
 * 숨고·미소 알림 받을지 — 이 폰에만 저장한다(마케터마다 자기 폰에서 고른다).
 * 숨고·미소 × 알림 종류 × 브랜드. 브랜드는 청소비서 브랜드 id(없으면 이름)로 구분한다.
 */
object AlertPrefs {
    data class Kind(val platform: String, val kind: String, val label: String, val hint: String, val defaultOn: Boolean)

    val KINDS = listOf(
        Kind("soomgo", "req", "새 견적요청", "숨고에 새 고객 요청이 들어오면", true),
        Kind("soomgo", "read", "고객이 견적 읽음", "보낸 견적을 고객이 읽으면 — 연락하기 가장 좋은 때", true),
        Kind("soomgo", "msg", "고객 새 메시지", "고객이 채팅을 보낼 때마다", false),
        Kind("miso", "req", "견적 확인한 고객", "고객이 견적을 확인하면 — 연락하기 가장 좋은 때", true),
        Kind("miso", "msg", "고객 새 메시지", "고객이 채팅을 보낼 때마다", false),
    )

    private const val PREFS = "alert_prefs"

    fun brandKey(brandId: String?, brandName: String?): String {
        val id = brandId?.trim().orEmpty()
        if (id.isNotEmpty()) return id
        return "name:" + brandName.orEmpty().replace(Regex("\\s"), "").lowercase()
    }

    private fun key(platform: String, kind: String, brandKey: String) = "$platform|$kind|$brandKey"

    private fun defaultOf(platform: String, kind: String): Boolean =
        KINDS.firstOrNull { it.platform == platform && it.kind == kind }?.defaultOn ?: true

    fun isOn(c: Context, platform: String, kind: String, brandKey: String): Boolean =
        c.getSharedPreferences(PREFS, Context.MODE_PRIVATE).getBoolean(key(platform, kind, brandKey), defaultOf(platform, kind))

    fun set(c: Context, platform: String, kind: String, brandKey: String, on: Boolean) {
        c.getSharedPreferences(PREFS, Context.MODE_PRIVATE).edit().putBoolean(key(platform, kind, brandKey), on).apply()
    }
}
