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

    @SuppressLint("SetJavaScriptEnabled")
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        WindowCompat.setDecorFitsSystemWindows(window, false)
        val tab = intent.getStringExtra(EXTRA_TAB)?.takeIf { it in setOf("quote", "phrases") } ?: "quote"
        val store = TokenStore.get(this)
        val base = ApiEnvironment.resolveForUser(store.getLoginId(), store.getApiBaseUrl()).trimEnd('/')
        val token = store.getToken()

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
        bar.addView(DetailKit.text(this, if (tab == "phrases") "내 문구" else "견적", 15f, Color.WHITE, bold = true))
        root.addView(bar, LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT))

        web = WebView(this).apply {
            settings.javaScriptEnabled = true
            settings.domStorageEnabled = true
            webChromeClient = WebChromeClient()
        }
        root.addView(web, LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, 0, 1f))
        setContentView(root)
        DetailKit.applySystemBars(bar, web)

        val target = "$base/m/quote?tab=$tab"
        if (token.isNullOrBlank()) {
            web.webViewClient = WebViewClient()
            web.loadUrl(target)
        } else {
            var injected = false
            web.webViewClient = object : WebViewClient() {
                override fun onPageFinished(view: WebView, url: String?) {
                    if (injected) return
                    injected = true
                    val js = "try{localStorage.setItem('sk_admin_token'," + JSONObject.quote(token) + ")}catch(e){};true"
                    view.evaluateJavascript(js) { view.loadUrl(target) }
                }
            }
            // 같은 주소(출처)의 빈 쪽을 먼저 열어 저장소에 로그인 정보를 넣는다
            web.loadDataWithBaseURL("$base/", "<html><body></body></html>", "text/html", "utf-8", null)
        }

        onBackPressedDispatcher.addCallback(this, object : OnBackPressedCallback(true) {
            override fun handleOnBackPressed() {
                val list = web.copyBackForwardList()
                // 첫 빈 쪽으로는 돌아가지 않는다
                if (web.canGoBack() && list.currentIndex > 1) web.goBack() else finish()
            }
        })
    }

    override fun onDestroy() {
        if (::web.isInitialized) web.destroy()
        super.onDestroy()
    }

    companion object {
        private const val EXTRA_TAB = "tab"

        fun open(context: Context, tab: String) {
            context.startActivity(Intent(context, CrmWebActivity::class.java).putExtra(EXTRA_TAB, tab))
        }
    }
}
