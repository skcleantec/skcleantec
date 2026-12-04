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

        web = WebView(this)
        root.addView(web, LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, 0, 1f))
        setContentView(root)
        DetailKit.applySystemBars(bar, web)
        CrmWeb.attach(web, tab) { android.widget.Toast.makeText(this, "복사했어요", android.widget.Toast.LENGTH_SHORT).show() }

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

        fun open(context: Context, tab: String) {
            context.startActivity(Intent(context, CrmWebActivity::class.java).putExtra(EXTRA_TAB, tab))
        }
    }
}
