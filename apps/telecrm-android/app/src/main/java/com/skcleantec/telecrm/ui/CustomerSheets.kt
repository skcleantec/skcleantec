package com.skcleantec.telecrm.ui

import android.content.ClipData
import android.content.ClipboardManager
import android.content.Context
import android.graphics.Color
import android.view.Gravity
import android.view.View
import android.view.ViewGroup
import android.widget.HorizontalScrollView
import android.widget.LinearLayout
import android.widget.ScrollView
import android.widget.TextView
import android.widget.Toast
import androidx.appcompat.app.AppCompatActivity
import androidx.lifecycle.lifecycleScope
import com.google.android.material.bottomsheet.BottomSheetDialog
import com.skcleantec.telecrm.api.ApiClient
import com.skcleantec.telecrm.auth.TokenStore
import com.skcleantec.telecrm.crm.CrmWebActivity
import com.skcleantec.telecrm.telephony.TelecrmCallHelper
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import org.json.JSONArray
import org.json.JSONObject

/**
 * 통화 상세·접수 상세 아래에서 올라오는 두 창.
 *  - 링크 문자 보내기: 발주서·리뷰 페이백·C/S 링크를 문자 앱에 채워 연다.
 *  - 견적·내 문구: 내 문구 번호를 누르면 바로 복사, 견적 문자는 모바일 CRM 견적 화면.
 */
object CustomerSheets {

    data class Target(val name: String, val phone: String, val inquiryId: String?)

    private fun header(c: Context, title: String, t: Target): View = LinearLayout(c).apply {
        orientation = LinearLayout.VERTICAL
        setPadding(DetailKit.dp(c, 16), DetailKit.dp(c, 6), DetailKit.dp(c, 16), DetailKit.dp(c, 8))
        addView(View(c).apply {
            background = DetailKit.rounded(Color.parseColor("#CBD5E1"), 999, c)
        }, LinearLayout.LayoutParams(DetailKit.dp(c, 36), DetailKit.dp(c, 4)).apply {
            gravity = Gravity.CENTER_HORIZONTAL
            bottomMargin = DetailKit.dp(c, 10)
        })
        addView(DetailKit.text(c, title, 15f, DetailKit.INK, bold = true))
        val sub = listOf(t.name, DetailKit.phone(t.phone)).filter { it.isNotBlank() }.joinToString(" · ")
        if (sub.isNotBlank()) addView(DetailKit.text(c, sub, 12f, DetailKit.MUTED).apply { setPadding(0, DetailKit.dp(c, 3), 0, 0) })
    }

    private fun sheet(activity: AppCompatActivity, body: View): BottomSheetDialog {
        val dialog = BottomSheetDialog(activity)
        val scroll = ScrollView(activity).apply {
            setBackgroundColor(Color.parseColor("#F3F5F9"))
            addView(body)
        }
        dialog.setContentView(scroll)
        dialog.behavior.skipCollapsed = true
        dialog.behavior.state = com.google.android.material.bottomsheet.BottomSheetBehavior.STATE_EXPANDED
        return dialog
    }

    fun copy(c: Context, text: String, toast: String = "복사했어요") {
        val cm = c.getSystemService(Context.CLIPBOARD_SERVICE) as ClipboardManager
        cm.setPrimaryClip(ClipData.newPlainText("문구", text))
        Toast.makeText(c, toast, Toast.LENGTH_SHORT).show()
    }

    // ── 링크 문자 보내기 ─────────────────────────────

    private data class LinkRow(val title: String, val note: String?, val body: String?, val empty: String)

    fun openLinks(activity: AppCompatActivity, t: Target) {
        val c = activity
        val root = LinearLayout(c).apply {
            orientation = LinearLayout.VERTICAL
            setPadding(0, 0, 0, DetailKit.dp(c, 16))
        }
        root.addView(header(c, "링크 문자 보내기", t))
        val list = LinearLayout(c).apply {
            orientation = LinearLayout.VERTICAL
            setPadding(DetailKit.dp(c, 10), 0, DetailKit.dp(c, 10), 0)
        }
        root.addView(list)
        list.addView(DetailKit.text(c, "링크를 불러오는 중…", 12f, DetailKit.MUTED).apply { setPadding(DetailKit.dp(c, 6), DetailKit.dp(c, 8), 0, DetailKit.dp(c, 8)) })
        root.addView(
            DetailKit.text(c, "「문자로 보내기」는 휴대폰 문자 앱에 글을 채워 열어요. 보내기는 직접 눌러 주세요.", 11f, DetailKit.MUTED).apply {
                setPadding(DetailKit.dp(c, 16), DetailKit.dp(c, 10), DetailKit.dp(c, 16), 0)
                setLineSpacing(0f, 1.2f)
            },
        )
        val dialog = sheet(activity, root)
        dialog.show()

        val inquiryId = t.inquiryId
        val token = TokenStore.get(c).getToken()
        if (inquiryId.isNullOrBlank() || token == null) {
            list.removeAllViews()
            list.addView(DetailKit.text(c, "접수가 없는 번호라 보낼 링크가 없어요.", 12f, DetailKit.MUTED).apply { setPadding(DetailKit.dp(c, 6), DetailKit.dp(c, 8), 0, DetailKit.dp(c, 8)) })
            return
        }
        val api = ApiClient.fromContext(c)
        activity.lifecycleScope.launch {
            val rows = withContext(Dispatchers.IO) { loadLinkRows(api, token, inquiryId) }
            list.removeAllViews()
            rows.forEach { list.addView(linkCard(activity, it, t)) }
        }
    }

    private fun loadLinkRows(api: ApiClient, token: String, inquiryId: String): List<LinkRow> {
        val links = api.getCustomerLinks(token, inquiryId).getOrNull()
        if (links != null) {
            val brand = DetailKit.str(links, "brandName")
            val msgs = links.optJSONObject("messages")
            fun body(key: String, urlKey: String, fallback: String): String? {
                val url = DetailKit.str(links, urlKey)
                if (url.isBlank()) return null
                val m = DetailKit.str(msgs, key)
                if (m.isNotBlank()) return m
                val head = if (brand.isNotBlank()) "[$brand] " else ""
                return "$head$fallback\n$url"
            }
            return listOf(
                LinkRow(
                    "발주서",
                    if (links.optBoolean("orderFormSubmitted", false)) "제출됨" else null,
                    body("orderForm", "orderFormUrl", "발주서(예약) 작성 링크입니다."),
                    "발주서 링크를 만들 수 없어요.",
                ),
                LinkRow("리뷰 페이백", null, body("payback", "paybackUrl", "리뷰 작성 후 페이백 신청 링크입니다."), "발주서를 받은 뒤에 생겨요."),
                LinkRow("C/S 접수", null, body("cs", "csUrl", "청소 후 불편 사항 접수 링크입니다."), "C/S 링크가 아직 없어요."),
            )
        }
        // 서버에 새 주소가 아직 없을 때 — 발주서 링크만
        val url = api.getOrderFormLink(token, inquiryId).getOrNull().orEmpty()
        return listOf(
            LinkRow("발주서", null, url.takeIf { it.isNotBlank() }?.let { "발주서(예약) 작성 링크입니다.\n$it" }, "발주서 링크를 만들 수 없어요."),
            LinkRow("리뷰 페이백", null, null, "곧 지원돼요 (서버 업데이트 대기)"),
            LinkRow("C/S 접수", null, null, "곧 지원돼요 (서버 업데이트 대기)"),
        )
    }

    private fun linkCard(activity: AppCompatActivity, row: LinkRow, t: Target): View {
        val c = activity
        val card = DetailKit.card(c)
        card.addView(DetailKit.cardHeader(c, row.title, note = row.note))
        card.addView(DetailKit.divider(c))
        val inner = LinearLayout(c).apply {
            orientation = LinearLayout.VERTICAL
            setPadding(DetailKit.dp(c, 12), DetailKit.dp(c, 8), DetailKit.dp(c, 12), DetailKit.dp(c, 10))
        }
        val body = row.body
        if (body == null) {
            inner.addView(DetailKit.text(c, row.empty, 12f, DetailKit.MUTED))
        } else {
            inner.addView(DetailKit.text(c, body, 12f, DetailKit.TEXT).apply {
                background = DetailKit.rounded(Color.parseColor("#F8FAFC"), 8, c, DetailKit.LINE)
                setPadding(DetailKit.dp(c, 10), DetailKit.dp(c, 8), DetailKit.dp(c, 10), DetailKit.dp(c, 8))
                setLineSpacing(0f, 1.2f)
                maxLines = 4
                ellipsize = android.text.TextUtils.TruncateAt.END
            })
            inner.addView(
                DetailKit.buttonRow(
                    c,
                    DetailKit.button(c, "링크 복사", heightDp = 36) { copy(c, body, "${row.title} 링크를 복사했어요") },
                    DetailKit.button(c, "문자로 보내기", primary = true, heightDp = 36) {
                        if (t.phone.isBlank()) copy(c, body, "번호가 없어 복사만 했어요")
                        else TelecrmCallHelper.openSms(c, t.phone, body)
                    },
                ),
            )
        }
        card.addView(inner)
        (card.layoutParams as LinearLayout.LayoutParams).topMargin = DetailKit.dp(c, 8)
        return card
    }

    // ── 견적·내 문구 ─────────────────────────────────

    fun openPhrases(activity: AppCompatActivity, t: Target) {
        val c = activity
        val root = LinearLayout(c).apply {
            orientation = LinearLayout.VERTICAL
            setPadding(0, 0, 0, DetailKit.dp(c, 16))
        }
        root.addView(header(c, "견적·내 문구", t))
        val body = LinearLayout(c).apply {
            orientation = LinearLayout.VERTICAL
            setPadding(DetailKit.dp(c, 10), 0, DetailKit.dp(c, 10), 0)
        }
        root.addView(body)

        // 내 문구 카드
        val phraseCard = DetailKit.card(c)
        phraseCard.addView(DetailKit.cardHeader(c, "내 문구", action = "문구 관리 ›", onAction = {
            CrmWebActivity.open(c, "phrases")
        }, note = "누르면 바로 복사"))
        phraseCard.addView(DetailKit.divider(c))
        val strip = LinearLayout(c).apply {
            orientation = LinearLayout.HORIZONTAL
            setPadding(DetailKit.dp(c, 10), DetailKit.dp(c, 8), DetailKit.dp(c, 10), DetailKit.dp(c, 8))
        }
        phraseCard.addView(HorizontalScrollView(c).apply {
            isHorizontalScrollBarEnabled = false
            addView(strip)
        })
        val preview = DetailKit.text(c, "", 12f, DetailKit.TEXT).apply {
            background = DetailKit.rounded(Color.parseColor("#F8FAFC"), 8, c, DetailKit.LINE)
            setPadding(DetailKit.dp(c, 10), DetailKit.dp(c, 8), DetailKit.dp(c, 10), DetailKit.dp(c, 8))
            setLineSpacing(0f, 1.2f)
            maxLines = 6
            ellipsize = android.text.TextUtils.TruncateAt.END
            visibility = View.GONE
        }
        var picked = ""
        val sendRow = DetailKit.buttonRow(
            c,
            DetailKit.button(c, "다시 복사", heightDp = 36) { if (picked.isNotBlank()) copy(c, picked) },
            DetailKit.button(c, "문자로 보내기", primary = true, heightDp = 36) {
                if (picked.isBlank()) return@button
                if (t.phone.isBlank()) copy(c, picked, "번호가 없어 복사만 했어요") else TelecrmCallHelper.openSms(c, t.phone, picked)
            },
        ).apply { visibility = View.GONE }
        phraseCard.addView(LinearLayout(c).apply {
            orientation = LinearLayout.VERTICAL
            setPadding(DetailKit.dp(c, 12), 0, DetailKit.dp(c, 12), DetailKit.dp(c, 10))
            addView(preview)
            addView(sendRow)
        })
        body.addView(phraseCard)

        // 견적 카드
        val quoteCard = DetailKit.card(c).apply { (layoutParams as LinearLayout.LayoutParams).topMargin = DetailKit.dp(c, 8) }
        quoteCard.addView(DetailKit.cardHeader(c, "견적 문자", note = "평수·종류로 금액 계산"))
        quoteCard.addView(DetailKit.divider(c))
        quoteCard.addView(LinearLayout(c).apply {
            orientation = LinearLayout.VERTICAL
            setPadding(DetailKit.dp(c, 12), DetailKit.dp(c, 4), DetailKit.dp(c, 12), DetailKit.dp(c, 10))
            addView(
                DetailKit.buttonRow(
                    c,
                    DetailKit.button(c, "견적 계산하기 ›", accent = true, heightDp = 38) { CrmWebActivity.open(c, "quote") },
                ),
            )
            addView(DetailKit.text(c, "모바일 CRM 견적 화면이 열려요. 만든 견적은 「복사」 뒤 문자에 붙여 넣으세요.", 11f, DetailKit.MUTED).apply {
                setPadding(0, DetailKit.dp(c, 6), 0, 0)
            })
        })
        body.addView(quoteCard)

        val dialog = sheet(activity, root)
        dialog.show()

        val token = TokenStore.get(c).getToken() ?: return
        val api = ApiClient.fromContext(c)
        strip.addView(DetailKit.text(c, "불러오는 중…", 12f, DetailKit.MUTED))
        activity.lifecycleScope.launch {
            val (presets, states) = withContext(Dispatchers.IO) {
                api.getMessagePresets(token).getOrNull() to api.getMessagePresetUseStates(token).getOrNull()
            }
            strip.removeAllViews()
            val items = orderPresets(presets ?: JSONArray(), states ?: JSONArray())
            if (items.isEmpty()) {
                strip.addView(DetailKit.text(c, "저장된 문구가 없어요. 「문구 관리 ›」에서 만들 수 있어요.", 12f, DetailKit.MUTED))
                return@launch
            }
            val chips = mutableListOf<TextView>()
            items.forEachIndexed { i, p ->
                val chip = phraseChip(c, i + 1, p.label)
                chip.setOnClickListener {
                    picked = p.text
                    copy(c, p.text, "「${p.label}」 복사했어요")
                    chips.forEachIndexed { j, v -> styleChip(c, v, j == i) }
                    preview.text = if (p.imageCount > 0) "${p.text}\n(사진 ${p.imageCount}장은 PC·모바일 CRM에서 보내 주세요)" else p.text
                    preview.visibility = View.VISIBLE
                    sendRow.visibility = View.VISIBLE
                    activity.lifecycleScope.launch(Dispatchers.IO) { api.markMessagePresetUsed(token, p.id) }
                }
                chips += chip
                strip.addView(chip, LinearLayout.LayoutParams(ViewGroup.LayoutParams.WRAP_CONTENT, DetailKit.dp(c, 32)).apply {
                    if (i > 0) marginStart = DetailKit.dp(c, 6)
                })
            }
        }
    }

    private data class Preset(val id: String, val label: String, val text: String, val imageCount: Int, val favorite: Boolean, val useCount: Int)

    private fun orderPresets(presets: JSONArray, states: JSONArray): List<Preset> {
        val stateById = HashMap<String, JSONObject>()
        for (i in 0 until states.length()) {
            val s = states.optJSONObject(i) ?: continue
            stateById[DetailKit.str(s, "presetId")] = s
        }
        val out = mutableListOf<Preset>()
        for (i in 0 until presets.length()) {
            val p = presets.optJSONObject(i) ?: continue
            val id = DetailKit.str(p, "id")
            val steps = p.optJSONArray("steps") ?: JSONArray()
            val texts = mutableListOf<String>()
            var images = 0
            for (k in 0 until steps.length()) {
                val st = steps.optJSONObject(k) ?: continue
                when (DetailKit.str(st, "type")) {
                    "text" -> DetailKit.str(st, "text").takeIf { it.isNotBlank() }?.let { texts += it }
                    "image" -> images += (st.optJSONArray("urls")?.length() ?: 0)
                }
            }
            val text = texts.joinToString("\n\n")
            if (text.isBlank()) continue
            val s = stateById[id]
            out += Preset(
                id,
                DetailKit.str(p, "label").ifBlank { text.take(8) },
                text,
                images,
                s?.optBoolean("favorite", false) ?: false,
                s?.optInt("useCount", 0) ?: 0,
            )
        }
        // 즐겨찾기 먼저, 그다음 많이 쓴 순 (모바일 CRM 번호 줄과 같은 순서)
        return out.sortedWith(compareByDescending<Preset> { it.favorite }.thenByDescending { it.useCount })
    }

    private fun phraseChip(c: Context, n: Int, label: String): TextView =
        DetailKit.text(c, "$n  $label", 12f, DetailKit.INK, bold = true).apply {
            gravity = Gravity.CENTER_VERTICAL
            setPadding(DetailKit.dp(c, 10), 0, DetailKit.dp(c, 10), 0)
            maxLines = 1
            styleChip(c, this, false)
        }

    private fun styleChip(c: Context, v: TextView, on: Boolean) {
        if (on) {
            v.background = DetailKit.rounded(DetailKit.NAVY, 8, c)
            v.setTextColor(Color.WHITE)
        } else {
            v.background = DetailKit.rounded(Color.WHITE, 8, c, DetailKit.BORDER)
            v.setTextColor(DetailKit.INK)
        }
    }
}
