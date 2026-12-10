package com.skcleantec.telecrm.ui

import android.content.Context
import com.skcleantec.telecrm.auth.TokenStore

/**
 * 「내 문구」 치환코드 — PC CRM 숨고·미소 내 문구와 같은 규칙.
 * {고객명}·{닉네임}·{마케터명} 은 늘 바꾸고, {평수}·{예상가} 는 값이 있을 때만 바꾼다.
 */
object TelecrmPhrasePlaceholders {
    private val TOKEN = Regex("\\{([^{}\\n]{1,30})\\}")

    data class Filled(val text: String, val leftover: List<String>)

    fun fill(
        context: Context,
        template: String,
        nickname: String? = null,
        customerName: String? = null,
        pyeong: String? = null,
        estimate: String? = null,
    ): Filled {
        val nick = nickname?.trim().orEmpty().replace(Regex("\\s*(고객님|고객|님)$"), "").trim()
        val name = customerName?.trim()?.takeIf { it.isNotBlank() } ?: nick.ifBlank { "고객" }
        val nickLabel = nick.ifBlank { name }
        val marketer = TokenStore.get(context).getUserName()?.trim()?.takeIf { it.isNotBlank() } ?: "상담사"
        var out = TOKEN.replace(template) { "{" + it.groupValues[1].trim() + "}" }
            .replace("{고객명}", name)
            .replace("{닉네임}", nickLabel)
            .replace("{마케터명}", marketer)
        pyeong?.trim()?.takeIf { it.isNotBlank() }?.let { out = out.replace("{평수}", it) }
        estimate?.trim()?.takeIf { it.isNotBlank() }?.let { out = out.replace("{예상가}", it) }
        val left = TOKEN.findAll(out).map { it.value }.distinct().toList()
        return Filled(out, left)
    }

    /** 못 채운 칸이 있으면 알려 줄 한 줄 */
    fun leftoverNote(left: List<String>): String =
        if (left.isEmpty()) "" else " · ${left.joinToString(" ")} 은(는) 직접 고쳐 주세요"
}
