package com.skcleantec.telecrm.alerts

import android.content.Context
import android.content.Intent
import android.graphics.Color
import android.os.Bundle
import android.provider.Settings
import android.view.Gravity
import android.view.View
import android.widget.LinearLayout
import android.widget.TextView
import androidx.appcompat.app.AppCompatActivity
import androidx.appcompat.widget.SwitchCompat
import com.skcleantec.telecrm.api.ApiClient
import com.skcleantec.telecrm.auth.TokenStore
import com.skcleantec.telecrm.databinding.ActivityDetailShellBinding
import com.skcleantec.telecrm.miso.MisoWebActivity
import com.skcleantec.telecrm.ui.DetailKit

/**
 * 숨고·미소 알림 설정 — 브랜드마다 어떤 알림을 받을지 켜고 끈다(이 폰에만 저장).
 * 브랜드 목록은 청소비서에 등록된 내 브랜드를 그대로 쓴다(브랜드가 늘면 여기도 늘어난다).
 */
class AlertSettingsActivity : AppCompatActivity() {

    private data class Brand(val id: String, val name: String)

    private lateinit var binding: ActivityDetailShellBinding

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        binding = ActivityDetailShellBinding.inflate(layoutInflater)
        setContentView(binding.root)
        binding.titleText.text = "숨고·미소 알림 설정"
        binding.backButton.setOnClickListener { finish() }
        binding.bottomBar.visibility = View.GONE
        // 아래 막대가 없으므로 스크롤 본문이 시스템 바 위에서 끝나게
        DetailKit.applySystemBars(binding.topBar, binding.scroll)
        binding.content.addView(DetailKit.text(this, "브랜드 불러오는 중…", 13f, Color.parseColor("#5B6475")))
        loadBrands()
    }

    private fun loadBrands() {
        val token = TokenStore.get(this).getToken()
        if (token.isNullOrBlank()) {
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
            runOnUiThread { if (!isDestroyed) render(list, arr == null) }
        }.start()
    }

    private fun render(brands: List<Brand>, failed: Boolean) {
        val c: Context = this
        val content = binding.content
        content.removeAllViews()
        content.addView(
            DetailKit.text(
                c,
                "이 폰에서 받을 알림만 켜 두세요. 다른 마케터 폰에는 영향이 없습니다.\n앱 알림이 폰 설정에서 꺼져 있으면 여기서 켜도 오지 않습니다.",
                12.5f,
                Color.parseColor("#5B6475"),
            ).apply { setPadding(DetailKit.dp(c, 4), 0, DetailKit.dp(c, 4), DetailKit.dp(c, 8)) },
        )
        content.addView(DetailKit.buttonRow(c, DetailKit.button(c, "폰 알림 설정 열기") { openSystemSettings() }))
        if (failed || brands.isEmpty()) {
            content.addView(DetailKit.text(c, "브랜드를 불러오지 못했어요. 인터넷 연결을 확인하고 다시 열어 주세요.", 13f, Color.parseColor("#B42318")))
            return
        }
        addPlatform("숨고", "soomgo", brands)
        if (MisoWebActivity.isAvailable(c)) addPlatform("미소", "miso", brands)
    }

    private fun addPlatform(title: String, platform: String, brands: List<Brand>) {
        val c: Context = this
        val kinds = AlertPrefs.KINDS.filter { it.platform == platform }
        for (b in brands) {
            val card = DetailKit.card(c)
            card.addView(DetailKit.cardHeader(c, "$title · ${b.name}"))
            val key = AlertPrefs.brandKey(b.id, b.name)
            kinds.forEachIndexed { idx, k ->
                if (idx > 0) card.addView(DetailKit.divider(c))
                card.addView(switchRow(k.label, k.hint, AlertPrefs.isOn(c, platform, k.kind, key)) { on ->
                    AlertPrefs.set(c, platform, k.kind, key, on)
                })
            }
            binding.content.addView(card, LinearLayout.LayoutParams(
                LinearLayout.LayoutParams.MATCH_PARENT, LinearLayout.LayoutParams.WRAP_CONTENT,
            ).apply { topMargin = DetailKit.dp(c, 10) })
        }
    }

    private fun switchRow(label: String, hint: String, on: Boolean, onChange: (Boolean) -> Unit): View {
        val c: Context = this
        val row = LinearLayout(c).apply {
            orientation = LinearLayout.HORIZONTAL
            gravity = Gravity.CENTER_VERTICAL
            minimumHeight = DetailKit.dp(c, 52)
            setPadding(DetailKit.dp(c, 12), DetailKit.dp(c, 6), DetailKit.dp(c, 8), DetailKit.dp(c, 6))
        }
        val texts = LinearLayout(c).apply { orientation = LinearLayout.VERTICAL }
        texts.addView(DetailKit.text(c, label, 14f, Color.parseColor("#121828"), bold = true))
        texts.addView(DetailKit.text(c, hint, 11.5f, Color.parseColor("#6B7280")))
        row.addView(texts, LinearLayout.LayoutParams(0, LinearLayout.LayoutParams.WRAP_CONTENT, 1f))
        val sw = SwitchCompat(c).apply {
            isChecked = on
            contentDescription = label
            setOnCheckedChangeListener { _, checked -> onChange(checked) }
        }
        row.addView(sw)
        row.setOnClickListener { sw.toggle() }
        return row
    }

    private fun openSystemSettings() {
        try {
            startActivity(Intent(Settings.ACTION_APP_NOTIFICATION_SETTINGS).putExtra(Settings.EXTRA_APP_PACKAGE, packageName))
        } catch (_: Exception) {
            startActivity(Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, android.net.Uri.parse("package:$packageName")))
        }
    }

    companion object {
        fun intent(c: Context) = Intent(c, AlertSettingsActivity::class.java)
    }
}
