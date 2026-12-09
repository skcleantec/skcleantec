package com.skcleantec.telecrm.telephony

import android.content.Context
import android.content.pm.PackageManager
import android.provider.CallLog
import androidx.core.content.ContextCompat
import android.Manifest
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale

data class IncomingCallRow(
    val id: Long,
    val number: String,
    val dateMs: Long,
    val durationSec: Int,
    val type: Int = android.provider.CallLog.Calls.INCOMING_TYPE,
) {
    val isMissed: Boolean
        get() = type == android.provider.CallLog.Calls.MISSED_TYPE ||
            type == android.provider.CallLog.Calls.REJECTED_TYPE ||
            type == android.provider.CallLog.Calls.BLOCKED_TYPE

    /** 내가 건 전화 */
    val isOutgoing: Boolean
        get() = type == android.provider.CallLog.Calls.OUTGOING_TYPE
}

data class CallLogRow(
    val id: Long,
    val number: String,
    val dateMs: Long,
    val durationSec: Int,
    val type: Int,
) {
    val direction: String
        get() = when (type) {
            CallLog.Calls.INCOMING_TYPE -> "INBOUND"
            CallLog.Calls.OUTGOING_TYPE -> "OUTBOUND"
            else -> "OUTBOUND"
        }
}

object CallLogReader {
    fun hasCallLogPermission(context: Context): Boolean =
        ContextCompat.checkSelfPermission(context, Manifest.permission.READ_CALL_LOG) ==
            PackageManager.PERMISSION_GRANTED

    private fun rowFromCursor(it: android.database.Cursor): CallLogRow? {
        val number = it.getString(it.getColumnIndexOrThrow(CallLog.Calls.NUMBER))
            ?.filter { ch -> ch.isDigit() || ch == '+' }
            .orEmpty()
        if (number.length < 4) return null
        return CallLogRow(
            id = it.getLong(it.getColumnIndexOrThrow(CallLog.Calls._ID)),
            number = number,
            dateMs = it.getLong(it.getColumnIndexOrThrow(CallLog.Calls.DATE)),
            durationSec = it.getInt(it.getColumnIndexOrThrow(CallLog.Calls.DURATION)),
            type = it.getInt(it.getColumnIndexOrThrow(CallLog.Calls.TYPE)),
        )
    }

    fun readRecentIncoming(context: Context, limit: Int = 25): List<IncomingCallRow> {
        return readRecent(context, limit)
            .filter {
                it.type == CallLog.Calls.INCOMING_TYPE ||
                    it.type == CallLog.Calls.MISSED_TYPE ||
                    it.type == CallLog.Calls.REJECTED_TYPE
            }
            .map { IncomingCallRow(it.id, it.number, it.dateMs, it.durationSec, it.type) }
    }

    /**
     * 수신 탭 — 이 폰에서 직접 걸고 받은 통화만(받은·건·부재·거절).
     * 다른 기기에서 받은 통화(연결된 태블릿·PC 등, ANSWERED_EXTERNALLY)와 음성사서함은 뺀다.
     * 서버에 모인 다른 마케터 통화는 섞지 않는다.
     */
    fun readRecentCalls(context: Context, limit: Int = 60): List<IncomingCallRow> {
        return readRecent(context, limit + 20)
            .filter {
                it.type == CallLog.Calls.INCOMING_TYPE ||
                    it.type == CallLog.Calls.OUTGOING_TYPE ||
                    it.type == CallLog.Calls.MISSED_TYPE ||
                    it.type == CallLog.Calls.REJECTED_TYPE ||
                    it.type == CallLog.Calls.BLOCKED_TYPE
            }
            .take(limit)
            .map { IncomingCallRow(it.id, it.number, it.dateMs, it.durationSec, it.type) }
    }

    fun readRecent(context: Context, limit: Int = 25): List<CallLogRow> {
        if (!hasCallLogPermission(context)) return emptyList()
        val rows = mutableListOf<CallLogRow>()
        return try {
            val cursor = context.contentResolver.query(
            CallLog.Calls.CONTENT_URI,
            arrayOf(
                CallLog.Calls._ID,
                CallLog.Calls.NUMBER,
                CallLog.Calls.DATE,
                CallLog.Calls.DURATION,
                CallLog.Calls.TYPE,
            ),
            null,
            null,
            "${CallLog.Calls.DATE} DESC",
        ) ?: return emptyList()
            cursor.use {
                var count = 0
                while (it.moveToNext() && count < limit) {
                    rowFromCursor(it)?.let { row ->
                        rows.add(row)
                        count++
                    }
                }
            }
            rows
        } catch (_: SecurityException) {
            emptyList()
        }
    }

    /** 통화 종료 직후 — sinceMs 이후 가장 최근 1건 */
    fun readLatestSince(context: Context, sinceMs: Long): CallLogRow? {
        if (!hasCallLogPermission(context)) return null
        return try {
            val cursor = context.contentResolver.query(
            CallLog.Calls.CONTENT_URI,
            arrayOf(
                CallLog.Calls._ID,
                CallLog.Calls.NUMBER,
                CallLog.Calls.DATE,
                CallLog.Calls.DURATION,
                CallLog.Calls.TYPE,
            ),
            "${CallLog.Calls.DATE} >= ?",
            arrayOf(sinceMs.toString()),
            "${CallLog.Calls.DATE} DESC",
        ) ?: return null
            cursor.use {
                if (!it.moveToFirst()) return null
                return rowFromCursor(it)
            }
        } catch (_: SecurityException) {
            null
        }
    }

    fun formatWhen(dateMs: Long): String {
        val fmt = SimpleDateFormat("M/d HH:mm", Locale.KOREA)
        return fmt.format(Date(dateMs))
    }
}
