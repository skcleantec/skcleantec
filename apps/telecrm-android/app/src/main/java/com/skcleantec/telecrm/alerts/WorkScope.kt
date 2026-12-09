package com.skcleantec.telecrm.alerts

import android.content.Context

/**
 * 작업 범위 — 이 폰에서 어느 브랜드·어느 플랫폼(숨고·미소) 일만 할지 (이 폰에만 저장).
 * 비워 두면 전체. 업무 탭 부재·보류 목록, 숨고·미소 알림, 채팅(숨고·미소) 열기에 쓴다.
 * 휴대폰 통화(수신 탭)는 브랜드와 상관없이 모두 보여 준다.
 */
object WorkScope {
    private const val PREFS = "work_scope"
    private const val KEY_BRAND_ID = "brand_id"
    private const val KEY_BRAND_NAME = "brand_name"
    private const val KEY_PLATFORM = "platform"

    private fun prefs(c: Context) = c.getSharedPreferences(PREFS, Context.MODE_PRIVATE)

    /** 고른 브랜드 id — 빈 글자면 전체 브랜드 */
    fun brandId(c: Context): String = prefs(c).getString(KEY_BRAND_ID, "").orEmpty()

    fun brandName(c: Context): String = prefs(c).getString(KEY_BRAND_NAME, "").orEmpty()

    /** "" 전체 · "soomgo" 숨고만 · "miso" 미소만 */
    fun platform(c: Context): String = prefs(c).getString(KEY_PLATFORM, "").orEmpty()

    fun setBrand(c: Context, id: String, name: String) {
        prefs(c).edit().putString(KEY_BRAND_ID, id).putString(KEY_BRAND_NAME, name).apply()
    }

    fun setPlatform(c: Context, platform: String) {
        prefs(c).edit().putString(KEY_PLATFORM, if (platform == "soomgo" || platform == "miso") platform else "").apply()
    }

    private fun norm(s: String?) = s.orEmpty().replace(Regex("\\s"), "").lowercase()

    /** 이 브랜드 일을 하는지 — 브랜드를 안 골랐으면 모두 */
    fun allowsBrand(c: Context, id: String?, name: String?): Boolean {
        val want = brandId(c)
        if (want.isEmpty()) return true
        if (!id.isNullOrBlank()) return id.trim() == want
        val n = norm(name)
        return n.isEmpty() || n == norm(brandName(c))
    }

    fun allowsPlatform(c: Context, platform: String?): Boolean {
        val want = platform(c)
        return want.isEmpty() || want == platform
    }

    /** 「타나클린 · 숨고만」 / 「전체」 */
    fun label(c: Context): String {
        val parts = mutableListOf<String>()
        if (brandId(c).isNotEmpty()) parts += brandName(c).ifBlank { "브랜드 1개" }
        when (platform(c)) {
            "soomgo" -> parts += "숨고만"
            "miso" -> parts += "미소만"
        }
        return if (parts.isEmpty()) "전체" else parts.joinToString(" · ")
    }
}
