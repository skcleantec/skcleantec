package com.skcleantec.telecrm.soomgo

import android.annotation.SuppressLint
import android.content.Context
import android.content.Intent
import android.graphics.Bitmap
import android.graphics.Color
import android.net.Uri
import android.os.Bundle
import android.os.Handler
import android.os.Looper
import android.view.Gravity
import android.view.View
import android.view.ViewGroup
import android.webkit.CookieManager
import android.webkit.ValueCallback
import android.webkit.WebChromeClient
import android.webkit.WebResourceRequest
import android.webkit.WebView
import android.webkit.WebViewClient
import android.widget.FrameLayout
import android.widget.HorizontalScrollView
import android.widget.LinearLayout
import android.widget.ProgressBar
import android.widget.TextView
import android.widget.Toast
import androidx.activity.OnBackPressedCallback
import androidx.activity.result.contract.ActivityResultContracts
import androidx.appcompat.app.AppCompatActivity
import androidx.core.view.ViewCompat
import androidx.core.view.WindowInsetsCompat
import com.skcleantec.telecrm.api.ApiClient
import com.skcleantec.telecrm.auth.TokenStore
import com.skcleantec.telecrm.ui.CustomerSheets
import com.skcleantec.telecrm.ui.DetailKit
import org.json.JSONObject

/**
 * 숨고 고수 화면을 앱 안에서 연다 — PC 크롬 확장 「청소비서 숨고 연동」과 같은 방식.
 *  - 맨 위 색깔 줄: 지금 어느 브랜드 숨고인지(타나클린 초록·SK클린텍 파랑). 브랜드 단추로 바로 바꾼다.
 *  - 브랜드마다 숨고 로그인(쿠키)을 이 폰 앱 안에만 따로 보관했다가 바꿔 끼운다. 보관본이 없거나 안 살아나면
 *    청소비서에 저장된 그 브랜드 숨고 계정으로 로그인 칸을 채워 로그인한다(비밀번호는 저장하지 않음).
 *  - 고객 방 바로 열기: cbtelecrm://soomgo/room/{채팅방번호}?brand={operatingCompanyId}
 *  - 숨고에 메시지를 대신 보내지 않는다. 「내 문구」는 입력칸에 넣기만 한다.
 */
class SoomgoWebActivity : AppCompatActivity() {

    data class Brand(val id: String, val name: String)

    private lateinit var web: WebView
    private lateinit var progress: ProgressBar
    private lateinit var topBar: LinearLayout
    private lateinit var brandTitle: TextView
    private lateinit var brandChips: LinearLayout
    private lateinit var phraseStrip: LinearLayout
    private lateinit var backLabel: TextView
    private val main = Handler(Looper.getMainLooper())
    private var brands: List<Brand> = emptyList()
    private var current: Brand? = null
    private var pendingRoom: String? = null
    /** 업무·고객 화면에서 「숨고」로 들어온 고객 — 채팅 목록에서 닉네임으로 찾아 방을 연다 */
    private data class FindReq(val nick: String, val name: String, val address: String)
    private var pendingFind: FindReq? = null
    private var finding = false
    /** 업무 화면에서 고객 방을 열고 들어왔으면, 뒤로가기 한 번에 업무로 돌아간다 */
    private var cameFromWork = false
    private var loginTries = 0
    private var switching = false
    private var fileCallback: ValueCallback<Array<Uri>>? = null
    /** 숨고 「👀 견적 읽음」 딱지 — 오토봇이 본 것을 청소비서 서버에서 30초마다 받아 온다 */
    /** 로그인 화면을 거친 브랜드 — 다음 고수 화면에서 그때 로그인된 숨고 계정 번호를 이 브랜드 것으로 기억한다 */
    private var loginFor: String? = null
    /** 계정이 안 맞아 다시 로그인을 한 번 해 본 브랜드 (같은 화면에서 계속 되풀이하지 않게) */
    private val reloginTried = HashSet<String>()
    private var reloginRoom: String? = null
    private var reads: JSONObject? = null
    private var readsBrandId: String? = null
    private var readsPulledAt = 0L
    private var readsLoading = false
    private var resumed = false
    private val readsTick = object : Runnable {
        override fun run() {
            if (!resumed) return
            pullReads()
            pullDone()
            main.postDelayed(this, READS_EVERY_MS)
        }
    }

    private val pickFiles = registerForActivityResult(ActivityResultContracts.GetMultipleContents()) { uris ->
        fileCallback?.onReceiveValue(uris?.toTypedArray() ?: emptyArray())
        fileCallback = null
    }

    @SuppressLint("SetJavaScriptEnabled")
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        title = "숨고"
        val root = LinearLayout(this).apply { orientation = LinearLayout.VERTICAL }
        root.addView(buildTopBar(), LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT))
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
        root.setBackgroundColor(Color.WHITE)
        ViewCompat.setOnApplyWindowInsetsListener(root) { v, insets ->
            val bars = insets.getInsets(WindowInsetsCompat.Type.systemBars() or WindowInsetsCompat.Type.displayCutout())
            val ime = insets.getInsets(WindowInsetsCompat.Type.ime())
            v.setPadding(bars.left, bars.top, bars.right, maxOf(bars.bottom, ime.bottom))
            WindowInsetsCompat.CONSUMED
        }

        val cookies = CookieManager.getInstance()
        cookies.setAcceptCookie(true)
        cookies.setAcceptThirdPartyCookies(web, true)
        web.settings.apply {
            javaScriptEnabled = true
            domStorageEnabled = true
            databaseEnabled = true
            displayZoomControls = false
        }
        // 폰의 자동 채움(저장된 다른 브랜드 아이디·비번)이 로그인 칸을 덮어쓰지 않게
        web.importantForAutofill = View.IMPORTANT_FOR_AUTOFILL_NO_EXCLUDE_DESCENDANTS
        web.webViewClient = object : WebViewClient() {
            override fun shouldOverrideUrlLoading(view: WebView, request: WebResourceRequest): Boolean {
                val uri = request.url
                val host = uri.host ?: ""
                if (uri.scheme == "https" && (host == "soomgo.com" || host.endsWith(".soomgo.com"))) return false
                // 카카오 로그인은 화면 안에서
                if (uri.scheme == "https" && (host.endsWith("kakao.com") || host.endsWith("naver.com"))) return false
                return try {
                    startActivity(Intent(Intent.ACTION_VIEW, uri))
                    true
                } catch (e: Exception) {
                    true
                }
            }

            override fun onPageStarted(view: WebView, url: String?, favicon: Bitmap?) {
                progress.visibility = View.VISIBLE
            }

            override fun onPageFinished(view: WebView, url: String?) {
                progress.visibility = View.GONE
                onLanded(url ?: "")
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
                    pickFiles.launch(fileChooserParams.acceptTypes?.firstOrNull { it.isNotBlank() } ?: "image/*")
                    true
                } catch (e: Exception) {
                    fileCallback = null
                    false
                }
            }
        }
        onBackPressedDispatcher.addCallback(this, object : OnBackPressedCallback(true) {
            override fun handleOnBackPressed() {
                // 업무에서 고객 방으로 들어왔으면 숨고 목록을 거치지 않고 바로 업무로
                if (cameFromWork) {
                    finish()
                    return
                }
                if (web.canGoBack() && (web.url ?: "").contains("/pro/chats/")) web.goBack() else finish()
            }
        })

        pendingRoom = roomFrom(intent)
        pendingFind = findFrom(intent)
        cameFromWork = pendingRoom != null || pendingFind != null
        renderBackLabel()
        val wantBrand = intent?.data?.getQueryParameter("brand") ?: intent?.getStringExtra(EXTRA_BRAND)
        loadBrands(wantBrand)
    }

    // ───────────── 맨 위 브랜드 줄 ─────────────

    private fun buildTopBar(): View {
        topBar = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            setBackgroundColor(Color.parseColor("#475569"))
        }
        val row = LinearLayout(this).apply {
            orientation = LinearLayout.HORIZONTAL
            gravity = Gravity.CENTER_VERTICAL
            setPadding(dp(4), dp(6), dp(8), dp(6))
        }
        backLabel = DetailKit.text(this, "‹", 24f, Color.WHITE).apply {
            setPadding(dp(10), 0, dp(10), dp(2))
            contentDescription = "돌아가기"
            setOnClickListener { finish() }
        }
        row.addView(backLabel)
        brandTitle = DetailKit.text(this, "숨고", 16f, Color.WHITE, bold = true).apply {
            maxLines = 1
            ellipsize = android.text.TextUtils.TruncateAt.END
        }
        row.addView(brandTitle, LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f))
        // 견적보내기 — PC CRM 「견적보내기」와 같음: 이 방 정보 갖고오기 → AI 견적 → 고객에게 보내고 기록
        row.addView(DetailKit.text(this, "견적보내기", 12f, Color.parseColor("#0F172A"), bold = true).apply {
            background = DetailKit.rounded(Color.parseColor("#FDE68A"), 14, this@SoomgoWebActivity)
            setPadding(dp(10), dp(5), dp(10), dp(5))
            contentDescription = "이 고객에게 견적 보내기"
            setOnClickListener { openQuoteSheet() }
        })
        // 상담완료 — 더 상담하지 않아도 되는 고객: 부재·보류에서 상담완료로(전화 목록에서 빠짐), 목록에 「✓ 상담완료」
        row.addView(DetailKit.text(this, "✓ 상담완료", 12f, Color.parseColor("#334155"), bold = true).apply {
            background = DetailKit.rounded(Color.WHITE, 14, this@SoomgoWebActivity)
            setPadding(dp(10), dp(5), dp(10), dp(5))
            contentDescription = "이 고객 상담완료"
            setOnClickListener { onConsultDoneClick() }
        }, LinearLayout.LayoutParams(ViewGroup.LayoutParams.WRAP_CONTENT, ViewGroup.LayoutParams.WRAP_CONTENT).apply { marginStart = dp(6) })
        row.addView(DetailKit.text(this, "새로고침", 12f, Color.WHITE, bold = true).apply {
            setPadding(dp(10), dp(6), dp(6), dp(6))
            setOnClickListener { web.reload() }
        })
        topBar.addView(row)
        brandChips = LinearLayout(this).apply {
            orientation = LinearLayout.HORIZONTAL
            setPadding(dp(10), 0, dp(10), dp(8))
        }
        topBar.addView(HorizontalScrollView(this).apply {
            isHorizontalScrollBarEnabled = false
            addView(brandChips)
        })
        return topBar
    }

    private fun renderBackLabel() {
        if (!::backLabel.isInitialized) return
        if (cameFromWork) {
            backLabel.text = "‹ 업무"
            backLabel.textSize = 14f
            backLabel.setTypeface(backLabel.typeface, android.graphics.Typeface.BOLD)
            backLabel.setPadding(dp(10), dp(4), dp(12), dp(4))
        } else {
            backLabel.text = "‹"
            backLabel.textSize = 24f
        }
    }

    private fun renderBrandBar() {
        val b = current
        val color = colorFor(b)
        topBar.setBackgroundColor(color)
        brandTitle.text = if (b != null) "${b.name} 숨고" else "숨고"
        brandChips.removeAllViews()
        if (brands.size < 2) {
            brandChips.visibility = View.GONE
            return
        }
        brandChips.visibility = View.VISIBLE
        brands.forEachIndexed { i, br ->
            val on = br.id == b?.id
            val chip = DetailKit.text(this, br.name, 12f, if (on) color else Color.WHITE, bold = true).apply {
                gravity = Gravity.CENTER
                setPadding(dp(12), dp(5), dp(12), dp(5))
                background = DetailKit.rounded(if (on) Color.WHITE else Color.TRANSPARENT, 99, context, Color.WHITE)
                setOnClickListener { if (!on && !switching) switchBrand(br) }
            }
            brandChips.addView(chip, LinearLayout.LayoutParams(ViewGroup.LayoutParams.WRAP_CONTENT, ViewGroup.LayoutParams.WRAP_CONTENT).apply {
                if (i > 0) marginStart = dp(6)
            })
        }
    }

    private fun colorFor(b: Brand?): Int {
        val n = b?.name ?: return Color.parseColor("#475569")
        if (n.contains("타나")) return Color.parseColor("#16A34A")
        if (n.contains("SK", ignoreCase = true)) return Color.parseColor("#2563EB")
        val palette = listOf("#2563EB", "#16A34A", "#9333EA", "#EA580C", "#DB2777", "#0D9488")
        return Color.parseColor(palette[Math.floorMod((b.id + n).hashCode(), palette.size)])
    }

    // ───────────── 브랜드 목록·전환 ─────────────

    private fun loadBrands(want: String?) {
        val token = TokenStore.get(this).getToken()
        if (token.isNullOrBlank()) {
            Toast.makeText(this, "앱에 다시 로그인해 주세요", Toast.LENGTH_LONG).show()
            finish()
            return
        }
        val api = ApiClient.fromContext(this)
        Thread {
            val arr = api.myOperatingCompanies(token).getOrNull()
            val list = mutableListOf<Brand>()
            if (arr != null) {
                for (i in 0 until arr.length()) {
                    val o = arr.optJSONObject(i) ?: continue
                    if (o.has("isActive") && !o.optBoolean("isActive", true)) continue
                    val id = DetailKit.str(o, "operatingCompanyId").ifBlank { DetailKit.str(o, "id") }
                    val name = DetailKit.str(o, "displayName").ifBlank { DetailKit.str(o, "name") }
                    if (id.isNotBlank()) list += Brand(id, name.ifBlank { "브랜드" })
                }
            }
            // 작업 범위에서 브랜드를 골라 두었으면 그 브랜드만 — 다른 브랜드 방 링크(알림·텔레그램)로 열 때는 전체를 둔다
            val scopeId = com.skcleantec.telecrm.alerts.WorkScope.brandId(this)
            val scoped = if (scopeId.isNotBlank() && (want.isNullOrBlank() || matchBrand(list, want)?.id == scopeId)) {
                list.filter { it.id == scopeId }.ifEmpty { list }
            } else {
                list
            }
            main.post {
                if (isDestroyed) return@post
                brands = scoped
                val saved = prefs().getString(KEY_CURRENT, null)
                val pick = matchBrand(scoped, want) ?: scoped.firstOrNull { it.id == saved } ?: scoped.firstOrNull()
                if (pick == null) {
                    renderBrandBar()
                    web.loadUrl(CHAT_LIST)
                    return@post
                }
                if (saved != null && saved != pick.id) {
                    // 앱을 닫았다 열었는데 다른 브랜드를 열어야 하면 바꿔 끼운다
                    current = list.firstOrNull { it.id == saved }
                    switchBrand(pick)
                } else {
                    current = pick
                    prefs().edit().putString(KEY_CURRENT, pick.id).apply()
                    renderBrandBar()
                    loadPhrases()
                    web.loadUrl(pendingRoom?.let { roomUrl(it) } ?: CHAT_LIST)
                    pendingRoom = null
                }
            }
        }.start()
    }

    private fun switchBrand(to: Brand) {
        switching = true
        loginTries = 0
        loginFor = null
        reloginRoom = null
        val from = current
        val cm = CookieManager.getInstance()
        // 1) 지금 브랜드 숨고 로그인을 보관 (로그인된 화면일 때만)
        if (from != null && isProUrl(web.url)) saveSession(from.id)
        current = to
        prefs().edit().putString(KEY_CURRENT, to.id).apply()
        renderBrandBar()
        loadPhrases()
        Toast.makeText(this, "${to.name} 숨고로 바꾸는 중…", Toast.LENGTH_SHORT).show()
        // 2) 숨고 쿠키 비우고, 바꿀 브랜드 보관본을 넣는다
        // 숨고 쿠키만 지운다 — removeAllCookies 는 미소 인증까지 지워 미소 방이 다시 인증을 요구했다
        clearSoomgoCookies(cm)
        run {
            val saved = prefs().getString(KEY_SESSION + to.id, null)
            if (!saved.isNullOrBlank()) {
                saved.split(";").map { it.trim() }.filter { it.contains("=") }.forEach { pair ->
                    cm.setCookie(SOOMGO, "$pair; Domain=.soomgo.com; Path=/; Secure")
                }
            }
            cm.flush()
            main.post {
                web.clearCache(false)
                web.evaluateJavascript("try{localStorage.clear();sessionStorage.clear()}catch(e){}", null)
                switching = false
                web.loadUrl(pendingRoom?.let { roomUrl(it) } ?: CHAT_LIST)
                pendingRoom = null
            }
        }
    }

    /** 숨고(soomgo.com) 쿠키만 만료시킨다. 같은 앱의 미소·청소비서 로그인 쿠키는 그대로 둔다 */
    private fun clearSoomgoCookies(cm: CookieManager) {
        // 같은 이름이 경로(/pro 등)·도메인별로 따로 남아 있으면 예전 브랜드 로그인이 살아남는다 — 경로마다 지운다
        val urls = listOf(
            "https://soomgo.com", "https://www.soomgo.com", "https://api.soomgo.com",
            "https://soomgo.com/pro", "https://soomgo.com/pro/chats",
        )
        val paths = listOf("/", "/pro", "/pro/chats")
        for (u in urls) {
            val raw = cm.getCookie(u) ?: continue
            raw.split(";").map { it.trim().substringBefore("=").trim() }.filter { it.isNotBlank() }.distinct().forEach { n ->
                for (p in paths) {
                    cm.setCookie(u, "$n=; Max-Age=0; Path=$p")
                    cm.setCookie(u, "$n=; Max-Age=0; Path=$p; Domain=.soomgo.com")
                    cm.setCookie(u, "$n=; Max-Age=0; Path=$p; Domain=soomgo.com")
                }
            }
        }
        cm.flush()
    }

    private fun saveSession(brandId: String) {
        // 다른 브랜드 계정으로 로그인돼 있으면 이 브랜드 보관본에 넣지 않는다 (타나 칸에 SK 로그인이 들어가던 원인)
        if (accountFits(brandId) != true) return
        val c = CookieManager.getInstance().getCookie(SOOMGO) ?: return
        if (c.isBlank()) return
        prefs().edit().putString(KEY_SESSION + brandId, c).apply()
    }

    /** 화면이 다 열렸을 때 — 로그인 화면이면 자동 로그인, 고수 화면이면 지금 브랜드 로그인으로 보관 */
    private fun onLanded(url: String) {
        val b = current ?: return
        if (isProUrl(url)) {
            loginTries = 0
            if (!switching && !checkAccount(b)) return
            saveSession(b.id)
            pushReads()
            pullReads()
            pullDone()
            if (pendingFind != null && !switching && !finding) {
                val path = Uri.parse(url).path?.trimEnd('/') ?: ""
                if (path == "/pro/chats") runFind() else web.loadUrl(CHAT_LIST)
            }
            return
        }
        if (url.contains("/login") || url.contains("/sign")) {
            loginFor = b.id
            autoLogin(b)
        } else if (url.trimEnd('/') == "https://soomgo.com" || url.startsWith("https://soomgo.com/?")) {
            // 로그인 뒤 숨고 첫 화면에 오면 채팅 목록으로
            if (CookieManager.getInstance().getCookie(SOOMGO)?.contains("authToken") == true) web.loadUrl(CHAT_LIST)
        }
    }

    // ───────────── 숨고 계정 확인 (브랜드마다 숨고 계정 번호를 기억) ─────────────

    /** 지금 숨고에 로그인된 계정 번호 — 숨고 쿠키 ajs_user_id / current_usertype_{번호} */
    private fun soomgoUserId(): String? {
        val c = CookieManager.getInstance().getCookie(SOOMGO) ?: return null
        Regex("(?:^|;\\s*)ajs_user_id=([^;]*)").find(c)?.groupValues?.get(1)?.let { raw ->
            val d = try { java.net.URLDecoder.decode(raw, "UTF-8") } catch (_: Exception) { raw }
            val digits = d.filter { it.isDigit() }
            if (digits.length >= 4) return digits
        }
        return Regex("current_usertype_(\\d{4,})").find(c)?.groupValues?.get(1)
    }

    private fun boundUser(brandId: String): String? = prefs().getString(KEY_USER + brandId, null)

    private fun brandWithUser(uid: String, exceptId: String): Brand? =
        brands.firstOrNull { it.id != exceptId && boundUser(it.id) == uid }

    /** 지금 숨고 로그인이 이 브랜드 계정인가 — true 맞음 / false 다른 브랜드 / null 아직 모름 */
    private fun accountFits(brandId: String): Boolean? {
        val uid = soomgoUserId() ?: return null
        val bound = boundUser(brandId)
        if (bound != null) return bound == uid
        if (brandWithUser(uid, brandId) != null) return false
        return null
    }

    /**
     * 고수 화면에 왔을 때 계정 확인. 맞으면 true.
     * - 방금 이 브랜드로 로그인했으면 그 계정 번호를 이 브랜드 것으로 기억한다.
     * - 다른 브랜드 계정이거나 아직 확인 안 된 보관본이면, 숨고 로그인을 지우고 이 브랜드 계정으로 다시 로그인한다(한 번).
     */
    private fun checkAccount(b: Brand): Boolean {
        val uid = soomgoUserId() ?: return true // 계정 번호를 못 읽으면 예전처럼 둔다
        if (loginFor == b.id) {
            loginFor = null
            val other = brandWithUser(uid, b.id)
            if (other == null) {
                prefs().edit().putString(KEY_USER + b.id, uid).apply()
                reloginTried.remove(b.id)
                reloginRoom?.let { room ->
                    reloginRoom = null
                    if (Uri.parse(web.url ?: "").path?.trimEnd('/') != "/pro/chats/$room") {
                        web.loadUrl(roomUrl(room))
                        return false
                    }
                }
                return true
            }
            Toast.makeText(this, "숨고가 아직 ${other.name} 계정으로 로그인돼 있어요. 숨고에서 로그아웃한 뒤 ${b.name} 계정으로 로그인해 주세요", Toast.LENGTH_LONG).show()
            return false
        }
        if (accountFits(b.id) == true) return true
        if (b.id in reloginTried) {
            val other = brandWithUser(uid, b.id)
            Toast.makeText(this, "숨고가 ${other?.name ?: "다른 브랜드"} 계정으로 로그인돼 있어요. ${b.name} 계정으로 다시 로그인해 주세요", Toast.LENGTH_LONG).show()
            return false
        }
        relogin(b)
        return false
    }

    /** 이 브랜드 숨고 보관본을 버리고 숨고 로그인을 지운 뒤 로그인 화면으로 — 자동 로그인이 이 브랜드 계정을 넣는다 */
    private fun relogin(b: Brand) {
        reloginTried.add(b.id)
        val path = Uri.parse(web.url ?: "").path ?: ""
        reloginRoom = Regex("^/pro/chats/(\\d{4,12})").find(path)?.groupValues?.get(1) ?: reloginRoom
        prefs().edit().remove(KEY_SESSION + b.id).apply()
        Toast.makeText(this, "${b.name} 숨고 계정으로 다시 로그인합니다…", Toast.LENGTH_SHORT).show()
        clearSoomgoCookies(CookieManager.getInstance())
        loginTries = 0
        // loginFor 는 숨고가 실제로 로그인 화면을 보여 줄 때(=로그인이 지워졌을 때) 정한다
        loginFor = null
        web.evaluateJavascript("try{localStorage.clear();sessionStorage.clear()}catch(e){}", null)
        main.post { web.loadUrl(LOGIN_URL) }
    }

    private fun autoLogin(b: Brand) {
        if (loginTries >= 2) {
            Toast.makeText(this, "${b.name} 숨고 자동 로그인이 안 됩니다. 화면에서 직접 로그인해 주세요", Toast.LENGTH_LONG).show()
            return
        }
        loginTries++
        val token = TokenStore.get(this).getToken() ?: return
        val api = ApiClient.fromContext(this)
        Thread {
            val creds = api.soomgoCredentials(token, b.id).getOrNull()
            main.post {
                if (isDestroyed || current?.id != b.id) return@post
                val mode = creds?.optString("loginMode") ?: ""
                val email = creds?.optString("email") ?: ""
                val password = creds?.optString("password") ?: ""
                if (mode == "kakao") {
                    Toast.makeText(this, "${b.name}은(는) 카카오 로그인 — 「카카오로 시작하기」를 눌러 주세요", Toast.LENGTH_LONG).show()
                    return@post
                }
                if (email.isBlank() || password.isBlank()) {
                    Toast.makeText(this, "${b.name} 숨고 계정이 청소비서 설정에 없어요. 직접 로그인해 주세요", Toast.LENGTH_LONG).show()
                    return@post
                }
                web.evaluateJavascript(fillLoginJs(email, password), null)
            }
        }.start()
    }

    /** 숨고 로그인 칸을 지우고 이 브랜드 계정을 넣은 뒤 「이메일 로그인」을 누른다 (PC 확장과 같음) */
    private fun fillLoginJs(email: String, password: String): String = """
(function(email,pw){
  if(window.__cbSgLogin)return;window.__cbSgLogin=true;
  function wait(ms){return new Promise(function(r){setTimeout(r,ms)})}
  function vis(el){if(!el)return false;var r=el.getBoundingClientRect();var s=getComputedStyle(el);return r.width>4&&r.height>4&&s.display!=='none'&&s.visibility!=='hidden';}
  function first(sel){var l=document.querySelectorAll(sel);for(var i=0;i<l.length;i++)if(vis(l[i]))return l[i];return null;}
  var D=Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value');
  // 숨고·폰이 예전 아이디(다른 브랜드)를 미리 채워 두기도 한다 — 싹 지우고 넣은 뒤 정말 들어갔는지 확인
  async function fill(el,v){
    el.setAttribute('autocomplete','off');
    for(var t=0;t<4;t++){
      el.focus();try{el.select()}catch(e){}
      D.set.call(el,'');el.dispatchEvent(new InputEvent('input',{bubbles:true,cancelable:true,inputType:'deleteContentBackward'}));
      await wait(80);
      D.set.call(el,v);el.dispatchEvent(new InputEvent('input',{bubbles:true,cancelable:true,inputType:'insertText',data:v}));
      el.dispatchEvent(new Event('change',{bubbles:true}));el.dispatchEvent(new Event('blur',{bubbles:true}));
      await wait(250);
      if((el.value||'')===v)return true;
    }
    return false;
  }
  var SOCIAL=/네이버|카카오|구글|애플|페이스북|naver|kakao|google|apple|facebook/i;
  async function run(){
    var e=null,p=null;
    for(var n=0;n<20;n++){
      e=first("input#email, input[name='email'], input[type='email'], input[placeholder*='@'], input[placeholder*='이메일']");
      p=first("input#password, input[name='password'], input[type='password']");
      if(e&&p)break;
      if(n===0||n===5){var bs=document.querySelectorAll('button, a');for(var i=0;i<bs.length;i++){var t=(bs[i].textContent||'');
        if(/이메일/.test(t)&&!SOCIAL.test(t)&&vis(bs[i])){bs[i].click();break;}}}
      await wait(400);
    }
    if(!e||!p){window.__cbSgLogin=false;return;}
    await wait(700); // 화면이 다 그려지고 숨고가 예전 아이디를 채우는 걸 기다린 뒤에 넣는다
    if(!(await fill(e,email))){window.__cbSgLogin=false;return;}
    if(!(await fill(p,pw))){window.__cbSgLogin=false;return;}
    await wait(300);
    if((e.value||'')!==email)await fill(e,email);
    if((p.value||'')!==pw)await fill(p,pw);
    var btn=null,bl=document.querySelectorAll('button');
    for(var j=0;j<bl.length;j++){var b=bl[j],l=((b.getAttribute('aria-label')||'')+' '+(b.textContent||'')).trim();if(!vis(b)||b.disabled||SOCIAL.test(l))continue;
      if(l.indexOf('이메일 로그인')>=0||(l.indexOf('로그인')>=0&&b.type==='submit')){btn=b;break;}}
    if(!btn){var f=p.closest('form');var sb=f&&f.querySelector("button[type='submit']");if(sb&&vis(sb)&&!SOCIAL.test(sb.textContent||''))btn=sb;}
    if(btn)btn.click();
    setTimeout(function(){window.__cbSgLogin=false},4000);
  }
  run();
})(${JSONObject.quote(email)},${JSONObject.quote(password)});
""".trimIndent()

    // ───────────── 맨 아래 「내 문구」 줄 ─────────────

    private fun buildPhraseBar(): View {
        val bar = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            setBackgroundColor(Color.WHITE)
        }
        bar.addView(View(this).apply { setBackgroundColor(DetailKit.LINE) }, LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, dp(1)))
        val row = LinearLayout(this).apply {
            orientation = LinearLayout.HORIZONTAL
            gravity = Gravity.CENTER_VERTICAL
            setPadding(dp(10), dp(6), dp(6), dp(6))
        }
        row.addView(DetailKit.text(this, "내 문구", 11f, DetailKit.MUTED, bold = true).apply { setPadding(0, 0, dp(8), 0) })
        phraseStrip = LinearLayout(this).apply { orientation = LinearLayout.HORIZONTAL }
        row.addView(HorizontalScrollView(this).apply {
            isHorizontalScrollBarEnabled = false
            addView(phraseStrip)
        }, LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f))
        bar.addView(row)
        return bar
    }

    private fun loadPhrases() {
        val token = TokenStore.get(this).getToken() ?: return
        val api = ApiClient.fromContext(this)
        Thread {
            val items = CustomerSheets.loadPresets(api, token)
            main.post {
                if (isDestroyed) return@post
                phraseStrip.removeAllViews()
                if (items.isEmpty()) {
                    phraseStrip.addView(DetailKit.text(this, "저장된 문구가 없어요", 11f, DetailKit.MUTED))
                    return@post
                }
                items.forEachIndexed { i, p ->
                    val chip = CustomerSheets.phraseChip(this, i + 1, p.label)
                    chip.setOnClickListener { fillThenPut(p.text, p.label, p.imageCount) }
                    phraseStrip.addView(chip, LinearLayout.LayoutParams(ViewGroup.LayoutParams.WRAP_CONTENT, dp(32)).apply {
                        if (i > 0) marginStart = dp(6)
                    })
                }
            }
        }.start()
    }

    /** 치환코드({닉네임}·{마케터명} …)가 있으면 이 방 고객 이름을 읽어 채운 뒤 넣는다 */
    private fun fillThenPut(text: String, label: String, imageCount: Int) {
        if (!text.contains('{')) {
            putIntoMessageBox(text, label, imageCount)
            return
        }
        runQuoteJob("header", JSONObject(), 4000) { r ->
            val name = r?.optString("name")?.takeIf { it.isNotBlank() && it != "null" }
            val filled = com.skcleantec.telecrm.ui.TelecrmPhrasePlaceholders.fill(this, text, nickname = name)
            putIntoMessageBox(filled.text, label, imageCount, com.skcleantec.telecrm.ui.TelecrmPhrasePlaceholders.leftoverNote(filled.leftover))
        }
    }

    private fun putIntoMessageBox(text: String, label: String, imageCount: Int, extraNote: String = "") {
        val js = """
(function(t){
  var el=document.querySelector('textarea[name="message-input"], textarea.message-input')||document.querySelector('textarea');
  if(!el) return 'none';
  var d=Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype,'value');
  el.focus(); d.set.call(el,t);
  el.dispatchEvent(new InputEvent('input',{bubbles:true,data:t,inputType:'insertText'}));
  el.dispatchEvent(new Event('change',{bubbles:true}));
  return 'ok';
})(${JSONObject.quote(text)})
""".trimIndent()
        web.evaluateJavascript(js) { r ->
            if (r?.contains("ok") == true) {
                val tip = if (imageCount > 0) " · 사진 ${imageCount}장은 직접 첨부해 주세요" else ""
                Toast.makeText(this, "「$label」 넣었어요$tip$extraNote", if (extraNote.isBlank()) Toast.LENGTH_SHORT else Toast.LENGTH_LONG).show()
            } else {
                CustomerSheets.copy(this, text, "채팅방 입력칸을 못 찾아 복사했어요")
            }
        }
    }

    // ───────────── 견적보내기 (채팅방 안) ─────────────

    private val quoteScript: String by lazy {
        try {
            assets.open("soomgo/quote.js").bufferedReader().use { it.readText() }
        } catch (e: Exception) {
            ""
        }
    }
    private val quoteIo = java.util.concurrent.Executors.newSingleThreadExecutor()
    private var quoteJobSeq = 0

    private fun chatIdNow(): String? = Regex("/pro/chats/(\\d+)").find(web.url ?: "")?.groupValues?.get(1)

    /** 화면 안 스크립트에 일을 시키고 결과(JSON)를 기다린다 */
    private fun runQuoteJob(cmd: String, args: JSONObject, timeoutMs: Long, done: (JSONObject?) -> Unit) {
        if (quoteScript.isBlank()) {
            done(JSONObject().put("ok", false).put("error", "견적보내기 기능을 불러오지 못했어요"))
            return
        }
        val id = "q${++quoteJobSeq}"
        web.evaluateJavascript("$quoteScript\n;window.__cbSgRun(${JSONObject.quote(id)}, ${JSONObject.quote(cmd)}, $args);", null)
        val started = System.currentTimeMillis()
        fun poll() {
            if (isDestroyed) return
            web.evaluateJavascript("(function(){return window.__cbSgTake ? window.__cbSgTake(${JSONObject.quote(id)}) : '';})()") { raw ->
                val txt = try {
                    if (raw == null || raw == "null") "" else org.json.JSONArray("[$raw]").optString(0)
                } catch (e: Exception) {
                    ""
                }
                if (txt.isBlank()) {
                    if (System.currentTimeMillis() - started < timeoutMs) main.postDelayed({ poll() }, 300)
                    else done(JSONObject().put("ok", false).put("error", "숨고 화면이 대답하지 않아요"))
                    return@evaluateJavascript
                }
                done(try { JSONObject(txt) } catch (e: Exception) { null })
            }
        }
        main.postDelayed({ poll() }, 400)
    }

    private fun openQuoteSheet() {
        if (chatIdNow() == null) {
            Toast.makeText(this, "고객 채팅방을 연 뒤 눌러 주세요", Toast.LENGTH_SHORT).show()
            return
        }
        com.skcleantec.telecrm.ui.MobileQuoteSheet(this, "soomgo", current?.id, object : com.skcleantec.telecrm.ui.MobileQuoteSheet.Host {
            override fun currentChatId(): String? = chatIdNow()

            override fun extract(done: (JSONObject?) -> Unit) = runQuoteJob("extract", JSONObject(), 45_000, done)

            override fun sendSteps(chatId: String, steps: org.json.JSONArray, done: (ok: Boolean, error: String?) -> Unit) {
                sendQuoteStep(chatId, steps, 0, done)
            }
        }).show()
    }

    /** 글·사진을 차례로 — 하나라도 실패하면 멈춘다 */
    private fun sendQuoteStep(chatId: String, steps: org.json.JSONArray, i: Int, done: (Boolean, String?) -> Unit) {
        if (isDestroyed) return
        if (i >= steps.length()) {
            done(true, null)
            return
        }
        val st = steps.optJSONObject(i)
        val next: (JSONObject?) -> Unit = { r ->
            if (r?.optBoolean("ok") == true) main.postDelayed({ sendQuoteStep(chatId, steps, i + 1, done) }, 500)
            else done(false, r?.optString("error")?.takeIf { it.isNotBlank() } ?: "보내지 못했어요")
        }
        when (st?.optString("type")) {
            "text" -> {
                val text = st.optString("text")
                if (text.isBlank()) sendQuoteStep(chatId, steps, i + 1, done)
                else runQuoteJob("sendText", JSONObject().put("text", text).put("chatId", chatId), 20_000, next)
            }
            "images" -> {
                val urls = st.optJSONArray("urls") ?: org.json.JSONArray()
                if (urls.length() == 0) {
                    sendQuoteStep(chatId, steps, i + 1, done)
                    return
                }
                val api = ApiClient.fromContext(this)
                quoteIo.execute {
                    val files = org.json.JSONArray()
                    var err: String? = null
                    for (k in 0 until urls.length()) {
                        val r = api.downloadBytes(urls.optString(k))
                        val pair = r.getOrNull()
                        if (pair == null) {
                            err = r.exceptionOrNull()?.message ?: "사진을 받지 못했어요"
                            break
                        }
                        val ext = pair.second.substringAfter('/').replace("jpeg", "jpg")
                        files.put(
                            JSONObject()
                                .put("b64", android.util.Base64.encodeToString(pair.first, android.util.Base64.NO_WRAP))
                                .put("type", pair.second)
                                .put("name", "photo_${System.currentTimeMillis()}_$k.$ext"),
                        )
                    }
                    main.post {
                        if (err != null) done(false, err)
                        else runQuoteJob("sendImages", JSONObject().put("files", files).put("chatId", chatId), 60_000, next)
                    }
                }
            }
            else -> sendQuoteStep(chatId, steps, i + 1, done)
        }
    }

    // ───────────── 방 바로 열기 ─────────────

    private val findScript: String by lazy {
        try {
            assets.open("soomgo/find-room.js").bufferedReader().use { it.readText() }
        } catch (e: Exception) {
            ""
        }
    }

    /** 채팅 목록 검색칸에 닉네임을 넣고, 맞는 채팅방이 하나면 그 방을 연다 */
    private fun runFind() {
        val req = pendingFind ?: return
        if (findScript.isBlank()) {
            pendingFind = null
            Toast.makeText(this, "숨고 방 찾기 기능을 불러오지 못했어요", Toast.LENGTH_LONG).show()
            return
        }
        finding = true
        Toast.makeText(this, "숨고에서 「${req.nick.ifBlank { req.name }}」 채팅방을 찾는 중…", Toast.LENGTH_SHORT).show()
        val call = "window.__cbFindRoom(${JSONObject.quote(req.nick)},${JSONObject.quote(req.name)},${JSONObject.quote(req.address)});"
        web.evaluateJavascript("$findScript\n$call", null)
        val started = System.currentTimeMillis()
        fun poll() {
            if (isDestroyed) return
            web.evaluateJavascript("(function(){var r=window.__cbFindRoomResult;return r?JSON.stringify(r):'';})()") { raw ->
                val txt = try {
                    if (raw == null || raw == "null") "" else org.json.JSONArray("[$raw]").optString(0)
                } catch (e: Exception) {
                    ""
                }
                if (txt.isBlank()) {
                    if (System.currentTimeMillis() - started < 25000) main.postDelayed({ poll() }, 400)
                    else {
                        finding = false
                        pendingFind = null
                        Toast.makeText(this, "숨고 채팅방을 찾지 못했어요. 목록에서 직접 골라 주세요", Toast.LENGTH_LONG).show()
                    }
                    return@evaluateJavascript
                }
                finding = false
                pendingFind = null
                val r = try { JSONObject(txt) } catch (e: Exception) { JSONObject() }
                val chatId = r.optString("chatId")
                if (r.optBoolean("ok") && chatId.isNotBlank()) {
                    web.loadUrl(roomUrl(chatId))
                } else {
                    Toast.makeText(this, r.optString("error").ifBlank { "숨고 채팅방을 찾지 못했어요" }, Toast.LENGTH_LONG).show()
                }
            }
        }
        main.postDelayed({ poll() }, 600)
    }

    // ───────────── 「✓ 상담완료」 (맨 위 단추 · 목록 딱지) ─────────────

    private val doneScript: String by lazy {
        try {
            assets.open("soomgo/done-marks.js").bufferedReader().use { it.readText() }
        } catch (_: Exception) {
            ""
        }
    }
    /** 서버에서 상담완료로 확인된 방 + 이 폰에서 방금 누른 방 */
    private val doneIds = mutableSetOf<String>()
    private var donePulling = false

    private fun applyDone() {
        if (doneScript.isBlank() || !isProUrl(web.url)) return
        val arr = org.json.JSONArray()
        doneIds.forEach { arr.put(it) }
        web.evaluateJavascript("$doneScript\nwindow.__cbSoomgoDoneApply($arr);", null)
    }

    /** 보이는 목록 줄의 닉네임으로 청소비서 상태를 묻고, 상담완료인 방에 딱지를 붙인다 */
    private fun pullDone() {
        val b = current ?: return
        if (doneScript.isBlank() || donePulling || switching || !isProUrl(web.url)) return
        val token = TokenStore.get(this).getToken() ?: return
        donePulling = true
        web.evaluateJavascript("$doneScript\n(window.__cbSoomgoListRows ? window.__cbSoomgoListRows() : '[]');") { raw ->
            val rows = try {
                val txt = if (raw == null || raw == "null") "[]" else org.json.JSONArray("[$raw]").optString(0, "[]")
                org.json.JSONArray(txt)
            } catch (_: Exception) {
                org.json.JSONArray()
            }
            if (rows.length() == 0) {
                donePulling = false
                applyDone()
                return@evaluateJavascript
            }
            val api = ApiClient.fromContext(this)
            Thread {
                val got = api.soomgoCustomersLookup(token, rows, b.id).getOrNull()
                main.post {
                    donePulling = false
                    if (isDestroyed || got == null || current?.id != b.id) return@post
                    val list = got.optJSONArray("customers") ?: org.json.JSONArray()
                    val seen = mutableSetOf<String>()
                    val done = mutableSetOf<String>()
                    for (i in 0 until list.length()) {
                        val c = list.optJSONObject(i) ?: continue
                        val id = c.optString("chatId")
                        seen += id
                        if (c.optString("status") == "CONSULT_DONE") done += id
                    }
                    // 이번에 물어본 줄은 서버 답으로 바꾸고, 안 보이는 줄은 그대로 둔다
                    for (i in 0 until rows.length()) {
                        val id = rows.optJSONObject(i)?.optString("chatId") ?: continue
                        if (id !in done) doneIds.remove(id)
                    }
                    doneIds += done
                    applyDone()
                }
            }.start()
        }
    }

    private fun onConsultDoneClick() {
        val chatId = chatIdNow()
        if (chatId == null) {
            Toast.makeText(this, "고객 채팅방을 연 뒤 눌러 주세요", Toast.LENGTH_SHORT).show()
            return
        }
        val undo = chatId in doneIds
        if (undo) {
            android.app.AlertDialog.Builder(this)
                .setTitle("상담완료 되돌리기")
                .setMessage("이 고객을 다시 부재·보류 목록에 올릴까요?")
                .setPositiveButton("되돌리기") { _, _ -> runConsultDone(chatId, true) }
                .setNegativeButton("취소", null)
                .show()
        } else {
            runConsultDone(chatId, false)
        }
    }

    private fun runConsultDone(chatId: String, undo: Boolean) {
        val b = current
        val token = TokenStore.get(this).getToken()
        if (b == null || token == null) return
        Toast.makeText(this, if (undo) "되돌리는 중…" else "상담완료로 저장하는 중…", Toast.LENGTH_SHORT).show()
        runQuoteJob("header", JSONObject(), 4000) { r ->
            val nick = r?.optString("name")?.takeIf { it.isNotBlank() && it != "null" }
                ?.replace(Regex("\\s*(고객님|고객|님)$"), "")?.trim()
            if (nick.isNullOrBlank() || nick.length < 2) {
                Toast.makeText(this, "고객 닉네임을 읽지 못했어요. 잠시 뒤 다시 눌러 주세요", Toast.LENGTH_LONG).show()
                return@runQuoteJob
            }
            val body = JSONObject().put("platform", "soomgo").put("chatId", chatId).put("nickname", nick)
                .put("customerName", nick).put("undo", undo)
            val api = ApiClient.fromContext(this)
            Thread {
                val res = api.chatConsultDone(token, body, b.id)
                main.post {
                    if (isDestroyed) return@post
                    res.onSuccess { j ->
                        if (j.optBoolean("done")) doneIds += chatId else doneIds -= chatId
                        applyDone()
                        Toast.makeText(
                            this,
                            if (undo) "$nick — 상담완료를 되돌렸어요" else "$nick — 상담완료로 정리했어요. 부재·보류 목록에서 빠져요",
                            Toast.LENGTH_LONG,
                        ).show()
                    }.onFailure { e ->
                        Toast.makeText(this, e.message ?: "상담완료로 바꾸지 못했어요", Toast.LENGTH_LONG).show()
                    }
                }
            }.start()
        }
    }

    // ───────────── 「👀 견적 읽음」 딱지 ─────────────

    private val readsScript: String by lazy {
        try {
            assets.open("soomgo/read-marks.js").bufferedReader().use { it.readText() }
        } catch (_: Exception) {
            ""
        }
    }

    private fun pullReads(force: Boolean = false) {
        val b = current ?: return
        if (switching || readsLoading) return
        val now = System.currentTimeMillis()
        if (!force && readsBrandId == b.id && now - readsPulledAt < READS_EVERY_MS - 1_000) return
        val token = TokenStore.get(this).getToken() ?: return
        readsLoading = true
        readsPulledAt = now
        val api = ApiClient.fromContext(this)
        Thread {
            val got = api.soomgoReads(token, b.name).getOrNull()
            main.post {
                readsLoading = false
                if (isDestroyed || got == null || current?.id != b.id) return@post
                reads = got
                readsBrandId = b.id
                pushReads()
            }
        }.start()
    }

    private fun pushReads() {
        if (readsScript.isBlank() || !isProUrl(web.url)) return
        val data = if (readsBrandId != null && readsBrandId == current?.id) reads ?: JSONObject() else JSONObject()
        web.evaluateJavascript("$readsScript\nwindow.__cbSoomgoReadsApply($data);", null)
    }

    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        setIntent(intent)
        val room = roomFrom(intent)
        val find = findFrom(intent)
        if (room == null && find == null) return
        cameFromWork = true
        renderBackLabel()
        val want = intent.data?.getQueryParameter("brand") ?: intent.getStringExtra(EXTRA_BRAND)
        val target = matchBrand(brands, want)
        pendingFind = if (room == null) find else null
        if (target != null && target.id != current?.id) {
            pendingRoom = room
            switchBrand(target)
        } else if (room != null) {
            web.loadUrl(roomUrl(room))
        } else {
            web.loadUrl(CHAT_LIST)
        }
    }

    override fun onResume() {
        super.onResume()
        resumed = true
        main.removeCallbacks(readsTick)
        readsPulledAt = 0L
        main.post(readsTick)
    }

    override fun onPause() {
        super.onPause()
        resumed = false
        main.removeCallbacks(readsTick)
        current?.let { if (isProUrl(web.url)) saveSession(it.id) }
        CookieManager.getInstance().flush()
    }

    override fun onDestroy() {
        main.removeCallbacksAndMessages(null)
        web.destroy()
        super.onDestroy()
    }

    private fun prefs() = getSharedPreferences(PREFS, Context.MODE_PRIVATE)
    private fun dp(v: Int): Int = (v * resources.displayMetrics.density).toInt()

    companion object {
        private const val SOOMGO = "https://soomgo.com"
        private const val CHAT_LIST = "https://soomgo.com/pro/chats"
        private const val PREFS = "soomgo_web"
        private const val KEY_CURRENT = "current_brand"
        private const val KEY_SESSION = "session_"
        private const val READS_EVERY_MS = 30_000L
        private const val KEY_USER = "soomgo_user_"
        private const val LOGIN_URL = "https://soomgo.com/login"
        const val EXTRA_ROOM = "soomgo_room"
        const val EXTRA_BRAND = "soomgo_brand"
        const val EXTRA_NICK = "soomgo_nick"
        const val EXTRA_NAME = "soomgo_name"
        const val EXTRA_ADDR = "soomgo_addr"

        /** 숨고 고객(닉네임)으로 채팅방 열기 — 채팅 목록 검색으로 찾는다 (PC 확장과 같은 규칙) */
        fun openByNickname(context: Context, nickname: String, customerName: String, address: String, brandId: String?) {
            val i = Intent(context, SoomgoWebActivity::class.java)
                .addFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP or Intent.FLAG_ACTIVITY_REORDER_TO_FRONT)
                .putExtra(EXTRA_NICK, nickname)
                .putExtra(EXTRA_NAME, customerName)
                .putExtra(EXTRA_ADDR, address)
            if (!brandId.isNullOrBlank()) i.putExtra(EXTRA_BRAND, brandId)
            if (context !is android.app.Activity) i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
            context.startActivity(i)
        }

        private fun findFrom(intent: Intent?): FindReq? {
            intent ?: return null
            val nick = intent.getStringExtra(EXTRA_NICK)?.trim().orEmpty()
            val name = intent.getStringExtra(EXTRA_NAME)?.trim().orEmpty()
            if (nick.length < 2 && name.length < 2) return null
            return FindReq(nick, name, intent.getStringExtra(EXTRA_ADDR)?.trim().orEmpty())
        }

        /** 링크의 brand — 청소비서 브랜드 id 또는 이름(앞뒤 공백·띄어쓰기·대소문자 무시, 「SK클린텍」=「sk클린텍」) */
        fun matchBrand(list: List<Brand>, want: String?): Brand? {
            val w = want?.trim().orEmpty()
            if (w.isEmpty()) return null
            list.firstOrNull { it.id == w }?.let { return it }
            val key = w.replace(Regex("\\s"), "").lowercase()
            return list.firstOrNull { it.name.replace(Regex("\\s"), "").lowercase() == key }
        }

        fun roomUrl(chatId: String) = "https://soomgo.com/pro/chats/$chatId?from=chatroom"

        fun isProUrl(url: String?): Boolean {
            val u = url ?: return false
            if (!u.startsWith("https://soomgo.com")) return false
            if (u.contains("/login") || u.contains("/sign")) return false
            val path = Uri.parse(u).path ?: ""
            return path.startsWith("/pro") || path.startsWith("/requests")
        }

        fun open(context: Context, chatId: String? = null, brandId: String? = null) {
            val i = Intent(context, SoomgoWebActivity::class.java)
                .addFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP or Intent.FLAG_ACTIVITY_REORDER_TO_FRONT)
            if (!chatId.isNullOrBlank()) i.putExtra(EXTRA_ROOM, chatId)
            if (!brandId.isNullOrBlank()) i.putExtra(EXTRA_BRAND, brandId)
            if (context !is android.app.Activity) i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
            context.startActivity(i)
        }

        /** 앱 내부 호출 또는 cbtelecrm://soomgo/room/{채팅방번호} */
        fun roomFrom(intent: Intent?): String? {
            intent ?: return null
            val fromExtra = intent.getStringExtra(EXTRA_ROOM)
            val fromLink = intent.data?.let { d ->
                if (d.scheme == "cbtelecrm" && d.host == "soomgo") d.pathSegments.getOrNull(1) else null
            }
            return (fromExtra ?: fromLink)?.trim()?.takeIf { Regex("^\\d{4,12}$").matches(it) }
        }
    }
}
