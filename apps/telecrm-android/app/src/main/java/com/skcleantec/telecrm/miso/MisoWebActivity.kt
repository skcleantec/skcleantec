package com.skcleantec.telecrm.miso

import android.annotation.SuppressLint
import android.content.Context
import android.content.Intent
import android.graphics.Bitmap
import android.net.Uri
import android.os.Bundle
import android.os.Handler
import android.os.Looper
import android.view.View
import android.view.ViewGroup
import android.webkit.CookieManager
import android.webkit.JavascriptInterface
import android.webkit.ValueCallback
import android.webkit.WebChromeClient
import android.webkit.WebResourceRequest
import android.webkit.WebSettings
import android.webkit.WebView
import android.webkit.WebViewClient
import android.widget.FrameLayout
import android.widget.ProgressBar
import android.widget.Toast
import androidx.activity.OnBackPressedCallback
import androidx.activity.result.contract.ActivityResultContracts
import androidx.appcompat.app.AppCompatActivity
import com.skcleantec.telecrm.BuildConfig
import org.json.JSONObject

/**
 * 미소 파트너 웹을 앱 안에서 연다 — PC 크롬 확장(tools/miso-extension)의 좁은 화면·딱지 스크립트를 그대로 입힌다.
 * - 고객 방 바로 열기: [open] 에 고객 ID, 또는 cbtelecrm://miso/room/{고객ID}
 * - 미소 로그인은 이 화면 안에서 한 번 하면 쿠키로 유지된다.
 * - 미소에 메시지를 대신 보내지 않는다. 화면 모양과 방 열기만 한다.
 */
class MisoWebActivity : AppCompatActivity() {

    private lateinit var web: WebView
    private lateinit var progress: ProgressBar
    private val main = Handler(Looper.getMainLooper())
    private var pendingCustomerId: String? = null
    private var openTries = 0
    private var fileCallback: ValueCallback<Array<Uri>>? = null

    private val pickFiles = registerForActivityResult(ActivityResultContracts.GetMultipleContents()) { uris ->
        fileCallback?.onReceiveValue(uris?.toTypedArray() ?: emptyArray())
        fileCallback = null
    }

    @SuppressLint("SetJavaScriptEnabled")
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        title = "미소"

        val root = FrameLayout(this)
        web = WebView(this)
        progress = ProgressBar(this, null, android.R.attr.progressBarStyleHorizontal).apply {
            isIndeterminate = true
            visibility = View.GONE
        }
        root.addView(web, FrameLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT))
        root.addView(progress, FrameLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, dp(4)))
        setContentView(root)

        val cookies = CookieManager.getInstance()
        cookies.setAcceptCookie(true)
        cookies.setAcceptThirdPartyCookies(web, true)

        web.settings.apply {
            javaScriptEnabled = true
            domStorageEnabled = true
            databaseEnabled = true
            mediaPlaybackRequiresUserGesture = true
            // 미소 웹은 PC 전용이라 PC 크롬처럼 보이게 한다. 화면 폭은 [applyMode] 가 채팅/그 밖의 화면에 맞게 바꾼다.
            userAgentString = desktopUserAgent(userAgentString)
            displayZoomControls = false
            mixedContentMode = WebSettings.MIXED_CONTENT_NEVER_ALLOW
        }
        applyMode(isChatUrl(START_URL))
        web.addJavascriptInterface(Bridge(), "CbApp")
        web.webViewClient = object : WebViewClient() {
            override fun shouldOverrideUrlLoading(view: WebView, request: WebResourceRequest): Boolean {
                val uri = request.url
                val host = uri.host ?: ""
                if (uri.scheme == "https" && (host == "miso.kr" || host.endsWith(".miso.kr"))) return false
                // 미소 밖 주소(전화·카카오·외부 링크)는 폰의 기본 앱으로
                return try {
                    startActivity(Intent(Intent.ACTION_VIEW, uri))
                    true
                } catch (e: Exception) {
                    true
                }
            }

            override fun onPageStarted(view: WebView, url: String?, favicon: Bitmap?) {
                progress.visibility = View.VISIBLE
                applyMode(isChatUrl(url))
            }

            // 미소는 한 페이지 안에서 주소만 바뀌기도 한다(로그인·인증 → 채팅). 채팅 ↔ 그 밖 화면이 바뀌면 화면 폭을 맞춰 다시 읽는다.
            override fun doUpdateVisitedHistory(view: WebView, url: String?, isReload: Boolean) {
                super.doUpdateVisitedHistory(view, url, isReload)
                if (!isReload && applyMode(isChatUrl(url))) view.reload()
            }

            override fun onPageFinished(view: WebView, url: String?) {
                progress.visibility = View.GONE
                injectScripts(url)
                tryOpenPending()
            }
        }
        web.webChromeClient = object : WebChromeClient() {
            override fun onShowFileChooser(
                webView: WebView,
                filePathCallback: ValueCallback<Array<Uri>>,
                fileChooserParams: FileChooserParams,
            ): Boolean {
                fileCallback?.onReceiveValue(null)
                fileCallback = filePathCallback
                return try {
                    val accept = fileChooserParams.acceptTypes?.firstOrNull { it.isNotBlank() } ?: "*/*"
                    pickFiles.launch(accept)
                    true
                } catch (e: Exception) {
                    fileCallback = null
                    false
                }
            }
        }

        onBackPressedDispatcher.addCallback(
            this,
            object : OnBackPressedCallback(true) {
                override fun handleOnBackPressed() {
                    // 좁은 화면에서 방이 열려 있으면 「← 목록」, 아니면 화면 닫기
                    web.evaluateJavascript(
                        "(function(){var b=document.querySelector('#cb-bar .cb-back');" +
                            "if(document.documentElement.classList.contains('cb-open')&&b){b.click();return 'list';}" +
                            "return 'close';})()",
                    ) { r ->
                        if (r?.contains("list") != true) {
                            if (web.canGoBack() && web.url?.contains("/login") == true) web.goBack() else finish()
                        }
                    }
                }
            },
        )

        pendingCustomerId = customerIdFrom(intent)
        if (savedInstanceState != null) web.restoreState(savedInstanceState) else web.loadUrl(START_URL)
    }

    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        setIntent(intent)
        customerIdFrom(intent)?.let {
            pendingCustomerId = it
            openTries = 0
            tryOpenPending()
        }
    }

    override fun onSaveInstanceState(outState: Bundle) {
        super.onSaveInstanceState(outState)
        web.saveState(outState)
    }

    override fun onPause() {
        super.onPause()
        CookieManager.getInstance().flush()
    }

    override fun onDestroy() {
        main.removeCallbacksAndMessages(null)
        web.destroy()
        super.onDestroy()
    }

    /**
     * 채팅 화면: 폰 폭 그대로(좁은 화면 모양), 확대 없음.
     * 그 밖(로그인·첫 인증·주문 화면 등): PC 화면을 폰에 맞춰 줄여 보여 주고 손가락으로 확대·이동 가능 — 화면이 잘려 인증을 못 하는 일을 막는다.
     * 바뀌었으면 true.
     */
    private var chatMode: Boolean? = null
    private fun applyMode(chat: Boolean): Boolean {
        if (chatMode == chat) return false
        chatMode = chat
        web.settings.apply {
            useWideViewPort = !chat
            loadWithOverviewMode = !chat
            setSupportZoom(!chat)
            builtInZoomControls = !chat
        }
        return true
    }

    private fun isChatUrl(url: String?): Boolean {
        val u = Uri.parse(url ?: return false)
        return u.host == "miso.kr" && u.path?.startsWith("/partner-web/chat") == true
    }

    private fun injectScripts(url: String?) {
        // 좁은 화면 모양은 채팅 화면에만 입힌다 (로그인·인증 화면은 미소 원래 모양 그대로)
        if (!isChatUrl(url)) return
        val css = readAsset("miso/compact.css") + "\n" + readAsset("miso/app-extra.css")
        val js = StringBuilder()
            .append(readAsset("miso/app-shim.js")).append("\n;\n")
            .append("(function(){if(document.getElementById('cb-app-css'))return;var s=document.createElement('style');s.id='cb-app-css';s.textContent=")
            .append(JSONObject.quote(css)).append(";document.documentElement.appendChild(s);})();\n;\n")
            .append(readAsset("miso/compact.js")).append("\n;\n")
            .append(readAsset("miso/miso-agent.js"))
            .toString()
        web.evaluateJavascript(js, null)
    }

    private fun tryOpenPending() {
        val id = pendingCustomerId ?: return
        if (openTries >= 60) {
            pendingCustomerId = null
            Toast.makeText(this, "미소에서 고객 방을 열지 못했습니다. 미소 로그인·인증을 마친 뒤 다시 눌러 주세요.", Toast.LENGTH_LONG).show()
            return
        }
        openTries++
        web.evaluateJavascript(
            "window.__cbAppCmd ? window.__cbAppCmd('open', 'openRoom', {customerId: ${JSONObject.quote(id)}}) : false",
            null,
        )
    }

    private fun onOpenResult(json: String?) {
        val ok = try {
            JSONObject(json ?: "{}").optBoolean("ok")
        } catch (e: Exception) {
            false
        }
        if (ok) {
            pendingCustomerId = null
            return
        }
        // 미소가 아직 로딩 중이거나 로그인 전 → 잠시 뒤 다시
        main.postDelayed({ tryOpenPending() }, 1500)
    }

    private inner class Bridge {
        @JavascriptInterface
        fun version(): String = BuildConfig.VERSION_NAME

        @JavascriptInterface
        fun onEvent(json: String?) {
            /* 방 바뀜·목록 알림 — 나중에 CRM 연동에 쓴다 */
        }

        @JavascriptInterface
        fun onResult(reqId: String?, json: String?) {
            if (reqId == "open") main.post { onOpenResult(json) }
        }
    }

    private fun readAsset(path: String): String =
        try {
            assets.open(path).bufferedReader(Charsets.UTF_8).use { it.readText() }
        } catch (e: Exception) {
            ""
        }

    private fun dp(v: Int): Int = (v * resources.displayMetrics.density).toInt()

    companion object {
        private const val START_URL = "https://miso.kr/partner-web/chat"
        const val EXTRA_CUSTOMER_ID = "miso_customer_id"

        fun open(context: Context, customerId: String? = null) {
            val i = Intent(context, MisoWebActivity::class.java)
                .addFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP or Intent.FLAG_ACTIVITY_REORDER_TO_FRONT)
            if (!customerId.isNullOrBlank()) i.putExtra(EXTRA_CUSTOMER_ID, customerId)
            if (context !is android.app.Activity) i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
            context.startActivity(i)
        }

        /** 인텐트에서 고객 ID(숫자 5~10자리)만 꺼낸다 — 앱 내부 호출 또는 cbtelecrm://miso/room/{id} */
        fun customerIdFrom(intent: Intent?): String? {
            intent ?: return null
            val fromExtra = intent.getStringExtra(EXTRA_CUSTOMER_ID)
            val fromLink = intent.data?.let { d ->
                if (d.scheme == "cbtelecrm" && d.host == "miso") d.pathSegments.getOrNull(1) ?: d.getQueryParameter("id") else null
            }
            val id = (fromExtra ?: fromLink)?.filter { it.isDigit() } ?: return null
            return if (id.length in 5..10) id else null
        }

        private fun desktopUserAgent(mobileUa: String): String {
            val chrome = Regex("Chrome/([0-9.]+)").find(mobileUa)?.groupValues?.get(1) ?: "120.0.0.0"
            return "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/$chrome Safari/537.36 CbTelecrm"
        }
    }
}
