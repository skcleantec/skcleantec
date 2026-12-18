package com.cbiseo.app.bridge



import android.content.ClipData

import android.content.Context

import android.content.Intent

import android.os.Handler

import android.os.Looper

import android.util.Base64

import android.webkit.JavascriptInterface

import androidx.core.content.FileProvider

import com.cbiseo.app.BuildConfig

import com.cbiseo.app.push.StaffPushRegistrationStatus

import com.cbiseo.app.push.StaffPushTokenCache

import com.cbiseo.app.update.StaffAppUpdateCoordinator



/** WebView JS — client/src/utils/cbiseoNativeApp.ts */

class CbiseoAppBridge(

    private val appContext: Context,

    private val onRequestGoogleLogin: () -> Unit,

    private val onLoginIdDraftChanged: (String) -> Unit = {},

    private val onRequestNotificationPermission: () -> Unit = {},

    private val onRegisterPushToken: () -> Unit = {},

    private val onSyncAuthToken: (String) -> Unit = {},

    private val onNotifyStaffLogout: () -> Unit = {},

    private val onOpenExternalUrl: (String) -> Unit = {},

    private val onOpenNavi: (String, String, String, String) -> Unit = { _, _, _, _ -> },

    private val updateCoordinator: StaffAppUpdateCoordinator? = null,

) {

    private val shareLock = Any()

    private var shareOut: java.io.FileOutputStream? = null

    private var shareTarget: java.io.File? = null

    private var shareMime: String? = null

    private var shareBytes: Long = 0L

    @JavascriptInterface

    fun isNativeApp(): Boolean = true



    @JavascriptInterface

    fun getPlatform(): String = "android"



    @JavascriptInterface

    fun getAppVersionCode(): Int = BuildConfig.VERSION_CODE



    @JavascriptInterface

    fun getAppVersionName(): String = BuildConfig.VERSION_NAME



    /** Play In-App Update 상태 JSON — client/utils/staffAppUpdate.ts */

    @JavascriptInterface

    fun getAppUpdateStatusJson(): String =

        updateCoordinator?.getStatusJson().orEmpty()



    @JavascriptInterface

    fun refreshAppUpdateStatus() {

        Handler(Looper.getMainLooper()).post {

            updateCoordinator?.refreshPlayUpdateStatus(markChecked = false)

        }

    }



    /** flexible(기본) | immediate */

    @JavascriptInterface

    fun startAppUpdate(mode: String) {

        Handler(Looper.getMainLooper()).post {

            updateCoordinator?.requestStartUpdate(mode)

        }

    }



    @JavascriptInterface

    fun completeFlexibleAppUpdate() {

        Handler(Looper.getMainLooper()).post {

            updateCoordinator?.completeFlexibleUpdate()

        }

    }



    @JavascriptInterface

    fun openPlayStore() {

        Handler(Looper.getMainLooper()).post {

            updateCoordinator?.openPlayStore()

        }

    }



    /** 글 공유 창. 카카오톡 등을 고를 수 있다. */

    @JavascriptInterface

    fun shareText(title: String, text: String) {

        val body = text.trim()

        if (body.isEmpty()) return

        val subject = title.trim().ifEmpty { "공유" }

        Handler(Looper.getMainLooper()).post {

            val send = Intent(Intent.ACTION_SEND).apply {

                type = "text/plain"

                putExtra(Intent.EXTRA_SUBJECT, subject)

                putExtra(Intent.EXTRA_TEXT, body)

            }

            val chooser = Intent.createChooser(send, subject).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)

            runCatching { appContext.startActivity(chooser) }

        }

    }



    /** PDF 등 파일 공유. 시작 → 조각(base64) 여러 번 → 끝. 조각은 각각 독립된 base64. */

    @JavascriptInterface

    fun shareFileStart(fileName: String, mimeType: String) {

        synchronized(shareLock) {

            runCatching {

                resetShareLocked()

                val dir = java.io.File(appContext.cacheDir, "shared")

                if (dir.exists()) {

                    dir.listFiles()?.forEach { child -> runCatching { child.delete() } }

                }

                if (!dir.mkdirs() && !dir.isDirectory) return@runCatching

                val file = java.io.File(dir, safeShareName(fileName))

                shareTarget = file

                shareMime = mimeType.trim().ifBlank { null }

                shareBytes = 0L

                shareOut = java.io.FileOutputStream(file)

            }.onFailure { resetShareLocked() }

        }

    }



    @JavascriptInterface

    fun shareFileChunk(base64Chunk: String) {

        synchronized(shareLock) {

            val out = shareOut ?: run {

                resetShareLocked()

                return

            }

            runCatching {

                val bytes = Base64.decode(base64Chunk, Base64.DEFAULT)

                if (shareBytes + bytes.size > MAX_SHARE_BYTES) {

                    resetShareLocked()

                    return@runCatching

                }

                out.write(bytes)

                shareBytes += bytes.size

            }.onFailure { resetShareLocked() }

        }

    }



    @JavascriptInterface

    fun shareFileFinish(title: String) {

        val file: java.io.File

        val mime: String

        synchronized(shareLock) {

            val out = shareOut

            val target = shareTarget

            if (out == null || target == null) {

                resetShareLocked()

                return

            }

            try {

                out.flush()

                out.close()

            } catch (_: Exception) {

                resetShareLocked()

                return

            }

            shareOut = null

            shareTarget = null

            shareBytes = 0L

            mime = shareMime?.takeIf { it.isNotBlank() } ?: "application/pdf"

            shareMime = null

            if (!target.exists() || target.length() <= 0L) {

                runCatching { target.delete() }

                return

            }

            file = target

        }

        val subject = title.trim()

        Handler(Looper.getMainLooper()).post {

            runCatching {

                val uri = FileProvider.getUriForFile(

                    appContext,

                    "${appContext.packageName}.fileprovider",

                    file,

                )

                val send = Intent(Intent.ACTION_SEND).apply {

                    type = mime

                    putExtra(Intent.EXTRA_STREAM, uri)

                    putExtra(Intent.EXTRA_SUBJECT, subject)

                    addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)

                    clipData = ClipData.newRawUri(subject.ifBlank { "공유" }, uri)

                }

                val chooser = Intent.createChooser(send, subject.ifBlank { "공유" }).apply {

                    addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_GRANT_READ_URI_PERMISSION)

                }

                appContext.startActivity(chooser)

            }

        }

    }



    private fun safeShareName(raw: String): String {

        val cleaned = raw

            .replace('\\', '_')

            .replace('/', '_')

            .replace(Regex("""[:"*?<>|\u0000]"""), "")

            .trim()

            .trim('.')

        return cleaned.ifBlank { "file.pdf" }.take(120)

    }



    private fun resetShareLocked() {

        runCatching { shareOut?.close() }

        runCatching { shareTarget?.delete() }

        shareOut = null

        shareTarget = null

        shareMime = null

        shareBytes = 0L

    }



    /** http(s) 등 — Chrome·기본 브라우저 등 외부 앱에서 열기 (프로모 배너 등) */

    @JavascriptInterface

    fun openExternalUrl(url: String) {

        Handler(Looper.getMainLooper()).post {

            onOpenExternalUrl(url.trim())

        }

    }



    /** TMAP — 웹 URL이 아니라 네이티브 Intent로 연다 */

    @JavascriptInterface

    fun openNavi(app: String, lat: String, lng: String, name: String) {

        Handler(Looper.getMainLooper()).post {

            onOpenNavi(app.trim(), lat.trim(), lng.trim(), name)

        }

    }



    /** WebView localStorage JWT → TokenStore (FCM 서버 등록용) */

    @JavascriptInterface

    fun syncAuthToken(jwt: String) {

        Handler(Looper.getMainLooper()).post { onSyncAuthToken(jwt.trim()) }

    }



    /** 네이티브 FCM 등록 진행 상태 — CustomEvent 대신 JS 폴링 */

    @JavascriptInterface

    fun getPushRegisterStatus(): String = StaffPushRegistrationStatus.toJson()



    /** onNewToken·prefetch 캐시 — 웹 POST 백업용 */

    @JavascriptInterface

    fun getCachedFcmToken(): String = StaffPushTokenCache.get(appContext).orEmpty()



    @JavascriptInterface

    fun notifyLoginIdDraft(raw: String) {

        Handler(Looper.getMainLooper()).post { onLoginIdDraftChanged(raw) }

    }



    @JavascriptInterface

    fun requestGoogleLogin() {

        Handler(Looper.getMainLooper()).post { onRequestGoogleLogin() }

    }



    @JavascriptInterface

    fun requestNotificationPermission() {

        Handler(Looper.getMainLooper()).post { onRequestNotificationPermission() }

    }



    @JavascriptInterface

    fun registerPushToken() {

        Handler(Looper.getMainLooper()).post { onRegisterPushToken() }

    }



    /** WebView 로그아웃 — FCM 서버 해제·TokenStore 정리 (localStorage 비우기 전 호출) */

    @JavascriptInterface

    fun notifyStaffLogout() {

        Handler(Looper.getMainLooper()).post { onNotifyStaffLogout() }

    }



    private companion object {

        private const val MAX_SHARE_BYTES = 30L * 1024L * 1024L

    }

}
