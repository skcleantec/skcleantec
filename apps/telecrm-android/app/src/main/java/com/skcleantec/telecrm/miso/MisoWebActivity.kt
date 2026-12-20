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
import android.widget.LinearLayout
import android.widget.TextView
import android.graphics.Color
import android.view.Gravity
import android.graphics.drawable.GradientDrawable
import com.skcleantec.telecrm.api.ApiClient
import com.skcleantec.telecrm.auth.TokenStore
import com.skcleantec.telecrm.telephony.TelecrmCallHelper
import org.json.JSONArray
import java.util.concurrent.Executors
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

        val root = LinearLayout(this).apply { orientation = LinearLayout.VERTICAL }
        root.addView(buildTopBar(), LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, dp(48)))
        val frame = FrameLayout(this)
        web = WebView(this)
        progress = ProgressBar(this, null, android.R.attr.progressBarStyleHorizontal).apply {
            isIndeterminate = true
            visibility = View.GONE
        }
        frame.addView(web, FrameLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT))
        frame.addView(progress, FrameLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, dp(4)))
        root.addView(frame, LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, 0, 1f))
        root.addView(buildPhraseBar(), LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT))
        setContentView(root)
        // 위쪽 상태 표시줄(안테나·시계)과 아래쪽 시스템 바·키보드에 화면이 가리지 않게 여백을 준다
        androidx.core.view.ViewCompat.setOnApplyWindowInsetsListener(root) { v, insets ->
            val bars = insets.getInsets(
                androidx.core.view.WindowInsetsCompat.Type.systemBars() or androidx.core.view.WindowInsetsCompat.Type.displayCutout(),
            )
            val ime = insets.getInsets(androidx.core.view.WindowInsetsCompat.Type.ime())
            v.setPadding(bars.left, bars.top, bars.right, maxOf(bars.bottom, ime.bottom))
            androidx.core.view.WindowInsetsCompat.CONSUMED
        }
        root.setBackgroundColor(android.graphics.Color.WHITE)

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
                if (goChatIfLanded(url)) return
                if (!isReload && applyMode(isChatUrl(url))) view.reload()
            }

            override fun onPageFinished(view: WebView, url: String?) {
                if (goChatIfLanded(url)) return
                progress.visibility = View.GONE
                injectScripts(url)
                pushMarksToPage()
                if (badges.isNotEmpty()) applyCrmRecords(JSONArray())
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

    // ── 맨 아래 「내 문구」 줄 — 누르면 미소 메시지 입력칸에 바로 들어간다(보내기는 직접) ──────

    private lateinit var phraseStrip: LinearLayout

    private fun buildPhraseBar(): View {
        val c = this
        val bar = LinearLayout(c).apply {
            orientation = LinearLayout.VERTICAL
            setBackgroundColor(android.graphics.Color.WHITE)
        }
        bar.addView(View(c).apply { setBackgroundColor(com.skcleantec.telecrm.ui.DetailKit.LINE) },
            LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, dp(1)))
        val row = LinearLayout(c).apply {
            orientation = LinearLayout.HORIZONTAL
            gravity = android.view.Gravity.CENTER_VERTICAL
            setPadding(dp(10), dp(6), dp(6), dp(6))
        }
        row.addView(com.skcleantec.telecrm.ui.DetailKit.text(c, "내 문구", 11f, com.skcleantec.telecrm.ui.DetailKit.MUTED, bold = true).apply {
            setPadding(0, 0, dp(8), 0)
        })
        phraseStrip = LinearLayout(c).apply { orientation = LinearLayout.HORIZONTAL }
        row.addView(android.widget.HorizontalScrollView(c).apply {
            isHorizontalScrollBarEnabled = false
            isHorizontalFadingEdgeEnabled = true
            setFadingEdgeLength(dp(20))
            addView(phraseStrip)
        }, LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f))
        row.addView(com.skcleantec.telecrm.ui.DetailKit.text(c, "관리", 12f, com.skcleantec.telecrm.ui.DetailKit.BLUE, bold = true).apply {
            setPadding(dp(10), dp(6), dp(4), dp(6))
            setOnClickListener { com.skcleantec.telecrm.crm.CrmWebActivity.open(c, "phrases") }
        })
        bar.addView(row)
        return bar
    }

    private fun loadPhrases() {
        if (!::phraseStrip.isInitialized) return
        val token = TokenStore.get(this).getToken() ?: return
        val api = com.skcleantec.telecrm.api.ApiClient.fromContext(this)
        Thread {
            val items = com.skcleantec.telecrm.ui.CustomerSheets.loadPresets(api, token)
            main.post {
                if (isDestroyed) return@post
                phraseStrip.removeAllViews()
                if (items.isEmpty()) {
                    phraseStrip.addView(com.skcleantec.telecrm.ui.DetailKit.text(this, "저장된 문구가 없어요 — 「관리」에서 만들어요", 11f, com.skcleantec.telecrm.ui.DetailKit.MUTED))
                    return@post
                }
                items.forEachIndexed { i, p ->
                    val chip = com.skcleantec.telecrm.ui.CustomerSheets.phraseChip(this, i + 1, p.label)
                    chip.setOnClickListener { putIntoMessageBox(p, api, token) }
                    phraseStrip.addView(chip, LinearLayout.LayoutParams(ViewGroup.LayoutParams.WRAP_CONTENT, dp(32)).apply {
                        if (i > 0) marginStart = dp(6)
                    })
                }
            }
        }.start()
    }

    /** 미소 채팅방 메시지 칸에 글을 넣는다(이미 쓴 글이 있으면 다음 줄에). 보내지는 않는다 */
    private fun putIntoMessageBox(p: com.skcleantec.telecrm.ui.CustomerSheets.Preset, api: com.skcleantec.telecrm.api.ApiClient, token: String) {
        val filled = com.skcleantec.telecrm.ui.TelecrmPhrasePlaceholders.fill(this, p.text, nickname = currentRoomName)
        val note = com.skcleantec.telecrm.ui.TelecrmPhrasePlaceholders.leftoverNote(filled.leftover)
        val js = """
(function(t){
  var list=[].slice.call(document.querySelectorAll('textarea, input[type=text], input:not([type]), [contenteditable=true]'))
    .filter(function(e){return e.offsetParent!==null && !e.disabled && !e.readOnly;});
  var el=list.filter(function(e){return /message|메시지|메세지|입력/i.test((e.getAttribute('placeholder')||'')+(e.getAttribute('aria-label')||''));})[0]
    || list.filter(function(e){return e.tagName==='TEXTAREA';}).pop() || list.pop();
  if(!el) return 'none';
  el.focus();
  if(el.isContentEditable){ document.execCommand('insertText', false, t); return 'ok'; }
  var proto=el.tagName==='TEXTAREA'?HTMLTextAreaElement.prototype:HTMLInputElement.prototype;
  var set=Object.getOwnPropertyDescriptor(proto,'value').set;
  var cur=el.value||'';
  set.call(el, cur ? cur.replace(/\s+$/,'')+'
'+t : t);
  el.dispatchEvent(new Event('input',{bubbles:true}));
  el.dispatchEvent(new Event('change',{bubbles:true}));
  try{ el.setSelectionRange(el.value.length, el.value.length); }catch(e){}
  return 'ok';
})(${JSONObject.quote(filled.text)})
""".trimIndent()
        web.evaluateJavascript(js) { r ->
            if (r?.contains("ok") == true) {
                val tip = if (p.imageCount > 0) " · 사진 ${p.imageCount}장은 📎로 첨부해 주세요" else ""
                android.widget.Toast.makeText(this, "「${p.label}」 넣었어요$tip$note", if (note.isBlank()) android.widget.Toast.LENGTH_SHORT else android.widget.Toast.LENGTH_LONG).show()
                Thread { api.markMessagePresetUsed(token, p.id) }.start()
            } else {
                com.skcleantec.telecrm.ui.CustomerSheets.copy(this, filled.text, "메시지 칸을 못 찾아 복사했어요 — 칸을 길게 눌러 붙여 넣어 주세요")
            }
        }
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
        io.shutdownNow()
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
            // 채팅은 폰 폭(device-width) 그대로(viewport 메타는 injectScripts 가 넣음), 그 밖 화면은 PC 폭을 줄여 보인다
            useWideViewPort = true
            loadWithOverviewMode = true
            setSupportZoom(!chat)
            builtInZoomControls = !chat
        }
        // 로그인·인증 화면은 PC 화면(약 1200px)이 폰 폭에 다 들어오게 작게 시작 (손가락으로 확대 가능)
        if (chat) web.setInitialScale(0) else web.setInitialScale(pageScalePercent())
        return true
    }

    private fun pageScalePercent(): Int {
        val widthDp = resources.displayMetrics.widthPixels / resources.displayMetrics.density
        return ((widthDp / 1200f) * 100f).toInt().coerceIn(20, 100)
    }

    /**
     * 미소 로그인·인증을 마치고 미소 첫 화면(대시보드 등)에 도착하면 바로 채팅으로 보낸다.
     * 로그인·인증 단계 화면이거나 이미 채팅이면 그대로. 한 번 채팅에 들어간 뒤로는 상담사가 고른 화면을 존중한다.
     */
    private var wantChat = true
    private fun goChatIfLanded(url: String?): Boolean {
        if (isChatUrl(url)) {
            wantChat = false
            return false
        }
        if (!wantChat) return false
        val u = Uri.parse(url ?: return false)
        if (u.host != "miso.kr" || u.path?.startsWith("/partner-web") != true) return false
        val path = (u.path ?: "").lowercase()
        val authStep = AUTH_WORDS.any { path.contains(it) }
        if (authStep) return false
        wantChat = false
        main.post { web.loadUrl(START_URL) }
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
            // 채팅 화면은 폰 폭(device-width) 그대로, 확대·축소 없이 1:1 로 그린다 — 가상 폭(480px)으로 줄여 보이던 방식은
            // 배율이 어긋나 오른쪽이 잘리는 일이 있었다. 폭에 맞추는 일은 CSS(app-extra.css)가 맡는다.
            .append("(function(){var m=document.querySelector('meta[name=viewport]');if(!m){m=document.createElement('meta');m.name='viewport';document.head.appendChild(m);}")
            .append("var c='width=device-width, initial-scale=1, minimum-scale=1, maximum-scale=1, user-scalable=no';if(m.content!==c)m.content=c;})();\n;\n")
            .append(readAsset("miso/app-shim.js")).append("\n;\n")
            .append("(function(){if(document.getElementById('cb-app-css'))return;var s=document.createElement('style');s.id='cb-app-css';s.textContent=")
            .append(JSONObject.quote(css)).append(";document.documentElement.appendChild(s);})();\n;\n")
            // CSS(body zoom) 를 입힌 뒤 화면 높이를 다시 잰다
            .append("window.__cbSetVh && window.__cbSetVh();\n;\n")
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
            // 미소 목록·방 알림 → 청소비서 저장 상태 딱지, 전화 버튼
            val ev = try {
                JSONObject(json ?: return)
            } catch (e: Exception) {
                return
            }
            main.post { handleMisoEvent(ev) }
        }

        @JavascriptInterface
        fun onMarkPost(json: String?) {
            val item = try {
                JSONObject(json ?: return)
            } catch (e: Exception) {
                return
            }
            main.post { postMark(item) }
        }

        @JavascriptInterface
        fun onResult(reqId: String?, json: String?) {
            if (reqId == "open") main.post { onOpenResult(json) }
            if (reqId?.startsWith("extract:") == true) main.post { onExtractResult(reqId.removePrefix("extract:"), json) }
            // 견적보내기 창이 시킨 일(정보 갖고오기·보내기)의 결과
            if (reqId != null && (reqId.startsWith("qx:") || reqId.startsWith("qs:"))) main.post {
                quoteCallbacks.remove(reqId)?.invoke(
                    try { JSONObject(json ?: "null") } catch (e: Exception) { null },
                )
            }
        }
    }

    // ── 위쪽 줄: ← CRM · 미소 · 📞 전화 ─────────────────────────
    private lateinit var callButton: TextView
    private lateinit var smsButton: TextView
    private lateinit var roomLabel: TextView
    private lateinit var quoteButton: TextView
    private lateinit var doneButton: TextView

    private fun buildTopBar(): View {
        val bar = LinearLayout(this).apply {
            orientation = LinearLayout.HORIZONTAL
            gravity = Gravity.CENTER_VERTICAL
            setBackgroundColor(Color.parseColor("#1E1B4B"))
            setPadding(dp(8), 0, dp(8), 0)
        }
        val back = TextView(this).apply {
            text = "← CRM"
            setTextColor(Color.WHITE)
            textSize = 14f
            setTypeface(typeface, android.graphics.Typeface.BOLD)
            setPadding(dp(10), dp(8), dp(12), dp(8))
            contentDescription = "청소비서 CRM 으로 돌아가기"
            setOnClickListener { finish() }
        }
        roomLabel = TextView(this).apply {
            text = "미소"
            setTextColor(Color.parseColor("#C4B5FD"))
            textSize = 13f
            maxLines = 1
            ellipsize = android.text.TextUtils.TruncateAt.END
        }
        callButton = TextView(this).apply {
            text = "📞 전화"
            setTextColor(Color.WHITE)
            textSize = 13f
            setTypeface(typeface, android.graphics.Typeface.BOLD)
            gravity = Gravity.CENTER
            setPadding(dp(14), dp(6), dp(14), dp(6))
            background = GradientDrawable().apply {
                cornerRadius = dp(16).toFloat()
                setColor(Color.parseColor("#16A34A"))
            }
            visibility = View.GONE
            setOnClickListener { callCurrent() }
        }
        // 문자 — 전화 버튼 왼쪽. 폰 문자 앱을 이 고객 번호로 연다(보내기는 직원이 직접)
        smsButton = TextView(this).apply {
            text = "✉ 문자"
            setTextColor(Color.WHITE)
            textSize = 13f
            setTypeface(typeface, android.graphics.Typeface.BOLD)
            gravity = Gravity.CENTER
            setPadding(dp(12), dp(6), dp(12), dp(6))
            background = GradientDrawable().apply {
                cornerRadius = dp(16).toFloat()
                setColor(Color.parseColor("#2563EB"))
            }
            visibility = View.GONE
            contentDescription = "이 고객에게 문자 보내기"
            setOnClickListener { smsCurrent() }
        }
        // 견적보내기 — PC CRM 「견적보내기」와 같음: 이 방 정보 갖고오기 → AI 견적 → 고객에게 보내고 기록
        quoteButton = TextView(this).apply {
            text = "견적"
            setTextColor(Color.parseColor("#0F172A"))
            textSize = 13f
            setTypeface(typeface, android.graphics.Typeface.BOLD)
            gravity = Gravity.CENTER
            setPadding(dp(12), dp(6), dp(12), dp(6))
            background = GradientDrawable().apply {
                cornerRadius = dp(16).toFloat()
                setColor(Color.parseColor("#FDE68A"))
            }
            visibility = View.GONE
            contentDescription = "이 고객에게 견적 보내기"
            setOnClickListener { openQuoteSheet() }
        }
        // 상담완료 — 더 상담하지 않아도 되는 고객: 부재·보류에서 상담완료로(전화 목록에서 빠짐), 목록에 「✓ 상담완료」
        doneButton = TextView(this).apply {
            text = "✓ 완료"
            setTextColor(Color.parseColor("#334155"))
            textSize = 13f
            setTypeface(typeface, android.graphics.Typeface.BOLD)
            gravity = Gravity.CENTER
            setPadding(dp(10), dp(6), dp(10), dp(6))
            background = GradientDrawable().apply {
                cornerRadius = dp(16).toFloat()
                setColor(Color.WHITE)
            }
            visibility = View.GONE
            contentDescription = "이 고객 상담완료"
            setOnClickListener { onConsultDoneClick() }
        }
        bar.addView(back)
        bar.addView(roomLabel, LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f))
        bar.addView(doneButton, LinearLayout.LayoutParams(ViewGroup.LayoutParams.WRAP_CONTENT, ViewGroup.LayoutParams.WRAP_CONTENT).apply {
            marginEnd = dp(6)
        })
        bar.addView(quoteButton, LinearLayout.LayoutParams(ViewGroup.LayoutParams.WRAP_CONTENT, ViewGroup.LayoutParams.WRAP_CONTENT).apply {
            marginEnd = dp(6)
        })
        bar.addView(smsButton, LinearLayout.LayoutParams(ViewGroup.LayoutParams.WRAP_CONTENT, ViewGroup.LayoutParams.WRAP_CONTENT).apply {
            marginEnd = dp(6)
        })
        bar.addView(callButton)
        return bar
    }

    // ── 청소비서 연동: 목록 딱지(저장 상태·📞) / 지금 방의 전화번호 ─────────────
    private val io = Executors.newSingleThreadExecutor()
    private val tokenStore by lazy { TokenStore.get(this) }
    private val api by lazy { ApiClient.fromContext(this) }
    private val badges = HashMap<String, JSONObject>()
    private val crmPhones = HashMap<String, String>()
    private val misoPhones = HashMap<String, String>()
    private val lookedUpAt = HashMap<String, Long>()
    private var currentRoomId: String? = null
    private var currentRoomName: String? = null

    private fun handleMisoEvent(ev: JSONObject) {
        when (ev.optString("type")) {
            "list" -> {
                val rows = ev.optJSONArray("rows") ?: return
                val ids = (0 until rows.length()).mapNotNull { rows.optJSONObject(it)?.optString("customerId") }
                lookupCrm(ids)
                pullMarks()
            }
            "room" -> {
                val room = ev.optJSONObject("room")
                val id = room?.optString("customerId")?.takeIf { it.isNotBlank() }
                currentRoomId = id
                currentRoomName = room?.optString("title")?.replace(Regex("\\s*고객님\\s*$"), "")?.trim()
                roomLabel.text = if (id == null) listLabel() else "미소 · ${currentRoomName ?: ""} ($id)"
                updateCallButton()
                quoteButton.visibility = if (id != null) View.VISIBLE else View.GONE
                doneButton.visibility = if (id != null) View.VISIBLE else View.GONE
                renderDoneButton()
                if (id != null) {
                    lookupCrm(listOf(id), force = true)
                    // 미소 방의 「전화번호」 칸도 읽는다 (CRM 「정보 갖고오기」와 같은 읽기, 미소에 아무것도 보내지 않음)
                    if (!misoPhones.containsKey(id)) {
                        main.postDelayed({
                            if (currentRoomId == id) {
                                web.evaluateJavascript(
                                    "window.__cbAppCmd && window.__cbAppCmd(${JSONObject.quote("extract:$id")}, 'extract', null)",
                                    null,
                                )
                            }
                        }, 600)
                    }
                }
            }
        }
    }

    private fun onExtractResult(id: String, json: String?) {
        val r = try {
            JSONObject(json ?: return)
        } catch (e: Exception) {
            return
        }
        val phone = r.optString("phone").filter { it.isDigit() }
        if (r.optBoolean("ok") && phone.length >= 8) {
            misoPhones[id] = phone
            if (currentRoomId == id) updateCallButton()
        }
    }

    // ── 견적보내기 (채팅방 안) ─────────────────────────
    private val quoteCallbacks = HashMap<String, (JSONObject?) -> Unit>()
    private var quoteSeq = 0

    /** 미소 화면 스크립트(miso-agent)에 일을 시킨다 — 결과는 Bridge.onResult 로 온다 */
    private fun misoCmd(prefix: String, cmd: String, args: JSONObject?, done: (JSONObject?) -> Unit) {
        val id = "$prefix${++quoteSeq}"
        quoteCallbacks[id] = done
        web.evaluateJavascript(
            "window.__cbAppCmd ? window.__cbAppCmd(${JSONObject.quote(id)}, ${JSONObject.quote(cmd)}, ${args ?: "null"}) : false",
        ) { r ->
            if (r == "false" || r == "null") quoteCallbacks.remove(id)?.invoke(JSONObject().put("ok", false).put("error", "미소 화면이 아직 준비되지 않았어요"))
        }
    }

    private fun openQuoteSheet() {
        val id = currentRoomId
        if (id == null) {
            Toast.makeText(this, "고객 채팅방을 연 뒤 눌러 주세요", Toast.LENGTH_SHORT).show()
            return
        }
        com.skcleantec.telecrm.ui.MobileQuoteSheet(this, "miso", null, object : com.skcleantec.telecrm.ui.MobileQuoteSheet.Host {
            override fun currentChatId(): String? = currentRoomId

            override fun extract(done: (JSONObject?) -> Unit) {
                misoCmd("qx:", "extract", null) { r ->
                    if (r == null || !r.optBoolean("ok")) {
                        done(r)
                        return@misoCmd
                    }
                    // 미소 주문 상세 → 견적창이 읽는 모양으로
                    val od = r.optJSONObject("orderDetail")
                    val layout = od?.optString("roomLayout").orEmpty()
                    val room = Regex("방\\s*(\\d)").find(layout)?.groupValues?.get(1) ?: Regex("^(\\d)").find(layout.trim())?.groupValues?.get(1)
                    val bath = Regex("(?:화장실|욕실|화)\\s*(\\d)").find(layout)?.groupValues?.get(1)
                    val out = JSONObject()
                        .put("ok", true)
                        .put("chatId", r.optString("chatId"))
                        .put("nickname", r.optString("customerName"))
                        .put("phone", r.optString("phone"))
                        .put("pyeong", od?.optString("areaPyung").orEmpty())
                        .put("roomCount", room ?: "")
                        .put("bathroomCount", bath ?: "")
                        .put("buildingType", od?.optString("residenceType").orEmpty())
                        .put("memoText", listOf(r.optString("requestSummary"), layout, od?.optString("serviceTypeDetail").orEmpty(), r.optString("memo"))
                            .filter { it.isNotBlank() && it != "null" }.joinToString("\n"))
                    r.optString("phone").filter { it.isDigit() }.takeIf { it.length >= 8 }?.let { misoPhones[id] = it }
                    done(out)
                }
            }

            override fun sendSteps(chatId: String, steps: org.json.JSONArray, done: (ok: Boolean, error: String?) -> Unit) {
                sendMisoQuoteStep(chatId, steps, 0, 0, done)
            }
        }).show()
    }

    /** 글·사진을 차례로 (사진은 한 장씩) — 하나라도 실패하면 멈춘다 */
    private fun sendMisoQuoteStep(chatId: String, steps: org.json.JSONArray, i: Int, k: Int, done: (Boolean, String?) -> Unit) {
        if (isDestroyed) return
        if (i >= steps.length()) {
            done(true, null)
            return
        }
        val st = steps.optJSONObject(i)
        val fail = { r: JSONObject? -> done(false, r?.optString("error")?.takeIf { it.isNotBlank() } ?: "보내지 못했어요") }
        when (st?.optString("type")) {
            "text" -> {
                val text = st.optString("text")
                if (text.isBlank()) {
                    sendMisoQuoteStep(chatId, steps, i + 1, 0, done)
                    return
                }
                misoCmd("qs:", "sendStep", JSONObject().put("customerId", chatId).put("step", JSONObject().put("type", "text").put("text", text))) { r ->
                    if (r?.optBoolean("ok") == true) main.postDelayed({ sendMisoQuoteStep(chatId, steps, i + 1, 0, done) }, 400) else fail(r)
                }
            }
            "images" -> {
                val urls = st.optJSONArray("urls") ?: org.json.JSONArray()
                if (k >= urls.length()) {
                    sendMisoQuoteStep(chatId, steps, i + 1, 0, done)
                    return
                }
                io.execute {
                    val r = api.downloadBytes(urls.optString(k))
                    main.post {
                        val pair = r.getOrNull()
                        if (pair == null) {
                            done(false, r.exceptionOrNull()?.message ?: "사진을 받지 못했어요")
                            return@post
                        }
                        val step = JSONObject()
                            .put("type", "image")
                            .put("base64", android.util.Base64.encodeToString(pair.first, android.util.Base64.NO_WRAP))
                            .put("mime", pair.second)
                            .put("name", "photo_${System.currentTimeMillis()}.${pair.second.substringAfter('/').replace("jpeg", "jpg")}")
                        misoCmd("qs:", "sendStep", JSONObject().put("customerId", chatId).put("step", step)) { res ->
                            if (res?.optBoolean("ok") == true) main.postDelayed({ sendMisoQuoteStep(chatId, steps, i, k + 1, done) }, 400) else fail(res)
                        }
                    }
                }
            }
            else -> sendMisoQuoteStep(chatId, steps, i + 1, 0, done)
        }
    }

    private fun phoneFor(id: String?): String? = id?.let { crmPhones[it] ?: misoPhones[it] }

    // ── 「✓ 완료」(상담완료) ──
    private val crmStatus = HashMap<String, String>()

    private fun renderDoneButton() {
        if (!::doneButton.isInitialized) return
        val on = crmStatus[currentRoomId] == "CONSULT_DONE"
        doneButton.text = if (on) "✓ 완료됨" else "✓ 완료"
        (doneButton.background as? GradientDrawable)?.setColor(Color.parseColor(if (on) "#CBD5E1" else "#FFFFFF"))
    }

    private fun onConsultDoneClick() {
        val id = currentRoomId ?: return
        val undo = crmStatus[id] == "CONSULT_DONE"
        if (undo) {
            android.app.AlertDialog.Builder(this)
                .setTitle("상담완료 되돌리기")
                .setMessage("이 고객을 다시 부재·보류 목록에 올릴까요?")
                .setPositiveButton("되돌리기") { _, _ -> runConsultDone(id, true) }
                .setNegativeButton("취소", null)
                .show()
        } else {
            runConsultDone(id, false)
        }
    }

    private fun runConsultDone(id: String, undo: Boolean) {
        val token = tokenStore.getToken() ?: return
        val name = currentRoomName
        android.widget.Toast.makeText(this, if (undo) "되돌리는 중…" else "상담완료로 저장하는 중…", android.widget.Toast.LENGTH_SHORT).show()
        io.execute {
            val body = JSONObject().put("platform", "miso").put("chatId", id).put("undo", undo)
            if (!name.isNullOrBlank()) body.put("customerName", name)
            // 미소는 SK클린텍만 — 브랜드를 비우면 서버가 이 마케터의 기본 브랜드로 정한다(목록 딱지 조회와 같음)
            val res = api.chatConsultDone(token, body, null)
            main.post {
                if (isDestroyed) return@post
                res.onSuccess { j ->
                    if (j.optBoolean("done")) crmStatus[id] = "CONSULT_DONE" else crmStatus.remove(id)
                    renderDoneButton()
                    lookupCrm(listOf(id), force = true)
                    val who = name?.takeIf { it.isNotBlank() } ?: "미소 $id"
                    android.widget.Toast.makeText(
                        this,
                        if (undo) "$who — 상담완료를 되돌렸어요" else "$who — 상담완료로 정리했어요. 부재·보류 목록에서 빠져요",
                        android.widget.Toast.LENGTH_LONG,
                    ).show()
                }.onFailure { e ->
                    android.widget.Toast.makeText(this, e.message ?: "상담완료로 바꾸지 못했어요", android.widget.Toast.LENGTH_LONG).show()
                }
            }
        }
    }

    private fun updateCallButton() {
        val v = if (phoneFor(currentRoomId) != null) View.VISIBLE else View.GONE
        callButton.visibility = v
        smsButton.visibility = v
    }

    private fun smsCurrent() {
        val phone = phoneFor(currentRoomId) ?: return
        TelecrmCallHelper.openSms(this, phone)
    }

    private fun callCurrent() {
        val phone = phoneFor(currentRoomId) ?: return
        TelecrmCallHelper.placeCall(this, phone, customerMatch = currentRoomName)
    }

    /** 청소비서에 저장된 미소 고객 상태를 묻고 미소 목록 딱지로 넘긴다 (1분에 한 번씩만) */
    private fun lookupCrm(ids: List<String>, force: Boolean = false) {
        val token = tokenStore.getToken() ?: return
        val now = System.currentTimeMillis()
        val want = ids.filter { Regex("^\\d{5,10}$").matches(it) }.distinct()
            .filter { force || now - (lookedUpAt[it] ?: 0L) > 60_000 }
            .take(50)
        if (want.isEmpty()) return
        want.forEach { lookedUpAt[it] = now }
        io.execute {
            val res = api.misoCustomersLookup(token, want, "")
            val list = res.getOrNull()
            if (list == null) {
                main.post { lookupStatus = "CRM " + shortErr(res.exceptionOrNull()); refreshListLabel() }
                return@execute
            }
            main.post { lookupStatus = null; refreshListLabel() }
            main.post { applyCrmRecords(list) }
        }
    }

    // ── 오토봇 딱지(다른업체고용·계약확정·취소 등) — PC 미소 연동·오토봇과 같은 것을 청소비서 서버를 거쳐 받는다 ──
    private var marksJson: JSONObject? = null
    // 목록 화면 위쪽 줄 점검 표시 — 오토봇 딱지 몇 건을 받았는지 / 어디서 막혔는지
    private var marksStatus: String? = null
    private var lookupStatus: String? = null

    private fun shortErr(e: Throwable?): String {
        val m = e?.message ?: return "실패"
        if (m.endsWith(" 401")) {
            // 토큰이 끝났으면 한 번 연장을 시도하고, 그래도 안 되면 다시 로그인 안내
            com.skcleantec.telecrm.auth.SessionKeeper.renewIfDue(this, force = true) { ok ->
                main.post {
                    if (ok) {
                        lookedUpAt.clear()
                        pullMarks(force = true)
                    } else {
                        marksStatus = "로그인 만료 · 앱에서 다시 로그인해 주세요"
                        lookupStatus = null
                        refreshListLabel()
                    }
                }
            }
            return "로그인 확인 중"
        }
        return m.take(24)
    }

    private fun listLabel(): String =
        listOfNotNull("미소", marksStatus, lookupStatus).joinToString(" · ")

    private fun refreshListLabel() {
        if (currentRoomId == null) roomLabel.text = listLabel()
    }
    private var marksPulledAt = 0L
    private val sentMarks = HashMap<String, String>()
    private val postingMarks = HashSet<String>()

    private fun pullMarks(force: Boolean = false) {
        val token = tokenStore.getToken() ?: return
        val now = System.currentTimeMillis()
        if (!force && now - marksPulledAt < 30_000) return
        marksPulledAt = now
        io.execute {
            val r = api.misoMarks(token, MISO_BRAND)
            val res = r.getOrNull()
            if (res == null) {
                main.post { marksStatus = "딱지 " + shortErr(r.exceptionOrNull()); refreshListLabel() }
                return@execute
            }
            main.post {
                marksStatus = "오토봇 딱지 ${res.length()}건"
                refreshListLabel()
                marksJson = res
                pushMarksToPage()
            }
        }
    }

    private fun pushMarksToPage() {
        val m = marksJson ?: return
        web.evaluateJavascript(
            "window.chrome && chrome.storage && chrome.storage.local.set({cbMisoServerMarks: $m})",
            null,
        )
    }

    private fun postMark(item: JSONObject) {
        val token = tokenStore.getToken() ?: return
        val id = item.optString("id").takeIf { Regex("^\\d{5,10}$").matches(it) } ?: return
        val sig = listOf(item.optBoolean("hired"), item.optBoolean("contract"), item.optString("word", "~"), if (item.has("phone")) item.optBoolean("phone") else "~", item.optString("date", "~")).joinToString("|")
        val clearing = item.has("phone") && !item.optBoolean("phone")
        val cur = marksJson?.optJSONObject(id)
        val serverHasPhone = cur != null && (cur.optBoolean("phone") || cur.optString("kind") == "phone")
        if (sentMarks[id] == sig && !(clearing && serverHasPhone)) return
        if (postingMarks.contains(id)) return
        val onlyPhone = !item.optBoolean("hired") && !item.optBoolean("contract") && !item.has("word") && !item.has("date")
        if (clearing) {
            if (!serverHasPhone) {
                sentMarks[id] = sig
                return
            }
        } else if (onlyPhone) {
            if (cur != null && (cur.optBoolean("phone") || cur.optString("kind") in setOf("hired", "contract", "closed"))) {
                sentMarks[id] = sig
                return
            }
        }
        sentMarks[id] = sig
        postingMarks.add(id)
        io.execute {
            val ok = api.misoMarksPost(token, MISO_BRAND, item).isSuccess
            main.post {
                postingMarks.remove(id)
                if (!ok) {
                    sentMarks.remove(id)
                } else {
                    if (clearing) {
                        val row = marksJson?.optJSONObject(id)
                        if (row != null) {
                            if (row.optString("kind") == "phone") marksJson?.remove(id)
                            else row.put("phone", false)
                        }
                        pushMarksToPage()
                    }
                    pullMarks(force = true)
                }
            }
        }
    }

    private val marksTick = object : Runnable {
        override fun run() {
            pullMarks()
            main.postDelayed(this, 60_000)
        }
    }

    override fun onResume() {
        super.onResume()
        com.skcleantec.telecrm.auth.SessionKeeper.renewIfDue(this)
        loadPhrases() // 문구 관리에서 고친 뒤 돌아오면 다시 읽는다
        main.removeCallbacks(marksTick)
        main.post(marksTick)
    }

    override fun onStop() {
        super.onStop()
        main.removeCallbacks(marksTick)
    }

    private fun applyCrmRecords(list: JSONArray) {
        if (list.length() == 0 && badges.isEmpty()) return
        for (i in 0 until list.length()) {
            val r = list.optJSONObject(i) ?: continue
            val id = r.optString("customerId").takeIf { it.isNotBlank() } ?: continue
            val status = r.optString("status")
            val kind = r.optString("kind")
            val tone = when {
                status == "OTHER_COMPANY_HIRED" -> "hired"
                kind == "inquiry" || status == "RESERVED" -> "contract"
                status == "FULFILLED" || status == "CONSULT_DONE" -> "done"
                status == "ABSENT" || status == "ON_HOLD" || status == "CHAT" -> "warn"
                else -> "crm"
            }
            val label = r.optString("statusLabel").let {
                if (kind == "inquiry") "예약 · $it" else if (status == "CONSULT_DONE") "✓ 상담완료" else it
            }.take(12)
            if (kind != "inquiry") crmStatus[id] = status
            val phone = r.optString("customerPhone").filter { it.isDigit() }
            if (phone.length >= 8) crmPhones[id] = phone
            badges[id] = JSONObject().put("label", label).put("tone", tone).put("phone", phone.length >= 8)
        }
        renderDoneButton()
        val all = JSONObject()
        badges.forEach { (k, v) -> all.put(k, v) }
        web.evaluateJavascript(
            "window.chrome && chrome.storage && chrome.storage.local.set({cbMisoCrmBadges: $all})",
            null,
        )
        updateCallButton()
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
        // 로그인·첫 인증 단계로 보이는 주소 (이 화면들에서는 채팅으로 보내지 않음)
        private val AUTH_WORDS = listOf("login", "signin", "sign-in", "auth", "cert", "verify", "join", "signup", "register", "password", "agree", "terms", "otp")
        const val EXTRA_CUSTOMER_ID = "miso_customer_id"
        // 이 화면은 SK클린텍(업체코드 sk)만 쓴다. 청소비서 저장 상태도 SK클린텍 브랜드로 묻는다.
        const val MISO_TENANT = "sk"
        private const val MISO_BRAND = "sk"

        fun isAvailable(context: Context): Boolean =
            TokenStore.get(context).getTenantSlug()?.trim()?.equals(MISO_TENANT, ignoreCase = true) == true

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
