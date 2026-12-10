package com.skcleantec.telecrm.ui

import android.graphics.Color
import android.text.InputType
import android.view.Gravity
import android.view.View
import android.view.ViewGroup
import android.widget.EditText
import android.widget.LinearLayout
import android.widget.ScrollView
import android.widget.TextView
import android.widget.Toast
import androidx.appcompat.app.AlertDialog
import androidx.appcompat.app.AppCompatActivity
import com.skcleantec.telecrm.api.ApiClient
import com.skcleantec.telecrm.auth.TokenStore
import org.json.JSONArray
import org.json.JSONObject
import java.util.concurrent.Executors

/**
 * 숨고·미소 채팅방 「견적보내기」 창 — PC CRM 견적보내기의 앱판.
 * 1) 「정보 갖고오기」: 이 방 요청서·고객 글에서 평수·방·화장실을 읽는다(고객에게 아무것도 안 감)
 * 2) 「견적 계산」: AI 견적 금액 + 브랜드 「견적보내기」 서식을 채운 글
 * 3) 「고객에게 보내기」: 그 글(과 사진)을 이 방에 보내고, PC 처럼 「보낸 견적」에 기록
 */
class MobileQuoteSheet(
    private val activity: AppCompatActivity,
    /** "soomgo" | "miso" */
    private val platform: String,
    /** 브랜드(청소비서 operatingCompanyId) — 비우면 서버가 이 마케터 기본 브랜드로 */
    private val brandId: String?,
    private val host: Host,
) {
    interface Host {
        fun currentChatId(): String?
        /** 정보 갖고오기 결과: pyeong·roomCount·bathroomCount·nickname·phone·memoText… (실패면 null 또는 ok=false) */
        fun extract(done: (JSONObject?) -> Unit)
        /** 글·사진 차례로 보내기. steps = [{type:'text',text}|{type:'images',urls:[...]}] */
        fun sendSteps(chatId: String, steps: JSONArray, done: (ok: Boolean, error: String?) -> Unit)
    }

    private val io = Executors.newSingleThreadExecutor()
    private val api by lazy { ApiClient.fromContext(activity) }
    private val token by lazy { TokenStore.get(activity).getToken() }

    private lateinit var dialog: AlertDialog
    private lateinit var status: TextView
    private lateinit var pyeongIn: EditText
    private lateinit var roomIn: EditText
    private lateinit var bathIn: EditText
    /** 보낼 금액(선택) — 비우면 지난번 보낸 금액(같은 평수) 또는 AI 견적 */
    private lateinit var amountIn: EditText
    private lateinit var result: LinearLayout
    private lateinit var sendBtn: TextView
    private lateinit var calcBtn: TextView
    private lateinit var extractBtn: TextView

    private var chatId: String? = null
    private var nickname: String? = null
    private var phone: String? = null
    private var memoText: String? = null
    private var buildingType: String? = null
    private var prepared: JSONObject? = null
    private var busy = false

    fun show() {
        val c = activity
        chatId = host.currentChatId()
        if (chatId.isNullOrBlank()) {
            Toast.makeText(c, "고객 채팅방을 먼저 열어 주세요", Toast.LENGTH_SHORT).show()
            return
        }
        if (token.isNullOrBlank()) {
            Toast.makeText(c, "앱에 다시 로그인해 주세요", Toast.LENGTH_SHORT).show()
            return
        }
        val box = LinearLayout(c).apply {
            orientation = LinearLayout.VERTICAL
            setPadding(DetailKit.dp(c, 18), DetailKit.dp(c, 8), DetailKit.dp(c, 18), DetailKit.dp(c, 4))
        }
        status = DetailKit.text(c, "", 12f, DetailKit.MUTED)
        box.addView(status)
        extractBtn = DetailKit.button(c, "정보 갖고오기", accent = true, heightDp = 38) { runExtract() }
        box.addView(DetailKit.buttonRow(c, extractBtn))

        val inputs = LinearLayout(c).apply { orientation = LinearLayout.HORIZONTAL }
        pyeongIn = field("평수", InputType.TYPE_CLASS_NUMBER or InputType.TYPE_NUMBER_FLAG_DECIMAL)
        roomIn = field("방", InputType.TYPE_CLASS_NUMBER)
        bathIn = field("화장실", InputType.TYPE_CLASS_NUMBER)
        inputs.addView(labeled("평수", pyeongIn), LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1.4f))
        inputs.addView(labeled("방", roomIn), LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f).apply { marginStart = DetailKit.dp(c, 6) })
        inputs.addView(labeled("화장실", bathIn), LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f).apply { marginStart = DetailKit.dp(c, 6) })
        box.addView(inputs, LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT).apply { topMargin = DetailKit.dp(c, 10) })
        amountIn = field("비우면 지난 견적·AI 견적", InputType.TYPE_CLASS_NUMBER)
        box.addView(labeled("보낼 금액(원) — 직접 정할 때만", amountIn), LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT).apply { topMargin = DetailKit.dp(c, 8) })

        calcBtn = DetailKit.button(c, "견적 계산·미리보기", heightDp = 38) { runPrepare() }
        box.addView(DetailKit.buttonRow(c, calcBtn))
        result = LinearLayout(c).apply { orientation = LinearLayout.VERTICAL }
        box.addView(result)
        sendBtn = DetailKit.button(c, "고객에게 보내기", primary = true, heightDp = 44) { runSend() }.apply {
            isEnabled = false
            alpha = 0.4f
        }
        box.addView(DetailKit.buttonRow(c, sendBtn).apply { (layoutParams as LinearLayout.LayoutParams).topMargin = DetailKit.dp(c, 12) })

        dialog = AlertDialog.Builder(c)
            .setTitle(if (platform == "miso") "미소 견적보내기" else "숨고 견적보내기")
            .setView(ScrollView(c).apply { addView(box) })
            .setNegativeButton("닫기", null)
            .create()
        dialog.show()
        runExtract()
    }

    private fun field(hint: String, type: Int) = EditText(activity).apply {
        this.hint = hint
        inputType = type
        textSize = 15f
        setSingleLine(true)
        gravity = Gravity.CENTER
    }

    private fun labeled(label: String, input: EditText): View = LinearLayout(activity).apply {
        orientation = LinearLayout.VERTICAL
        addView(DetailKit.text(activity, label, 11f, DetailKit.MUTED))
        addView(input, LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT))
    }

    private fun setBusy(on: Boolean, msg: String? = null) {
        busy = on
        if (msg != null) status.text = msg
        listOf(extractBtn, calcBtn).forEach { it.isEnabled = !on; it.alpha = if (on) 0.5f else 1f }
        val canSend = !on && prepared != null
        sendBtn.isEnabled = canSend
        sendBtn.alpha = if (canSend) 1f else 0.4f
    }

    private fun digits(raw: String?): String = raw.orEmpty().let { Regex("(\\d+(?:\\.\\d+)?)").find(it)?.groupValues?.get(1).orEmpty() }

    private fun runExtract() {
        if (busy) return
        setBusy(true, "이 채팅방에서 정보를 갖고오는 중… (화면을 건드리지 마세요)")
        host.extract { r ->
            if (!dialog.isShowing) return@extract
            setBusy(false)
            if (r == null || !r.optBoolean("ok")) {
                status.text = (r?.optString("error")?.takeIf { it.isNotBlank() } ?: "정보를 갖고오지 못했어요") + " — 평수를 직접 넣어 주세요."
                return@extract
            }
            r.optString("chatId").takeIf { it.isNotBlank() }?.let { chatId = it }
            nickname = r.optString("nickname").takeIf { it.isNotBlank() && it != "null" }
            phone = r.optString("phone").filter { it.isDigit() }.takeIf { it.length >= 8 }
            memoText = r.optString("memoText").takeIf { it.isNotBlank() && it != "null" }
            buildingType = r.optString("buildingType").takeIf { it.isNotBlank() && it != "null" }
            val py = digits(r.optString("pyeong"))
            if (py.isNotBlank()) pyeongIn.setText(py)
            digits(r.optString("roomCount")).takeIf { it.isNotBlank() }?.let { roomIn.setText(it.substringBefore('.')) }
            digits(r.optString("bathroomCount")).takeIf { it.isNotBlank() }?.let { bathIn.setText(it.substringBefore('.')) }
            val who = nickname?.let { "$it 고객 · " }.orEmpty()
            status.text = if (py.isNotBlank()) "${who}정보를 갖고왔어요. 평수를 확인하세요." else "${who}평수를 찾지 못했어요. 평수를 직접 넣어 주세요."
            if (py.isNotBlank()) runPrepare()
        }
    }

    private fun runPrepare(useLast: Boolean = true) {
        if (busy) return
        val py = pyeongIn.text.toString().trim()
        if (py.isBlank()) {
            status.text = "평수를 넣어 주세요."
            return
        }
        prepared = null
        result.removeAllViews()
        setBusy(true, "견적 계산 중…")
        val body = JSONObject()
            .put("pyeong", py)
            .put("customerName", nickname ?: JSONObject.NULL)
            .put("nickname", nickname ?: JSONObject.NULL)
            .put("memoText", memoText ?: JSONObject.NULL)
        roomIn.text.toString().toIntOrNull()?.let { body.put("roomCount", it) }
        bathIn.text.toString().toIntOrNull()?.let { body.put("bathroomCount", it) }
        buildingType?.let { body.put("propertyType", it) }
        brandId?.takeIf { it.isNotBlank() }?.let { body.put("operatingCompanyId", it) }
        // 지난번 보낸 견적을 찾고(같은 평수면 그 금액으로 고정), 직접 넣은 금액이 있으면 그 금액
        body.put("platform", platform)
        chatId?.let { body.put("chatId", it) }
        phone?.let { body.put("phone", it) }
        amountIn.text.toString().filter { it.isDigit() }.toIntOrNull()?.takeIf { it > 0 }?.let { body.put("amountWon", it) }
        body.put("useLast", useLast)
        val t = token ?: return
        io.execute {
            val res = api.mobileQuotePrepare(t, body)
            activity.runOnUiThread {
                if (!dialog.isShowing) return@runOnUiThread
                res.onSuccess { j ->
                    prepared = j
                    renderPrepared(j)
                    setBusy(false, "아래 미리보기를 확인하고 「고객에게 보내기」를 누르세요.")
                }.onFailure {
                    setBusy(false, it.message ?: "견적을 계산하지 못했어요")
                }
            }
        }
    }

    private fun renderPrepared(j: JSONObject) {
        val c = activity
        result.removeAllViews()
        val total = j.optInt("totalWon", 0)
        // 지난번 보낸 견적 — 마케터가 다른 금액을 실수로 보내지 않게 맨 위에
        val last = j.optJSONObject("lastSent")
        val lastWon = last?.optInt("totalWon", 0)?.takeIf { it > 0 }
        if (last != null) {
            val whenTxt = TelecrmDateFormat.dateTime(last.optString("at"))
            val by = last.optString("byName").takeIf { it.isNotBlank() && it != "null" }
            result.addView(DetailKit.text(
                c,
                listOfNotNull("지난번 보낸 견적", whenTxt.takeIf { it.isNotBlank() }, by, lastWon?.let { DetailKit.won(it) }).joinToString(" · "),
                12f, Color.parseColor("#1E3A8A"), bold = true,
            ).apply {
                background = DetailKit.rounded(Color.parseColor("#DBEAFE"), 8, c)
                setPadding(DetailKit.dp(c, 10), DetailKit.dp(c, 6), DetailKit.dp(c, 10), DetailKit.dp(c, 6))
            }, LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT).apply { topMargin = DetailKit.dp(c, 10) })
        }
        result.addView(DetailKit.text(c, DetailKit.won(total), 22f, DetailKit.INK, bold = true).apply {
            setPadding(0, DetailKit.dp(c, 10), 0, 0)
        })
        if (lastWon != null && lastWon != total) {
            result.addView(DetailKit.text(c, "⚠ 지난번 보낸 금액(${DetailKit.won(lastWon)})과 달라요. 맞는지 꼭 확인해 주세요.", 12f, Color.parseColor("#B91C1C"), bold = true))
        }
        val aiWon = j.optInt("aiWon", 0)
        if (j.optString("source") == "last") {
            result.addView(DetailKit.text(c, "지난번 보낸 금액으로 맞췄어요" + (if (aiWon > 0) " (AI 견적은 ${DetailKit.won(aiWon)})" else ""), 11f, DetailKit.MUTED))
            result.addView(DetailKit.buttonRow(c, DetailKit.button(c, "AI 견적으로 다시 계산", heightDp = 32) { runPrepare(useLast = false) }))
        }
        val src = when (j.optString("source")) {
            "ai" -> "AI 견적"
            "last" -> "지난번 보낸 금액"
            "manual" -> "직접 넣은 금액" + (if (aiWon > 0) " (AI 견적 ${DetailKit.won(aiWon)})" else "")
            else -> "평당 단가 견적(배운 예약 없음)"
        }
        val payback = j.optInt("paybackWon", 0)
        result.addView(DetailKit.text(c, listOf(src, if (payback > 0) "페이백 ${DetailKit.won(payback)}" else "").filter { it.isNotBlank() }.joinToString(" · "), 11f, DetailKit.MUTED))
        val parts = j.optJSONArray("parts")
        if (parts != null && parts.length() > 1) {
            for (i in 0 until parts.length()) {
                val p = parts.optJSONObject(i) ?: continue
                result.addView(DetailKit.text(c, "· ${p.optString("label")} ${DetailKit.won(p.optInt("amountWon"))}", 11f, DetailKit.MUTED))
            }
        }
        if (!j.optBoolean("presetReady")) {
            result.addView(DetailKit.text(c, "「견적보내기」 서식이 꺼져 있어 견적 글만 보냅니다(PC 설정 → 숨고 프리셋 → 자동메시지).", 11f, Color.parseColor("#B45309")).apply {
                setPadding(0, DetailKit.dp(c, 4), 0, 0)
            })
        }
        val steps = j.optJSONArray("steps") ?: JSONArray()
        val preview = StringBuilder()
        for (i in 0 until steps.length()) {
            val st = steps.optJSONObject(i) ?: continue
            if (st.optString("type") == "text") {
                if (preview.isNotEmpty()) preview.append("\n\n")
                preview.append(st.optString("text"))
            } else {
                val n = st.optJSONArray("urls")?.length() ?: 0
                if (n > 0) {
                    if (preview.isNotEmpty()) preview.append("\n\n")
                    preview.append("[사진 ${n}장]")
                }
            }
        }
        result.addView(DetailKit.text(c, "미리보기 — 고객에게 이렇게 보내져요", 11f, DetailKit.MUTED, bold = true).apply {
            setPadding(0, DetailKit.dp(c, 10), 0, 0)
        })
        result.addView(DetailKit.text(c, preview.toString(), 13f, DetailKit.INK).apply {
            background = DetailKit.rounded(Color.parseColor("#F1F5F9"), 10, c)
            setPadding(DetailKit.dp(c, 10), DetailKit.dp(c, 8), DetailKit.dp(c, 10), DetailKit.dp(c, 8))
            setLineSpacing(0f, 1.15f)
            setTextIsSelectable(true)
        }, LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT).apply {
            topMargin = DetailKit.dp(c, 4)
        })
    }

    /** 보내기 전 한 번 더 — 금액과 미리보기를 보여 주고 확인 */
    private fun runSend() {
        val j = prepared ?: return
        if (busy) return
        val total = j.optInt("totalWon", 0)
        val lastWon = j.optJSONObject("lastSent")?.optInt("totalWon", 0)?.takeIf { it > 0 }
        val first = (j.optJSONArray("steps")?.optJSONObject(0)?.optString("text")).orEmpty().take(400)
        val warn = if (lastWon != null && lastWon != total) "\n\n⚠ 지난번 보낸 금액 ${DetailKit.won(lastWon)}과 달라요." else ""
        AlertDialog.Builder(activity)
            .setTitle("${DetailKit.won(total)}으로 보낼까요?")
            .setMessage(first + warn)
            .setPositiveButton("보내기") { _, _ -> doSend() }
            .setNegativeButton("다시 볼게요", null)
            .show()
    }

    private fun doSend() {
        val j = prepared ?: return
        val id = chatId ?: return
        if (busy) return
        val now = host.currentChatId()
        if (now != null && now != id) {
            status.text = "채팅방이 바뀌었어요. 다시 「정보 갖고오기」를 해 주세요."
            return
        }
        setBusy(true, "고객에게 보내는 중… (화면을 건드리지 마세요)")
        val steps = j.optJSONArray("steps") ?: JSONArray()
        host.sendSteps(id, steps) { ok, err ->
            if (!ok) {
                setBusy(false, err ?: "보내지 못했어요. 채팅방을 확인해 주세요.")
                return@sendSteps
            }
            recordSent(j, id)
        }
    }

    private fun recordSent(j: JSONObject, id: String) {
        val t = token ?: return
        val body = JSONObject()
            .put("platform", platform)
            .put("chatId", id)
            .put("nickname", nickname ?: JSONObject.NULL)
            .put("phone", phone ?: JSONObject.NULL)
            .put("payload", j.optJSONObject("payload") ?: JSONObject())
        roomIn.text.toString().toIntOrNull()?.let { body.put("roomCount", it) }
        bathIn.text.toString().toIntOrNull()?.let { body.put("bathroomCount", it) }
        buildingType?.let { body.put("propertyType", it) }
        (j.optString("operatingCompanyId").takeIf { it.isNotBlank() } ?: brandId)?.let { body.put("operatingCompanyId", it) }
        io.execute {
            val res = api.mobileQuoteSent(t, body)
            activity.runOnUiThread {
                val msg = if (res.isSuccess) "견적을 보내고 기록했어요" else "보냈지만 기록은 못 했어요: ${res.exceptionOrNull()?.message ?: ""}"
                Toast.makeText(activity, msg, Toast.LENGTH_LONG).show()
                if (dialog.isShowing) dialog.dismiss()
            }
        }
    }
}
