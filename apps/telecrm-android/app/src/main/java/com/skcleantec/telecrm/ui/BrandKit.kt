package com.skcleantec.telecrm.ui

import android.content.Context
import android.graphics.Color
import android.widget.TextView
import com.skcleantec.telecrm.api.ApiClient

/**
 * 업체 브랜드(영업 브랜드) 짧은 표시 — 「타나클린」→「타나」, 「SK클린텍」→「SK」.
 * 브랜드가 둘 이상인 업체에서만 보인다(하나면 구분할 필요가 없음). 색은 PC 숨고 창 위쪽 줄과 같게.
 */
object BrandKit {
    @Volatile private var names: Map<String, String> = emptyMap()
    @Volatile private var loadedAt = 0L

    /** 10분에 한 번 브랜드 목록을 받는다 (IO 스레드에서 부를 것) */
    fun ensure(api: ApiClient, token: String) {
        if (names.isNotEmpty() && System.currentTimeMillis() - loadedAt < 10 * 60_000) return
        val arr = api.myOperatingCompanies(token).getOrNull() ?: return
        val m = LinkedHashMap<String, String>()
        for (i in 0 until arr.length()) {
            val o = arr.optJSONObject(i) ?: continue
            val id = o.optString("id")
            val name = o.optString("displayName").ifBlank { o.optString("name") }
            if (id.isNotBlank() && name.isNotBlank()) m[id] = name
        }
        names = m
        loadedAt = System.currentTimeMillis()
    }

    fun name(id: String?): String? = id?.let { names[it] }

    /** 두 글자 이름: 앞의 영문(SK 등)이 있으면 그것, 없으면 앞 두 글자 */
    fun short(name: String): String {
        val n = name.trim()
        val latin = Regex("^[A-Za-z0-9]+").find(n)?.value
        if (!latin.isNullOrBlank()) return latin.take(3).uppercase()
        return n.take(2)
    }

    private fun colorFor(name: String): Pair<Int, Int> = when {
        name.contains("타나") -> Color.parseColor("#FFFFFF") to Color.parseColor("#16A34A")
        name.uppercase().startsWith("SK") -> Color.parseColor("#FFFFFF") to Color.parseColor("#2563EB")
        else -> {
            val palette = listOf("#7C3AED", "#DB2777", "#EA580C", "#0891B2", "#4D7C0F")
            Color.parseColor("#FFFFFF") to Color.parseColor(palette[Math.floorMod(name.hashCode(), palette.size)])
        }
    }

    /** 목록에 붙일 작은 브랜드 칩. 브랜드가 하나뿐인 업체·브랜드를 모르는 건은 null */
    fun chip(c: Context, operatingCompanyId: String?): TextView? {
        if (names.size < 2) return null
        val name = name(operatingCompanyId) ?: return null
        val (fg, bg) = colorFor(name)
        return DetailKit.text(c, short(name), 10f, fg, bold = true).apply {
            background = DetailKit.rounded(bg, 6, c)
            setPadding(DetailKit.dp(c, 5), DetailKit.dp(c, 1), DetailKit.dp(c, 5), DetailKit.dp(c, 1))
            contentDescription = name
        }
    }
}
