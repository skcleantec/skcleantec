package com.skcleantec.telecrm.crm

import android.annotation.SuppressLint
import android.content.Context
import android.content.Intent
import android.graphics.Color
import android.os.Bundle
import android.view.Gravity
import android.view.ViewGroup
import android.webkit.WebChromeClient
import android.webkit.WebView
import android.webkit.WebViewClient
import android.widget.LinearLayout
import androidx.activity.OnBackPressedCallback
import androidx.appcompat.app.AppCompatActivity
import androidx.core.view.WindowCompat
import com.skcleantec.telecrm.api.ApiEnvironment
import com.skcleantec.telecrm.auth.TokenStore
import com.skcleantec.telecrm.ui.DetailKit
import org.json.JSONObject

/**
 * 모바일 CRM 견적·내 문구 화면(/m/quote)을 앱 안에서 연다.
 * 앱 로그인 정보를 웹 저장소에 넣어 다시 로그인하지 않게 한다 (주소창에는 넣지 않음).
 */
class CrmWebActivity : AppCompatActivity() {
    private lateinit var web: WebView
    private var fileCallback: android.webkit.ValueCallback<Array<android.net.Uri>>? = null

    // 문구 관리 「사진 넣기」 — 휴대폰 사진첩에서 고르기
    private val pickFiles = registerForActivityResult(androidx.activity.result.contract.ActivityResultContracts.GetContent()) { uri ->
        fileCallback?.onReceiveValue(if (uri != null) arrayOf(uri) else emptyArray())
        fileCallback = null
    }

    @SuppressLint("SetJavaScriptEnabled")
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        WindowCompat.setDecorFitsSystemWindows(window, false)
        val tab = intent.getStringExtra(EXTRA_TAB)?.takeIf { it in setOf("quote", "phrases") } ?: "quote"
        val path = intent.getStringExtra(EXTRA_PATH)?.takeIf { it.startsWith("/m/") }
        val title = intent.getStringExtra(EXTRA_TITLE) ?: if (tab == "phrases") "내 문구" else "견적"

        val root = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            setBackgroundColor(Color.parseColor("#F3F5F9"))
        }
        val bar = LinearLayout(this).apply {
            orientation = LinearLayout.HORIZONTAL
            gravity = Gravity.CENTER_VERTICAL
            setBackgroundColor(DetailKit.NAVY)
            setPadding(DetailKit.dp(context, 4), 0, DetailKit.dp(context, 12), 0)
            minimumHeight = DetailKit.dp(context, 48)
        }
        bar.addView(DetailKit.text(this, "‹", 24f, Color.WHITE).apply {
            gravity = Gravity.CENTER
            setPadding(DetailKit.dp(context, 12), 0, DetailKit.dp(context, 12), DetailKit.dp(context, 2))
            setOnClickListener { finish() }
        })
        bar.addView(DetailKit.text(this, title, 15f, Color.WHITE, bold = true))
        root.addView(bar, LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT))

        web = WebView(this)
        // 하단 시스템 바(내비게이션 바)만큼 WebView 바깥 칸에 여백을 준다.
        // WebView 자체 padding 은 웹 화면이 무시해서, 웹 하단 고정 단추가 시스템 바에 가려졌다.
        val webBox = android.widget.FrameLayout(this)
        webBox.addView(web, android.widget.FrameLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT))
        root.addView(webBox, LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, 0, 1f))
        setContentView(root)
        DetailKit.applySystemBars(bar, webBox)
        val onCopy: (String) -> Unit = { android.widget.Toast.makeText(this, "복사했어요", android.widget.Toast.LENGTH_SHORT).show() }
        val picker: (android.webkit.ValueCallback<Array<android.net.Uri>>, String) -> Boolean = { cb, accept ->
            fileCallback?.onReceiveValue(null)
            fileCallback = cb
            try {
                pickFiles.launch(accept)
                true
            } catch (e: Exception) {
                fileCallback = null
                false
            }
        }
        if (path != null) CrmWeb.attachPath(web, path, onCopy, picker, onClose = { finish() }) else CrmWeb.attach(web, tab, onCopy, picker)

        onBackPressedDispatcher.addCallback(this, object : OnBackPressedCallback(true) {
            override fun handleOnBackPressed() {
                if (CrmWeb.canGoBack(web)) web.goBack() else finish()
            }
        })
    }

    override fun onDestroy() {
        if (::web.isInitialized) web.destroy()
        super.onDestroy()
    }

    companion object {
        private const val EXTRA_TAB = "tab"
        private const val EXTRA_PATH = "path"
        private const val EXTRA_TITLE = "title"

        /**
         * 발주서 발급 (모바일 화면) — 접수가 있으면 inquiryId, 없으면 이름·번호 등으로 미리 채운다.
         * 발급 뒤 링크 복사·문자·알림톡도 이 화면에서.
         */
        fun openOrderIssue(
            context: Context,
            inquiryId: String? = null,
            name: String? = null,
            phone: String? = null,
            address: String? = null,
            pyeong: String? = null,
            date: String? = null,
            source: String? = null,
        ) {
            val q = listOf(
                "inquiryId" to inquiryId, "name" to name, "phone" to phone, "address" to address,
                "pyeong" to pyeong, "date" to date?.take(10), "source" to source,
            ).filter { !it.second.isNullOrBlank() }
                .joinToString("&") { (k, v) -> "$k=" + java.net.URLEncoder.encode(v, "UTF-8") }
            context.startActivity(
                Intent(context, CrmWebActivity::class.java)
                    .putExtra(EXTRA_PATH, "/m/order-issue" + if (q.isNotEmpty()) "?$q" else "")
                    .putExtra(EXTRA_TITLE, "발주서 발급"),
            )
        }

        /**
         * 수신 고객 → 부재·보류 저장 (모바일 화면). 상태 7가지 중 예약금 대기·입금 완료는 서비스 접수도 함께 만든다(PC CRM과 같음).
         */
        fun openFollowupSave(
            context: Context,
            phone: String,
            name: String? = null,
            missed: Boolean = false,
            dateMs: Long = 0L,
            durationSec: Int = 0,
        ) {
            val q = listOf(
                "phone" to phone.filter { it.isDigit() },
                "name" to name,
                "missed" to if (missed) "1" else null,
                "at" to dateMs.takeIf { it > 0 }?.toString(),
                "dur" to durationSec.takeIf { it > 0 }?.toString(),
            ).filter { !it.second.isNullOrBlank() }
                .joinToString("&") { (k, v) -> "$k=" + java.net.URLEncoder.encode(v, "UTF-8") }
            context.startActivity(
                Intent(context, CrmWebActivity::class.java)
                    .putExtra(EXTRA_PATH, "/m/followup-save?$q")
                    .putExtra(EXTRA_TITLE, "부재·보류 저장"),
            )
        }

        fun open(context: Context, tab: String) {
            context.startActivity(Intent(context, CrmWebActivity::class.java).putExtra(EXTRA_TAB, tab))
        }
    }
}
