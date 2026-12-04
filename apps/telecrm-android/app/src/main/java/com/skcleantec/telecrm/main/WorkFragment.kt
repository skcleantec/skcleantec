package com.skcleantec.telecrm.main

import android.graphics.Color
import android.os.Bundle
import android.provider.CallLog
import android.view.Gravity
import android.view.View
import android.view.ViewGroup
import android.widget.LinearLayout
import android.widget.TextView
import androidx.fragment.app.Fragment
import androidx.lifecycle.lifecycleScope
import com.skcleantec.telecrm.R
import com.skcleantec.telecrm.api.ApiClient
import com.skcleantec.telecrm.auth.TokenStore
import com.skcleantec.telecrm.databinding.FragmentWorkBinding
import com.skcleantec.telecrm.incoming.IncomingCallDetailActivity
import com.skcleantec.telecrm.realtime.AppEventBus
import com.skcleantec.telecrm.telephony.CallLogReader
import com.skcleantec.telecrm.telephony.CallLogRow
import com.skcleantec.telecrm.telephony.TelecrmCallHelper
import com.skcleantec.telecrm.ui.DetailKit
import com.skcleantec.telecrm.ui.KstDates
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import org.json.JSONObject
import java.time.Instant
import java.time.ZoneId

/** 업무 탭 — 오늘 통화 숫자 · 확인할 일 · 다시 걸 고객(오늘 부재 중 아직 연결 안 된 번호) */
class WorkFragment : Fragment() {
    private var _binding: FragmentWorkBinding? = null
    private val binding get() = _binding!!
    private val tokenStore by lazy { TokenStore.get(requireContext()) }
    private val apiClient by lazy { ApiClient.fromContext(requireContext()) }

    private val refreshListener = { loadAll() }

    private lateinit var dateText: TextView
    private val statsSlot by lazy { slot() }
    private val todoSlot by lazy { slot() }
    private val recallSlot by lazy { slot() }

    override fun onCreateView(
        inflater: android.view.LayoutInflater,
        container: ViewGroup?,
        savedInstanceState: Bundle?,
    ): View {
        _binding = FragmentWorkBinding.inflate(inflater, container, false)
        return binding.root
    }

    private fun slot() = LinearLayout(requireContext()).apply {
        orientation = LinearLayout.VERTICAL
        layoutParams = LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT)
    }

    override fun onViewCreated(view: View, savedInstanceState: Bundle?) {
        val c = requireContext()
        dateText = DetailKit.text(c, "", 12f, DetailKit.MUTED).apply {
            setPadding(DetailKit.dp(c, 4), DetailKit.dp(c, 6), 0, DetailKit.dp(c, 0))
        }
        binding.content.addView(dateText)
        binding.content.addView(statsSlot)
        binding.content.addView(todoSlot)
        binding.content.addView(recallSlot)
        renderStats(null)
        renderTodo(null)
        loadAll()
    }

    override fun onResume() {
        super.onResume()
        AppEventBus.addInboxRefreshListener(refreshListener)
        loadAll()
    }

    override fun onPause() {
        AppEventBus.removeInboxRefreshListener(refreshListener)
        super.onPause()
    }

    private fun loadAll() {
        if (_binding == null) return
        val z = Instant.now().atZone(ZoneId.of("Asia/Seoul"))
        val dow = arrayOf("월", "화", "수", "목", "금", "토", "일")[z.dayOfWeek.value - 1]
        dateText.text = "${z.monthValue}월 ${z.dayOfMonth}일 ($dow) 오늘 업무"
        val token = tokenStore.getToken() ?: return
        lifecycleScope.launch {
            val summary = withContext(Dispatchers.IO) { apiClient.getCallSessionSummary(token, KstDates.todayYmd()) }
            val badges = withContext(Dispatchers.IO) { apiClient.getAdminNavBadges(token) }
            if (_binding == null) return@launch
            summary.onSuccess { renderStats(it) }
            badges.onSuccess { renderTodo(it) }
        }
        loadRecall(token)
    }

    // ── 오늘 통화 숫자 ─────────────────────────────

    private fun renderStats(json: JSONObject?) {
        val c = requireContext()
        statsSlot.removeAllViews()
        val connected = json?.optInt("connectedCount", json.optInt("callCount", 0)) ?: 0
        val noAnswer = json?.optInt("noAnswerCount", 0) ?: 0
        val totalSec = json?.optInt("connectedDurationSec", json.optInt("totalDurationSec", 0)) ?: 0
        val card = DetailKit.card(c)
        val row = LinearLayout(c).apply {
            orientation = LinearLayout.HORIZONTAL
            setPadding(0, DetailKit.dp(c, 10), 0, DetailKit.dp(c, 10))
        }
        fun stat(value: String, label: String, color: Int, first: Boolean) {
            row.addView(LinearLayout(c).apply {
                orientation = LinearLayout.VERTICAL
                gravity = Gravity.CENTER_HORIZONTAL
                addView(DetailKit.text(c, value, 20f, color, bold = true))
                addView(DetailKit.text(c, label, 11f, DetailKit.MUTED).apply { setPadding(0, DetailKit.dp(c, 2), 0, 0) })
            }, LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f))
            if (!first) Unit
        }
        stat(connected.toString(), "통화 연결", DetailKit.INK, true)
        stat(noAnswer.toString(), "부재", Color.parseColor("#B91C1C"), false)
        stat(clock(totalSec), "통화 시간", DetailKit.INK, false)
        card.addView(row)
        statsSlot.addView(card)

        val byMatch = json?.optJSONObject("byCustomerMatch")
        if (byMatch != null && byMatch.length() > 0) {
            val parts = mutableListOf<String>()
            for (key in byMatch.keys()) parts.add("${KstDates.matchLabel(key)} ${byMatch.optInt(key, 0)}")
            statsSlot.addView(DetailKit.text(c, parts.joinToString(" · "), 11f, DetailKit.MUTED).apply {
                setPadding(DetailKit.dp(c, 4), DetailKit.dp(c, 6), 0, 0)
            })
        }
    }

    /** 1:42:10 / 12:05 */
    private fun clock(sec: Int): String {
        val h = sec / 3600
        val m = (sec % 3600) / 60
        val s = sec % 60
        return if (h > 0) "%d:%02d:%02d".format(h, m, s) else "%d:%02d".format(m, s)
    }

    // ── 확인할 일 ──────────────────────────────────

    private fun renderTodo(b: JSONObject?) {
        val c = requireContext()
        todoSlot.removeAllViews()
        val card = DetailKit.card(c)
        card.addView(DetailKit.cardHeader(c, "확인할 일"))
        fun item(label: String, count: Int, fg: Int, bg: Int, onClick: (() -> Unit)?) {
            card.addView(DetailKit.divider(c))
            card.addView(LinearLayout(c).apply {
                orientation = LinearLayout.HORIZONTAL
                gravity = Gravity.CENTER_VERTICAL
                minimumHeight = DetailKit.dp(c, 44)
                setPadding(DetailKit.dp(c, 12), 0, DetailKit.dp(c, 12), 0)
                addView(DetailKit.text(c, label, 13f, DetailKit.INK), LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f))
                addView(DetailKit.text(c, count.toString(), 12f, if (count > 0) fg else Color.parseColor("#475569"), bold = true).apply {
                    background = DetailKit.rounded(if (count > 0) bg else Color.parseColor("#F1F5F9"), 999, c)
                    setPadding(DetailKit.dp(c, 8), DetailKit.dp(c, 1), DetailKit.dp(c, 8), DetailKit.dp(c, 1))
                })
                if (onClick != null) {
                    addView(DetailKit.text(c, "›", 16f, Color.parseColor("#94A3B8")).apply { setPadding(DetailKit.dp(c, 8), 0, 0, 0) })
                    setOnClickListener { onClick() }
                }
            })
        }
        item("안 읽은 메시지", b?.optInt("unreadCount", 0) ?: 0, Color.WHITE, Color.parseColor("#DC2626")) {
            (activity as? MainActivity)?.findViewById<com.google.android.material.bottomnavigation.BottomNavigationView>(R.id.bottomNav)
                ?.selectedItemId = R.id.nav_messages
        }
        item("C/S 대기", b?.optInt("csPendingCount", 0) ?: 0, Color.parseColor("#B45309"), Color.parseColor("#FEF3C7"), null)
        item("페이백 미확인", b?.optInt("reviewPaybackUnseenCount", 0) ?: 0, Color.parseColor("#B45309"), Color.parseColor("#FEF3C7"), null)
        todoSlot.addView(card)
    }

    // ── 다시 걸 고객 ───────────────────────────────

    /** 오늘 휴대폰 통화 기록에서, 마지막 통화가 부재(받지 못함·안 받음)인 번호 */
    private fun loadRecall(token: String) {
        val c = requireContext()
        lifecycleScope.launch {
            val list = withContext(Dispatchers.IO) {
                val kst = ZoneId.of("Asia/Seoul")
                val today = Instant.now().atZone(kst).toLocalDate()
                val rows = CallLogReader.readRecent(c, 120)
                    .filter { Instant.ofEpochMilli(it.dateMs).atZone(kst).toLocalDate() == today }
                val latest = LinkedHashMap<String, CallLogRow>()
                for (r in rows) {
                    val d = r.number.filter { it.isDigit() }
                    if (d.length >= 8 && d !in latest) latest[d] = r
                }
                latest.filterValues { r ->
                    r.type == CallLog.Calls.MISSED_TYPE || r.type == CallLog.Calls.REJECTED_TYPE ||
                        (r.type == CallLog.Calls.OUTGOING_TYPE && r.durationSec == 0)
                }.entries.take(8).map { it.key to it.value }
            }
            val lookups = if (list.isEmpty()) emptyMap() else withContext(Dispatchers.IO) {
                apiClient.customerLookupBatch(token, list.map { it.first }).getOrNull()?.let { arr ->
                    buildMap {
                        for (i in 0 until arr.length()) {
                            val item = arr.optJSONObject(i) ?: continue
                            put(item.optString("queryPhone").filter { it.isDigit() }, item)
                        }
                    }
                } ?: emptyMap()
            }
            if (_binding == null) return@launch
            renderRecall(list, lookups)
        }
    }

    private fun renderRecall(list: List<Pair<String, CallLogRow>>, lookups: Map<String, JSONObject>) {
        val c = requireContext()
        recallSlot.removeAllViews()
        val card = DetailKit.card(c)
        card.addView(DetailKit.cardHeader(c, "다시 걸 고객", note = "오늘 부재"))
        if (list.isEmpty()) {
            card.addView(DetailKit.divider(c))
            card.addView(DetailKit.text(c, "오늘 다시 걸 번호가 없어요.", 12f, DetailKit.MUTED).apply {
                setPadding(DetailKit.dp(c, 12), DetailKit.dp(c, 9), DetailKit.dp(c, 12), DetailKit.dp(c, 10))
            })
        }
        val kst = ZoneId.of("Asia/Seoul")
        for ((digits, row) in list) {
            val lookup = lookups[digits]
            val inq = lookup?.optJSONArray("inquiries")?.optJSONObject(0)
            val fu = lookup?.optJSONArray("followups")?.optJSONObject(0)
            val name = DetailKit.str(inq, "customerName").ifBlank { DetailKit.str(fu, "customerName") }
                .ifBlank { DetailKit.phone(digits) }
            val src = DetailKit.source(inq) ?: DetailKit.source(fu)
            val z = Instant.ofEpochMilli(row.dateMs).atZone(kst)
            val what = if (row.type == CallLog.Calls.OUTGOING_TYPE) "건 전화 안 받음" else "부재"
            card.addView(DetailKit.divider(c))
            card.addView(LinearLayout(c).apply {
                orientation = LinearLayout.HORIZONTAL
                gravity = Gravity.CENTER_VERTICAL
                setPadding(DetailKit.dp(c, 12), DetailKit.dp(c, 6), DetailKit.dp(c, 12), DetailKit.dp(c, 6))
                setOnClickListener { IncomingCallDetailActivity.open(c, digits, row.dateMs, row.durationSec, lookup) }
                addView(DetailKit.text(c, name, 12f, DetailKit.INK, bold = true).apply {
                    maxLines = 1
                    ellipsize = android.text.TextUtils.TruncateAt.END
                    maxWidth = DetailKit.dp(c, 130)
                })
                if (src != null) addView(DetailKit.chip(c, src.label.take(4),
                    if (src.isMiso) Color.parseColor("#9A3412") else if (src.isSoomgo) Color.parseColor("#0F766E") else DetailKit.TEXT,
                    if (src.isMiso) Color.parseColor("#FFEDD5") else if (src.isSoomgo) Color.parseColor("#CCFBF1") else Color.parseColor("#F1F5F9")),
                    LinearLayout.LayoutParams(ViewGroup.LayoutParams.WRAP_CONTENT, ViewGroup.LayoutParams.WRAP_CONTENT).apply { marginStart = DetailKit.dp(c, 6) })
                addView(DetailKit.text(c, "%02d:%02d %s".format(z.hour, z.minute, what), 12f, DetailKit.MUTED).apply {
                    setPadding(DetailKit.dp(c, 8), 0, 0, 0)
                    maxLines = 1
                }, LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f))
                addView(DetailKit.button(c, "통화", primary = true, heightDp = 30) {
                    TelecrmCallHelper.dial(c, digits)
                    tokenStore.getToken()?.let { t ->
                        TelecrmCallHelper.logCall(c, apiClient, t, digits, "OUTBOUND", DetailKit.str(inq, "id").ifBlank { null }, DetailKit.str(lookup, "match"))
                    }
                }.apply {
                    background = DetailKit.rounded(DetailKit.GREEN, 8, c)
                    setPadding(DetailKit.dp(c, 14), 0, DetailKit.dp(c, 14), 0)
                })
            })
        }
        recallSlot.addView(card)
    }

    override fun onDestroyView() {
        _binding = null
        super.onDestroyView()
    }
}
