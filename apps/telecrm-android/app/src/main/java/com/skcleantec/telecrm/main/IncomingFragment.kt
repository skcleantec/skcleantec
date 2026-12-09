package com.skcleantec.telecrm.main

import android.Manifest
import android.content.Context
import android.content.pm.PackageManager
import android.graphics.Color
import android.os.Bundle
import android.view.Gravity
import android.view.View
import android.view.ViewGroup
import android.widget.LinearLayout
import android.widget.TextView
import androidx.activity.result.contract.ActivityResultContracts
import androidx.core.content.ContextCompat
import androidx.fragment.app.Fragment
import androidx.lifecycle.lifecycleScope
import androidx.recyclerview.widget.LinearLayoutManager
import androidx.recyclerview.widget.RecyclerView
import com.skcleantec.telecrm.api.ApiClient
import com.skcleantec.telecrm.auth.TokenStore
import com.skcleantec.telecrm.databinding.FragmentIncomingBinding
import com.skcleantec.telecrm.crm.CrmWebActivity
import com.skcleantec.telecrm.incoming.IncomingCallDetailActivity
import com.skcleantec.telecrm.ui.CustomerSheets
import com.skcleantec.telecrm.telephony.CallLogReader
import com.skcleantec.telecrm.telephony.IncomingCallRow
import com.skcleantec.telecrm.ui.DetailKit
import com.skcleantec.telecrm.ui.TelecrmInquiryLabels
import com.skcleantec.telecrm.ui.TelecrmLookupDetailRenderer
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import org.json.JSONObject
import java.time.Instant
import java.time.ZoneId

/** 수신 탭 — 시안 「메인 · 수신」: 거르기 칩 + 조밀한 줄(아이콘·이름·유입경로·상태) */
class IncomingFragment : Fragment() {
    private var _binding: FragmentIncomingBinding? = null
    private val binding get() = _binding!!
    private val tokenStore by lazy { TokenStore.get(requireContext()) }
    private val apiClient by lazy { ApiClient.fromContext(requireContext()) }
    private val adapter = RowAdapter({ row -> onRowClick(row) }, { row -> onSaveClick(row) })
    private var rows = listOf<IncomingCallRow>()
    private val lookupByPhone = mutableMapOf<String, JSONObject>()
    private var filter = Filter.ALL

    private enum class Filter(val label: String) { ALL("전체"), RECEIVED("받은"), OUTGOING("건"), MISSED("부재"), UNREGISTERED("미등록") }

    private val permissionLauncher = registerForActivityResult(
        ActivityResultContracts.RequestPermission(),
    ) { granted ->
        if (granted) {
            showPermissionUi(false)
            loadCallLog()
        } else {
            showPermissionUi(true)
        }
    }

    override fun onCreateView(
        inflater: android.view.LayoutInflater,
        container: ViewGroup?,
        savedInstanceState: Bundle?,
    ): View {
        _binding = FragmentIncomingBinding.inflate(inflater, container, false)
        return binding.root
    }

    override fun onViewCreated(view: View, savedInstanceState: Bundle?) {
        binding.incomingList.layoutManager = LinearLayoutManager(requireContext())
        binding.incomingList.adapter = adapter
        binding.grantButton.setOnClickListener {
            permissionLauncher.launch(Manifest.permission.READ_CALL_LOG)
        }
        ensurePermission()
    }

    /** 통화가 끝나 통화 기록이 바뀌면 화면을 다시 읽는다(앱을 켜 둔 채 걸고 받아도 바로 보이게) */
    private val callLogObserver = object : android.database.ContentObserver(android.os.Handler(android.os.Looper.getMainLooper())) {
        override fun onChange(selfChange: Boolean) {
            if (_binding != null && hasCallLogPermission()) {
                binding.root.removeCallbacks(reloadRunnable)
                binding.root.postDelayed(reloadRunnable, 1200)
            }
        }
    }
    private val reloadRunnable = Runnable { if (_binding != null) loadCallLog() }

    override fun onStart() {
        super.onStart()
        if (hasCallLogPermission()) {
            runCatching {
                requireContext().contentResolver.registerContentObserver(android.provider.CallLog.Calls.CONTENT_URI, true, callLogObserver)
            }
        }
    }

    override fun onStop() {
        runCatching { requireContext().contentResolver.unregisterContentObserver(callLogObserver) }
        super.onStop()
    }

    override fun onResume() {
        super.onResume()
        if (hasCallLogPermission()) loadCallLog()
        val pending = (activity as? MainActivity)?.consumePendingIncomingPhone()
        if (!pending.isNullOrBlank()) {
            IncomingCallDetailActivity.open(requireContext(), pending)
        }
    }

    private fun hasCallLogPermission() =
        ContextCompat.checkSelfPermission(requireContext(), Manifest.permission.READ_CALL_LOG) ==
            PackageManager.PERMISSION_GRANTED

    private fun ensurePermission() {
        if (hasCallLogPermission()) {
            showPermissionUi(false)
            loadCallLog()
        } else {
            showPermissionUi(true)
        }
    }

    private fun showPermissionUi(need: Boolean) {
        binding.permissionHint.visibility = if (need) View.VISIBLE else View.GONE
        binding.grantButton.visibility = if (need) View.VISIBLE else View.GONE
    }

    private fun loadCallLog() {
        lifecycleScope.launch {
            val loaded = withContext(Dispatchers.IO) {
                CallLogReader.readRecentCalls(requireContext(), limit = 80)
            }
            if (_binding == null) return@launch
            rows = loaded
            bindRows()
            enrichLookups()
        }
    }

    private fun lookupOf(row: IncomingCallRow) = lookupByPhone[row.number.filter { it.isDigit() }]

    private fun isRegistered(row: IncomingCallRow): Boolean {
        val l = lookupOf(row) ?: return true // 아직 못 불러온 번호는 미등록으로 세지 않는다
        return (l.optJSONArray("inquiries")?.length() ?: 0) > 0 || (l.optJSONArray("followups")?.length() ?: 0) > 0 ||
            DetailKit.str(l.optJSONObject("customer"), "name").isNotBlank()
    }

    private fun bindRows() {
        val c = requireContext()
        val counts = mapOf(
            Filter.ALL to rows.size,
            Filter.RECEIVED to rows.count { !it.isOutgoing && !it.isMissed },
            Filter.OUTGOING to rows.count { it.isOutgoing },
            Filter.MISSED to rows.count { it.isMissed },
            Filter.UNREGISTERED to rows.count { !isRegistered(it) },
        )
        binding.filterRow.removeAllViews()
        Filter.values().forEachIndexed { i, f ->
            val on = f == filter
            binding.filterRow.addView(
                DetailKit.text(c, "${f.label} ${counts[f] ?: 0}", 12f, if (on) Color.WHITE else DetailKit.TEXT, bold = on).apply {
                    background = if (on) DetailKit.rounded(DetailKit.NAVY, 999, c) else DetailKit.rounded(Color.WHITE, 999, c, DetailKit.BORDER)
                    setPadding(DetailKit.dp(c, 12), DetailKit.dp(c, 6), DetailKit.dp(c, 12), DetailKit.dp(c, 6))
                    setOnClickListener {
                        filter = f
                        bindRows()
                    }
                },
                LinearLayout.LayoutParams(ViewGroup.LayoutParams.WRAP_CONTENT, ViewGroup.LayoutParams.WRAP_CONTENT).apply {
                    if (i > 0) marginStart = DetailKit.dp(c, 6)
                },
            )
        }
        val shown = when (filter) {
            Filter.ALL -> rows
            Filter.RECEIVED -> rows.filter { !it.isOutgoing && !it.isMissed }
            Filter.OUTGOING -> rows.filter { it.isOutgoing }
            Filter.MISSED -> rows.filter { it.isMissed }
            Filter.UNREGISTERED -> rows.filter { !isRegistered(it) }
        }
        binding.emptyText.visibility = if (shown.isEmpty() && hasCallLogPermission()) View.VISIBLE else View.GONE
        adapter.submit(shown.map { it to lookupOf(it) })
    }

    private fun enrichLookups() {
        val token = tokenStore.getToken() ?: return
        val phones = rows.map { it.number.filter { ch -> ch.isDigit() } }.filter { it.length >= 4 }.distinct()
        if (phones.isEmpty()) return
        lifecycleScope.launch {
            val result = withContext(Dispatchers.IO) { apiClient.customerLookupBatch(token, phones) }
            result.onSuccess { items ->
                for (i in 0 until items.length()) {
                    val item = items.optJSONObject(i) ?: continue
                    val query = item.optString("queryPhone").filter { it.isDigit() }
                    if (query.length >= 4) lookupByPhone[query] = item
                }
                if (_binding != null) bindRows()
            }
        }
    }

    private fun onRowClick(row: IncomingCallRow) {
        val digits = row.number.filter { it.isDigit() }
        IncomingCallDetailActivity.open(requireContext(), digits, row.dateMs, row.durationSec, lookupByPhone[digits], row.isMissed, outgoing = row.isOutgoing)
    }

    /** 줄 오른쪽 「부재·보류」 — 바로 저장 창 */
    private fun onSaveClick(row: IncomingCallRow) {
        val digits = row.number.filter { it.isDigit() }
        if (digits.length < 4) return
        CrmWebActivity.openFollowupSave(requireContext(), digits, missed = row.isMissed, dateMs = row.dateMs, durationSec = row.durationSec)
    }

    override fun onDestroyView() {
        _binding = null
        super.onDestroyView()
    }

    // ── 줄 ─────────────────────────────────────────

    private class RowAdapter(
        val onClick: (IncomingCallRow) -> Unit,
        val onSave: (IncomingCallRow) -> Unit,
    ) : RecyclerView.Adapter<RowAdapter.Holder>() {
        private var items = listOf<Pair<IncomingCallRow, JSONObject?>>()

        fun submit(list: List<Pair<IncomingCallRow, JSONObject?>>) {
            items = list
            notifyDataSetChanged()
        }

        class Holder(val box: LinearLayout) : RecyclerView.ViewHolder(box)

        override fun getItemCount() = items.size

        override fun onCreateViewHolder(parent: ViewGroup, viewType: Int): Holder {
            val c = parent.context
            val box = LinearLayout(c).apply {
                orientation = LinearLayout.HORIZONTAL
                gravity = Gravity.CENTER_VERTICAL
                background = DetailKit.rounded(Color.WHITE, 10, c, DetailKit.LINE)
                setPadding(DetailKit.dp(c, 10), DetailKit.dp(c, 7), DetailKit.dp(c, 10), DetailKit.dp(c, 7))
                layoutParams = RecyclerView.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT).apply {
                    topMargin = DetailKit.dp(c, 4)
                }
                isClickable = true
                isFocusable = true
            }
            return Holder(box)
        }

        override fun onBindViewHolder(holder: Holder, position: Int) {
            val (row, lookup) = items[position]
            val c = holder.box.context
            holder.box.removeAllViews()
            holder.box.setOnClickListener { onClick(row) }
            val digits = row.number.filter { it.isDigit() }
            val inq = lookup?.optJSONArray("inquiries")?.optJSONObject(0)
            val fu = lookup?.optJSONArray("followups")?.optJSONObject(0)
            val name = DetailKit.str(inq, "customerName").ifBlank { DetailKit.str(fu, "customerName") }
                .ifBlank { DetailKit.str(lookup?.optJSONObject("customer"), "name") }
            val registered = lookup == null || name.isNotBlank() || inq != null || fu != null

            // 왼쪽 동그라미: 부재 「!」 / 받은 전화 「↙」 / 건 전화 「↗」
            val (icon, fg, bg) = when {
                row.isMissed -> Triple("!", Color.parseColor("#B91C1C"), Color.parseColor("#FEE2E2"))
                row.isOutgoing -> Triple("↗", Color.parseColor("#047857"), Color.parseColor("#D1FAE5"))
                else -> Triple("↙", Color.parseColor("#1D4ED8"), Color.parseColor("#DBEAFE"))
            }
            holder.box.addView(
                DetailKit.text(c, icon, 12f, fg, bold = true).apply {
                    gravity = Gravity.CENTER
                    background = DetailKit.rounded(bg, 999, c)
                },
                LinearLayout.LayoutParams(DetailKit.dp(c, 30), DetailKit.dp(c, 30)),
            )

            val mid = LinearLayout(c).apply { orientation = LinearLayout.VERTICAL }
            val top = LinearLayout(c).apply {
                orientation = LinearLayout.HORIZONTAL
                gravity = Gravity.CENTER_VERTICAL
            }
            top.addView(DetailKit.text(c, name.ifBlank { if (lookup == null) DetailKit.phone(digits) else "미등록 번호" }, 13f, DetailKit.INK, bold = true).apply {
                maxLines = 1
                ellipsize = android.text.TextUtils.TruncateAt.END
            }, LinearLayout.LayoutParams(ViewGroup.LayoutParams.WRAP_CONTENT, ViewGroup.LayoutParams.WRAP_CONTENT, 0f).apply { weight = 0f })
            val src = DetailKit.source(inq) ?: DetailKit.source(fu)
            if (src != null) {
                top.addView(DetailKit.chip(c, src.label.take(4),
                    if (src.isMiso) Color.parseColor("#9A3412") else if (src.isSoomgo) Color.parseColor("#0F766E") else DetailKit.TEXT,
                    if (src.isMiso) Color.parseColor("#FFEDD5") else if (src.isSoomgo) Color.parseColor("#CCFBF1") else Color.parseColor("#F1F5F9")),
                    LinearLayout.LayoutParams(ViewGroup.LayoutParams.WRAP_CONTENT, ViewGroup.LayoutParams.WRAP_CONTENT).apply { marginStart = DetailKit.dp(c, 5) })
            }
            mid.addView(top)
            val detail = when {
                src?.isMiso == true && !src.misoNo.isNullOrBlank() -> "고객번호 ${src.misoNo}"
                inq != null -> listOf(shortArea(DetailKit.str(inq, "address")), TelecrmLookupDetailRenderer.pyeong(inq), TelecrmLookupDetailRenderer.cleaningKind(inq).removeSuffix("청소"))
                    .filter { it.isNotBlank() }.joinToString(" ")
                else -> when {
                    row.isMissed -> ""
                    row.isOutgoing -> DetailKit.duration(row.durationSec).let { if (it.isBlank()) "발신 · 연결 안 됨" else "발신 $it" }
                    else -> DetailKit.duration(row.durationSec).let { if (it.isBlank()) "" else "수신 $it" }
                }
            }
            val meta = listOf(if (name.isNotBlank() || lookup == null) DetailKit.phone(digits) else DetailKit.phone(digits), detail)
                .filter { it.isNotBlank() }.distinct().joinToString(" · ")
            mid.addView(DetailKit.text(c, meta, 11f, DetailKit.MUTED).apply {
                maxLines = 1
                ellipsize = android.text.TextUtils.TruncateAt.END
                setPadding(0, DetailKit.dp(c, 2), 0, 0)
            })
            holder.box.addView(mid, LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f).apply {
                marginStart = DetailKit.dp(c, 8)
                marginEnd = DetailKit.dp(c, 6)
            })

            val right = LinearLayout(c).apply {
                orientation = LinearLayout.VERTICAL
                gravity = Gravity.END
            }
            right.addView(DetailKit.text(c, whenLabel(row.dateMs), 11f, DetailKit.MUTED).apply { gravity = Gravity.END })
            val (label, code) = when {
                row.isMissed && inq == null -> "부재" to "CANCELLED"
                inq != null -> TelecrmInquiryLabels.statusLabel(DetailKit.str(inq, "status")) to DetailKit.str(inq, "status")
                fu != null -> TelecrmInquiryLabels.followupStatusLabel(DetailKit.str(fu, "status")) to "PENDING"
                !registered -> "미등록" to null
                else -> "" to null
            }
            if (label.isNotBlank() && label != "-") {
                right.addView(DetailKit.statusPill(c, label, code).apply { textSize = 10f },
                    LinearLayout.LayoutParams(ViewGroup.LayoutParams.WRAP_CONTENT, ViewGroup.LayoutParams.WRAP_CONTENT).apply {
                        topMargin = DetailKit.dp(c, 3)
                        gravity = Gravity.END
                    })
            }
            holder.box.addView(right)

            // 아직 부재·보류도 진행 중 접수도 없는 번호 — 「부재·보류」 바로 저장
            if (lookup != null && CustomerSheets.followupSaveState(lookup) == CustomerSheets.FollowupSaveState.NEW) {
                holder.box.addView(
                    DetailKit.text(c, "부재·보류", 12f, Color.parseColor("#C2410C"), bold = true).apply {
                        gravity = Gravity.CENTER
                        background = DetailKit.rounded(Color.parseColor("#FFF7ED"), 9, c, Color.parseColor("#EA580C"))
                        setPadding(DetailKit.dp(c, 9), 0, DetailKit.dp(c, 9), 0)
                        setOnClickListener { onSave(row) }
                    },
                    LinearLayout.LayoutParams(ViewGroup.LayoutParams.WRAP_CONTENT, DetailKit.dp(c, 34)).apply {
                        marginStart = DetailKit.dp(c, 8)
                    },
                )
            }
        }

        /** 오늘이면 「14:20」, 아니면 「12.3 14:20」 */
        private fun whenLabel(ms: Long): String {
            val kst = ZoneId.of("Asia/Seoul")
            val z = Instant.ofEpochMilli(ms).atZone(kst)
            val today = Instant.now().atZone(kst).toLocalDate()
            val hm = "%02d:%02d".format(z.hour, z.minute)
            return if (z.toLocalDate() == today) hm else "${z.monthValue}.${z.dayOfMonth} $hm"
        }

        /** 「인천 연수구 센트럴로 313…」 → 「연수구」 */
        private fun shortArea(address: String): String {
            val parts = address.split(' ').filter { it.isNotBlank() }
            return parts.firstOrNull { it.endsWith("구") || it.endsWith("군") } ?: parts.getOrNull(1).orEmpty()
        }
    }
}
