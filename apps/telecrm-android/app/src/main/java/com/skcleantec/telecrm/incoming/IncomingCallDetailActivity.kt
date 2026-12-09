package com.skcleantec.telecrm.incoming

import android.content.Context
import android.content.Intent
import android.graphics.Color
import android.os.Bundle
import android.view.Gravity
import android.view.View
import android.view.ViewGroup
import android.widget.LinearLayout
import androidx.appcompat.app.AppCompatActivity
import androidx.core.view.WindowCompat
import androidx.lifecycle.lifecycleScope
import com.skcleantec.telecrm.api.ApiClient
import com.skcleantec.telecrm.auth.TokenStore
import com.skcleantec.telecrm.databinding.ActivityDetailShellBinding
import com.skcleantec.telecrm.crm.CrmWebActivity
import com.skcleantec.telecrm.inquiry.InquiryDetailActivity
import com.skcleantec.telecrm.telephony.CallLogRow
import com.skcleantec.telecrm.telephony.CallLogSync
import com.skcleantec.telecrm.telephony.TelecrmCallHelper
import com.skcleantec.telecrm.ui.CustomerSheets
import com.skcleantec.telecrm.ui.DetailKit
import com.skcleantec.telecrm.ui.MemoKit
import com.skcleantec.telecrm.ui.TelecrmInquiryLabels
import com.skcleantec.telecrm.ui.TelecrmLookupDetailRenderer
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import org.json.JSONArray
import org.json.JSONObject
import java.time.Instant
import java.time.ZoneId
import java.time.format.DateTimeFormatter

/** 통화 상세 — 시안 「통화 상세」 */
class IncomingCallDetailActivity : AppCompatActivity() {
    private lateinit var binding: ActivityDetailShellBinding
    private val tokenStore by lazy { TokenStore.get(this) }
    private val apiClient by lazy { ApiClient.fromContext(this) }
    private var lookup: JSONObject? = null
    private var phone = ""
    private var memoText = ""

    private val headerSlot by lazy { slot() }
    private val inquirySlot by lazy { slot() }
    private val memoSlot by lazy { slot() }
    private val quotesSlot by lazy { slot() }
    private val callsSlot by lazy { slot() }
    private val changesSlot by lazy { slot() }

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        WindowCompat.setDecorFitsSystemWindows(window, false)
        binding = ActivityDetailShellBinding.inflate(layoutInflater)
        setContentView(binding.root)
        binding.titleText.text = "통화 상세"
        binding.backButton.setOnClickListener { finish() }
        DetailKit.applySystemBars(binding.topBar, binding.scroll)

        phone = intent.getStringExtra(EXTRA_PHONE)?.filter { it.isDigit() }.orEmpty()
        if (phone.length < 4) {
            finish()
            return
        }
        lookup = intent.getStringExtra(EXTRA_LOOKUP_JSON)?.let { runCatching { JSONObject(it) }.getOrNull() }
        listOf(headerSlot, inquirySlot, quotesSlot, memoSlot, callsSlot, changesSlot).forEach { binding.content.addView(it) }

        bindAll()
        loadLookup()
        loadCallHistory()
    }

    private fun slot() = LinearLayout(this).apply {
        orientation = LinearLayout.VERTICAL
        layoutParams = LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT)
    }

    private fun inquiry(): JSONObject? = lookup?.optJSONArray("inquiries")?.optJSONObject(0)
    private fun followup(): JSONObject? = lookup?.optJSONArray("followups")?.optJSONObject(0)
    private fun inquiryId(): String? = DetailKit.str(inquiry(), "id").takeIf { it.isNotBlank() }

    private fun displayName(): String {
        val inq = inquiry()
        return DetailKit.str(inq, "customerName").ifBlank { DetailKit.str(followup(), "customerName") }
            .ifBlank { DetailKit.str(lookup?.optJSONObject("customer"), "name") }
            .ifBlank { "미등록 번호" }
    }

    private fun target() = CustomerSheets.Target(displayName().takeIf { it != "미등록 번호" }.orEmpty(), phone, inquiryId())

    private fun bindAll() {
        bindHeader()
        bindInquiry()
        bindQuotes()
        bindMemo()
    }

    /** PC CRM 에서 보낸 견적 — 그대로 문자로 다시 보낼 수 있게 */
    private fun bindQuotes() {
        quotesSlot.removeAllViews()
        TelecrmLookupDetailRenderer.sentQuotesCard(this, lookup, phone)?.let { quotesSlot.addView(it) }
    }

    // ── 맨 위: 이름·유입경로·상태·번호 + 버튼 4개 ──────────

    private fun bindHeader() {
        headerSlot.removeAllViews()
        val c = this
        val inq = inquiry()
        val card = DetailKit.card(c)
        val inner = LinearLayout(c).apply {
            orientation = LinearLayout.VERTICAL
            setPadding(DetailKit.dp(c, 12), DetailKit.dp(c, 10), DetailKit.dp(c, 12), DetailKit.dp(c, 10))
        }
        val top = LinearLayout(c).apply {
            orientation = LinearLayout.HORIZONTAL
            gravity = Gravity.CENTER_VERTICAL
        }
        top.addView(DetailKit.text(c, displayName(), 16f, DetailKit.INK, bold = true).apply {
            maxLines = 1
            ellipsize = android.text.TextUtils.TruncateAt.END
            maxWidth = DetailKit.dp(c, 190)
        })
        val src = DetailKit.source(inq) ?: DetailKit.source(followup())
        if (src != null) top.addView(DetailKit.sourceChip(c, src), gap())
        top.addView(View(c), LinearLayout.LayoutParams(0, 1, 1f))
        val statusCode = DetailKit.str(inq, "status")
        val statusLabel = when {
            inq != null -> TelecrmInquiryLabels.statusLabel(statusCode)
            followup() != null -> TelecrmInquiryLabels.followupStatusLabel(DetailKit.str(followup(), "status"))
            else -> "미등록"
        }
        top.addView(DetailKit.statusPill(c, statusLabel, if (inq != null) statusCode else null))
        inner.addView(top)

        val whenMs = intent.getLongExtra(EXTRA_DATE_MS, 0L)
        val dur = intent.getIntExtra(EXTRA_DURATION_SEC, 0)
        val meta = listOf(
            DetailKit.phone(phone),
            DetailKit.dateTimeMs(whenMs),
            DetailKit.duration(dur).takeIf { it.isNotBlank() }?.let { "통화 $it" }.orEmpty(),
        ).filter { it.isNotBlank() }.joinToString(" · ")
        inner.addView(DetailKit.text(c, meta, 12f, DetailKit.MUTED).apply { setPadding(0, DetailKit.dp(c, 4), 0, 0) })

        inner.addView(
            DetailKit.buttonRow(
                c,
                DetailKit.button(c, "통화", primary = true) { callNow() }.apply { background = DetailKit.rounded(DetailKit.GREEN, 10, c) },
                DetailKit.button(c, "문자") { TelecrmCallHelper.openSms(c, phone) },
                DetailKit.button(c, "링크 보내기", accent = true) { CustomerSheets.openLinks(c, target()) },
                DetailKit.button(c, "견적·문구", accent = true) { CustomerSheets.openPhrases(c, target()) },
            ).apply { (layoutParams as LinearLayout.LayoutParams).topMargin = DetailKit.dp(c, 10) },
        )
        // 둘째 줄: 부재·보류 저장 · 발주서 발급(아직 발주서 없을 때) · 미소 채팅방(미소 고객)
        val second = mutableListOf<android.widget.TextView>()
        if (lookup != null) {
            val saveState = CustomerSheets.followupSaveState(lookup)
            if (saveState != CustomerSheets.FollowupSaveState.BLOCKED) {
                val label = if (saveState == CustomerSheets.FollowupSaveState.EDIT) "부재·보류 수정" else "부재·보류 저장"
                second += DetailKit.button(c, label, primary = true, heightDp = 38) { openFollowupSave() }.apply {
                    background = DetailKit.rounded(Color.parseColor("#EA580C"), 10, c)
                }
            }
        }
        if (inq?.optJSONObject("orderForm") == null) {
            second += DetailKit.button(c, "발주서 발급", accent = true, heightDp = 38) {
                if (inq != null) {
                    CustomerSheets.openOrderIssueFrom(c, JSONObject(inq.toString()).put("inquiryId", DetailKit.str(inq, "id")), phone)
                } else {
                    CustomerSheets.openOrderIssueFrom(c, followup(), phone)
                }
            }
        }
        CustomerSheets.misoRoomButton(c, src)?.let { second += it }
        CustomerSheets.soomgoRoomButton(c, src, inq ?: followup())?.let { second += it }
        if (second.isNotEmpty()) inner.addView(DetailKit.buttonRow(c, *second.toTypedArray()))
        card.addView(inner)
        headerSlot.addView(card)
    }

    private fun openFollowupSave() {
        reloadOnResume = true
        CrmWebActivity.openFollowupSave(
            this,
            phone = phone,
            name = displayName().takeIf { it != "미등록 번호" },
            missed = intent.getBooleanExtra(EXTRA_MISSED, false),
            dateMs = intent.getLongExtra(EXTRA_DATE_MS, 0L),
            durationSec = intent.getIntExtra(EXTRA_DURATION_SEC, 0),
        )
    }

    private var reloadOnResume = false

    override fun onResume() {
        super.onResume()
        if (reloadOnResume) {
            reloadOnResume = false
            loadLookup()
        }
    }

    private fun gap() = LinearLayout.LayoutParams(ViewGroup.LayoutParams.WRAP_CONTENT, ViewGroup.LayoutParams.WRAP_CONTENT).apply {
        marginStart = DetailKit.dp(this@IncomingCallDetailActivity, 6)
    }

    private fun callNow() {
        TelecrmCallHelper.dial(this, phone)
        val token = tokenStore.getToken() ?: return
        val match = DetailKit.str(lookup, "match").ifBlank { "unknown" }
        TelecrmCallHelper.logCall(this, apiClient, token, phone, "OUTBOUND", inquiryId(), match)
    }

    // ── 접수 요약 ──────────────────────────────────

    private fun bindInquiry() {
        inquirySlot.removeAllViews()
        val c = this
        val inq = inquiry()
        val json = lookup
        val card = DetailKit.card(c)
        if (inq == null || json == null) {
            card.addView(DetailKit.cardHeader(c, "접수"))
            card.addView(DetailKit.divider(c))
            val fu = followup()
            val msg = if (fu != null) "접수 전 고객이에요 (부재·보류 ${TelecrmInquiryLabels.followupStatusLabel(DetailKit.str(fu, "status"))})" else "이 번호로 등록된 접수가 없어요."
            card.addView(DetailKit.text(c, msg, 12f, DetailKit.MUTED).apply {
                setPadding(DetailKit.dp(c, 12), DetailKit.dp(c, 8), DetailKit.dp(c, 12), DetailKit.dp(c, 10))
            })
            if (fu != null) {
                card.addView(DetailKit.kvTable(c, listOf(
                    DetailKit.Kv("평수", TelecrmLookupDetailRenderer.pyeong(fu)),
                    DetailKit.Kv("주소", DetailKit.str(fu, "address"), wide = true),
                )))
            }
            inquirySlot.addView(card)
            return
        }
        card.addView(DetailKit.cardHeader(c, "접수", action = "접수 상세 ›", onAction = { InquiryDetailActivity.open(c, json, 0) }))
        card.addView(DetailKit.divider(c))
        val total = TelecrmLookupDetailRenderer.quoteTotal(inq)
        card.addView(
            DetailKit.kvTable(c, listOf(
                DetailKit.Kv("접수일", DetailKit.dateTime(DetailKit.str(inq, "createdAt"))),
                DetailKit.Kv("평수", TelecrmLookupDetailRenderer.pyeong(inq)),
                DetailKit.Kv("희망일", TelecrmLookupDetailRenderer.schedule(inq)),
                DetailKit.Kv("견적", if (total > 0) DetailKit.won(total) else "", strong = true),
                DetailKit.Kv("종류", TelecrmLookupDetailRenderer.cleaningKind(inq)),
                DetailKit.Kv("주소", DetailKit.str(inq, "address"), wide = true),
            )),
        )
        inquirySlot.addView(card)
    }

    // ── 통화 메모 ──────────────────────────────────

    private fun bindMemo() {
        memoSlot.removeAllViews()
        val c = this
        val fuId = DetailKit.str(followup(), "id").ifBlank { null }
        if (memoText.isBlank()) memoText = if (inquiryId() != null) DetailKit.str(inquiry(), "memo") else DetailKit.str(followup(), "memo")
        val card = DetailKit.card(c)
        val note = when {
            inquiryId() != null -> "PC 접수 메모에도 저장돼요"
            fuId != null -> "PC 부재보류 메모에도 저장돼요"
            else -> null
        }
        card.addView(DetailKit.cardHeader(c, "통화 메모", note = note))
        card.addView(DetailKit.divider(c))
        card.addView(MemoKit.editor(this, inquiryId(), fuId) { saved ->
            memoText = saved
            if (inquiryId() != null) inquiry()?.put("memo", saved) else followup()?.put("memo", saved)
            bindMemo()
        })
        val entries = MemoKit.parse(memoText)
        if (entries.isNotEmpty()) card.addView(MemoKit.entriesView(c, entries, limit = 3))
        memoSlot.addView(card)
    }

    // ── 통화 이력 ──────────────────────────────────

    private fun loadCallHistory() {
        val token = tokenStore.getToken() ?: return
        val to = kstYmd()
        val from = kstYmd(System.currentTimeMillis() - 90L * 24 * 60 * 60 * 1000)
        lifecycleScope.launch {
            val result = withContext(Dispatchers.IO) { apiClient.listCallSessions(token, from, to, phone) }
            val items = result.getOrNull() ?: JSONArray()
            renderCalls(items, expanded = false)
        }
    }

    private fun renderCalls(items: JSONArray, expanded: Boolean) {
        callsSlot.removeAllViews()
        val c = this
        val card = DetailKit.card(c)
        card.addView(DetailKit.cardHeader(c, "통화 이력", note = if (items.length() > 0) "최근 90일 ${items.length()}건" else null))
        if (items.length() == 0) {
            card.addView(DetailKit.divider(c))
            card.addView(DetailKit.text(c, "이 번호로 저장된 통화가 없어요.", 12f, DetailKit.MUTED).apply {
                setPadding(DetailKit.dp(c, 12), DetailKit.dp(c, 8), DetailKit.dp(c, 12), DetailKit.dp(c, 10))
            })
            callsSlot.addView(card)
            return
        }
        val show = if (expanded) items.length() else minOf(4, items.length())
        for (i in 0 until show) {
            val row = items.optJSONObject(i) ?: continue
            val inbound = DetailKit.str(row, "direction") == "INBOUND"
            val status = when (DetailKit.str(row, "status")) {
                "CONNECTED" -> "연결"
                "NO_ANSWER" -> "부재"
                else -> "시도"
            }
            val dur = DetailKit.duration(row.optInt("durationSec", 0))
            card.addView(DetailKit.divider(c))
            card.addView(LinearLayout(c).apply {
                orientation = LinearLayout.HORIZONTAL
                gravity = Gravity.CENTER_VERTICAL
                setPadding(DetailKit.dp(c, 12), DetailKit.dp(c, 6), DetailKit.dp(c, 12), DetailKit.dp(c, 6))
                addView(DetailKit.text(c, DetailKit.dateTime(DetailKit.str(row, "startedAt").ifBlank { DetailKit.str(row, "createdAt") }), 12f, DetailKit.INK),
                    LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f))
                addView(DetailKit.chip(c, if (inbound) "수신" else "발신",
                    if (inbound) Color.parseColor("#1D4ED8") else Color.parseColor("#475569"),
                    if (inbound) Color.parseColor("#DBEAFE") else Color.parseColor("#EEF2F8")))
                addView(DetailKit.text(c, listOf(status, dur).filter { it.isNotBlank() }.joinToString(" · "), 12f,
                    if (status == "부재") Color.parseColor("#B91C1C") else DetailKit.TEXT).apply {
                    gravity = Gravity.END
                    minWidth = DetailKit.dp(c, 78)
                })
            })
        }
        if (!expanded && items.length() > show) {
            card.addView(DetailKit.divider(c))
            card.addView(DetailKit.text(c, "${items.length() - show}건 더 보기", 12f, DetailKit.BLUE, bold = true).apply {
                gravity = Gravity.CENTER
                setPadding(0, DetailKit.dp(c, 9), 0, DetailKit.dp(c, 9))
                setOnClickListener { renderCalls(items, expanded = true) }
            })
        }
        callsSlot.addView(card)
    }

    // ── 접수 변경 ──────────────────────────────────

    private fun loadChangeHistory() {
        val id = inquiryId()
        changesSlot.removeAllViews()
        if (id == null) return
        val token = tokenStore.getToken() ?: return
        lifecycleScope.launch {
            val result = withContext(Dispatchers.IO) { apiClient.getInquiry(token, id) }
            val detail = result.getOrNull() ?: return@launch
            val freshMemo = DetailKit.str(detail, "memo")
            if (freshMemo != memoText) {
                memoText = freshMemo
                bindMemo()
            }
            val logs = detail.optJSONArray("changeLogs") ?: JSONArray()
            changesSlot.removeAllViews()
            if (logs.length() == 0) return@launch
            val c = this@IncomingCallDetailActivity
            val card = DetailKit.card(c)
            card.addView(DetailKit.cardHeader(c, "접수 변경"))
            for (i in 0 until minOf(8, logs.length())) {
                val log = logs.optJSONObject(i) ?: continue
                val actor = DetailKit.str(log.optJSONObject("actor"), "name")
                val lines = parseLines(log.opt("lines"))
                card.addView(DetailKit.divider(c))
                card.addView(LinearLayout(c).apply {
                    orientation = LinearLayout.VERTICAL
                    setPadding(DetailKit.dp(c, 12), DetailKit.dp(c, 5), DetailKit.dp(c, 12), DetailKit.dp(c, 5))
                    addView(DetailKit.text(c, listOf(DetailKit.short(DetailKit.str(log, "createdAt")), actor).filter { it.isNotBlank() }.joinToString(" "), 10f, DetailKit.MUTED))
                    addView(DetailKit.text(c, lines.joinToString("\n") { "· $it" }.ifBlank { "· 변경" }, 12f, DetailKit.INK).apply {
                        setPadding(0, DetailKit.dp(c, 2), 0, 0)
                        setLineSpacing(0f, 1.15f)
                    })
                })
            }
            changesSlot.addView(card)
        }
    }

    private fun parseLines(raw: Any?): List<String> = when (raw) {
        is JSONArray -> buildList { for (i in 0 until raw.length()) add(raw.optString(i)) }
        is String -> runCatching {
            val arr = JSONArray(raw)
            buildList { for (i in 0 until arr.length()) add(arr.optString(i)) }
        }.getOrElse { listOf(raw) }
        else -> emptyList()
    }.filter { it.isNotBlank() && it != "null" }

    // ── 불러오기 ───────────────────────────────────

    private fun loadLookup() {
        val token = tokenStore.getToken() ?: return
        lifecycleScope.launch {
            val result = withContext(Dispatchers.IO) { apiClient.customerLookup(token, phone, null) }
            result.onSuccess { json ->
                val first = lookup == null
                lookup = json
                memoText = ""
                bindAll()
                if (first) {
                    val dateMs = intent.getLongExtra(EXTRA_DATE_MS, 0L)
                    if (dateMs > 0) {
                        CallLogSync.syncKnownRow(
                            this@IncomingCallDetailActivity,
                            CallLogRow(
                                0,
                                phone,
                                dateMs,
                                intent.getIntExtra(EXTRA_DURATION_SEC, 0),
                                if (intent.getBooleanExtra(EXTRA_OUTGOING, false)) android.provider.CallLog.Calls.OUTGOING_TYPE else android.provider.CallLog.Calls.INCOMING_TYPE,
                            ),
                            inquiryId(),
                            DetailKit.str(json, "match"),
                        )
                    }
                }
            }
            loadChangeHistory()
        }
    }

    private fun kstYmd(ms: Long = System.currentTimeMillis()): String =
        Instant.ofEpochMilli(ms).atZone(ZoneId.of("Asia/Seoul")).format(DateTimeFormatter.ISO_LOCAL_DATE)

    companion object {
        const val EXTRA_PHONE = "phone"
        const val EXTRA_DATE_MS = "date_ms"
        const val EXTRA_DURATION_SEC = "duration_sec"
        const val EXTRA_LOOKUP_JSON = "lookup_json"
        const val EXTRA_MISSED = "missed"
        const val EXTRA_OUTGOING = "outgoing"

        fun open(
            context: Context,
            phone: String,
            dateMs: Long = 0L,
            durationSec: Int = 0,
            lookup: JSONObject? = null,
            missed: Boolean = false,
            outgoing: Boolean = false,
        ) {
            context.startActivity(
                Intent(context, IncomingCallDetailActivity::class.java)
                    .putExtra(EXTRA_PHONE, phone)
                    .putExtra(EXTRA_MISSED, missed)
                    .putExtra(EXTRA_OUTGOING, outgoing)
                    .putExtra(EXTRA_DATE_MS, dateMs)
                    .putExtra(EXTRA_DURATION_SEC, durationSec)
                    .putExtra(EXTRA_LOOKUP_JSON, lookup?.toString()),
            )
        }
    }
}
