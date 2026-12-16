package com.skcleantec.telecrm.service

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.os.Build
import androidx.core.app.NotificationCompat
import androidx.core.app.NotificationManagerCompat
import com.skcleantec.telecrm.R
import com.skcleantec.telecrm.dispatch.CallDispatchActivity
import com.skcleantec.telecrm.dispatch.TelecrmDispatchPayload
import com.skcleantec.telecrm.incoming.IncomingCallActivity
import com.skcleantec.telecrm.main.MainActivity
import com.skcleantec.telecrm.telephony.CallerInfo
import com.skcleantec.telecrm.ui.TelecrmLookupDetailRenderer
import org.json.JSONObject

object TelecrmNotificationHelper {
    const val CHANNEL_ONGOING = "telecrm_ongoing"
    const val CHANNEL_CALL_DISPATCH = "telecrm_call_dispatch"
    const val CHANNEL_INCOMING_CALL = "telecrm_incoming_call"
    const val CHANNEL_SMS_DISPATCH = "telecrm_sms_dispatch"
    const val CHANNEL_MISSED_CALL = "telecrm_missed_call"
    const val CHANNEL_SOOMGO_READ = "telecrm_soomgo_read"
    const val CHANNEL_MISO_ALERT = "telecrm_miso_alert"

    const val NOTIFICATION_ONGOING = 7001
    const val NOTIFICATION_CALL_BASE = 7100
    const val NOTIFICATION_INCOMING_CALL = 7150
    const val NOTIFICATION_IN_CALL = 7160
    const val NOTIFICATION_OVERLAY_REMINDER = 7170
    const val NOTIFICATION_MISSED_BASE = 7400
    const val NOTIFICATION_SOOMGO_READ_BASE = 7600
    const val NOTIFICATION_MISO_ALERT_BASE = 7700

    fun ensureChannels(context: Context) {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return
        val manager = context.getSystemService(NotificationManager::class.java) ?: return

        manager.createNotificationChannel(
            NotificationChannel(
                CHANNEL_ONGOING,
                context.getString(R.string.notification_channel_ongoing),
                NotificationManager.IMPORTANCE_LOW,
            ).apply {
                description = context.getString(R.string.notification_channel_ongoing_desc)
                setShowBadge(false)
            },
        )

        manager.createNotificationChannel(
            NotificationChannel(
                CHANNEL_CALL_DISPATCH,
                context.getString(R.string.notification_channel_call),
                NotificationManager.IMPORTANCE_HIGH,
            ).apply {
                description = context.getString(R.string.notification_channel_call_desc)
                lockscreenVisibility = Notification.VISIBILITY_PUBLIC
                enableVibration(true)
            },
        )

        manager.createNotificationChannel(
            NotificationChannel(
                CHANNEL_INCOMING_CALL,
                context.getString(R.string.notification_channel_incoming),
                NotificationManager.IMPORTANCE_HIGH,
            ).apply {
                description = context.getString(R.string.notification_channel_incoming_desc)
                lockscreenVisibility = Notification.VISIBILITY_PUBLIC
                enableVibration(true)
            },
        )

        manager.createNotificationChannel(
            NotificationChannel(
                CHANNEL_MISSED_CALL,
                context.getString(R.string.notification_channel_missed),
                NotificationManager.IMPORTANCE_HIGH,
            ).apply {
                description = context.getString(R.string.notification_channel_missed_desc)
                lockscreenVisibility = Notification.VISIBILITY_PRIVATE
                enableVibration(true)
            },
        )

        manager.createNotificationChannel(
            NotificationChannel(
                CHANNEL_SMS_DISPATCH,
                context.getString(R.string.notification_channel_sms),
                NotificationManager.IMPORTANCE_DEFAULT,
            ).apply {
                description = context.getString(R.string.notification_channel_sms_desc)
            },
        )
    }

    fun buildOngoingNotification(
        context: Context,
        connected: Boolean,
        batteryRestricted: Boolean = false,
    ): Notification {
        ensureChannels(context)
        val openApp = PendingIntent.getActivity(
            context,
            0,
            Intent(context, MainActivity::class.java).addFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP),
            pendingIntentFlags(),
        )
        val openBattery = PendingIntent.getActivity(
            context,
            2,
            TelecrmDeviceHints.ignoreBatteryOptimizationsIntent(context),
            pendingIntentFlags(),
        )
        val title = context.getString(R.string.notification_ongoing_title)
        val text = if (batteryRestricted) {
            "배터리 제한 없음 설정이 꺼져 있어 잠금 화면에서 통화 요청을 못 받을 수 있어요 — 눌러서 켜기"
        } else if (connected) {
            context.getString(R.string.notification_ongoing_connected)
        } else {
            context.getString(R.string.notification_ongoing_reconnecting)
        }
        val builder = NotificationCompat.Builder(context, CHANNEL_ONGOING)
            .setSmallIcon(R.drawable.ic_notification_phone)
            .setContentTitle(title)
            .setContentText(text)
            .setOngoing(true)
            .setOnlyAlertOnce(true)
            .setContentIntent(if (batteryRestricted) openBattery else openApp)
            .setCategory(NotificationCompat.CATEGORY_SERVICE)
            .setPriority(NotificationCompat.PRIORITY_LOW)
        if (batteryRestricted) {
            builder.setStyle(NotificationCompat.BigTextStyle().bigText(text))
        }
        return builder.build()
    }

    fun showCallDispatch(context: Context, payload: TelecrmDispatchPayload) {
        ensureChannels(context)
        val digits = payload.phone.filter { it.isDigit() }
        if (digits.length < 4) return

        val notificationId = NOTIFICATION_CALL_BASE + (payload.id?.hashCode()?.and(0xFFFF) ?: digits.hashCode().and(0xFFFF))
        com.skcleantec.telecrm.dispatch.TelecrmDispatchPendingStore.save(context.applicationContext, payload)
        val dispatchIntent = buildCallDispatchIntent(context, payload)

        val fullScreenPending = PendingIntent.getActivity(
            context,
            notificationId,
            dispatchIntent,
            pendingIntentFlags(),
        )

        val contentPending = PendingIntent.getActivity(
            context,
            notificationId + 1,
            dispatchIntent,
            pendingIntentFlags(),
        )

        val builder = NotificationCompat.Builder(context, CHANNEL_CALL_DISPATCH)
            .setSmallIcon(R.drawable.ic_notification_phone)
            .setContentTitle(context.getString(R.string.notification_call_title))
            .setContentText(context.getString(R.string.notification_call_body, formatPhone(digits)))
            .setStyle(NotificationCompat.BigTextStyle().bigText(
                context.getString(R.string.notification_call_body, formatPhone(digits)),
            ))
            .setPriority(NotificationCompat.PRIORITY_MAX)
            .setCategory(NotificationCompat.CATEGORY_CALL)
            .setVisibility(NotificationCompat.VISIBILITY_PUBLIC)
            .setAutoCancel(true)
            .setContentIntent(contentPending)
            .setFullScreenIntent(fullScreenPending, true)

        // 「전체 화면 알림」 허용 여부는 안드로이드 14부터 따로 있다(12·13에서 부르면 앱이 죽는다)
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.UPSIDE_DOWN_CAKE) {
            val nm = context.getSystemService(NotificationManager::class.java)
            if (nm?.canUseFullScreenIntent() != true) {
                builder.setFullScreenIntent(null, false)
            }
        }

        NotificationManagerCompat.from(context).notify(notificationId, builder.build())
    }

    fun showIncomingCall(context: Context, phone: String, lookup: JSONObject?) {
        ensureChannels(context)
        val digits = phone.filter { it.isDigit() }
        if (digits.length < 4) return

        val activityIntent = IncomingCallActivity.intent(context, digits)
        val fullScreenPending = PendingIntent.getActivity(
            context,
            NOTIFICATION_INCOMING_CALL,
            activityIntent,
            pendingIntentFlags(),
        )
        val contentPending = PendingIntent.getActivity(
            context,
            NOTIFICATION_INCOMING_CALL + 1,
            activityIntent,
            pendingIntentFlags(),
        )

        val inq = CallerInfo.latestInquiry(lookup)
        val title = CallerInfo.title(lookup) ?: context.getString(R.string.notification_incoming_title)
        val body = buildIncomingBody(context, digits, lookup, inq)

        val builder = NotificationCompat.Builder(context, CHANNEL_INCOMING_CALL)
            .setSmallIcon(R.drawable.ic_notification_phone)
            .setContentTitle(title)
            .setContentText(body.lines().firstOrNull() ?: body)
            .setStyle(NotificationCompat.BigTextStyle().bigText(body))
            .setPriority(NotificationCompat.PRIORITY_MAX)
            .setCategory(NotificationCompat.CATEGORY_CALL)
            .setVisibility(NotificationCompat.VISIBILITY_PUBLIC)
            .setOngoing(true)
            .setAutoCancel(false)
            .setContentIntent(contentPending)
            .setFullScreenIntent(fullScreenPending, true)

        // 「전체 화면 알림」 허용 여부는 안드로이드 14부터 따로 있다(12·13에서 부르면 앱이 죽는다)
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.UPSIDE_DOWN_CAKE) {
            val nm = context.getSystemService(NotificationManager::class.java)
            if (nm?.canUseFullScreenIntent() != true) {
                builder.setFullScreenIntent(null, false)
            }
        }

        NotificationManagerCompat.from(context).notify(NOTIFICATION_INCOMING_CALL, builder.build())
    }

    fun cancelIncomingCall(context: Context) {
        NotificationManagerCompat.from(context).cancel(NOTIFICATION_INCOMING_CALL)
    }

    /** 전화를 받은 뒤에도 누구와 통화 중인지 보이게 — 상단에 조용히 고정 */
    fun showInCallCustomer(context: Context, phone: String, lookup: JSONObject) {
        ensureChannels(context)
        val digits = phone.filter { it.isDigit() }
        if (digits.length < 4) return
        val title = CallerInfo.title(lookup) ?: return
        val open = PendingIntent.getActivity(
            context,
            NOTIFICATION_IN_CALL,
            Intent(context, MainActivity::class.java).apply {
                flags = Intent.FLAG_ACTIVITY_NEW_TASK or
                    Intent.FLAG_ACTIVITY_SINGLE_TOP or
                    Intent.FLAG_ACTIVITY_CLEAR_TOP
                putExtra(MainActivity.EXTRA_OPEN_INCOMING_PHONE, digits)
            },
            pendingIntentFlags(),
        )
        val inq = CallerInfo.latestInquiry(lookup)
        val summary = inq?.let { TelecrmLookupDetailRenderer.summaryLines(it, lookup).joinToString("\n") }.orEmpty()
        val body = if (summary.isBlank()) formatPhone(digits) else "${formatPhone(digits)}\n$summary"
        val notification = NotificationCompat.Builder(context, CHANNEL_ONGOING)
            .setSmallIcon(R.drawable.ic_notification_phone)
            .setContentTitle(context.getString(R.string.notification_in_call_title, title))
            .setContentText(body.lines().firstOrNull() ?: body)
            .setStyle(NotificationCompat.BigTextStyle().bigText(body))
            .setOngoing(true)
            .setOnlyAlertOnce(true)
            .setPriority(NotificationCompat.PRIORITY_LOW)
            .setCategory(NotificationCompat.CATEGORY_CALL)
            .setContentIntent(open)
            .build()
        NotificationManagerCompat.from(context).notify(NOTIFICATION_IN_CALL, notification)
    }

    fun cancelInCallCustomer(context: Context) {
        NotificationManagerCompat.from(context).cancel(NOTIFICATION_IN_CALL)
    }

    /**
     * 「다른 앱 위에 표시」가 꺼져 있으면 통화가 끝난 뒤 알려 줌 (6시간에 한 번).
     * 누르면 이 앱의 해당 설정 화면으로 바로 이동.
     */
    fun showOverlayPermissionReminder(context: Context) {
        val prefs = context.getSharedPreferences("telecrm_caller_overlay", Context.MODE_PRIVATE)
        val now = System.currentTimeMillis()
        if (now - prefs.getLong("reminder_at", 0L) < 6 * 60 * 60 * 1000L) return
        prefs.edit().putLong("reminder_at", now).apply()
        ensureChannels(context)
        val settings = Intent(
            android.provider.Settings.ACTION_MANAGE_OVERLAY_PERMISSION,
            android.net.Uri.parse("package:${context.packageName}"),
        ).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
        val open = PendingIntent.getActivity(context, NOTIFICATION_OVERLAY_REMINDER, settings, pendingIntentFlags())
        val body = context.getString(R.string.overlay_reminder_body)
        val notification = NotificationCompat.Builder(context, CHANNEL_MISSED_CALL)
            .setSmallIcon(R.drawable.ic_notification_phone)
            .setContentTitle(context.getString(R.string.overlay_reminder_title))
            .setContentText(body)
            .setStyle(NotificationCompat.BigTextStyle().bigText(body))
            .setPriority(NotificationCompat.PRIORITY_HIGH)
            .setAutoCancel(true)
            .setContentIntent(open)
            .build()
        NotificationManagerCompat.from(context).notify(NOTIFICATION_OVERLAY_REMINDER, notification)
    }

    /**
     * 숨고·미소 알림 (오토봇 → 청소비서 서버 → 이 앱 실시간 연결).
     *  - telecrm:alert {platform, kind, brand, brandId, room, title, body}
     *  - telecrm:soomgo-read (예전 서버) = 숨고 견적 읽음
     * 이 폰 알림 설정(숨고·미소 × 종류 × 브랜드)에서 끈 것은 띄우지 않는다.
     * 누르면 숨고는 그 브랜드 숨고 로그인으로 그 방을, 미소는 그 고객 방(없으면 미소 채팅 목록)을 연다.
     */
    fun showAutobotAlert(context: Context, data: JSONObject) {
        val legacyRead = data.optString("type") == "telecrm:soomgo-read"
        val platform = if (legacyRead) "soomgo" else data.optString("platform").trim()
        val kind = if (legacyRead) "read" else data.optString("kind").trim()
        if (platform != "soomgo" && platform != "miso") return
        val brandId = data.optString("brandId").trim().takeIf { it.isNotBlank() }
        val brandName = data.optString("brand").trim()
        // 작업 범위(브랜드·플랫폼)를 정해 두었으면 그 밖의 알림은 띄우지 않는다
        if (!com.skcleantec.telecrm.alerts.WorkScope.allowsPlatform(context, platform) ||
            !com.skcleantec.telecrm.alerts.WorkScope.allowsBrand(context, brandId, brandName)
        ) return
        if (!com.skcleantec.telecrm.alerts.AlertPrefs.isOn(
                context, platform, kind, com.skcleantec.telecrm.alerts.AlertPrefs.brandKey(brandId, brandName),
            )
        ) return
        val room = data.optString("room").trim().takeIf { Regex("^\\d{4,12}$").matches(it) }
        val title = data.optString("title").trim().ifBlank { if (platform == "miso") "미소 알림" else "숨고 알림" }
        val body = data.optString("body").trim()
        val channel = if (platform == "miso") CHANNEL_MISO_ALERT else CHANNEL_SOOMGO_READ
        val manager = context.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            manager.createNotificationChannel(
                NotificationChannel(
                    channel,
                    if (platform == "miso") "미소 알림" else "숨고 알림",
                    NotificationManager.IMPORTANCE_HIGH,
                ).apply { description = "견적요청·견적 읽음·고객 메시지 — 앱 「⋮ → 숨고·미소 알림 설정」에서 고릅니다" },
            )
        }
        val id = (if (platform == "miso") NOTIFICATION_MISO_ALERT_BASE else NOTIFICATION_SOOMGO_READ_BASE) +
            "$kind|${room ?: title}".hashCode().and(0x7FFF)
        val intent = if (platform == "miso") {
            Intent(context, com.skcleantec.telecrm.miso.MisoWebActivity::class.java).apply {
                if (room != null) putExtra(com.skcleantec.telecrm.miso.MisoWebActivity.EXTRA_CUSTOMER_ID, room)
            }
        } else {
            Intent(context, com.skcleantec.telecrm.soomgo.SoomgoWebActivity::class.java).apply {
                if (room != null) putExtra(com.skcleantec.telecrm.soomgo.SoomgoWebActivity.EXTRA_ROOM, room)
                if (brandId != null) putExtra(com.skcleantec.telecrm.soomgo.SoomgoWebActivity.EXTRA_BRAND, brandId)
                else if (brandName.isNotBlank()) putExtra(com.skcleantec.telecrm.soomgo.SoomgoWebActivity.EXTRA_BRAND, brandName)
            }
        }
        intent.flags = Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_SINGLE_TOP or Intent.FLAG_ACTIVITY_REORDER_TO_FRONT
        val open = PendingIntent.getActivity(context, id, intent, pendingIntentFlags())
        val notification = NotificationCompat.Builder(context, channel)
            .setSmallIcon(R.drawable.ic_notification_phone)
            .setContentTitle(title)
            .setContentText(body)
            .setStyle(NotificationCompat.BigTextStyle().bigText(body))
            .setPriority(NotificationCompat.PRIORITY_HIGH)
            .setCategory(NotificationCompat.CATEGORY_MESSAGE)
            .setAutoCancel(true)
            .setContentIntent(open)
            .build()
        try {
            NotificationManagerCompat.from(context).notify(id, notification)
        } catch (_: SecurityException) {
            // 알림 권한이 꺼져 있으면 조용히 넘어간다
        }
    }

    fun showMissedCall(context: Context, phone: String, lookup: JSONObject?) {
        ensureChannels(context)
        val digits = phone.filter { it.isDigit() }
        if (digits.length < 4) return

        val open = PendingIntent.getActivity(
            context,
            NOTIFICATION_MISSED_BASE + digits.hashCode().and(0x7FFF),
            Intent(context, MainActivity::class.java).apply {
                flags = Intent.FLAG_ACTIVITY_NEW_TASK or
                    Intent.FLAG_ACTIVITY_SINGLE_TOP or
                    Intent.FLAG_ACTIVITY_CLEAR_TOP
                putExtra(MainActivity.EXTRA_OPEN_INCOMING_PHONE, digits)
            },
            pendingIntentFlags(),
        )
        val name = CallerInfo.displayName(lookup)
        val title = if (!name.isNullOrBlank()) {
            context.getString(R.string.notification_missed_title_named, name)
        } else {
            context.getString(R.string.notification_missed_title)
        }
        val body = context.getString(R.string.notification_missed_body, formatPhone(digits))
        val notification = NotificationCompat.Builder(context, CHANNEL_MISSED_CALL)
            .setSmallIcon(R.drawable.ic_notification_phone)
            .setContentTitle(title)
            .setContentText(body)
            .setStyle(NotificationCompat.BigTextStyle().bigText(body))
            .setPriority(NotificationCompat.PRIORITY_HIGH)
            .setCategory(NotificationCompat.CATEGORY_MISSED_CALL)
            .setAutoCancel(true)
            .setContentIntent(open)
            .build()
        NotificationManagerCompat.from(context).notify(
            NOTIFICATION_MISSED_BASE + digits.hashCode().and(0x7FFF),
            notification,
        )
    }

    private fun buildIncomingBody(
        context: Context,
        digits: String,
        lookup: JSONObject?,
        inq: org.json.JSONObject?,
    ): String {
        val phoneLine = formatPhone(digits)
        if (inq == null || lookup == null) {
            return context.getString(R.string.notification_incoming_body, phoneLine)
        }
        val summary = TelecrmLookupDetailRenderer.summaryLines(inq, lookup).joinToString("\n")
        return if (summary.isBlank()) {
            context.getString(R.string.notification_incoming_body, phoneLine)
        } else {
            "$phoneLine\n$summary"
        }
    }

    fun showPrefillDispatch(context: Context, payload: TelecrmDispatchPayload) {
        ensureChannels(context)
        val digits = payload.phone.filter { it.isDigit() }
        if (digits.length < 4) return

        val openApp = PendingIntent.getActivity(
            context,
            7300,
            MainActivity.prefillIntent(context, payload),
            pendingIntentFlags(),
        )

        context.startActivity(
            MainActivity.prefillIntent(context, payload).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK),
        )

        val notification = NotificationCompat.Builder(context, CHANNEL_ONGOING)
            .setSmallIcon(R.drawable.ic_notification_phone)
            .setContentTitle(context.getString(R.string.notification_prefill_title))
            .setContentText(context.getString(R.string.notification_prefill_body, formatPhone(digits)))
            .setPriority(NotificationCompat.PRIORITY_LOW)
            .setAutoCancel(true)
            .setContentIntent(openApp)
            .build()

        NotificationManagerCompat.from(context).notify(7301, notification)
    }

    fun showSmsDispatch(context: Context, payload: TelecrmDispatchPayload) {
        ensureChannels(context)
        val digits = payload.phone.filter { it.isDigit() }
        if (digits.isEmpty()) return

        com.skcleantec.telecrm.dispatch.TelecrmDispatchPendingStore.save(context.applicationContext, payload)

        val openApp = PendingIntent.getActivity(
            context,
            7200,
            MainActivity.prefillIntent(context, payload),
            pendingIntentFlags(),
        )

        val notification = NotificationCompat.Builder(context, CHANNEL_SMS_DISPATCH)
            .setSmallIcon(R.drawable.ic_notification_phone)
            .setContentTitle(context.getString(R.string.notification_sms_title))
            .setContentText(context.getString(R.string.notification_sms_body, formatPhone(digits)))
            .setPriority(NotificationCompat.PRIORITY_DEFAULT)
            .setAutoCancel(true)
            .setContentIntent(openApp)
            .build()

        NotificationManagerCompat.from(context).notify(7201, notification)
    }

    fun cancelCallNotification(context: Context, dispatchId: String?) {
        val id = NOTIFICATION_CALL_BASE + (dispatchId?.hashCode()?.and(0xFFFF) ?: 0)
        NotificationManagerCompat.from(context).cancel(id)
    }

    private fun buildCallDispatchIntent(context: Context, payload: TelecrmDispatchPayload): Intent {
        val digits = payload.phone.filter { it.isDigit() }
        return Intent(context, CallDispatchActivity::class.java).apply {
            flags = Intent.FLAG_ACTIVITY_NEW_TASK or
                Intent.FLAG_ACTIVITY_CLEAR_TOP or
                Intent.FLAG_ACTIVITY_SINGLE_TOP
            putExtra(CallDispatchActivity.EXTRA_PHONE, digits)
            putExtra(CallDispatchActivity.EXTRA_INQUIRY_ID, payload.inquiryId)
            putExtra(CallDispatchActivity.EXTRA_CUSTOMER_MATCH, payload.customerMatch)
            putExtra(CallDispatchActivity.EXTRA_DISPATCH_ID, payload.id)
            putExtra(CallDispatchActivity.EXTRA_ACTION, payload.action)
        }
    }

    private fun formatPhone(digits: String): String {
        if (digits.length == 11 && digits.startsWith("010")) {
            return "${digits.substring(0, 3)}-${digits.substring(3, 7)}-${digits.substring(7)}"
        }
        return digits
    }

    private fun pendingIntentFlags(): Int {
        val base = PendingIntent.FLAG_UPDATE_CURRENT
        return if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
            base or PendingIntent.FLAG_IMMUTABLE
        } else {
            base
        }
    }
}
