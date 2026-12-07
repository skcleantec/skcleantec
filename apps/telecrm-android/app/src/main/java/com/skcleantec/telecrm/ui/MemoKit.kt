package com.skcleantec.telecrm.ui

import android.content.Context
import android.graphics.Color
import android.text.InputType
import android.view.Gravity
import android.view.View
import android.view.ViewGroup
import android.view.inputmethod.InputMethodManager
import android.widget.EditText
import android.widget.LinearLayout
import android.widget.Toast
import androidx.appcompat.app.AppCompatActivity
import androidx.lifecycle.lifecycleScope
import com.skcleantec.telecrm.api.ApiClient
import com.skcleantec.telecrm.auth.TokenStore
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext

/**
 * 통화 메모 — PC 접수 메모 칸에 「[12.4 14:47 표마왕] 내용」 한 줄을 덧붙여 저장한다.
 * PC에서 쓴 메모도 같은 칸이라 양쪽에 똑같이 보인다.
 */
object MemoKit {
    data class Entry(val stamp: String, val who: String, val body: String)

    private val stamped = Regex("""^\[(\d{1,2}\.\d{1,2} \d{1,2}:\d{2})\s*([^\]]*)]\s*(.*)$""")

    /** 메모 글 → 최신이 위로 */
    fun parse(memo: String): List<Entry> {
        val out = mutableListOf<Entry>()
        val plain = StringBuilder()
        for (line in memo.lines()) {
            val t = line.trim()
            if (t.isEmpty()) continue
            val m = stamped.matchEntire(t)
            if (m != null) out += Entry(m.groupValues[1], m.groupValues[2].trim(), m.groupValues[3])
            else {
                if (plain.isNotEmpty()) plain.append('\n')
                plain.append(t)
            }
        }
        val list = out.reversed().toMutableList()
        if (plain.isNotEmpty()) list += Entry("", "", plain.toString())
        return list
    }

    fun entriesView(c: Context, entries: List<Entry>, limit: Int = 50): View = LinearLayout(c).apply {
        orientation = LinearLayout.VERTICAL
        entries.take(limit).forEach { e ->
            addView(DetailKit.divider(c))
            addView(LinearLayout(c).apply {
                orientation = LinearLayout.VERTICAL
                setPadding(DetailKit.dp(c, 12), DetailKit.dp(c, 5), DetailKit.dp(c, 12), DetailKit.dp(c, 5))
                val head = listOf(e.stamp, e.who).filter { it.isNotBlank() }.joinToString(" ")
                if (head.isNotBlank()) addView(DetailKit.text(c, head, 10f, DetailKit.MUTED))
                addView(DetailKit.text(c, e.body, 12f, DetailKit.INK).apply {
                    setLineSpacing(0f, 1.15f)
                    if (head.isNotBlank()) setPadding(0, DetailKit.dp(c, 2), 0, 0)
                })
            })
        }
    }

    /**
     * 입력칸 + 저장. inquiryId 가 없으면 입력을 막고 안내만 보인다.
     * onSaved(새 메모 전체) 로 화면을 다시 그린다.
     */
    fun editor(activity: AppCompatActivity, inquiryId: String?, onSaved: (String) -> Unit): View =
        editor(activity, inquiryId, null, onSaved)

    /**
     * 접수가 있으면 접수 메모에, 없고 부재·보류만 있으면 부재·보류 메모에 덧붙인다(둘 다 PC CRM과 같은 칸).
     */
    fun editor(activity: AppCompatActivity, inquiryId: String?, followupId: String?, onSaved: (String) -> Unit): View {
        val useFollowup = inquiryId.isNullOrBlank() && !followupId.isNullOrBlank()
        val canSave = !inquiryId.isNullOrBlank() || useFollowup
        val c = activity
        val row = LinearLayout(c).apply {
            orientation = LinearLayout.HORIZONTAL
            gravity = Gravity.CENTER_VERTICAL
            setPadding(DetailKit.dp(c, 10), DetailKit.dp(c, 8), DetailKit.dp(c, 10), DetailKit.dp(c, 8))
        }
        val input = EditText(c).apply {
            hint = if (!canSave) "접수·부재보류가 없어 메모를 저장할 곳이 없어요" else "통화 내용을 짧게 적어 주세요"
            textSize = 13f
            setTextColor(DetailKit.INK)
            setHintTextColor(Color.parseColor("#94A3B8"))
            background = DetailKit.rounded(Color.WHITE, 8, c, DetailKit.BORDER)
            setPadding(DetailKit.dp(c, 10), DetailKit.dp(c, 8), DetailKit.dp(c, 10), DetailKit.dp(c, 8))
            inputType = InputType.TYPE_CLASS_TEXT or InputType.TYPE_TEXT_FLAG_MULTI_LINE or InputType.TYPE_TEXT_FLAG_CAP_SENTENCES
            maxLines = 4
            isEnabled = canSave
        }
        row.addView(input, LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f))
        val save = DetailKit.button(c, "저장", primary = true, heightDp = 38) {}
        save.isEnabled = canSave
        save.alpha = if (save.isEnabled) 1f else 0.4f
        row.addView(save, LinearLayout.LayoutParams(DetailKit.dp(c, 58), ViewGroup.LayoutParams.WRAP_CONTENT).apply {
            marginStart = DetailKit.dp(c, 6)
        })
        save.setOnClickListener {
            val text = input.text.toString().trim().replace('\n', ' ')
            if (text.isEmpty() || !canSave) return@setOnClickListener
            val store = TokenStore.get(c)
            val token = store.getToken() ?: return@setOnClickListener
            save.isEnabled = false
            save.text = "저장 중"
            activity.lifecycleScope.launch {
                val api = ApiClient.fromContext(c)
                val result = withContext(Dispatchers.IO) {
                    runCatching {
                        // 저장 직전 PC 메모를 다시 읽어 그 뒤에 붙인다 (PC에서 고친 내용이 지워지지 않게)
                        val current = if (useFollowup) {
                            DetailKit.str(api.getFollowup(token, followupId!!).getOrThrow(), "memo")
                        } else {
                            DetailKit.str(api.getInquiry(token, inquiryId!!).getOrThrow(), "memo")
                        }
                        val who = store.getUserName()?.takeIf { it.isNotBlank() }?.let { " $it" }.orEmpty()
                        val line = "[${DetailKit.nowStamp()}$who] $text"
                        val next = if (current.isBlank()) line else "${current.trimEnd()}\n$line"
                        if (useFollowup) api.patchFollowupMemo(token, followupId!!, next).getOrThrow()
                        else api.patchInquiryMemo(token, inquiryId!!, next).getOrThrow()
                        next
                    }
                }
                save.isEnabled = true
                save.text = "저장"
                result.onSuccess { memo ->
                    input.setText("")
                    (c.getSystemService(Context.INPUT_METHOD_SERVICE) as InputMethodManager).hideSoftInputFromWindow(input.windowToken, 0)
                    Toast.makeText(c, if (useFollowup) "메모를 저장했어요 (PC 부재보류 메모에도 보여요)" else "메모를 저장했어요 (PC 접수 메모에도 보여요)", Toast.LENGTH_SHORT).show()
                    onSaved(memo)
                }.onFailure {
                    Toast.makeText(c, it.message ?: "메모를 저장하지 못했어요", Toast.LENGTH_LONG).show()
                }
            }
        }
        return row
    }
}
