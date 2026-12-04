package com.skcleantec.telecrm.ui

import android.content.Context
import android.graphics.Color
import android.graphics.Typeface
import android.graphics.drawable.GradientDrawable
import android.text.TextUtils
import android.view.Gravity
import android.view.View
import android.view.ViewGroup
import android.widget.LinearLayout
import android.widget.TextView
import androidx.core.view.ViewCompat
import androidx.core.view.WindowInsetsCompat
import androidx.core.view.updatePadding
import org.json.JSONObject
import java.text.NumberFormat
import java.time.Instant
import java.time.LocalDate
import java.time.ZoneId
import java.time.format.DateTimeFormatter
import java.util.Locale

/**
 * 통화 상세·접수 상세 공통 — 조밀한 카드·표 서식 (시안: 마케터 앱 통화·접수 상세).
 * 글자 11~13sp, 줄 사이를 좁게 해서 한 화면에 많이 보이게 한다.
 */
object DetailKit {
    val NAVY = Color.parseColor("#121828")
    val BLUE = Color.parseColor("#1F4FB8")
    val INK = Color.parseColor("#0F172A")
    val TEXT = Color.parseColor("#334155")
    val MUTED = Color.parseColor("#64748B")
    val LINE = Color.parseColor("#E6EBF2")
    val LINE_SOFT = Color.parseColor("#EEF2F7")
    val BORDER = Color.parseColor("#D6DEEA")
    val GREEN = Color.parseColor("#047857")

    private val kst = ZoneId.of("Asia/Seoul")
    private val dow = arrayOf("월", "화", "수", "목", "금", "토", "일")

    // ── 값 ───────────────────────────────────────────

    /** JSON 값 — null·"null"·빈 글은 "" (화면에 null 이 나오지 않게) */
    fun str(o: JSONObject?, key: String): String {
        if (o == null || !o.has(key) || o.isNull(key)) return ""
        val v = o.optString(key).trim()
        return if (v.equals("null", ignoreCase = true) || v == "undefined") "" else v
    }

    fun won(amount: Int): String = "${NumberFormat.getNumberInstance(Locale.KOREA).format(amount)}원"

    fun phone(raw: String): String {
        val d = raw.filter { it.isDigit() }
        return when {
            d.length == 11 -> "${d.substring(0, 3)}-${d.substring(3, 7)}-${d.substring(7)}"
            d.length == 12 && d.startsWith("0504") -> "${d.substring(0, 4)}-${d.substring(4, 8)}-${d.substring(8)}"
            d.length == 10 && d.startsWith("02") -> "${d.substring(0, 2)}-${d.substring(2, 6)}-${d.substring(6)}"
            d.length == 10 -> "${d.substring(0, 3)}-${d.substring(3, 6)}-${d.substring(6)}"
            else -> raw
        }
    }

    /** 「11.16 (월) 19:19」 — 올해가 아니면 연도를 붙인다 (한국 시간) */
    fun dateTime(iso: String?): String {
        val z = parse(iso) ?: return ""
        val now = Instant.now().atZone(kst)
        val head = if (z.year == now.year) "" else "${z.year}."
        return "$head${z.monthValue}.${z.dayOfMonth} (${dow[z.dayOfWeek.value - 1]}) ${"%02d:%02d".format(z.hour, z.minute)}"
    }

    /** 「11.21 (토)」 — 날짜만 (희망일 등) */
    fun day(iso: String?): String {
        val raw = iso?.trim().orEmpty()
        if (raw.isEmpty() || raw == "null") return ""
        val d: LocalDate = runCatching { LocalDate.parse(raw.take(10)) }.getOrNull()
            ?.let { local -> if (raw.length > 10) parse(raw)?.toLocalDate() ?: local else local }
            ?: return raw
        val now = LocalDate.now(kst)
        val head = if (d.year == now.year) "" else "${d.year}."
        return "$head${d.monthValue}.${d.dayOfMonth} (${dow[d.dayOfWeek.value - 1]})"
    }

    /** 「12.4 14:47」 — 짧은 시각 (메모·변경 이력) */
    fun short(iso: String?): String {
        val z = parse(iso) ?: return ""
        return "${z.monthValue}.${z.dayOfMonth} ${"%02d:%02d".format(z.hour, z.minute)}"
    }

    /** 휴대폰 통화 기록 시각(밀리초) → 「12.4 (금) 14:45」 */
    fun dateTimeMs(ms: Long): String = if (ms <= 0) "" else dateTime(Instant.ofEpochMilli(ms).toString())

    fun duration(sec: Int): String = when {
        sec <= 0 -> ""
        sec < 60 -> "${sec}초"
        sec % 60 == 0 -> "${sec / 60}분"
        else -> "${sec / 60}분 ${sec % 60}초"
    }

    fun nowStamp(): String {
        val z = Instant.now().atZone(kst)
        return "${z.monthValue}.${z.dayOfMonth} ${"%02d:%02d".format(z.hour, z.minute)}"
    }

    private fun parse(iso: String?) = iso?.trim()?.takeIf { it.isNotEmpty() && it != "null" }?.let {
        runCatching { Instant.parse(it).atZone(kst) }.getOrNull()
            ?: runCatching { java.time.OffsetDateTime.parse(it).atZoneSameInstant(kst) }.getOrNull()
            ?: runCatching { java.time.LocalDateTime.parse(it, DateTimeFormatter.ISO_LOCAL_DATE_TIME).atZone(kst) }.getOrNull()
    }

    /** 희망 시간대 코드 → 한국어 */
    fun timeSlot(raw: String): String = when (raw.trim().uppercase()) {
        "MORNING", "AM" -> "오전"
        "AFTERNOON", "PM" -> "오후"
        "ANY", "FLEXIBLE" -> "시간 무관"
        else -> raw.trim()
    }

    /** 유입경로 · 미소면 고객번호 */
    data class Source(val label: String, val misoNo: String?) {
        val isMiso get() = label.contains("미소")
        val isSoomgo get() = label.contains("숨고")
        fun chip(): String = if (isMiso && !misoNo.isNullOrBlank()) "미소 $misoNo" else label
        fun line(): String = if (isMiso && !misoNo.isNullOrBlank()) "미소 · 고객번호 $misoNo" else label
    }

    fun source(inq: JSONObject?, fallbackNickname: String = ""): Source? {
        val label = str(inq, "source").ifBlank { str(inq, "leadSource") }
        val nick = str(inq, "nickname").ifBlank { fallbackNickname }
        val digits = nick.filter { it.isDigit() }
        val misoNo = digits.takeIf { it.length in 5..10 && nick.trim() == digits }
        if (label.isBlank()) return if (misoNo != null) Source("미소", misoNo) else null
        return Source(label, if (label.contains("미소")) misoNo ?: digits.takeIf { it.length in 5..10 } else null)
    }

    // ── 화면 조각 ─────────────────────────────────────

    fun dp(c: Context, v: Int) = (v * c.resources.displayMetrics.density).toInt()

    fun rounded(fill: Int, radiusDp: Int, c: Context, stroke: Int? = null) = GradientDrawable().apply {
        setColor(fill)
        cornerRadius = dp(c, radiusDp).toFloat()
        if (stroke != null) setStroke(dp(c, 1).coerceAtLeast(1), stroke)
    }

    fun card(c: Context): LinearLayout = LinearLayout(c).apply {
        orientation = LinearLayout.VERTICAL
        background = rounded(Color.WHITE, 12, c, LINE)
        layoutParams = LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT)
            .apply { topMargin = dp(c, 6) }
        clipToOutline = true
    }

    /** 카드 윗줄 — 제목 + 오른쪽 작은 글자 버튼 */
    fun cardHeader(c: Context, title: String, action: String? = null, onAction: (() -> Unit)? = null, note: String? = null): View =
        LinearLayout(c).apply {
            orientation = LinearLayout.HORIZONTAL
            gravity = Gravity.CENTER_VERTICAL
            setPadding(dp(c, 12), dp(c, 6), dp(c, 12), dp(c, 6))
            addView(text(c, title, 12f, TEXT, bold = true))
            if (note != null) addView(text(c, note, 10f, MUTED).apply { setPadding(dp(c, 6), 0, 0, 0) })
            addView(View(c), LinearLayout.LayoutParams(0, 1, 1f))
            if (action != null) {
                addView(text(c, action, 11f, BLUE, bold = true).apply {
                    setPadding(dp(c, 8), dp(c, 6), 0, dp(c, 6))
                    setOnClickListener { onAction?.invoke() }
                })
            }
        }

    fun divider(c: Context): View = View(c).apply {
        setBackgroundColor(LINE_SOFT)
        layoutParams = LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, dp(c, 1))
    }

    fun text(c: Context, s: String, sizeSp: Float, color: Int, bold: Boolean = false): TextView = TextView(c).apply {
        text = s
        textSize = sizeSp
        setTextColor(color)
        if (bold) setTypeface(typeface, Typeface.BOLD)
        includeFontPadding = false
    }

    /**
     * 이름·값 표. columns=2 면 한 줄에 두 쌍. wide=true 인 쌍은 한 줄을 다 쓴다. 값이 비면 그 줄은 숨긴다.
     */
    data class Kv(val label: String, val value: String, val wide: Boolean = false, val strong: Boolean = false)

    fun kvTable(c: Context, rows: List<Kv>, columns: Int = 2, labelWidthDp: Int = 54): View {
        val box = LinearLayout(c).apply {
            orientation = LinearLayout.VERTICAL
            setPadding(dp(c, 12), dp(c, 6), dp(c, 12), dp(c, 8))
        }
        val visible = rows.filter { it.value.isNotBlank() }
        var line: LinearLayout? = null
        var inLine = 0
        fun newLine(): LinearLayout = LinearLayout(c).apply {
            orientation = LinearLayout.HORIZONTAL
            setPadding(0, dp(c, 2), 0, dp(c, 2))
            box.addView(this)
        }
        for (row in visible) {
            val wide = row.wide || columns == 1
            if (wide || line == null || inLine >= columns) {
                line = newLine()
                inLine = 0
            }
            val pair = LinearLayout(c).apply {
                orientation = LinearLayout.HORIZONTAL
                addView(text(c, row.label, 12f, MUTED).apply { minWidth = dp(c, labelWidthDp); maxWidth = dp(c, labelWidthDp + 20) })
                addView(
                    text(c, row.value, 12f, INK, bold = row.strong).apply { setLineSpacing(0f, 1.15f); setPadding(0, 0, dp(c, 6), 0) },
                    LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f),
                )
            }
            line?.addView(pair, LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, if (wide) columns.toFloat() else 1f))
            inLine += if (wide) columns else 1
        }
        // 마지막 줄이 덜 찼으면 빈 칸으로 맞춘다 (칸 너비가 위 줄과 같게)
        if (line != null && inLine in 1 until columns) {
            line.addView(View(c), LinearLayout.LayoutParams(0, 1, (columns - inLine).toFloat()))
        }
        return box
    }
    fun chip(c: Context, s: String, fg: Int, bg: Int, sizeSp: Float = 10f): TextView = text(c, s, sizeSp, fg, bold = true).apply {
        background = rounded(bg, 6, c)
        setPadding(dp(c, 6), dp(c, 2), dp(c, 6), dp(c, 2))
    }

    fun sourceChip(c: Context, src: Source): TextView = when {
        src.isMiso -> chip(c, src.chip(), Color.parseColor("#9A3412"), Color.parseColor("#FFEDD5"))
        src.isSoomgo -> chip(c, src.chip(), Color.parseColor("#0F766E"), Color.parseColor("#CCFBF1"))
        else -> chip(c, src.chip(), TEXT, Color.parseColor("#F1F5F9"))
    }

    fun statusPill(c: Context, label: String, code: String?): TextView {
        val (fg, bg) = when (TelecrmInquiryLabels.statusTone(code)) {
            StatusBadgeTone.SUCCESS -> Color.parseColor("#1D4ED8") to Color.parseColor("#DBEAFE")
            StatusBadgeTone.WARN -> Color.parseColor("#B45309") to Color.parseColor("#FEF3C7")
            StatusBadgeTone.DANGER -> Color.parseColor("#B91C1C") to Color.parseColor("#FEE2E2")
            else -> Color.parseColor("#475569") to Color.parseColor("#E2E8F0")
        }
        return text(c, label, 11f, fg, bold = true).apply {
            background = rounded(bg, 999, c)
            setPadding(dp(c, 8), dp(c, 2), dp(c, 8), dp(c, 2))
        }
    }

    /** 칸 버튼 — 진한(주) / 테두리(보조) */
    fun button(c: Context, s: String, primary: Boolean = false, accent: Boolean = false, heightDp: Int = 40, onClick: () -> Unit): TextView =
        text(c, s, 12f, if (primary) Color.WHITE else if (accent) BLUE else INK, bold = true).apply {
            gravity = Gravity.CENTER
            minHeight = dp(c, heightDp)
            background = if (primary) rounded(NAVY, 10, c) else rounded(Color.WHITE, 10, c, BORDER)
            isClickable = true
            isFocusable = true
            setOnClickListener { onClick() }
            maxLines = 1
            ellipsize = TextUtils.TruncateAt.END
        }

    fun buttonRow(c: Context, vararg buttons: TextView): LinearLayout = LinearLayout(c).apply {
        orientation = LinearLayout.HORIZONTAL
        layoutParams = LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT)
            .apply { topMargin = dp(c, 6) }
        buttons.forEachIndexed { i, b ->
            addView(b, LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f).apply {
                if (i > 0) marginStart = dp(c, 6)
            })
        }
    }

    // ── 알림줄·시스템 바 ───────────────────────────────

    /**
     * 화면 전체를 알림줄 아래 · 시스템 바(또는 키보드) 위로 — 위아래 막대 구분 없는 화면용.
     * 바탕색은 root 가 그대로 칠하므로 알림줄 뒤도 같은 색.
     */
    fun padForSystemBars(root: View) {
        val l = root.paddingLeft
        val t = root.paddingTop
        val r = root.paddingRight
        val b = root.paddingBottom
        ViewCompat.setOnApplyWindowInsetsListener(root) { v, insets ->
            val bars = insets.getInsets(WindowInsetsCompat.Type.systemBars() or WindowInsetsCompat.Type.displayCutout())
            val ime = insets.getInsets(WindowInsetsCompat.Type.ime())
            v.setPadding(l + bars.left, t + bars.top, r + bars.right, b + maxOf(bars.bottom, ime.bottom))
            WindowInsetsCompat.CONSUMED
        }
        ViewCompat.requestApplyInsets(root)
    }

    /** 위 막대는 알림줄 아래부터, 아래(스크롤·하단 버튼)는 시스템 바 위까지 */
    fun applySystemBars(top: View, bottom: View?) {
        val topBase = top.paddingTop
        val bottomBase = bottom?.paddingBottom ?: 0
        ViewCompat.setOnApplyWindowInsetsListener(top) { v, insets ->
            val bars = insets.getInsets(WindowInsetsCompat.Type.systemBars() or WindowInsetsCompat.Type.displayCutout())
            v.updatePadding(top = topBase + bars.top)
            insets
        }
        if (bottom != null) {
            ViewCompat.setOnApplyWindowInsetsListener(bottom) { v, insets ->
                val bars = insets.getInsets(WindowInsetsCompat.Type.systemBars())
                val ime = insets.getInsets(WindowInsetsCompat.Type.ime())
                v.updatePadding(bottom = bottomBase + maxOf(bars.bottom, ime.bottom))
                insets
            }
        }
        ViewCompat.requestApplyInsets(top)
    }
}
