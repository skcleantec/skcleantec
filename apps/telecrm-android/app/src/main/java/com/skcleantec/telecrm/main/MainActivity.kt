package com.skcleantec.telecrm.main

import android.Manifest
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.os.Build
import android.os.Bundle
import android.view.Gravity
import android.view.View
import android.widget.TextView
import androidx.appcompat.app.AppCompatActivity
import androidx.constraintlayout.widget.ConstraintLayout
import androidx.core.app.ActivityCompat
import androidx.core.net.toUri
import androidx.core.view.ViewCompat
import androidx.core.view.WindowCompat
import androidx.core.view.WindowInsetsCompat
import com.google.android.material.snackbar.Snackbar
import com.skcleantec.telecrm.R
import com.skcleantec.telecrm.api.ApiClient
import com.skcleantec.telecrm.api.ApiEnvironment
import com.skcleantec.telecrm.auth.LoginActivity
import com.skcleantec.telecrm.auth.TokenStore
import com.skcleantec.telecrm.databinding.ActivityMainBinding
import com.skcleantec.telecrm.dispatch.TelecrmDispatchExecutor
import com.skcleantec.telecrm.dispatch.TelecrmDispatchPayload
import com.skcleantec.telecrm.realtime.AppEventBus
import com.skcleantec.telecrm.service.TelecrmAppState
import com.skcleantec.telecrm.service.TelecrmDeviceHints
import com.skcleantec.telecrm.service.TelecrmRealtimeService
import com.skcleantec.telecrm.setup.SetupRequiredActivity
import com.skcleantec.telecrm.setup.TelecrmRequiredSetup
import com.skcleantec.telecrm.setup.TelecrmSetupKind
import com.skcleantec.telecrm.telephony.CallLogReader
import com.skcleantec.telecrm.telephony.CallLogSync
import com.skcleantec.telecrm.telephony.CallReturnMonitor
import com.skcleantec.telecrm.telephony.IncomingCallMonitor
import com.skcleantec.telecrm.telephony.TelecrmCallHelper
import com.skcleantec.telecrm.ui.AppVersion
import com.skcleantec.telecrm.update.TelecrmApkInstall
import com.skcleantec.telecrm.update.TelecrmDistribution
import com.skcleantec.telecrm.update.TelecrmStoreUpdate
import com.skcleantec.telecrm.update.TelecrmUpdateCoordinator
import androidx.lifecycle.lifecycleScope
import kotlinx.coroutines.launch

class MainActivity : AppCompatActivity() {
    companion object {
        const val EXTRA_API_BASE_URL = "extra_api_base_url"
        const val EXTRA_JWT = "extra_jwt"
        const val EXTRA_PREFILL_PHONE = "extra_prefill_phone"
        const val EXTRA_PREFILL_INQUIRY_ID = "extra_prefill_inquiry_id"
        const val EXTRA_PREFILL_CUSTOMER_MATCH = "extra_prefill_customer_match"
        const val EXTRA_PREFILL_ACTION = "extra_prefill_action"
        const val EXTRA_OPEN_INCOMING_PHONE = "extra_open_incoming_phone"

        fun prefillIntent(context: Context, payload: TelecrmDispatchPayload): Intent {
            val digits = payload.phone.filter { it.isDigit() }
            return Intent(context, MainActivity::class.java).apply {
                flags = Intent.FLAG_ACTIVITY_NEW_TASK or
                    Intent.FLAG_ACTIVITY_SINGLE_TOP or
                    Intent.FLAG_ACTIVITY_CLEAR_TOP
                putExtra(EXTRA_PREFILL_PHONE, digits)
                putExtra(EXTRA_PREFILL_INQUIRY_ID, payload.inquiryId)
                putExtra(EXTRA_PREFILL_CUSTOMER_MATCH, payload.customerMatch)
                putExtra(EXTRA_PREFILL_ACTION, payload.action)
            }
        }
    }

    private lateinit var binding: ActivityMainBinding
    private var lockScreenBanner: TextView? = null
    private val tokenStore by lazy { TokenStore.get(this) }
    private lateinit var apiBaseUrl: String
    private lateinit var apiClient: ApiClient
    private lateinit var dispatchExecutor: TelecrmDispatchExecutor
    var pendingIncomingPhone: String? = null
        private set

    fun consumePendingIncomingPhone(): String? {
        val phone = pendingIncomingPhone
        pendingIncomingPhone = null
        return phone
    }

    var pendingCallPhone: String? = null
        private set

    fun armPendingCall(phone: String) {
        val digits = phone.filter { it.isDigit() }
        pendingCallPhone = digits.takeIf { it.length >= 4 }
    }

    private val connectionListener: (Boolean) -> Unit = { connected ->
        if (::binding.isInitialized && !isDestroyed) {
            binding.wsStatusChip.text = "● " + getString(
                if (connected) R.string.ws_connected else R.string.ws_disconnected,
            )
            binding.wsStatusChip.setTextColor(
                android.graphics.Color.parseColor(if (connected) "#A7F3D0" else "#FDA4AF"),
            )
        }
    }

    private val toastListener: (AppEventBus.ToastAlert) -> Unit = { alert ->
        if (::binding.isInitialized && !isDestroyed) {
            Snackbar.make(binding.root, "${alert.title}: ${alert.body}", Snackbar.LENGTH_LONG).show()
        }
    }

    private val dispatchListener: (AppEventBus.DispatchPayload) -> Unit = { payload ->
        if (::dispatchExecutor.isInitialized && !isDestroyed) {
            dispatchExecutor.execute(
                TelecrmDispatchPayload(
                    id = payload.id,
                    action = payload.action,
                    phone = payload.phone,
                    body = payload.body,
                    imageUrl = payload.imageUrl,
                    inquiryId = payload.inquiryId,
                    customerMatch = payload.customerMatch,
                ),
            )
        }
    }

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        val token = intent.getStringExtra(EXTRA_JWT) ?: tokenStore.getToken()
        apiBaseUrl = intent.getStringExtra(EXTRA_API_BASE_URL)
            ?: ApiEnvironment.resolveForUser(tokenStore.getLoginId(), tokenStore.getApiBaseUrl())
        if (token.isNullOrBlank()) {
            startActivity(Intent(this, LoginActivity::class.java))
            finish()
            return
        }
        if (mustLeaveForRequiredSetup()) {
            startActivity(SetupRequiredActivity.intent(this))
            finish()
            return
        }
        apiClient = ApiClient(apiBaseUrl)

        binding = ActivityMainBinding.inflate(layoutInflater)
        setContentView(binding.root)
        WindowCompat.setDecorFitsSystemWindows(window, false)
        applyMainWindowInsets()
        dispatchExecutor = TelecrmDispatchExecutor(this, binding, tokenStore, apiClient)

        bindUserHeader()
        requestRuntimePermissions()

        // 새로고침 — 업데이트 확인 + 지금 탭 다시 불러오기
        binding.updateButton.setOnClickListener {
            it.animate().rotationBy(360f).setDuration(500).start()
            com.skcleantec.telecrm.realtime.AppEventBus.emitInboxRefresh()
            TelecrmUpdateCoordinator.checkManually(this, apiBaseUrl)
        }

        // ⋮ 메뉴 — 업데이트 확인 · 필수 설정 · 로그아웃 (앱 버전·서버는 맨 위 줄에 회색으로)
        binding.menuButton.setOnClickListener { anchor ->
            val popup = android.widget.PopupMenu(this, anchor)
            popup.menu.add(0, 1, 0, "업데이트 확인 (${AppVersion.displayLabel(this)})")
            popup.menu.add(0, 2, 1, "필수 설정")
            popup.menu.add(0, 4, 2, "작업 범위·알림 설정 (${com.skcleantec.telecrm.alerts.WorkScope.label(this)})")
            popup.menu.add(0, 3, 3, "로그아웃")
            popup.setOnMenuItemClickListener { item ->
                when (item.itemId) {
                    1 -> TelecrmUpdateCoordinator.checkManually(this, apiBaseUrl)
                    // 필수 설정 모아 보기 — 꺼진 설정을 여기서 바로 켬
                    2 -> startActivity(SetupRequiredActivity.manageIntent(this))
                    3 -> logout()
                    4 -> startActivity(com.skcleantec.telecrm.alerts.AlertSettingsActivity.intent(this))
                }
                true
            }
            popup.show()
        }

        binding.viewPager.adapter = MainPagerAdapter(this)
        binding.viewPager.isUserInputEnabled = false
        binding.viewPager.offscreenPageLimit = 1
        binding.bottomNav.selectedItemId = R.id.nav_dial

        // 「채팅」 탭: 숨고(모든 업체) · 미소(SK클린텍만). 누르면 채팅 화면을 열고 탭 선택은 그대로 둔다
        binding.bottomNav.setOnItemSelectedListener { item ->
            if (item.itemId == R.id.nav_miso) {
                val scopePlatform = com.skcleantec.telecrm.alerts.WorkScope.platform(this)
                if (scopePlatform == "soomgo") {
                    com.skcleantec.telecrm.soomgo.SoomgoWebActivity.open(this)
                } else if (scopePlatform == "miso" && com.skcleantec.telecrm.miso.MisoWebActivity.isAvailable(this)) {
                    com.skcleantec.telecrm.miso.MisoWebActivity.open(this)
                } else if (!com.skcleantec.telecrm.miso.MisoWebActivity.isAvailable(this)) {
                    com.skcleantec.telecrm.soomgo.SoomgoWebActivity.open(this)
                } else {
                    val anchor = binding.bottomNav.findViewById<android.view.View>(R.id.nav_miso) ?: binding.bottomNav
                    android.widget.PopupMenu(this, anchor).apply {
                        menu.add(0, 1, 0, "숨고")
                        menu.add(0, 2, 1, "미소")
                        setOnMenuItemClickListener { m ->
                            if (m.itemId == 1) com.skcleantec.telecrm.soomgo.SoomgoWebActivity.open(this@MainActivity)
                            else com.skcleantec.telecrm.miso.MisoWebActivity.open(this@MainActivity)
                            true
                        }
                    }.show()
                }
                return@setOnItemSelectedListener false
            }
            binding.viewPager.currentItem = when (item.itemId) {
                R.id.nav_dial -> 0
                R.id.nav_incoming -> 1
                R.id.nav_work -> 2
                R.id.nav_messages -> 3
                else -> 0
            }
            true
        }
        captureIncomingPhone(intent)

        binding.root.post {
            TelecrmRealtimeService.start(this@MainActivity)
            syncIncomingCallMonitor()
        }
        AppEventBus.addConnectionListener(connectionListener)
        AppEventBus.addToastListener(toastListener)
        AppEventBus.addDispatchListener(dispatchListener)
        binding.root.post {
            val hadPrefillExtras =
                intent.getStringExtra(EXTRA_PREFILL_PHONE)?.filter { it.isDigit() }?.length ?: 0 >= 4
            handlePrefillIntent(intent)
            if (!hadPrefillExtras) {
                consumePendingDispatchIfNeeded()
            }
        }
    }

    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        setIntent(intent)
        captureIncomingPhone(intent)
        binding.root.post {
            val hadPrefillExtras =
                intent.getStringExtra(EXTRA_PREFILL_PHONE)?.filter { it.isDigit() }?.length ?: 0 >= 4
            handlePrefillIntent(intent)
            if (!hadPrefillExtras) {
                consumePendingDispatchIfNeeded()
            }
        }
    }

    private fun consumePendingDispatchIfNeeded() {
        if (!::dispatchExecutor.isInitialized) return
        val pending = com.skcleantec.telecrm.dispatch.TelecrmDispatchPendingStore.consume(this) ?: return
        dispatchExecutor.execute(pending)
    }

    private fun handlePrefillIntent(intent: Intent?) {
        val source = intent ?: return
        val phone = source.getStringExtra(EXTRA_PREFILL_PHONE)?.filter { it.isDigit() }.orEmpty()
        if (phone.length < 4 || !::dispatchExecutor.isInitialized) return
        val action = source.getStringExtra(EXTRA_PREFILL_ACTION)?.takeIf { it.isNotBlank() } ?: "prefill"
        source.removeExtra(EXTRA_PREFILL_PHONE)
        source.removeExtra(EXTRA_PREFILL_ACTION)
        com.skcleantec.telecrm.dispatch.TelecrmDispatchPendingStore.discard(this)
        dispatchExecutor.execute(
            TelecrmDispatchPayload(
                id = null,
                action = action,
                phone = phone,
                body = null,
                imageUrl = null,
                inquiryId = source.getStringExtra(EXTRA_PREFILL_INQUIRY_ID),
                customerMatch = source.getStringExtra(EXTRA_PREFILL_CUSTOMER_MATCH),
            ),
        )
    }

    override fun onResume() {
        super.onResume()
        com.skcleantec.telecrm.auth.SessionKeeper.renewIfDue(this)
        if (mustLeaveForRequiredSetup()) {
            startActivity(SetupRequiredActivity.intent(this))
            finish()
            return
        }
        refreshLockScreenBanner()
        TelecrmAppState.isMainInForeground = true
        if (CallLogReader.hasCallLogPermission(this)) {
            Thread { CallLogSync.syncRecent(applicationContext, 24) }.start()
        }
        syncIncomingCallMonitor()
        if (::dispatchExecutor.isInitialized) {
            consumePendingDispatchIfNeeded()
        }
        if (::apiBaseUrl.isInitialized) {
            lifecycleScope.launch {
                TelecrmUpdateCoordinator.checkOnMain(this@MainActivity, apiBaseUrl)
            }
        }
    }

    override fun onActivityResult(requestCode: Int, resultCode: Int, data: Intent?) {
        super.onActivityResult(requestCode, resultCode, data)
        if (requestCode == TelecrmStoreUpdate.REQUEST_IMMEDIATE) {
            TelecrmUpdateCoordinator.onPlayUpdateFlowResult(this, resultCode)
            return
        }
        if (requestCode == TelecrmApkInstall.REQUEST_INSTALL_PERMISSION &&
            TelecrmDistribution.sideloadUpdateEnabled
        ) {
            TelecrmUpdateCoordinator.onInstallPermissionResult(this)
        }
    }

    override fun onPause() {
        TelecrmAppState.isMainInForeground = false
        super.onPause()
    }

    override fun onDestroy() {
        AppEventBus.removeConnectionListener(connectionListener)
        AppEventBus.removeToastListener(toastListener)
        AppEventBus.removeDispatchListener(dispatchListener)
        CallReturnMonitor.unwatch()
        super.onDestroy()
    }

    override fun onRequestPermissionsResult(
        requestCode: Int,
        permissions: Array<out String>,
        grantResults: IntArray,
    ) {
        super.onRequestPermissionsResult(requestCode, permissions, grantResults)
        if (requestCode == TelecrmDispatchExecutor.REQUEST_CALL_PHONE &&
            grantResults.isNotEmpty() &&
            grantResults[0] == PackageManager.PERMISSION_GRANTED
        ) {
            TelecrmCallHelper.onCallPermissionGranted(this, pendingCallPhone)
            pendingCallPhone = null
        }
        syncIncomingCallMonitor()
    }

    /** 전화·통화기록·역할처럼 없으면 앱을 쓸 수 없는 항목. 배터리·알림·전체화면은 띠로 알린다. */
    private fun mustLeaveForRequiredSetup(): Boolean {
        return TelecrmRequiredSetup.items(this).any { item ->
            if (item.done) false
            else when (item.kind) {
                TelecrmSetupKind.BATTERY,
                TelecrmSetupKind.FULL_SCREEN,
                TelecrmSetupKind.NOTIFICATION -> false
                else -> true
            }
        }
    }

    private fun lockScreenReceiveBlocked(): Boolean {
        if (!TelecrmDeviceHints.isIgnoringBatteryOptimizations(this)) return true
        if (!TelecrmDeviceHints.areNotificationsEnabled(this)) return true
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.UPSIDE_DOWN_CAKE &&
            !TelecrmDeviceHints.canUseFullScreenIntent(this)
        ) {
            return true
        }
        return false
    }

    private fun refreshLockScreenBanner() {
        if (!::binding.isInitialized) return
        val show = lockScreenReceiveBlocked()
        val banner = lockScreenBanner ?: TextView(this).also { view ->
            view.id = View.generateViewId()
            view.text = "잠금 화면에서 PC 통화를 못 받을 수 있어요 · 필수 설정 열기"
            view.setTextColor(android.graphics.Color.WHITE)
            view.textSize = 13f
            view.maxLines = 2
            view.setBackgroundColor(android.graphics.Color.parseColor("#DC2626"))
            view.gravity = Gravity.CENTER_VERTICAL
            val padH = (14 * resources.displayMetrics.density).toInt()
            val padV = (8 * resources.displayMetrics.density).toInt()
            view.setPadding(padH, padV, padH, padV)
            view.setOnClickListener { startActivity(SetupRequiredActivity.manageIntent(this)) }
            val lp = ConstraintLayout.LayoutParams(0, ConstraintLayout.LayoutParams.WRAP_CONTENT).apply {
                topToBottom = binding.headerBar.id
                startToStart = ConstraintLayout.LayoutParams.PARENT_ID
                endToEnd = ConstraintLayout.LayoutParams.PARENT_ID
            }
            (binding.root as ConstraintLayout).addView(view, lp)
            val pagerLp = binding.viewPager.layoutParams as ConstraintLayout.LayoutParams
            pagerLp.topToBottom = view.id
            binding.viewPager.layoutParams = pagerLp
            lockScreenBanner = view
        }
        banner.visibility = if (show) View.VISIBLE else View.GONE
    }

    private fun syncIncomingCallMonitor() {
        IncomingCallMonitor.restart(applicationContext)
    }

    private fun bindUserHeader() {
        val name = tokenStore.getUserName()?.takeIf { it.isNotBlank() } ?: tokenStore.getLoginId().orEmpty()
        val tenant = tokenStore.getTenantSlug()?.uppercase().orEmpty()
        val host = apiBaseUrl.toUri().host.orEmpty()
        val envLabel = when (ApiEnvironment.presetForUrl(apiBaseUrl)) {
            ApiEnvironment.Preset.PRODUCTION -> "운영"
            ApiEnvironment.Preset.STAGING -> "스테이징"
            else -> "서버"
        }
        binding.userNameText.text = buildString {
            if (name.isNotBlank()) append("${name}님")
            if (tenant.isNotBlank()) append(" · $tenant")
            if (host.isNotBlank()) append(" · $envLabel")
        }.trim().removePrefix("· ")
        binding.appVersionText.text = AppVersion.displayLabel(this)
    }

    private fun applyMainWindowInsets() {
        val baseHeaderPadTop = resources.getDimensionPixelSize(R.dimen.telecrm_header_padding_v)
        ViewCompat.setOnApplyWindowInsetsListener(binding.headerBar) { view, insets ->
            val top = insets.getInsets(WindowInsetsCompat.Type.statusBars()).top
            view.setPadding(view.paddingLeft, top + baseHeaderPadTop, view.paddingRight, view.paddingBottom)
            insets
        }
        ViewCompat.requestApplyInsets(binding.headerBar)
    }

    private fun requestRuntimePermissions() {
        val needed = mutableListOf<String>()
        if (checkSelfPermission(Manifest.permission.CALL_PHONE) != PackageManager.PERMISSION_GRANTED) {
            needed.add(Manifest.permission.CALL_PHONE)
        }
        if (checkSelfPermission(Manifest.permission.READ_PHONE_STATE) != PackageManager.PERMISSION_GRANTED) {
            needed.add(Manifest.permission.READ_PHONE_STATE)
        }
        if (checkSelfPermission(Manifest.permission.READ_CALL_LOG) != PackageManager.PERMISSION_GRANTED) {
            needed.add(Manifest.permission.READ_CALL_LOG)
        }
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O &&
            checkSelfPermission(Manifest.permission.ANSWER_PHONE_CALLS) != PackageManager.PERMISSION_GRANTED
        ) {
            needed.add(Manifest.permission.ANSWER_PHONE_CALLS)
        }
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O &&
            checkSelfPermission(Manifest.permission.READ_PHONE_NUMBERS) != PackageManager.PERMISSION_GRANTED
        ) {
            needed.add(Manifest.permission.READ_PHONE_NUMBERS)
        }
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU &&
            checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED
        ) {
            needed.add(Manifest.permission.POST_NOTIFICATIONS)
        }
        if (needed.isNotEmpty()) {
            ActivityCompat.requestPermissions(this, needed.toTypedArray(), TelecrmDispatchExecutor.REQUEST_CALL_PHONE)
        }
    }

    private fun captureIncomingPhone(intent: Intent?) {
        val digits = intent?.getStringExtra(EXTRA_OPEN_INCOMING_PHONE)?.filter { it.isDigit() }.orEmpty()
        if (digits.length < 4) return
        pendingIncomingPhone = digits
        intent?.removeExtra(EXTRA_OPEN_INCOMING_PHONE)
        if (::binding.isInitialized) {
            binding.bottomNav.selectedItemId = R.id.nav_incoming
            binding.viewPager.currentItem = 1
        }
    }

    private fun logout() {
        TelecrmRealtimeService.stop(this)
        tokenStore.clearSession()
        startActivity(Intent(this, LoginActivity::class.java))
        finish()
    }
}
