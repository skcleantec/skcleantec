package com.skcleantec.telecrm.inquiry

import android.content.Context
import android.content.Intent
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
import com.skcleantec.telecrm.telephony.TelecrmCallHelper
import com.skcleantec.telecrm.ui.CustomerSheets
import com.skcleantec.telecrm.ui.DetailKit
import com.skcleantec.telecrm.ui.MemoKit
import com.skcleantec.telecrm.ui.TelecrmInquiryLabels
import com.skcleantec.telecrm.ui.TelecrmLookupDetailRenderer
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import org.json.JSONObject

/** 접수 상세 — 시안 「접수 상세」. 링크 버튼 · 고객/접수/발주서 표 · 메모 · 아래 통화/문자/견적·문구 */
class InquiryDetailActivity : AppCompatActivity() {
    private lateinit var binding: ActivityDetailShellBinding
    private lateinit var lookup: JSONObject
    private lateinit var inq: JSONObject
    private var memoText = ""
    private val memoSlot by lazy {
        LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            layoutParams = LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT)
        }
    }

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        WindowCompat.setDecorFitsSystemWindows(window, false)
        binding = ActivityDetailShellBinding.inflate(layoutInflater)
        setContentView(binding.root)
        binding.titleText.text = "접수 상세"
        binding.backButton.setOnClickListener { finish() }

        val parsed = runCatching { JSONObject(intent.getStringExtra(EXTRA_LOOKUP_JSON).orEmpty()) }.getOrNull()
        val row = parsed?.optJSONArray("inquiries")?.optJSONObject(intent.getIntExtra(EXTRA_INQUIRY_INDEX, 0))
        if (parsed == null || row == null) {
            finish()
            return
        }
        lookup = parsed
        inq = row
        memoText = DetailKit.str(inq, "memo")

        binding.bottomBar.visibility = View.VISIBLE
        DetailKit.applySystemBars(binding.topBar, binding.bottomBar)
        render()
        refreshMemo()
    }

    private fun phone(): String = DetailKit.str(inq, "customerPhone").filter { it.isDigit() }
    private fun target() = CustomerSheets.Target(DetailKit.str(inq, "customerName"), phone(), DetailKit.str(inq, "id").ifBlank { null })

    private fun render() {
        val c = this
        val content = binding.content
        content.removeAllViews()

        // 이름 · 유입경로 · 상태 + 링크 버튼 3개
        val head = DetailKit.card(c)
        val inner = LinearLayout(c).apply {
            orientation = LinearLayout.VERTICAL
            setPadding(DetailKit.dp(c, 12), DetailKit.dp(c, 10), DetailKit.dp(c, 12), DetailKit.dp(c, 10))
        }
        val top = LinearLayout(c).apply {
            orientation = LinearLayout.HORIZONTAL
            gravity = Gravity.CENTER_VERTICAL
        }
        top.addView(DetailKit.text(c, DetailKit.str(inq, "customerName").ifBlank { "이름 미등록" }, 16f, DetailKit.INK, bold = true).apply {
            maxLines = 1
            ellipsize = android.text.TextUtils.TruncateAt.END
            maxWidth = DetailKit.dp(c, 190)
        })
        DetailKit.source(inq)?.let { src ->
            top.addView(DetailKit.sourceChip(c, src), LinearLayout.LayoutParams(ViewGroup.LayoutParams.WRAP_CONTENT, ViewGroup.LayoutParams.WRAP_CONTENT).apply {
                marginStart = DetailKit.dp(c, 6)
            })
        }
        top.addView(View(c), LinearLayout.LayoutParams(0, 1, 1f))
        val status = DetailKit.str(inq, "status")
        top.addView(DetailKit.statusPill(c, TelecrmInquiryLabels.statusLabel(status), status))
        inner.addView(top)
        inner.addView(
            DetailKit.buttonRow(
                c,
                DetailKit.button(c, "발주서 보내기", accent = true, heightDp = 36) { CustomerSheets.openLinks(c, target()) },
                DetailKit.button(c, "페이백 보내기", accent = true, heightDp = 36) { CustomerSheets.openLinks(c, target()) },
                DetailKit.button(c, "C/S 보내기", accent = true, heightDp = 36) { CustomerSheets.openLinks(c, target()) },
            ).apply { (layoutParams as LinearLayout.LayoutParams).topMargin = DetailKit.dp(c, 10) },
        )
        val second = mutableListOf<android.widget.TextView>()
        if (inq.optJSONObject("orderForm") == null) {
            second += DetailKit.button(c, "발주서 발급", primary = true, heightDp = 38) {
                CustomerSheets.openOrderIssueFrom(c, JSONObject(inq.toString()).put("inquiryId", DetailKit.str(inq, "id")), phone())
            }
        }
        CustomerSheets.misoRoomButton(c, DetailKit.source(inq))?.let { second += it }
        CustomerSheets.soomgoRoomButton(c, DetailKit.source(inq), inq)?.let { second += it }
        if (second.isNotEmpty()) inner.addView(DetailKit.buttonRow(c, *second.toTypedArray()))
        head.addView(inner)
        content.addView(head)

        TelecrmLookupDetailRenderer.cards(c, lookup, inq).forEach { content.addView(it) }
        content.addView(memoSlot)
        bindMemo()

        // 아래 고정 버튼
        binding.bottomBar.removeAllViews()
        binding.bottomBar.addView(DetailKit.divider(c).apply {
            (layoutParams as LinearLayout.LayoutParams).apply {
                marginStart = -DetailKit.dp(c, 10)
                marginEnd = -DetailKit.dp(c, 10)
            }
        })
        val p = phone()
        binding.bottomBar.addView(
            DetailKit.buttonRow(
                c,
                DetailKit.button(c, "통화", primary = true) {
                    if (p.isBlank()) return@button
                    TelecrmCallHelper.dial(c, p)
                    TokenStore.get(c).getToken()?.let { token ->
                        TelecrmCallHelper.logCall(c, ApiClient.fromContext(c), token, p, "OUTBOUND", DetailKit.str(inq, "id"), DetailKit.str(lookup, "match"))
                    }
                }.apply { background = DetailKit.rounded(DetailKit.GREEN, 10, c) },
                DetailKit.button(c, "문자") { if (p.isNotBlank()) TelecrmCallHelper.openSms(c, p) },
                DetailKit.button(c, "견적·문구", accent = true) { CustomerSheets.openPhrases(c, target()) },
            ),
        )
    }

    private fun bindMemo() {
        memoSlot.removeAllViews()
        val c = this
        val card = DetailKit.card(c)
        val id = DetailKit.str(inq, "id").ifBlank { null }
        card.addView(DetailKit.cardHeader(c, "메모", note = "PC 접수 메모와 같아요"))
        card.addView(DetailKit.divider(c))
        card.addView(MemoKit.editor(this, id) { saved ->
            memoText = saved
            inq.put("memo", saved)
            bindMemo()
        })
        val entries = MemoKit.parse(memoText)
        if (entries.isNotEmpty()) card.addView(MemoKit.entriesView(c, entries))
        memoSlot.addView(card)
    }

    /** PC에서 방금 바꾼 메모가 있으면 다시 읽어 온다 */
    private fun refreshMemo() {
        val id = DetailKit.str(inq, "id").ifBlank { return }
        val token = TokenStore.get(this).getToken() ?: return
        lifecycleScope.launch {
            val fresh = withContext(Dispatchers.IO) { ApiClient.fromContext(this@InquiryDetailActivity).getInquiry(token, id) }.getOrNull()
                ?: return@launch
            val memo = DetailKit.str(fresh, "memo")
            if (memo != memoText) {
                memoText = memo
                inq.put("memo", memo)
                bindMemo()
            }
        }
    }

    companion object {
        const val EXTRA_LOOKUP_JSON = "lookup_json"
        const val EXTRA_INQUIRY_INDEX = "inquiry_index"

        fun open(context: Context, lookup: JSONObject, inquiryIndex: Int = 0) {
            context.startActivity(
                Intent(context, InquiryDetailActivity::class.java)
                    .putExtra(EXTRA_LOOKUP_JSON, lookup.toString())
                    .putExtra(EXTRA_INQUIRY_INDEX, inquiryIndex),
            )
        }
    }
}
