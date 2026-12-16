package com.skcleantec.telecrm.service

import android.app.AlarmManager
import android.app.NotificationManager
import android.app.PendingIntent
import android.app.Service
import android.content.Context
import android.content.Intent
import android.content.pm.ServiceInfo
import android.os.Build
import android.os.IBinder
import android.os.PowerManager
import android.os.SystemClock
import androidx.core.app.ServiceCompat
import androidx.core.content.ContextCompat
import com.skcleantec.telecrm.BuildConfig
import com.skcleantec.telecrm.api.ApiClient
import com.skcleantec.telecrm.api.ApiEnvironment
import com.skcleantec.telecrm.auth.TokenStore
import com.skcleantec.telecrm.realtime.AppEventBus
import com.skcleantec.telecrm.realtime.InboxWebSocketClient
import com.skcleantec.telecrm.telephony.IncomingCallMonitor
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.Job
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.cancel
import kotlinx.coroutines.delay
import kotlinx.coroutines.isActive
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext

/** PC CRM dispatch 수신 — Foreground Service(WebSocket + 폴링) */
class TelecrmRealtimeService : Service() {
    private val scope = CoroutineScope(SupervisorJob() + Dispatchers.Default)
    private val tokenStore by lazy { TokenStore.get(this) }
    private val apiClient by lazy { ApiClient.fromContext(this) }
    private val webSocketClient = InboxWebSocketClient { json ->
        // 알림 한 건이 잘못돼도 앱이 죽어 PC 통화 연결까지 끊기지 않게 — 통화는 따로 먼저 처리한다
        try {
            when (json.optString("type")) {
                "telecrm:dispatch" -> routeDispatchAwake(json)
                "telecrm:soomgo-read", "telecrm:alert" -> TelecrmNotificationHelper.showAutobotAlert(this, json)
                else -> AppEventBus.handlePayload(json)
            }
        } catch (e: Exception) {
            android.util.Log.w("TelecrmRealtime", "message failed: ${json.optString("type")}", e)
        }
    }
    private var pollJob: Job? = null
    private var drainJob: Job? = null
    private var wsConnected = false
    private var sessionToken: String? = null
    private var sessionApiBaseUrl: String? = null
    private var batteryRestricted = false
    private var timeoutHandled = false

    /** WS는 AppEventBus로 이미 emit — 여기서 재emit하면 리스너 무한 루프·ANR */
    private val connectionListener: (Boolean) -> Unit = { connected ->
        wsConnected = connected
        updateOngoingNotification()
        if (connected) scheduleDrain()
    }

    override fun onBind(intent: Intent?): IBinder? = null

    override fun onCreate() {
        super.onCreate()
        isRunning = true
        TelecrmNotificationHelper.ensureChannels(this)
        batteryRestricted = !TelecrmDeviceHints.isIgnoringBatteryOptimizations(this)
        IncomingCallMonitor.restart(this)
        AppEventBus.addConnectionListener(connectionListener)
    }

    /** 화면이 꺼져 있어도 통화 알림을 띄우다 잠들지 않게 — 최대 10초 */
    private fun routeDispatchAwake(json: org.json.JSONObject) {
        var lock: PowerManager.WakeLock? = null
        try {
            val pm = getSystemService(PowerManager::class.java)
            lock = pm?.newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "telecrm:dispatch")
            lock?.setReferenceCounted(false)
            lock?.acquire(10_000L)
        } catch (e: Exception) {
            android.util.Log.w("TelecrmRealtime", "wake lock failed", e)
            lock = null
        }
        try {
            TelecrmDispatchRouter.route(this, TelecrmDispatchRouter.fromJson(json))
        } finally {
            try {
                if (lock?.isHeld == true) lock.release()
            } catch (e: Exception) {
                android.util.Log.w("TelecrmRealtime", "wake lock release failed", e)
            }
        }
    }

    override fun onTimeout(startId: Int) {
        recoverFromTimeout(startId)
    }

    override fun onTimeout(startId: Int, fgsType: Int) {
        recoverFromTimeout(startId)
    }

    private fun recoverFromTimeout(startId: Int) {
        if (timeoutHandled) return
        timeoutHandled = true
        try {
            android.util.Log.w("TelecrmRealtime", "foreground service timeout startId=$startId")
            stopSelf()
            scheduleRestart()
        } catch (e: Exception) {
            android.util.Log.w("TelecrmRealtime", "timeout handling failed", e)
        }
    }

    private fun scheduleRestart() {
        try {
            val restart = Intent(applicationContext, TelecrmRealtimeService::class.java).apply {
                action = ACTION_START
            }
            val pending = PendingIntent.getForegroundService(
                applicationContext,
                RESTART_REQUEST,
                restart,
                PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE,
            )
            val alarm = getSystemService(AlarmManager::class.java) ?: return
            val at = SystemClock.elapsedRealtime() + RESTART_DELAY_MS
            try {
                alarm.setExactAndAllowWhileIdle(AlarmManager.ELAPSED_REALTIME_WAKEUP, at, pending)
            } catch (e: Exception) {
                android.util.Log.w("TelecrmRealtime", "exact restart alarm failed", e)
                alarm.setAndAllowWhileIdle(AlarmManager.ELAPSED_REALTIME_WAKEUP, at, pending)
            }
        } catch (e: Exception) {
            android.util.Log.w("TelecrmRealtime", "restart schedule failed", e)
        }
    }

    private fun cancelRestart() {
        try {
            val restart = Intent(applicationContext, TelecrmRealtimeService::class.java).apply {
                action = ACTION_START
            }
            val pending = PendingIntent.getForegroundService(
                applicationContext,
                RESTART_REQUEST,
                restart,
                PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE,
            )
            getSystemService(AlarmManager::class.java)?.cancel(pending)
            pending.cancel()
        } catch (e: Exception) {
            android.util.Log.w("TelecrmRealtime", "cancel restart failed", e)
        }
    }

    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        when (intent?.action) {
            ACTION_STOP -> {
                cancelRestart()
                stopSelf()
                return START_NOT_STICKY
            }
        }

        val token = tokenStore.getToken()
        if (token.isNullOrBlank()) {
            cancelRestart()
            stopSelf()
            return START_NOT_STICKY
        }

        val apiBaseUrl = ApiEnvironment.resolveForUser(tokenStore.getLoginId(), tokenStore.getApiBaseUrl())

        promoteForeground(ongoingNotification())

        val sameSession = sessionToken == token && sessionApiBaseUrl == apiBaseUrl
        if (sameSession) {
            if (!webSocketClient.isConnected()) {
                webSocketClient.connect(token, apiBaseUrl)
            }
            return START_STICKY
        }

        sessionToken = token
        sessionApiBaseUrl = apiBaseUrl
        webSocketClient.connect(token, apiBaseUrl)
        startPolling()
        scheduleDrain()

        return START_STICKY
    }

    override fun onDestroy() {
        isRunning = false
        IncomingCallMonitor.stop(this)
        pollJob?.cancel()
        drainJob?.cancel()
        scope.cancel()
        AppEventBus.removeConnectionListener(connectionListener)
        webSocketClient.disconnect()
        sessionToken = null
        sessionApiBaseUrl = null
        super.onDestroy()
    }

    private fun startPolling() {
        pollJob?.cancel()
        pollJob = scope.launch {
            while (isActive) {
                val interval = if (wsConnected) POLL_INTERVAL_CONNECTED_MS else POLL_INTERVAL_DISCONNECTED_MS
                delay(interval)
                scheduleDrain()
            }
        }
    }

    private fun ongoingNotification(): android.app.Notification {
        batteryRestricted = !TelecrmDeviceHints.isIgnoringBatteryOptimizations(this)
        return TelecrmNotificationHelper.buildOngoingNotification(this, wsConnected, batteryRestricted)
    }

    private fun promoteForeground(notification: android.app.Notification) {
        val id = TelecrmNotificationHelper.NOTIFICATION_ONGOING
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
            try {
                ServiceCompat.startForeground(
                    this,
                    id,
                    notification,
                    ServiceInfo.FOREGROUND_SERVICE_TYPE_REMOTE_MESSAGING,
                )
                return
            } catch (e: Exception) {
                android.util.Log.w("TelecrmRealtime", "startForeground remoteMessaging failed", e)
            }
        }
        try {
            startForeground(id, notification)
        } catch (e: Exception) {
            android.util.Log.w("TelecrmRealtime", "startForeground failed", e)
        }
    }

    private fun updateOngoingNotification() {
        val notification = ongoingNotification()
        val manager = getSystemService(NotificationManager::class.java)
        if (manager != null) {
            manager.notify(TelecrmNotificationHelper.NOTIFICATION_ONGOING, notification)
        } else {
            promoteForeground(notification)
        }
    }

    /** 동시 drain 1건만 — EncryptedSharedPreferences·HTTP 폭주 방지 */
    private fun scheduleDrain() {
        if (drainJob?.isActive == true) return
        drainJob = scope.launch {
            val token = tokenStore.getToken() ?: return@launch
            val result = withContext(Dispatchers.IO) {
                apiClient.fetchPendingMobileDispatches(token)
            }
            result.onSuccess { items ->
                val nonCalls = items.filter { it.action != "call" }
                val latestCall = items.lastOrNull { it.action == "call" }
                val toProcess = nonCalls + listOfNotNull(latestCall)
                toProcess.forEach { item ->
                    TelecrmDispatchRouter.route(
                        this@TelecrmRealtimeService,
                        AppEventBus.DispatchPayload(
                            id = item.id,
                            action = item.action,
                            phone = item.phone,
                            body = item.body,
                            imageUrl = item.imageUrl,
                            inquiryId = item.inquiryId,
                            customerMatch = item.customerMatch,
                            targetUserId = item.targetUserId,
                            broadcastToTenant = false,
                        ),
                    )
                }
            }
        }
    }

    companion object {
        private val ACTION_START = "${BuildConfig.APPLICATION_ID}.action.START_REALTIME"
        private val ACTION_STOP = "${BuildConfig.APPLICATION_ID}.action.STOP_REALTIME"
        private const val POLL_INTERVAL_CONNECTED_MS = 8000L
        private const val POLL_INTERVAL_DISCONNECTED_MS = 5000L
        private const val RESTART_DELAY_MS = 60_000L
        private const val RESTART_REQUEST = 9101

        @Volatile
        var isRunning: Boolean = false
            private set

        fun start(context: Context) {
            val intent = Intent(context, TelecrmRealtimeService::class.java).apply {
                action = ACTION_START
            }
            ContextCompat.startForegroundService(context, intent)
        }

        fun stop(context: Context) {
            context.startService(
                Intent(context, TelecrmRealtimeService::class.java).apply {
                    action = ACTION_STOP
                },
            )
        }
    }
}
