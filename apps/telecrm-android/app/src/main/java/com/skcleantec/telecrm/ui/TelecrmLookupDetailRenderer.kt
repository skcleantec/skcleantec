package com.skcleantec.telecrm.ui

import android.content.Context
import android.view.View
import android.widget.LinearLayout
import com.skcleantec.telecrm.telephony.TelecrmCallHelper
import org.json.JSONArray
import org.json.JSONObject

/**
 * PC CRM customer-lookup 응답 → 모바일 화면 글.
 * null·영문 코드가 화면에 나오지 않게 모두 한국어로 바꾼다.
 */
object TelecrmLookupDetailRenderer {

    // ── 값 바꾸기 ───────────────────────────────────

    private val CLEANING_KIND = mapOf(
        "MOVE_IN" to "입주청소",
        "MOVE" to "이사청소",
        "MOVE_OUT" to "이사청소",
        "HANDOVER" to "준공청소",
        "OCCUPIED" to "거주청소",
        "SPECIAL" to "특수청소",
    )

    /** 발주서 답변 이름표 — 서식에 이름이 없을 때 */
    private val ANSWER_LABEL = mapOf(
        "cleaningKind" to "종류",
        "structurePartitionWall" to "가벽",
        "structureOutdoorTerrace" to "테라스",
        "structureBalconyNonExpanded" to "비확장 발코니",
        "roomCount" to "방",
        "bathroomCount" to "화장실",
        "balconyCount" to "베란다",
        "oneRoomLoft" to "복층",
        "oneRoomSlidingPartition" to "중문",
    )

    private fun answerValue(key: String, raw: String): String {
        val v = raw.trim()
        if (key == "cleaningKind") return CLEANING_KIND[v.uppercase()] ?: v
        return when (v) {
            "예", "true" -> "있음"
            "아니오", "false" -> "없음"
            else -> CLEANING_KIND[v.uppercase()] ?: v
        }
    }

    fun pyeong(inq: JSONObject?): String {
        if (inq == null || inq.isNull("areaPyeong")) return ""
        val p = inq.optDouble("areaPyeong", Double.NaN)
        if (p.isNaN() || p <= 0) return ""
        return if (p % 1.0 == 0.0) "${p.toInt()}평" else "${p}평"
    }

    /** 「11.21 (토) 오전」 */
    fun schedule(inq: JSONObject?): String {
        val date = DetailKit.day(DetailKit.str(inq, "preferredDate"))
        val time = DetailKit.timeSlot(DetailKit.str(inq, "preferredTime"))
        return listOf(date, time).filter { it.isNotBlank() }.joinToString(" ")
    }

    fun cleaningKind(inq: JSONObject?): String {
        val answers = inq?.optJSONObject("orderForm")?.optJSONArray("customAnswers") ?: return ""
        for (i in 0 until answers.length()) {
            val row = answers.optJSONObject(i) ?: continue
            if (DetailKit.str(row, "key") == "cleaningKind") return answerValue("cleaningKind", DetailKit.str(row, "value"))
        }
        return ""
    }

    /** 「가벽 없음 · 테라스 없음 · 비확장 발코니 없음」 */
    fun structure(inq: JSONObject?): String {
        if (inq == null) return ""
        val parts = mutableListOf<String>()
        fun add(key: String, label: String) {
            if (!inq.has(key) || inq.isNull(key)) return
            parts += "$label ${if (inq.optBoolean(key)) "있음" else "없음"}"
        }
        add("structurePartitionWall", "가벽")
        add("structureOutdoorTerrace", "테라스")
        add("structureBalconyNonExpanded", "비확장 발코니")
        return parts.joinToString(" · ")
    }

    fun rooms(inq: JSONObject?): String {
        if (inq == null) return ""
        if (inq.optBoolean("isOneRoom", false)) return "원룸"
        fun n(k: String) = if (inq.isNull(k)) 0 else inq.optInt(k, 0)
        val parts = listOfNotNull(
            n("roomCount").takeIf { it > 0 }?.let { "방 $it" },
            n("bathroomCount").takeIf { it > 0 }?.let { "화장실 $it" },
            n("balconyCount").takeIf { it > 0 }?.let { "베란다 $it" },
        )
        return parts.joinToString(" · ")
    }

    fun quoteTotal(inq: JSONObject?): Int = inq?.optJSONObject("orderForm")?.optInt("totalAmount", 0) ?: 0

    // ── 알림·오버레이용 짧은 요약 ─────────────────────

    fun summaryLines(inq: JSONObject, lookup: JSONObject): List<String> {
        val lines = mutableListOf<String>()
        val src = DetailKit.source(inq)
        lines += listOf(
            TelecrmInquiryLabels.statusLabel(DetailKit.str(inq, "status")),
            DetailKit.dateTime(DetailKit.str(inq, "createdAt")),
            src?.line().orEmpty(),
        ).filter { it.isNotBlank() && it != "-" }.joinToString(" · ")
        DetailKit.str(inq, "address").takeIf { it.isNotBlank() }?.let { lines += it }
        listOf(pyeong(inq), cleaningKind(inq)).filter { it.isNotBlank() }.joinToString(" ").takeIf { it.isNotBlank() }?.let { lines += it }
        schedule(inq).takeIf { it.isNotBlank() }?.let { lines += "희망 $it" }
        quoteTotal(inq).takeIf { it > 0 }?.let { lines += "견적 ${DetailKit.won(it)}" }
        DetailKit.str(inq, "memo").takeIf { it.isNotBlank() }?.let { lines += it.lines().last { l -> l.isNotBlank() } }
        val inquiryId = DetailKit.str(inq, "id")
        val followCount = linkedItems(lookup.optJSONArray("followups"), inquiryId)?.length() ?: 0
        val csCount = linkedItems(lookup.optJSONArray("csReports"), inquiryId)?.length() ?: 0
        if (followCount > 0 || csCount > 0) {
            lines += listOfNotNull(
                followCount.takeIf { it > 0 }?.let { "부재·보류 $it" },
                csCount.takeIf { it > 0 }?.let { "C/S $it" },
            ).joinToString(" · ")
        }
        return lines.filter { it.isNotBlank() }
    }

    // ── 접수 상세 카드 ──────────────────────────────

    /** 고객 · 접수 · 발주서 · 부재·보류 · C/S · 상담 견적 카드 (메모 카드는 화면 쪽에서) */
    fun cards(c: Context, lookup: JSONObject, inq: JSONObject): List<View> {
        val out = mutableListOf<View>()
        val customer = lookup.optJSONObject("customer")
        val src = DetailKit.source(inq)
        val phone = DetailKit.str(inq, "customerPhone").ifBlank { DetailKit.str(customer, "phone") }
        val phone2 = DetailKit.str(inq, "customerPhone2")
        val recentAddr = DetailKit.str(customer, "lastAddress").takeIf { it != DetailKit.str(inq, "address") }.orEmpty()

        out += section(c, "고객", listOf(
            DetailKit.Kv("구분", TelecrmInquiryLabels.matchLabel(DetailKit.str(lookup, "match")).takeIf { it != "-" }.orEmpty()),
            DetailKit.Kv("전화", if (phone.isBlank()) "미등록" else DetailKit.phone(phone)),
            DetailKit.Kv("다른 번호", DetailKit.phone(phone2)),
            DetailKit.Kv("유입경로", src?.line().orEmpty().ifBlank { "미등록" }, wide = src?.isMiso == true),
            DetailKit.Kv("최근 주소", recentAddr, wide = true),
        ))

        val answersUsed = mutableSetOf("cleaningKind", "structurePartitionWall", "structureOutdoorTerrace", "structureBalconyNonExpanded")
        out += section(c, "접수", listOf(
            DetailKit.Kv("접수일", DetailKit.dateTime(DetailKit.str(inq, "createdAt"))),
            DetailKit.Kv("평수", pyeong(inq)),
            DetailKit.Kv("희망일", schedule(inq)),
            DetailKit.Kv("종류", cleaningKind(inq)),
            DetailKit.Kv("방", rooms(inq), wide = true),
            DetailKit.Kv("구조", structure(inq), wide = true),
            DetailKit.Kv("주소", DetailKit.str(inq, "address"), wide = true),
            DetailKit.Kv("특이사항", DetailKit.str(inq, "specialNotes"), wide = true),
            DetailKit.Kv("클레임", DetailKit.str(inq, "claimMemo"), wide = true),
        ))

        inq.optJSONObject("orderForm")?.let { of ->
            val total = of.optInt("totalAmount", 0)
            val submitted = DetailKit.str(of, "submittedAt")
            if (total > 0 || submitted.isNotBlank()) {
                val rows = mutableListOf(
                    DetailKit.Kv("제출", DetailKit.dateTime(submitted).ifBlank { "아직 안 함" }, wide = true),
                    DetailKit.Kv("총액", if (total > 0) DetailKit.won(total) else "", strong = true),
                    DetailKit.Kv("예약금", of.optInt("depositAmount", 0).takeIf { it > 0 }?.let { DetailKit.won(it) }.orEmpty()),
                    DetailKit.Kv("잔금", of.optInt("balanceAmount", 0).takeIf { it > 0 }?.let { DetailKit.won(it) }.orEmpty()),
                )
                val answers = of.optJSONArray("customAnswers") ?: JSONArray()
                for (i in 0 until answers.length()) {
                    val row = answers.optJSONObject(i) ?: continue
                    val key = DetailKit.str(row, "key")
                    if (key in answersUsed) continue
                    val rawLabel = DetailKit.str(row, "label")
                    val label = ANSWER_LABEL[key] ?: rawLabel.takeIf { it.isNotBlank() && it != key } ?: continue
                    rows += DetailKit.Kv(label, answerValue(key, DetailKit.str(row, "value")), wide = true)
                }
                rows += DetailKit.Kv("고객 특이사항", DetailKit.str(of, "customerSpecialNotes"), wide = true)
                rows += DetailKit.Kv("옵션 메모", DetailKit.str(of, "optionNote"), wide = true)
                out += section(c, "발주서", rows, labelWidthDp = 60)
            }
        }

        val inquiryId = DetailKit.str(inq, "id")
        linkedItems(lookup.optJSONArray("followups"), inquiryId)?.let { items ->
            out += listSection(c, "부재·보류", items) { row ->
                listOf(
                    TelecrmInquiryLabels.followupStatusLabel(DetailKit.str(row, "status")),
                    DetailKit.dateTime(DetailKit.str(row, "createdAt")),
                ).joinToString(" · ") to DetailKit.str(row, "memo")
            }
        }
        linkedItems(lookup.optJSONArray("csReports"), inquiryId)?.let { items ->
            out += listSection(c, "C/S", items) { row ->
                listOf(
                    TelecrmInquiryLabels.statusLabel(DetailKit.str(row, "status")),
                    DetailKit.dateTime(DetailKit.str(row, "createdAt")),
                ).joinToString(" · ") to listOf(DetailKit.str(row, "content"), DetailKit.str(row, "memo")).filter { it.isNotBlank() }.joinToString("\n")
            }
        }
        val quotePhone = DetailKit.str(inq, "customerPhone").ifBlank { DetailKit.str(lookup.optJSONObject("customer"), "phone") }
        sentQuotesCard(c, lookup, quotePhone)?.let { out += it }
        return out
    }

    /** 보낸 견적 글 — 문자에 그대로 넣을 글(PC 「견적보내기」와 같은 글) */
    fun quoteSmsText(q: JSONObject): String {
        val payload = q.optJSONObject("payload") ?: return ""
        val copy = DetailKit.str(payload, "copyText").trim()
        if (copy.isNotBlank()) return copy
        val rows = mutableListOf<String>()
        val py = DetailKit.str(payload, "pyeong").trim()
        val base = if (payload.isNull("baseEstimateWon")) 0 else payload.optInt("baseEstimateWon", 0)
        if (py.isNotBlank() && base > 0) rows += "${py}평 기본견적 ${DetailKit.won(base)}"
        val lines = payload.optJSONArray("lines")
        if (lines != null) {
            for (i in 0 until lines.length()) {
                val l = lines.optJSONObject(i) ?: continue
                val label = DetailKit.str(l, "sublabel").ifBlank { DetailKit.str(l, "label") }
                val amt = if (l.isNull("amountWon")) null else l.optInt("amountWon")
                rows += "+ $label ${amt?.let { DetailKit.won(it) } ?: DetailKit.str(l, "priceHint").ifBlank { "—" }}"
            }
        }
        val total = if (payload.isNull("grandTotalWon")) 0 else payload.optInt("grandTotalWon", 0)
        if (total > 0) rows += "합계 ${DetailKit.won(total)}"
        return rows.joinToString("\n")
    }

    /**
     * 「보낸 견적」 카드 — PC CRM 에서 보낸 견적 이력(최근 순). 줄마다 「문자로 보내기」를 누르면
     * 문자 앱이 그 견적 글이 들어간 채로 열린다(보내기는 상담사가 문자 앱에서 직접).
     */
    /** 0504·0505 등 안심번호 — 문자를 보낼 수 없는 번호 */
    fun isSafeNumber(phone: String?): Boolean = phone.orEmpty().filter { it.isDigit() }.startsWith("050")

    /** 문자 보낼 일반 휴대폰 번호(010 등) — 화면 번호가 안심번호면 같은 고객의 다른 번호에서 찾는다 */
    fun smsPhoneFor(lookup: JSONObject?, phone: String): String? {
        val cands = mutableListOf(phone)
        if (lookup != null) {
            cands += DetailKit.str(lookup.optJSONObject("customer"), "phone")
            for (key in listOf("inquiries", "followups")) {
                val arr = lookup.optJSONArray(key) ?: continue
                for (i in 0 until arr.length()) {
                    val o = arr.optJSONObject(i) ?: continue
                    cands += DetailKit.str(o, "customerPhone")
                    cands += DetailKit.str(o, "customerPhone2")
                }
            }
        }
        return cands.map { it.filter { ch -> ch.isDigit() } }
            .firstOrNull { it.startsWith("01") && it.length in 10..11 }
    }

    fun sentQuotesCard(c: Context, lookup: JSONObject?, phone: String): View? {
        if (lookup == null) return null
        val smsTo = smsPhoneFor(lookup, phone)
        val list = mutableListOf<JSONObject>()
        val sent = lookup.optJSONArray("sentQuotes")
        if (sent != null) for (i in 0 until sent.length()) sent.optJSONObject(i)?.let { list += it }
        if (list.isEmpty()) lookup.optJSONObject("latestQuote")?.let { list += it }
        val quotes = list.filter { quoteSmsText(it).isNotBlank() }
        if (quotes.isEmpty()) return null
        val card = DetailKit.card(c)
        card.addView(DetailKit.cardHeader(c, "보낸 견적", note = "PC CRM · ${quotes.size}건"))
        if (smsTo != null && smsTo != phone.filter { it.isDigit() }) {
            card.addView(DetailKit.divider(c))
            card.addView(DetailKit.text(c, "문자는 이 고객의 일반 번호 ${DetailKit.phone(smsTo)}로 보내요.", 11f, DetailKit.MUTED).apply {
                setPadding(DetailKit.dp(c, 12), DetailKit.dp(c, 6), DetailKit.dp(c, 12), DetailKit.dp(c, 6))
            })
        }
        if (smsTo == null) {
            card.addView(DetailKit.divider(c))
            card.addView(DetailKit.text(c, "이 고객은 일반 휴대폰 번호가 없어 문자로 보낼 수 없어요(0504 안심번호는 문자가 안 됩니다). 글 복사는 돼요.", 11f, DetailKit.MUTED).apply {
                setPadding(DetailKit.dp(c, 12), DetailKit.dp(c, 6), DetailKit.dp(c, 12), DetailKit.dp(c, 6))
            })
        }
        quotes.take(10).forEach { q ->
            val text = quoteSmsText(q)
            val payload = q.optJSONObject("payload")
            val total = if (payload == null || payload.isNull("grandTotalWon")) 0 else payload.optInt("grandTotalWon", 0)
            card.addView(DetailKit.divider(c))
            card.addView(LinearLayout(c).apply {
                orientation = LinearLayout.VERTICAL
                setPadding(DetailKit.dp(c, 12), DetailKit.dp(c, 7), DetailKit.dp(c, 12), DetailKit.dp(c, 8))
                val qPhone = DetailKit.str(q, "phone")
                val head = listOf(
                    DetailKit.dateTime(DetailKit.str(q, "createdAt")),
                    DetailKit.str(q, "createdByName"),
                    if (total > 0) DetailKit.won(total) else "",
                    if (isSafeNumber(qPhone)) "안심번호 ${DetailKit.phone(qPhone.filter { it.isDigit() })}로 보냄" else "",
                ).filter { it.isNotBlank() }.joinToString(" · ")
                addView(DetailKit.text(c, head, 11f, DetailKit.MUTED))
                addView(DetailKit.text(c, text, 12f, DetailKit.INK).apply {
                    setPadding(0, DetailKit.dp(c, 3), 0, 0)
                    setLineSpacing(0f, 1.15f)
                    setTextIsSelectable(true)
                })
                val copyBtn = DetailKit.button(c, "글 복사", heightDp = 36) {
                    val cm = c.getSystemService(Context.CLIPBOARD_SERVICE) as android.content.ClipboardManager
                    cm.setPrimaryClip(android.content.ClipData.newPlainText("견적", text))
                    android.widget.Toast.makeText(c, "견적 글을 복사했어요.", android.widget.Toast.LENGTH_SHORT).show()
                }
                // 문자 단추는 일반 휴대폰 번호(010 등)가 있을 때만 — 0504 안심번호로는 문자를 못 보낸다
                val buttons = if (smsTo != null) {
                    arrayOf(
                        DetailKit.button(c, "문자로 보내기", accent = true, heightDp = 36) {
                            TelecrmCallHelper.openSms(c, smsTo, text)
                        },
                        copyBtn,
                    )
                } else {
                    arrayOf(copyBtn)
                }
                addView(DetailKit.buttonRow(c, *buttons))
            })
        }
        return card
    }

    private fun section(c: Context, title: String, rows: List<DetailKit.Kv>, labelWidthDp: Int = 54): View {
        val card = DetailKit.card(c)
        card.addView(DetailKit.cardHeader(c, title))
        card.addView(DetailKit.divider(c))
        card.addView(DetailKit.kvTable(c, rows, labelWidthDp = labelWidthDp))
        return card
    }

    private fun listSection(c: Context, title: String, items: JSONArray, line: (JSONObject) -> Pair<String, String>): View {
        val card = DetailKit.card(c)
        card.addView(DetailKit.cardHeader(c, title, note = "${items.length()}건"))
        for (i in 0 until items.length()) {
            val row = items.optJSONObject(i) ?: continue
            val (head, body) = line(row)
            card.addView(DetailKit.divider(c))
            card.addView(LinearLayout(c).apply {
                orientation = LinearLayout.VERTICAL
                setPadding(DetailKit.dp(c, 12), DetailKit.dp(c, 6), DetailKit.dp(c, 12), DetailKit.dp(c, 6))
                addView(DetailKit.text(c, head, 11f, DetailKit.MUTED))
                if (body.isNotBlank()) addView(DetailKit.text(c, body, 12f, DetailKit.INK).apply {
                    setPadding(0, DetailKit.dp(c, 2), 0, 0)
                    setLineSpacing(0f, 1.15f)
                })
            })
        }
        return card
    }

    private fun linkedItems(array: JSONArray?, inquiryId: String): JSONArray? {
        if (array == null || array.length() == 0 || inquiryId.isBlank()) return null
        val out = JSONArray()
        for (i in 0 until array.length()) {
            val row = array.optJSONObject(i) ?: continue
            val linked = DetailKit.str(row, "inquiryId")
            if (linked.isBlank() || linked == inquiryId) out.put(row)
        }
        return if (out.length() == 0) null else out
    }
}
