package com.skcleantec.telecrm.main

import android.graphics.Color
import android.os.Bundle
import android.view.Gravity
import android.view.View
import android.view.ViewGroup
import android.widget.HorizontalScrollView
import android.widget.LinearLayout
import android.widget.PopupMenu
import android.widget.TextView
import android.widget.Toast
import androidx.fragment.app.Fragment
import androidx.lifecycle.lifecycleScope
import com.skcleantec.telecrm.api.ApiClient
import com.skcleantec.telecrm.auth.TokenStore
import com.skcleantec.telecrm.databinding.FragmentWorkBinding
import com.skcleantec.telecrm.incoming.IncomingCallDetailActivity
import com.skcleantec.telecrm.realtime.AppEventBus
import com.skcleantec.telecrm.telephony.TelecrmCallHelper
import com.skcleantec.telecrm.ui.DetailKit
import com.skcleantec.telecrm.ui.KstDates
import com.skcleantec.telecrm.ui.TelecrmInquiryLabels
import com.skcleantec.telecrm.ui.TelecrmLookupDetailRenderer
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import org.json.JSONObject
import java.time.Instant
import java.time.ZoneId

/**
 * 업무 탭 — PC CRM 머리 숫자(연결·미연결·연결시간·예약완료·부재보류·가망) + 부재·보류 목록.
 * 부재·보류 줄에서 바로 통화하고, 상태 칩을 눌러 상태를 바꾼다.
 */
class WorkFragment : Fragment() {
    private var _binding: FragmentWorkBinding? = null
    private val binding get() = _binding!!
    private val tokenStore by lazy { TokenStore.get(requireContext()) }
    private val apiClient by lazy { ApiClient.fromContext(requireContext()) }

    private val refreshListener = { loadAll() }

    private lateinit var dateText: TextView
    private val statsSlot by lazy { slot() }
    private val filterSlot by lazy { slot() }
    private val listCard by lazy { DetailKit.card(requireContext()) }

    private var platform: String? = null // soomgo / miso
    /** 작업 범위(숨고만·미소만) 때문에 고정한 플랫폼인지 */
    private var platformForced = false
    private var status: String? = null
    /** 고객 찾기 — 이름·아이디(닉네임)·전화번호 중 하나 */
    private var query: String = ""
    private val searchHandler = android.os.Handler(android.os.Looper.getMainLooper())
    private var searchRun: Runnable? = null
    private val rows = mutableListOf<JSONObject>()
    private var total = 0
    private var loadingList = false

    private val platforms = listOf(null to "전체", "soomgo" to "숨고", "miso" to "미소")
    private val statusFilters = listOf(null to "모든 상태", "ABSENT" to "부재", "ON_HOLD" to "보류·고민", "REQUESTED" to "요청", "CHAT" to "💬 채팅", "DEPOSIT_PENDING" to "예약금 대기", "CONSULT_DONE" to "✓ 상담완료")
    private val statusChoices = listOf(
        "REQUESTED" to "요청",
        "CHAT" to "💬 채팅",
        "ABSENT" to "부재",
        "ON_HOLD" to "보류·고민",
        "DEPOSIT_PENDING" to "예약금 대기",
        "RESERVED" to "입금 완료",
        "OTHER_COMPANY_HIRED" to "다른업체고용",
        "CONSULT_DONE" to "✓ 상담완료",
        "FULFILLED" to "처리 완료",
    )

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
            setPadding(DetailKit.dp(c, 4), DetailKit.dp(c, 6), 0, 0)
        }
        binding.content.addView(dateText)
        binding.content.addView(statsSlot)
        binding.content.addView(filterSlot)
        binding.content.addView(searchBox())
        binding.content.addView(listCard)
        renderStats(null, null)
        renderFilters()
        loadAll()
    }

    override fun onResume() {
        super.onResume()
        AppEventBus.addInboxRefreshListener(refreshListener)
        // 작업 범위가 숨고만·미소만이면 그 플랫폼으로 고정
        val scopePlatform = com.skcleantec.telecrm.alerts.WorkScope.platform(requireContext()).ifBlank { null }
        if (scopePlatform != null) {
            platform = scopePlatform
            platformForced = true
        } else if (platformForced) {
            // 범위를 풀었으면 고정했던 플랫폼도 푼다
            platform = null
            platformForced = false
        }
        if (_binding != null) renderFilters()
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
            val stats = withContext(Dispatchers.IO) { apiClient.getWorkdeskStats(token, KstDates.todayYmd()).getOrNull() }
            val hot = withContext(Dispatchers.IO) { apiClient.getFollowupHotSummary(token).getOrNull() }
            if (_binding == null) return@launch
            renderStats(stats, hot)
        }
        loadFollowups(reset = true)
    }

    // ── 오늘 숫자 (PC CRM 머리와 같음) ───────────────

    private fun renderStats(s: JSONObject?, hot: JSONObject?) {
        val c = requireContext()
        statsSlot.removeAllViews()
        val card = DetailKit.card(c)
        fun row(vararg cells: Triple<String, String, Int>): LinearLayout = LinearLayout(c).apply {
            orientation = LinearLayout.HORIZONTAL
            cells.forEachIndexed { i, (value, label, color) ->
                if (i > 0) addView(View(c).apply { setBackgroundColor(DetailKit.LINE_SOFT) }, LinearLayout.LayoutParams(DetailKit.dp(c, 1), ViewGroup.LayoutParams.MATCH_PARENT))
                addView(LinearLayout(c).apply {
                    orientation = LinearLayout.VERTICAL
                    gravity = Gravity.CENTER
                    setPadding(0, DetailKit.dp(c, 9), 0, DetailKit.dp(c, 9))
                    addView(DetailKit.text(c, value, 16f, color, bold = true).apply {
                        gravity = Gravity.CENTER
                        maxLines = 1
                    }, LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT))
                    addView(DetailKit.text(c, label, 11f, DetailKit.MUTED).apply {
                        gravity = Gravity.CENTER
                        setPadding(0, DetailKit.dp(c, 3), 0, 0)
                    }, LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT))
                }, LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f))
            }
        }
        val ink = DetailKit.INK
        val red = Color.parseColor("#B91C1C")
        val blue = Color.parseColor("#1D4ED8")
        val n = { k: String -> s?.optInt(k, 0) ?: 0 }
        card.addView(row(
            Triple("${n("connectedCount")}건", "연결", ink),
            Triple("${n("noAnswerCount")}건", "미연결", if (n("noAnswerCount") > 0) red else ink),
            Triple(durationLabel(n("connectedDurationSec")), "통화 시간", ink),
        ))
        card.addView(DetailKit.divider(c))
        val hotToday = hot?.optInt("today", 0) ?: 0
        val hotOver = hot?.optInt("overdue", 0) ?: 0
        card.addView(row(
            Triple("${n("receivedCount")}건", "예약완료", blue),
            Triple("${n("absentHoldCount")}건", "부재·보류", ink),
            Triple(if (hotOver > 0) "$hotToday · 지남 $hotOver" else "${hotToday}건", "오늘 가망", if (hotOver > 0) red else ink),
        ))
        statsSlot.addView(card)
    }

    /** 0분 / 12분 30초 / 1시간 5분 */
    private fun durationLabel(sec: Int): String {
        if (sec <= 0) return "0분"
        val h = sec / 3600
        val m = (sec % 3600) / 60
        val s = sec % 60
        return when {
            h > 0 -> "${h}시간 ${m}분"
            m > 0 && s > 0 -> "${m}분 ${s}초"
            m > 0 -> "${m}분"
            else -> "${s}초"
        }
    }

    // ── 부재·보류 거르기 ─────────────────────────────

    /** 작은 검색칸 — 글자를 멈추면 0.4초 뒤 찾는다 */
    private fun searchBox(): View {
        val c = requireContext()
        val row = LinearLayout(c).apply {
            orientation = LinearLayout.HORIZONTAL
            gravity = Gravity.CENTER_VERTICAL
            background = DetailKit.rounded(Color.WHITE, 10, c, Color.parseColor("#CBD5E1"))
            setPadding(DetailKit.dp(c, 10), 0, DetailKit.dp(c, 4), 0)
        }
        row.addView(DetailKit.text(c, "⌕", 15f, DetailKit.MUTED))
        val input = android.widget.EditText(c).apply {
            hint = "이름 · 아이디 · 전화번호"
            textSize = 13f
            setSingleLine(true)
            background = null
            setPadding(DetailKit.dp(c, 6), 0, DetailKit.dp(c, 4), 0)
            imeOptions = android.view.inputmethod.EditorInfo.IME_ACTION_SEARCH
            inputType = android.text.InputType.TYPE_CLASS_TEXT
        }
        val clear = DetailKit.text(c, "✕", 13f, DetailKit.MUTED).apply {
            setPadding(DetailKit.dp(c, 8), DetailKit.dp(c, 6), DetailKit.dp(c, 8), DetailKit.dp(c, 6))
            visibility = View.GONE
            contentDescription = "검색어 지우기"
            setOnClickListener { input.setText("") }
        }
        fun search(now: Boolean) {
            searchRun?.let { searchHandler.removeCallbacks(it) }
            val next = input.text.toString().trim()
            val r = Runnable {
                if (_binding == null || next == query) return@Runnable
                query = next
                loadFollowups(reset = true)
            }
            searchRun = r
            if (now) r.run() else searchHandler.postDelayed(r, 400)
        }
        input.addTextChangedListener(object : android.text.TextWatcher {
            override fun beforeTextChanged(s: CharSequence?, start: Int, count: Int, after: Int) {}
            override fun onTextChanged(s: CharSequence?, start: Int, before: Int, count: Int) {}
            override fun afterTextChanged(e: android.text.Editable?) {
                clear.visibility = if (e.isNullOrEmpty()) View.GONE else View.VISIBLE
                search(false)
            }
        })
        input.setOnEditorActionListener { v, _, _ ->
            search(true)
            (c.getSystemService(android.content.Context.INPUT_METHOD_SERVICE) as? android.view.inputmethod.InputMethodManager)
                ?.hideSoftInputFromWindow(v.windowToken, 0)
            true
        }
        row.addView(input, LinearLayout.LayoutParams(0, DetailKit.dp(c, 36), 1f))
        row.addView(clear)
        return row.apply {
            layoutParams = LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT).apply {
                topMargin = DetailKit.dp(c, 6)
            }
        }
    }

    private fun renderFilters() {
        val c = requireContext()
        filterSlot.removeAllViews()
        val title = LinearLayout(c).apply {
            orientation = LinearLayout.HORIZONTAL
            gravity = Gravity.CENTER_VERTICAL
            setPadding(DetailKit.dp(c, 4), DetailKit.dp(c, 12), DetailKit.dp(c, 4), DetailKit.dp(c, 2))
            addView(DetailKit.text(c, "부재·보류", 14f, DetailKit.INK, bold = true))
            addView(DetailKit.text(c, if (total > 0) "${total}건" else "", 12f, DetailKit.MUTED).apply {
                setPadding(DetailKit.dp(c, 6), 0, 0, 0)
            })
        }
        filterSlot.addView(title)
        val strip = LinearLayout(c).apply {
            orientation = LinearLayout.HORIZONTAL
            setPadding(0, DetailKit.dp(c, 4), 0, 0)
        }
        fun chip(label: String, on: Boolean, onClick: () -> Unit) {
            strip.addView(
                DetailKit.text(c, label, 12f, if (on) Color.WHITE else DetailKit.TEXT, bold = on).apply {
                    background = if (on) DetailKit.rounded(DetailKit.NAVY, 999, c) else DetailKit.rounded(Color.WHITE, 999, c, DetailKit.BORDER)
                    setPadding(DetailKit.dp(c, 11), DetailKit.dp(c, 6), DetailKit.dp(c, 11), DetailKit.dp(c, 6))
                    setOnClickListener { onClick() }
                },
                LinearLayout.LayoutParams(ViewGroup.LayoutParams.WRAP_CONTENT, ViewGroup.LayoutParams.WRAP_CONTENT).apply {
                    if (strip.childCount > 0) marginStart = DetailKit.dp(c, 5)
                },
            )
        }
        val scopeLabel = com.skcleantec.telecrm.alerts.WorkScope.label(c)
        if (scopeLabel != "전체") {
            chip("범위: $scopeLabel", true) {
                startActivity(com.skcleantec.telecrm.alerts.AlertSettingsActivity.intent(c))
            }
        }
        val scopePlatform = com.skcleantec.telecrm.alerts.WorkScope.platform(c).ifBlank { null }
        platforms.filter { scopePlatform == null }.forEach { (key, label) ->
            chip(label, platform == key) {
                platform = key
                renderFilters()
                loadFollowups(reset = true)
            }
        }
        strip.addView(View(c).apply { setBackgroundColor(DetailKit.BORDER) }, LinearLayout.LayoutParams(DetailKit.dp(c, 1), DetailKit.dp(c, 18)).apply {
            marginStart = DetailKit.dp(c, 8)
            gravity = Gravity.CENTER_VERTICAL
        })
        statusFilters.forEach { (key, label) ->
            chip(label, status == key) {
                status = key
                renderFilters()
                loadFollowups(reset = true)
            }
        }
        filterSlot.addView(HorizontalScrollView(c).apply {
            isHorizontalScrollBarEnabled = false
            addView(strip)
        })
    }

    // ── 부재·보류 목록 ───────────────────────────────

    private fun loadFollowups(reset: Boolean) {
        val token = tokenStore.getToken() ?: return
        if (loadingList) return
        loadingList = true
        val offset = if (reset) 0 else rows.size
        lifecycleScope.launch {
            val q = query
            val res = withContext(Dispatchers.IO) {
                com.skcleantec.telecrm.ui.BrandKit.ensure(apiClient, token)
                apiClient.listFollowups(
                    token,
                    platform,
                    status,
                    offset,
                    query = q,
                    operatingCompanyId = com.skcleantec.telecrm.alerts.WorkScope.brandId(requireContext()).ifBlank { null },
                )
            }
            if (q != query) {
                loadingList = false
                return@launch // 검색어가 바뀌는 중 — 새 검색 결과를 기다린다
            }
            loadingList = false
            if (_binding == null) return@launch
            res.onSuccess { json ->
                if (reset) rows.clear()
                val items = json.optJSONArray("items")
                // 숫자로 찾으면 전화번호·아이디에 그 숫자가 실제로 들어 있는 고객만 (예전 서버는 끝 4자리로만 거른다)
                val qDigits = q.filter { it.isDigit() }
                val digitsOnly = qDigits.length >= 4 && qDigits.length == q.replace("-", "").replace(" ", "").length
                if (items != null) for (i in 0 until items.length()) items.optJSONObject(i)?.let { r ->
                    if (digitsOnly) {
                        val hay = listOf("customerPhone", "customerPhone2", "nickname").joinToString("|") { k -> DetailKit.str(r, k).filter { ch -> ch.isDigit() } }
                        if (!hay.contains(qDigits)) return@let
                    }
                    rows += r
                }
                total = json.optInt("total", rows.size)
                renderFilters()
                renderList(null)
            }.onFailure { renderList(it.message ?: "부재·보류를 불러오지 못했어요") }
        }
    }

    private fun renderList(error: String?) {
        val c = requireContext()
        listCard.removeAllViews()
        (listCard.layoutParams as LinearLayout.LayoutParams).topMargin = DetailKit.dp(c, 6)
        if (error != null || rows.isEmpty()) {
            listCard.addView(DetailKit.text(c, error ?: if (query.isNotBlank()) "「$query」 고객을 찾지 못했어요." else "부재·보류 고객이 없어요.", 12f, DetailKit.MUTED).apply {
                setPadding(DetailKit.dp(c, 12), DetailKit.dp(c, 12), DetailKit.dp(c, 12), DetailKit.dp(c, 12))
            })
            return
        }
        rows.forEachIndexed { i, row ->
            if (i > 0) listCard.addView(DetailKit.divider(c))
            listCard.addView(followupRow(row))
        }
        if (rows.size < total) {
            listCard.addView(DetailKit.divider(c))
            listCard.addView(DetailKit.text(c, "더 보기 (${total - rows.size}건)", 12f, DetailKit.BLUE, bold = true).apply {
                gravity = Gravity.CENTER
                setPadding(0, DetailKit.dp(c, 11), 0, DetailKit.dp(c, 11))
                setOnClickListener { loadFollowups(reset = false) }
            })
        }
    }

    private fun followupRow(row: JSONObject): View {
        val c = requireContext()
        val phone = DetailKit.str(row, "customerPhone").filter { it.isDigit() }
        val box = LinearLayout(c).apply {
            orientation = LinearLayout.HORIZONTAL
            gravity = Gravity.CENTER_VERTICAL
            setPadding(DetailKit.dp(c, 12), DetailKit.dp(c, 8), DetailKit.dp(c, 10), DetailKit.dp(c, 8))
            setOnClickListener { if (phone.length >= 4) IncomingCallDetailActivity.open(c, phone) }
        }
        val left = LinearLayout(c).apply { orientation = LinearLayout.VERTICAL }
        val top = LinearLayout(c).apply {
            orientation = LinearLayout.HORIZONTAL
            gravity = Gravity.CENTER_VERTICAL
        }
        top.addView(DetailKit.text(c, DetailKit.str(row, "customerName").ifBlank { "이름 미등록" }, 13f, DetailKit.INK, bold = true).apply {
            maxLines = 1
            ellipsize = android.text.TextUtils.TruncateAt.END
            maxWidth = DetailKit.dp(c, 120)
        })
        // 브랜드 두 글자(타나·SK) — 브랜드가 둘 이상인 업체만
        com.skcleantec.telecrm.ui.BrandKit.chip(c, DetailKit.str(row, "operatingCompanyId"))?.let { chip ->
            top.addView(chip, LinearLayout.LayoutParams(ViewGroup.LayoutParams.WRAP_CONTENT, ViewGroup.LayoutParams.WRAP_CONTENT).apply {
                marginStart = DetailKit.dp(c, 5)
            })
        }
        DetailKit.source(row)?.let { src ->
            top.addView(DetailKit.sourceChip(c, src), LinearLayout.LayoutParams(ViewGroup.LayoutParams.WRAP_CONTENT, ViewGroup.LayoutParams.WRAP_CONTENT).apply {
                marginStart = DetailKit.dp(c, 5)
            })
        }
        // 상태 칩 — 눌러서 바꾸기
        val code = DetailKit.str(row, "status")
        val pill = statusPill(code)
        pill.setOnClickListener { v -> chooseStatus(v, row) }
        top.addView(pill, LinearLayout.LayoutParams(ViewGroup.LayoutParams.WRAP_CONTENT, ViewGroup.LayoutParams.WRAP_CONTENT).apply {
            marginStart = DetailKit.dp(c, 5)
        })
        left.addView(top)
        val meta = listOf(
            DetailKit.phone(phone),
            DetailKit.short(DetailKit.str(row, "createdAt")),
            listOf(shortArea(DetailKit.str(row, "address")), TelecrmLookupDetailRenderer.pyeong(row)).filter { it.isNotBlank() }.joinToString(" "),
            DetailKit.day(DetailKit.str(row, "preferredMoveInCleaningDate")).takeIf { it.isNotBlank() }?.let { "희망 $it" }.orEmpty(),
        ).filter { it.isNotBlank() }.joinToString(" · ")
        left.addView(DetailKit.text(c, meta, 11f, DetailKit.MUTED).apply {
            maxLines = 1
            ellipsize = android.text.TextUtils.TruncateAt.END
            setPadding(0, DetailKit.dp(c, 3), 0, 0)
        })
        // 접촉 이력 — 몇 번 부재였는지·언제 마지막으로 연락했는지 보고 또 걸지 정한다. 누르면 이력 전체
        com.skcleantec.telecrm.ui.CustomerSheets.contactLine(row)?.let { line ->
            left.addView(DetailKit.text(c, "$line  ›", 11f, Color.parseColor("#B91C1C"), bold = true).apply {
                maxLines = 1
                ellipsize = android.text.TextUtils.TruncateAt.END
                setPadding(0, DetailKit.dp(c, 3), 0, DetailKit.dp(c, 1))
                setOnClickListener {
                    val t = tokenStore.getToken() ?: return@setOnClickListener
                    (activity as? androidx.appcompat.app.AppCompatActivity)?.let { a ->
                        com.skcleantec.telecrm.ui.CustomerSheets.openContactHistory(a, row, t, apiClient)
                    }
                }
            })
        }
        val memo = DetailKit.str(row, "memo").lines().lastOrNull { it.isNotBlank() }.orEmpty()
        if (memo.isNotBlank()) {
            left.addView(DetailKit.text(c, memo, 11f, DetailKit.TEXT).apply {
                maxLines = 1
                ellipsize = android.text.TextUtils.TruncateAt.END
                setPadding(0, DetailKit.dp(c, 2), 0, 0)
            })
        }
        // 버튼 줄: 통화 · 부재+1 · 메모 · 발주서 · 미소/숨고 채팅방
        val deferCount = row.optInt("deferCount", 0)
        val callBtn = DetailKit.button(c, "통화", primary = true, heightDp = 34) {
            if (phone.length < 4) return@button
            TelecrmCallHelper.dial(c, phone)
            tokenStore.getToken()?.let { t ->
                TelecrmCallHelper.logCall(c, apiClient, t, phone, "OUTBOUND", DetailKit.str(row, "inquiryId").ifBlank { null }, "existing")
                // 켜져 있는 PC CRM 에도 이 고객을 불러오고 숨고·미소 채팅방까지 연다
                val fid = DetailKit.str(row, "id")
                if (fid.isNotBlank()) Thread { apiClient.notifyMobileOpenFollowup(t, fid) }.start()
            }
        }.apply { background = DetailKit.rounded(DetailKit.GREEN, 9, c) }
        val deferBtn = DetailKit.button(c, if (deferCount > 0) "부재+1 ($deferCount)" else "부재+1", heightDp = 34) { defer(row) }.apply {
            setTextColor(Color.parseColor("#B91C1C"))
        }
        val issueBtn = DetailKit.button(c, "발주서", accent = true, heightDp = 34) {
            com.skcleantec.telecrm.ui.CustomerSheets.openOrderIssueFrom(c, row, phone)
        }
        val memoBtn = DetailKit.button(c, "메모", heightDp = 34) {
            (activity as? androidx.appcompat.app.AppCompatActivity)?.let { a ->
                com.skcleantec.telecrm.ui.CustomerSheets.openFollowupMemo(a, row) { renderList(null) }
            }
        }
        val buttons = mutableListOf(callBtn, deferBtn, memoBtn, issueBtn)
        com.skcleantec.telecrm.ui.CustomerSheets.misoRoomButton(c, DetailKit.source(row), heightDp = 34)?.let {
            it.text = "미소"
            buttons += it
        }
        com.skcleantec.telecrm.ui.CustomerSheets.soomgoRoomButton(c, DetailKit.source(row), row, heightDp = 34)?.let {
            it.text = "숨고"
            buttons += it
        }
        left.addView(DetailKit.buttonRow(c, *buttons.toTypedArray()))
        box.addView(left, LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f))
        return box
    }

    /** 부재+1 — 전화를 또 안 받았을 때. PC CRM 부재보류에 그대로 쌓인다 */
    private fun defer(row: JSONObject) {
        val c = requireContext()
        val token = tokenStore.getToken() ?: return
        lifecycleScope.launch {
            val res = withContext(Dispatchers.IO) { apiClient.deferFollowup(token, DetailKit.str(row, "id")) }
            if (_binding == null) return@launch
            res.onSuccess { json ->
                val item = json.optJSONObject("item")
                if (json.optBoolean("deferSkipped", false)) {
                    Toast.makeText(c, "예약금 대기·입금 완료 건은 부재를 올리지 않아요", Toast.LENGTH_SHORT).show()
                    return@onSuccess
                }
                val n = item?.optInt("deferCount", row.optInt("deferCount", 0) + 1) ?: (row.optInt("deferCount", 0) + 1)
                row.put("deferCount", n)
                item?.let { if (!it.isNull("status")) row.put("status", DetailKit.str(it, "status")) }
                Toast.makeText(c, "부재 ${n}회로 저장했어요", Toast.LENGTH_SHORT).show()
                renderList(null)
            }.onFailure { Toast.makeText(c, it.message ?: "부재를 올리지 못했어요", Toast.LENGTH_LONG).show() }
        }
    }

    private fun statusPill(code: String): TextView {
        val c = requireContext()
        val (fg, bg) = when (code) {
            "ABSENT" -> Color.parseColor("#B91C1C") to Color.parseColor("#FEE2E2")
            "ON_HOLD" -> Color.parseColor("#B45309") to Color.parseColor("#FEF3C7")
            "DEPOSIT_PENDING" -> Color.parseColor("#7C3AED") to Color.parseColor("#EDE9FE")
            "RESERVED", "FULFILLED" -> Color.parseColor("#047857") to Color.parseColor("#D1FAE5")
            "REQUESTED" -> Color.parseColor("#1D4ED8") to Color.parseColor("#DBEAFE")
            "CHAT" -> Color.parseColor("#6D28D9") to Color.parseColor("#EDE9FE")
            "CONSULT_DONE" -> Color.parseColor("#334155") to Color.parseColor("#E2E8F0")
            else -> Color.parseColor("#475569") to Color.parseColor("#E2E8F0")
        }
        return DetailKit.text(c, TelecrmInquiryLabels.followupStatusLabel(code) + " ▾", 10f, fg, bold = true).apply {
            background = DetailKit.rounded(bg, 999, c)
            setPadding(DetailKit.dp(c, 8), DetailKit.dp(c, 3), DetailKit.dp(c, 7), DetailKit.dp(c, 3))
        }
    }

    private fun chooseStatus(anchor: View, row: JSONObject) {
        val c = requireContext()
        val current = DetailKit.str(row, "status")
        val menu = PopupMenu(c, anchor)
        statusChoices.forEachIndexed { i, (code, label) ->
            menu.menu.add(0, i, i, if (code == current) "✓ $label" else label)
        }
        menu.setOnMenuItemClickListener { item ->
            val (code, label) = statusChoices[item.itemId]
            if (code == current) return@setOnMenuItemClickListener true
            val token = tokenStore.getToken() ?: return@setOnMenuItemClickListener true
            lifecycleScope.launch {
                val res = withContext(Dispatchers.IO) { apiClient.patchFollowupStatus(token, DetailKit.str(row, "id"), code) }
                if (_binding == null) return@launch
                res.onSuccess {
                    row.put("status", code)
                    Toast.makeText(c, "「$label」(으)로 바꿨어요", Toast.LENGTH_SHORT).show()
                    renderList(null)
                }.onFailure { Toast.makeText(c, it.message ?: "상태를 바꾸지 못했어요", Toast.LENGTH_LONG).show() }
            }
            true
        }
        menu.show()
    }

    /** 「인천 연수구 센트럴로 313…」 → 「연수구」 */
    private fun shortArea(address: String): String {
        val parts = address.split(' ').filter { it.isNotBlank() }
        return parts.firstOrNull { it.endsWith("구") || it.endsWith("군") } ?: parts.getOrNull(1).orEmpty()
    }

    override fun onDestroyView() {
        _binding = null
        super.onDestroyView()
    }
}
