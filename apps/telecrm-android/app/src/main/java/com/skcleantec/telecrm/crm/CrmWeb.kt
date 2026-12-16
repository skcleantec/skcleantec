package com.skcleantec.telecrm.crm

import android.annotation.SuppressLint
import android.content.ActivityNotFoundException
import android.content.ClipData
import android.content.ClipboardManager
import android.content.Context
import android.content.Intent
import android.net.Uri
import android.os.Handler
import android.os.Looper
import android.webkit.JavascriptInterface
import android.webkit.WebChromeClient
import android.webkit.WebResourceRequest
import android.webkit.WebView
import android.webkit.WebViewClient
import com.skcleantec.telecrm.api.ApiEnvironment
import com.skcleantec.telecrm.auth.TokenStore
import org.json.JSONObject

/**
 * 모바일 CRM 견적·내 문구 화면(/m/quote)을 앱 안 WebView 에 띄우는 공통 처리.
 *  - 앱 로그인 정보를 웹 저장소에 넣어 다시 로그인하지 않게 (주소창에는 넣지 않음)
 *  - 웹에서 「복사」하면 휴대폰 클립보드에도 넣고 onCopy 로 알려 준다
 *  - sms:·tel: 주소는 휴대폰 문자·전화 앱으로
 */
object CrmWeb {

    private class Bridge(val context: Context, val onCopy: ((String) -> Unit)?, val onClose: (() -> Unit)?) {
        private val main = Handler(Looper.getMainLooper())
        private var lastCopyText: String? = null
        private var lastCopyAt: Long = 0L

        /** 웹 「닫기」·「취소」 — 이 앱 화면을 닫는다 */
        @JavascriptInterface
        fun close() {
            val cb = onClose ?: return
            main.post { cb() }
        }

        @JavascriptInterface
        fun copy(text: String?) {
            val t = text?.takeIf { it.isNotBlank() } ?: return
            main.post {
                val now = android.os.SystemClock.elapsedRealtime()
                if (t == lastCopyText && now - lastCopyAt < 1000L) return@post
                lastCopyText = t
                lastCopyAt = now
                val cm = context.getSystemService(Context.CLIPBOARD_SERVICE) as ClipboardManager
                cm.setPrimaryClip(ClipData.newPlainText("견적", t))
                onCopy?.invoke(t)
            }
        }
    }

    // 웹의 navigator.clipboard.writeText 를 앱 복사로도 이어 준다 (WebView 에서 막히는 기기 대비)
    private const val COPY_HOOK = """
(function(){try{
 if(window.__cbAppCopyHooked)return;window.__cbAppCopyHooked=true;
 var orig=(navigator.clipboard&&navigator.clipboard.writeText)?navigator.clipboard.writeText.bind(navigator.clipboard):null;
 var hooked=function(t){try{CbiseoApp.copy(String(t))}catch(e){}
   return orig?orig(t).catch(function(){}):Promise.resolve();};
 if(navigator.clipboard){try{navigator.clipboard.writeText=hooked}catch(e){Object.defineProperty(navigator.clipboard,'writeText',{value:hooked})}}
 else{Object.defineProperty(navigator,'clipboard',{value:{writeText:hooked}})}
 var oe=document.execCommand?document.execCommand.bind(document):null;
 if(oe){document.execCommand=function(cmd){if(String(cmd).toLowerCase()==='copy'){try{var s=String(window.getSelection()||'');
   if(!s){var a=document.activeElement;if(a&&('value' in a))s=a.value.substring(a.selectionStart||0,a.selectionEnd||a.value.length)}
   if(s)CbiseoApp.copy(s)}catch(e){}}return oe.apply(document,arguments)}}
}catch(e){}})();true
"""

    fun baseUrl(context: Context): String {
        val store = TokenStore.get(context)
        return ApiEnvironment.resolveForUser(store.getLoginId(), store.getApiBaseUrl()).trimEnd('/')
    }

    @SuppressLint("SetJavaScriptEnabled", "JavascriptInterface")
    fun attach(
        web: WebView,
        tab: String,
        onCopy: ((String) -> Unit)? = null,
        pickFiles: ((android.webkit.ValueCallback<Array<Uri>>, String) -> Boolean)? = null,
    ) = attachPath(web, "/m/quote?tab=$tab&app=1", onCopy, pickFiles)

    /** 우리 주소의 아무 화면(앞에 / 붙은 경로)을 로그인된 채로 연다 */
    @SuppressLint("SetJavaScriptEnabled", "JavascriptInterface")
    fun attachPath(
        web: WebView,
        path: String,
        onCopy: ((String) -> Unit)? = null,
        /** 웹의 「사진 넣기」 같은 파일 고르기 — (돌려줄 곳, 고를 종류) → 열었으면 true */
        pickFiles: ((android.webkit.ValueCallback<Array<Uri>>, String) -> Boolean)? = null,
        onClose: (() -> Unit)? = null,
    ) {
        val context = web.context
        val base = baseUrl(context)
        val token = TokenStore.get(context).getToken()
        val target = base + path

        web.settings.javaScriptEnabled = true
        web.settings.domStorageEnabled = true
        web.webChromeClient = object : WebChromeClient() {
            override fun onShowFileChooser(
                webView: WebView,
                filePathCallback: android.webkit.ValueCallback<Array<Uri>>,
                fileChooserParams: FileChooserParams,
            ): Boolean {
                val picker = pickFiles ?: return false
                val accept = fileChooserParams.acceptTypes?.firstOrNull { it.isNotBlank() } ?: "*/*"
                return picker(filePathCallback, accept)
            }
        }
        web.addJavascriptInterface(Bridge(context.applicationContext, onCopy, onClose), "CbiseoApp")

        var injected = token.isNullOrBlank()
        web.webViewClient = object : WebViewClient() {
            override fun shouldOverrideUrlLoading(view: WebView, request: WebResourceRequest): Boolean {
                val url = request.url
                return when (url.scheme?.lowercase()) {
                    // 우리 주소만 안에서, 다른 사이트는 휴대폰 브라우저로
                    "http", "https" -> if (url.host == Uri.parse(base).host) false else {
                        try {
                            context.startActivity(Intent(Intent.ACTION_VIEW, url).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
                        } catch (_: ActivityNotFoundException) { }
                        true
                    }
                    "sms", "smsto", "tel", "mailto", "intent" -> {
                        try {
                            context.startActivity(Intent(Intent.ACTION_VIEW, url).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
                        } catch (_: ActivityNotFoundException) { }
                        true
                    }
                    else -> true
                }
            }

            override fun onPageFinished(view: WebView, url: String?) {
                if (!injected) {
                    injected = true
                    val js = "try{localStorage.setItem('sk_admin_token'," + JSONObject.quote(token) + ")}catch(e){};true"
                    view.evaluateJavascript(js) { view.loadUrl(target) }
                    return
                }
                view.evaluateJavascript(COPY_HOOK, null)
            }
        }
        if (token.isNullOrBlank()) {
            web.loadUrl(target)
        } else {
            // 같은 주소(출처)의 빈 쪽을 먼저 열어 저장소에 로그인 정보를 넣는다
            web.loadDataWithBaseURL("$base/", "<html><body></body></html>", "text/html", "utf-8", null)
        }
    }

    /** 뒤로 가기 — 첫 빈 쪽으로는 돌아가지 않는다 */
    fun canGoBack(web: WebView): Boolean = web.canGoBack() && web.copyBackForwardList().currentIndex > 1
}
