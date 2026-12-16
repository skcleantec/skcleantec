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
import com.skcleantec.telecrm.crm.CrmWeb
import com.skcleantec.telecrm.crm.CrmWebActivity
import android.webkit.WebView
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

    /** 수신 번호를 부재·보류에 저장할 수 있는지 — 새로 / 이미 있어 고치기 / 진행 중 접수가 있어 막음 */
    enum class FollowupSaveState { NEW, EDIT, BLOCKED }

    private val INQUIRY_DONE = setOf("CANCELLED", "COMPLETED")
    private val FOLLOWUP_CLOSED = setOf("FULFILLED", "OTHER_COMPANY_HIRED")

    fun followupSaveState(lookup: JSONObject?): FollowupSaveState {
        val inqs = lookup?.optJSONArray("inquiries")
        if (inqs != null) {
            for (i in 0 until inqs.length()) {
                val st = DetailKit.str(inqs.optJSONObject(i), "status")
                if (st.isNotBlank() && st !in INQUIRY_DONE) return FollowupSaveState.BLOCKED
            }
        }
        val fus = lookup?.optJSONArray("followups")
        if (fus != null) {
            for (i in 0 until fus.length()) {
                val st = DetailKit.str(fus.optJSONObject(i), "status")
                if (st !in FOLLOWUP_CLOSED) return FollowupSaveState.EDIT
            }
        }
        return FollowupSaveState.NEW
    }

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
        padNavBar(scroll)
        dialog.behavior.skipCollapsed = true
        dialog.behavior.state = com.google.android.material.bottomsheet.BottomSheetBehavior.STATE_EXPANDED
        return dialog
    }

    private fun clipboardPlainText(c: Context): String {
        val cm = c.getSystemService(Context.CLIPBOARD_SERVICE) as? ClipboardManager ?: return ""
        val clip = cm.primaryClip ?: return ""
        if (clip.itemCount <= 0) return ""
        return clip.getItemAt(0).coerceToText(c)?.toString()?.trim().orEmpty()
    }

    fun copy(c: Context, text: String, toast: String = "복사했어요") {
        val cm = c.getSystemService(Context.CLIPBOARD_SERVICE) as ClipboardManager
        cm.setPrimaryClip(ClipData.newPlainText("문구", text))
        Toast.makeText(c, toast, Toast.LENGTH_SHORT).show()
    }

    // ── 미소 채팅방 · 발주서 발급 바로가기 ───────────────

    /** 미소 고객이면 그 고객 채팅방을 바로 여는 버튼 (SK클린텍 계정에서만) */
    fun misoRoomButton(c: Context, src: DetailKit.Source?, heightDp: Int = 38): TextView? {
        val no = src?.misoNo?.takeIf { src.isMiso && it.isNotBlank() } ?: return null
        if (!com.skcleantec.telecrm.miso.MisoWebActivity.isAvailable(c)) return null
        return DetailKit.button(c, "미소 채팅방", heightDp = heightDp) {
            com.skcleantec.telecrm.miso.MisoWebActivity.open(c, no)
        }.apply {
            background = DetailKit.rounded(Color.parseColor("#FFEDD5"), 10, c, Color.parseColor("#FDBA74"))
            setTextColor(Color.parseColor("#9A3412"))
        }
    }

    /**
     * 숨고 고객이면 숨고 창에서 그 고객 채팅방을 바로 여는 버튼.
     * 채팅방 번호가 저장돼 있지 않아 숨고 채팅 목록에서 닉네임(없으면 고객명)으로 찾는다(PC 확장과 같은 규칙).
     * row 의 브랜드(operatingCompanyId)로 숨고 계정을 맞춘다. 뒤로가기 한 번에 이 화면으로 돌아온다.
     */
    fun soomgoRoomButton(c: Context, src: DetailKit.Source?, row: JSONObject?, heightDp: Int = 38): TextView? {
        if (src == null || !src.isSoomgo || row == null) return null
        val nick = DetailKit.str(row, "nickname")
        val name = DetailKit.str(row, "customerName")
        if (nick.length < 2 && name.length < 2) return null
        val brand = DetailKit.str(row, "operatingCompanyId").ifBlank { null }
        return DetailKit.button(c, "숨고 채팅방", heightDp = heightDp) {
            com.skcleantec.telecrm.soomgo.SoomgoWebActivity.openByNickname(c, nick, name, DetailKit.str(row, "address"), brand)
        }.apply {
            background = DetailKit.rounded(Color.parseColor("#CCFBF1"), 10, c, Color.parseColor("#5EEAD4"))
            setTextColor(Color.parseColor("#0F766E"))
        }
    }

    /** 부재·보류 메모 창 — 업무 목록에서 바로 메모 쓰기·지난 메모 보기 (PC 부재보류 메모와 같은 칸) */
    fun openFollowupMemo(activity: AppCompatActivity, row: JSONObject, onSaved: (String) -> Unit) {
        val c = activity
        val root = LinearLayout(c).apply {
            orientation = LinearLayout.VERTICAL
            setPadding(0, 0, 0, DetailKit.dp(c, 16))
        }
        val t = Target(DetailKit.str(row, "customerName").ifBlank { DetailKit.str(row, "nickname") }, DetailKit.str(row, "customerPhone"), null)
        root.addView(header(c, "메모", t))
        val card = DetailKit.card(c)
        val entriesSlot = LinearLayout(c).apply { orientation = LinearLayout.VERTICAL }
        fun draw(memo: String) {
            entriesSlot.removeAllViews()
            val entries = MemoKit.parse(memo)
            if (entries.isEmpty()) {
                entriesSlot.addView(DetailKit.divider(c))
                entriesSlot.addView(DetailKit.text(c, "아직 메모가 없어요.", 12f, DetailKit.MUTED).apply {
                    setPadding(DetailKit.dp(c, 12), DetailKit.dp(c, 10), DetailKit.dp(c, 12), DetailKit.dp(c, 10))
                })
            } else {
                entriesSlot.addView(MemoKit.entriesView(c, entries))
            }
        }
        card.addView(MemoKit.editor(activity, null, DetailKit.str(row, "id").ifBlank { null }) { saved ->
            row.put("memo", saved)
            draw(saved)
            onSaved(saved)
        })
        card.addView(entriesSlot)
        draw(DetailKit.str(row, "memo"))
        root.addView(card, LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT).apply {
            marginStart = DetailKit.dp(c, 12)
            marginEnd = DetailKit.dp(c, 12)
        })
        sheet(activity, root).show()
    }

    // ── 부재·보류 접촉 이력 ───────────────────────────

    /** 목록 한 줄 요약: 「부재 3회 · 통화 5회(연결 1) · 마지막 12/04 15:20 부재」 — 이력이 없으면 null */
    fun contactLine(row: JSONObject): String? {
        val sum = row.optJSONObject("contactSummary")
        val defer = sum?.optInt("deferCount", row.optInt("deferCount", 0)) ?: row.optInt("deferCount", 0)
        val calls = sum?.optInt("callCount", 0) ?: 0
        val connected = sum?.optInt("connectedCount", 0) ?: 0
        val lastAt = sum?.let { DetailKit.str(it, "lastContactAt") }.orEmpty()
        val lastKind = sum?.let { contactKindLabel(DetailKit.str(it, "lastContactKind")) }.orEmpty()
        val parts = mutableListOf<String>()
        parts += "부재 ${defer}회"
        if (calls > 0) parts += "통화 ${calls}회" + if (connected > 0) "(연결 $connected)" else "(연결 없음)"
        if (lastAt.isNotBlank()) parts += "마지막 ${DetailKit.short(lastAt)}" + if (lastKind.isNotBlank()) " $lastKind" else ""
        if (defer == 0 && calls == 0 && lastAt.isBlank()) return null
        return parts.joinToString(" · ")
    }

    private fun contactKindLabel(kind: String): String = when (kind.uppercase()) {
        "NO_ANSWER" -> "안 받음"
        "CONNECTED" -> "통화됨"
        "DIAL_ATTEMPT" -> "전화 걺"
        "DEFER", "DEFERRED" -> "부재"
        "STATUS", "STATUS_CHANGE" -> "상태 변경"
        "MEMO" -> "메모"
        "SMS" -> "문자"
        else -> ""
    }

    /** 접촉 이력 창 — 언제·누가·무엇(부재·통화·상태 변경)을 했는지 최신순 */
    fun openContactHistory(activity: AppCompatActivity, row: JSONObject, token: String, api: com.skcleantec.telecrm.api.ApiClient) {
        val c = activity
        val id = DetailKit.str(row, "id")
        if (id.isBlank()) return
        val root = LinearLayout(c).apply {
            orientation = LinearLayout.VERTICAL
            setPadding(0, 0, 0, DetailKit.dp(c, 16))
        }
        val t = Target(DetailKit.str(row, "customerName"), DetailKit.str(row, "customerPhone"), DetailKit.str(row, "inquiryId").ifBlank { null })
        root.addView(header(c, "접촉 이력", t))
        contactLine(row)?.let {
            root.addView(DetailKit.text(c, it, 12f, Color.parseColor("#B91C1C"), bold = true).apply {
                setPadding(DetailKit.dp(c, 16), 0, DetailKit.dp(c, 16), DetailKit.dp(c, 8))
            })
        }
        val list = DetailKit.card(c)
        list.addView(DetailKit.text(c, "불러오는 중…", 12f, DetailKit.MUTED).apply {
            setPadding(DetailKit.dp(c, 12), DetailKit.dp(c, 12), DetailKit.dp(c, 12), DetailKit.dp(c, 12))
        })
        root.addView(list, LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT).apply {
            marginStart = DetailKit.dp(c, 12)
            marginEnd = DetailKit.dp(c, 12)
        })
        val dialog = sheet(activity, root)
        dialog.show()
        Thread {
            val res = api.followupContactHistory(token, id)
            activity.runOnUiThread {
                if (!dialog.isShowing) return@runOnUiThread
                list.removeAllViews()
                val items = res.getOrNull()?.optJSONArray("items")
                if (items == null || items.length() == 0) {
                    list.addView(DetailKit.text(c, res.exceptionOrNull()?.message ?: "남은 접촉 기록이 없어요.", 12f, DetailKit.MUTED).apply {
                        setPadding(DetailKit.dp(c, 12), DetailKit.dp(c, 12), DetailKit.dp(c, 12), DetailKit.dp(c, 12))
                    })
                    return@runOnUiThread
                }
                for (i in 0 until items.length()) {
                    val it = items.optJSONObject(i) ?: continue
                    if (i > 0) list.addView(DetailKit.divider(c))
                    val at = DetailKit.str(it, "at").ifBlank { DetailKit.str(it, "createdAt") }
                    val kind = DetailKit.str(it, "kind").ifBlank { DetailKit.str(it, "action") }
                    val label = DetailKit.str(it, "label").ifBlank { contactKindLabel(kind).ifBlank { kind } }
                    val who = DetailKit.str(it, "actorName").ifBlank { it.optJSONObject("actor")?.let { a -> DetailKit.str(a, "name") }.orEmpty() }
                    val dur = it.optInt("durationSec", 0)
                    val line = LinearLayout(c).apply {
                        orientation = LinearLayout.VERTICAL
                        setPadding(DetailKit.dp(c, 12), DetailKit.dp(c, 9), DetailKit.dp(c, 12), DetailKit.dp(c, 9))
                    }
                    val tone = when (kind.uppercase()) {
                        "NO_ANSWER", "DEFER", "DEFERRED" -> Color.parseColor("#B91C1C")
                        "CONNECTED" -> Color.parseColor("#15803D")
                        else -> DetailKit.INK
                    }
                    line.addView(DetailKit.text(c, listOf(label, DetailKit.duration(dur).takeIf { dur > 0 }.orEmpty()).filter { s -> s.isNotBlank() }.joinToString(" · "), 13f, tone, bold = true))
                    val meta = listOf(DetailKit.dateTime(at), who).filter { s -> s.isNotBlank() }.joinToString(" · ")
                    if (meta.isNotBlank()) line.addView(DetailKit.text(c, meta, 11f, DetailKit.MUTED).apply { setPadding(0, DetailKit.dp(c, 2), 0, 0) })
                    val note = DetailKit.str(it, "note")
                    if (note.isNotBlank()) line.addView(DetailKit.text(c, note, 11f, DetailKit.TEXT).apply { setPadding(0, DetailKit.dp(c, 2), 0, 0) })
                    list.addView(line)
                }
            }
        }.start()
    }

    /** 부재·보류(또는 접수) 한 건으로 발주서 발급 화면 열기 */
    fun openOrderIssueFrom(c: Context, row: JSONObject?, phoneFallback: String = "") {
        CrmWebActivity.openOrderIssue(
            c,
            inquiryId = DetailKit.str(row, "inquiryId").ifBlank { null },
            name = DetailKit.str(row, "customerName"),
            phone = DetailKit.str(row, "customerPhone").ifBlank { phoneFallback },
            address = DetailKit.str(row, "address"),
            pyeong = TelecrmLookupDetailRenderer.pyeong(row).removeSuffix("평"),
            date = DetailKit.str(row, "preferredMoveInCleaningDate").ifBlank { DetailKit.str(row, "preferredDate") },
            source = DetailKit.str(row, "leadSource").ifBlank { DetailKit.str(row, "source") },
        )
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

    /**
     * 위: 내 문구 번호 줄(누르면 복사, 미리보기 + 문자로 보내기)
     * 아래: 모바일 CRM 견적 화면을 이 창 안에 그대로 (따로 이동하지 않음)
     */
    fun openPhrases(activity: AppCompatActivity, t: Target) {
        val c = activity
        val screenH = c.resources.displayMetrics.heightPixels
        val root = LinearLayout(c).apply {
            orientation = LinearLayout.VERTICAL
            setBackgroundColor(Color.parseColor("#F3F5F9"))
        }
        val dialog = BottomSheetDialog(activity)

        // 머리: 제목 + 닫기
        val head = LinearLayout(c).apply {
            orientation = LinearLayout.HORIZONTAL
            gravity = Gravity.CENTER_VERTICAL
            setPadding(0, 0, DetailKit.dp(c, 6), 0)
        }
        head.addView(header(c, "견적·내 문구", t), LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f))
        head.addView(DetailKit.text(c, "닫기", 13f, DetailKit.BLUE, bold = true).apply {
            setPadding(DetailKit.dp(c, 12), DetailKit.dp(c, 10), DetailKit.dp(c, 12), DetailKit.dp(c, 10))
            setOnClickListener { dialog.dismiss() }
        })
        root.addView(head)

        val body = LinearLayout(c).apply {
            orientation = LinearLayout.VERTICAL
            setPadding(DetailKit.dp(c, 10), 0, DetailKit.dp(c, 10), 0)
        }
        root.addView(body, LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, 0, 1f))

        // 내 문구 카드
        val phraseCard = DetailKit.card(c).apply { (layoutParams as LinearLayout.LayoutParams).topMargin = 0 }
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
            // 칸이 넘치면 좌우로 밀어서 보기 — 끝이 흐려져 더 있다는 걸 보여 준다
            isHorizontalFadingEdgeEnabled = true
            setFadingEdgeLength(DetailKit.dp(c, 24))
            addView(strip)
        })
        val preview = DetailKit.text(c, "", 12f, DetailKit.TEXT).apply {
            background = DetailKit.rounded(Color.parseColor("#F8FAFC"), 8, c, DetailKit.LINE)
            setPadding(DetailKit.dp(c, 10), DetailKit.dp(c, 6), DetailKit.dp(c, 10), DetailKit.dp(c, 6))
            setLineSpacing(0f, 1.15f)
            maxLines = 3
            ellipsize = android.text.TextUtils.TruncateAt.END
            visibility = View.GONE
        }
        var picked = ""
        val sendRow = DetailKit.buttonRow(
            c,
            DetailKit.button(c, "다시 복사", heightDp = 34) { if (picked.isNotBlank()) copy(c, picked) },
            DetailKit.button(c, "문자로 보내기", primary = true, heightDp = 34) {
                val body = picked.ifBlank { clipboardPlainText(c) }
                if (body.isBlank()) {
                    Toast.makeText(c, "먼저 아래에서 「복사하기」를 눌러 주세요", Toast.LENGTH_SHORT).show()
                    return@button
                }
                if (t.phone.isBlank()) copy(c, body, "번호가 없어 복사만 했어요") else TelecrmCallHelper.openSms(c, t.phone, body)
            },
        )
        phraseCard.addView(LinearLayout(c).apply {
            orientation = LinearLayout.VERTICAL
            setPadding(DetailKit.dp(c, 12), 0, DetailKit.dp(c, 12), DetailKit.dp(c, 8))
            addView(preview)
            addView(sendRow)
        })
        body.addView(phraseCard)

        fun showPicked(text: String) {
            picked = text
            preview.text = text
            preview.visibility = View.VISIBLE
            sendRow.visibility = View.VISIBLE
        }

        // 견적 화면 — 이 창 아래에 바로
        val quoteCard = DetailKit.card(c)
        quoteCard.addView(DetailKit.cardHeader(c, "견적 문자", note = "「복사」하면 위에서 바로 문자로 보낼 수 있어요"))
        quoteCard.addView(DetailKit.divider(c))
        val web = WebView(c)
        web.minimumHeight = (sheetMin(c))
        quoteCard.addView(web, LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, 0, 1f))
        body.addView(quoteCard, LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, 0, 1f).apply {
            topMargin = DetailKit.dp(c, 6)
            bottomMargin = DetailKit.dp(c, 8)
        })
        CrmWeb.attach(web, "quote", onCopy = { copied ->
            showPicked(copied)
            Toast.makeText(c, "견적을 복사했어요 — 「문자로 보내기」로 바로 보낼 수 있어요", Toast.LENGTH_SHORT).show()
        })

        // 창 전체를 한 덩어리로 — 키보드가 올라오면 창 전체가 위아래로 밀린다(안의 견적 화면 크기는 그대로)
        val sheetH = (screenH * 0.92f).toInt()
        // 스크롤 안에서는 고정 높이가 무시되므로 최소 높이로 창 높이를 지킨다(견적 화면이 0 높이로 사라지던 문제)
        root.minimumHeight = sheetH
        val outer = androidx.core.widget.NestedScrollView(c).apply {
            isFillViewport = true
            setBackgroundColor(Color.parseColor("#F3F5F9"))
            addView(root, ViewGroup.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, sheetH))
        }
        dialog.setContentView(outer, ViewGroup.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, sheetH))
        // 견적 화면을 위아래로 밀 때 창이 닫히지 않게
        dialog.behavior.isDraggable = false
        dialog.behavior.skipCollapsed = true
        dialog.behavior.state = com.google.android.material.bottomsheet.BottomSheetBehavior.STATE_EXPANDED
        padNavBar(outer) { imeUp ->
            if (!imeUp) return@padNavBar
            // 누른 칸(견적 금액·평수)이 키보드 위에 보이도록 창 전체를 올린다
            outer.postDelayed({
                web.evaluateJavascript(
                    "(function(){var a=document.activeElement;if(!a||a===document.body)return -1;var r=a.getBoundingClientRect();return r.bottom;})()",
                ) { v ->
                    val bottomCss = v?.toFloatOrNull() ?: return@evaluateJavascript
                    if (bottomCss < 0) return@evaluateJavascript
                    val loc = IntArray(2)
                    val outerLoc = IntArray(2)
                    web.getLocationOnScreen(loc)
                    outer.getLocationOnScreen(outerLoc)
                    val webTopInContent = loc[1] - outerLoc[1] + outer.scrollY
                    val fieldBottom = webTopInContent + (bottomCss * c.resources.displayMetrics.density).toInt()
                    val visible = outer.height - outer.paddingBottom
                    val target = fieldBottom - visible + DetailKit.dp(c, 24)
                    if (target > outer.scrollY) outer.smoothScrollTo(0, target)
                }
            }, 250)
        }
        // 견적 칸(평수·금액)을 누르면 키보드 위로 올라오게
        dialog.window?.setSoftInputMode(android.view.WindowManager.LayoutParams.SOFT_INPUT_ADJUST_RESIZE)
        dialog.setOnDismissListener { web.destroy() }
        dialog.show()

        val token = TokenStore.get(c).getToken() ?: return
        val api = ApiClient.fromContext(c)
        strip.addView(DetailKit.text(c, "불러오는 중…", 12f, DetailKit.MUTED))
        activity.lifecycleScope.launch {
            val items = withContext(Dispatchers.IO) { loadPresets(api, token) }
            strip.removeAllViews()
            if (items.isEmpty()) {
                strip.addView(DetailKit.text(c, "저장된 문구가 없어요. 「문구 관리 ›」에서 만들 수 있어요.", 12f, DetailKit.MUTED))
                return@launch
            }
            val chips = mutableListOf<TextView>()
            items.forEachIndexed { i, p ->
                val chip = phraseChip(c, i + 1, p.label)
                chip.setOnClickListener {
                    val filled = TelecrmPhrasePlaceholders.fill(c, p.text, nickname = t.name, customerName = t.name)
                    copy(c, filled.text, "「${p.label}」 복사했어요" + TelecrmPhrasePlaceholders.leftoverNote(filled.leftover))
                    chips.forEachIndexed { j, v -> styleChip(c, v, j == i) }
                    showPicked(if (p.imageCount > 0) "${filled.text}\n(사진 ${p.imageCount}장은 PC·모바일 CRM에서 보내 주세요)" else filled.text)
                    picked = filled.text
                    activity.lifecycleScope.launch(Dispatchers.IO) { api.markMessagePresetUsed(token, p.id) }
                }
                chips += chip
                strip.addView(chip, LinearLayout.LayoutParams(ViewGroup.LayoutParams.WRAP_CONTENT, DetailKit.dp(c, 32)).apply {
                    if (i > 0) marginStart = DetailKit.dp(c, 6)
                })
            }
        }
    }

    /** 견적 화면 최소 높이 — 화면 높이의 절반 */
    private fun sheetMin(c: Context): Int = (c.resources.displayMetrics.heightPixels * 0.5f).toInt()

    /** 아래 시스템 바(내비게이션) 만큼 띄우기 */
    private fun padNavBar(v: View, onIme: ((Boolean) -> Unit)? = null) {
        val base = v.paddingBottom
        var imeWasUp = false
        androidx.core.view.ViewCompat.setOnApplyWindowInsetsListener(v) { view, insets ->
            val nav = insets.getInsets(androidx.core.view.WindowInsetsCompat.Type.navigationBars())
            val ime = insets.getInsets(androidx.core.view.WindowInsetsCompat.Type.ime())
            view.setPadding(view.paddingLeft, view.paddingTop, view.paddingRight, base + maxOf(nav.bottom, ime.bottom))
            val up = ime.bottom > nav.bottom
            if (up != imeWasUp) {
                imeWasUp = up
                onIme?.invoke(up)
            }
            insets
        }
        androidx.core.view.ViewCompat.requestApplyInsets(v)
    }

    /** 내 문구 — 즐겨찾기 먼저, 많이 쓴 순 (모바일 CRM 번호 줄과 같은 순서) */
    fun loadPresets(api: ApiClient, token: String): List<Preset> {
        val presets = api.getMessagePresets(token).getOrNull() ?: return emptyList()
        val states = api.getMessagePresetUseStates(token).getOrNull() ?: JSONArray()
        return orderPresets(presets, states)
    }

    data class Preset(val id: String, val label: String, val text: String, val imageCount: Int, val favorite: Boolean, val useCount: Int)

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
                    "image", "images" -> images += (st.optJSONArray("urls")?.length() ?: 0)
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

    fun phraseChip(c: Context, n: Int, label: String): TextView =
        DetailKit.text(c, "$n  $label", 12f, DetailKit.INK, bold = true).apply {
            gravity = Gravity.CENTER_VERTICAL
            setPadding(DetailKit.dp(c, 10), 0, DetailKit.dp(c, 10), 0)
            maxLines = 1
            styleChip(c, this, false)
        }

    fun styleChip(c: Context, v: TextView, on: Boolean) {
        if (on) {
            v.background = DetailKit.rounded(DetailKit.NAVY, 8, c)
            v.setTextColor(Color.WHITE)
        } else {
            v.background = DetailKit.rounded(Color.WHITE, 8, c, DetailKit.BORDER)
            v.setTextColor(DetailKit.INK)
        }
    }
}
