package com.skcleantec.telecrm.messages

import android.graphics.Color
import android.os.Bundle
import android.view.Gravity
import android.view.ViewGroup
import android.widget.LinearLayout
import androidx.appcompat.app.AppCompatActivity
import androidx.core.view.WindowCompat
import androidx.lifecycle.lifecycleScope
import androidx.recyclerview.widget.LinearLayoutManager
import androidx.recyclerview.widget.RecyclerView
import com.skcleantec.telecrm.api.ApiClient
import com.skcleantec.telecrm.auth.TokenStore
import com.skcleantec.telecrm.databinding.ActivityMessageThreadBinding
import com.skcleantec.telecrm.realtime.AppEventBus
import com.skcleantec.telecrm.ui.DetailKit
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import org.json.JSONArray
import org.json.JSONObject

/** 메시지 대화 — 내가 보내거나 나에게 온 글만, 말풍선으로 */
class MessageThreadActivity : AppCompatActivity() {
    private lateinit var binding: ActivityMessageThreadBinding
    private val tokenStore by lazy { TokenStore.get(this) }
    private val apiClient by lazy { ApiClient.fromContext(this) }
    private val adapter = BubbleAdapter()
    private var peerId: String = ""

    private val refreshListener = { loadMessages() }

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        WindowCompat.setDecorFitsSystemWindows(window, false)
        binding = ActivityMessageThreadBinding.inflate(layoutInflater)
        setContentView(binding.root)
        DetailKit.applySystemBars(binding.topBar, binding.inputBar)
        peerId = intent.getStringExtra(EXTRA_USER_ID).orEmpty()
        binding.titleText.text = intent.getStringExtra(EXTRA_USER_NAME).orEmpty().ifBlank { "메시지" }
        binding.backButton.setOnClickListener { finish() }
        binding.sendButton.background = DetailKit.rounded(DetailKit.NAVY, 10, this)
        binding.inputMessage.background = DetailKit.rounded(Color.parseColor("#F8FAFC"), 10, this, DetailKit.BORDER)
        binding.messageList.layoutManager = LinearLayoutManager(this).apply { stackFromEnd = true }
        binding.messageList.adapter = adapter
        binding.sendButton.setOnClickListener { sendMessage() }
        loadMessages()
    }

    override fun onResume() {
        super.onResume()
        AppEventBus.addInboxRefreshListener(refreshListener)
    }

    override fun onPause() {
        AppEventBus.removeInboxRefreshListener(refreshListener)
        super.onPause()
    }

    private fun loadMessages() {
        val token = tokenStore.getToken() ?: return
        if (peerId.isBlank()) return
        lifecycleScope.launch {
            val result = withContext(Dispatchers.IO) { apiClient.getMessages(token, peerId) }
            result.onSuccess { arr -> renderMessages(arr) }
        }
    }

    private fun renderMessages(arr: JSONArray) {
        val myId = tokenStore.resolveUserId().orEmpty()
        val list = mutableListOf<JSONObject>()
        for (i in 0 until arr.length()) {
            val m = arr.optJSONObject(i) ?: continue
            val sender = DetailKit.str(m, "senderId")
            val receiver = DetailKit.str(m, "receiverId")
            // 다른 직원과 팀장 사이 글은 빼고, 나에게 온 글·내가 보낸 글만
            if (myId.isNotBlank() && receiver.isNotBlank() && sender != myId && receiver != myId) continue
            list += m
        }
        adapter.submit(list, myId)
        binding.messageList.scrollToPosition((list.size - 1).coerceAtLeast(0))
    }

    private fun sendMessage() {
        val token = tokenStore.getToken() ?: return
        val content = binding.inputMessage.text?.toString().orEmpty().trim()
        if (content.isBlank()) return
        binding.sendButton.isEnabled = false
        lifecycleScope.launch {
            val result = withContext(Dispatchers.IO) { apiClient.sendMessage(token, peerId, content) }
            binding.sendButton.isEnabled = true
            result.onSuccess {
                binding.inputMessage.setText("")
                loadMessages()
            }
        }
    }

    private class BubbleAdapter : RecyclerView.Adapter<BubbleAdapter.Holder>() {
        private var items = listOf<JSONObject>()
        private var myId = ""

        fun submit(list: List<JSONObject>, me: String) {
            items = list
            myId = me
            notifyDataSetChanged()
        }

        class Holder(val box: LinearLayout) : RecyclerView.ViewHolder(box)

        override fun getItemCount() = items.size

        override fun onCreateViewHolder(parent: ViewGroup, viewType: Int) = Holder(
            LinearLayout(parent.context).apply {
                orientation = LinearLayout.VERTICAL
                layoutParams = RecyclerView.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT)
            },
        )

        override fun onBindViewHolder(holder: Holder, position: Int) {
            val m = items[position]
            val c = holder.box.context
            val mine = DetailKit.str(m, "senderId") == myId
            holder.box.removeAllViews()
            holder.box.gravity = if (mine) Gravity.END else Gravity.START
            holder.box.setPadding(0, DetailKit.dp(c, 4), 0, DetailKit.dp(c, 4))
            val who = if (mine) "나" else DetailKit.str(m.optJSONObject("sender"), "name")
            holder.box.addView(DetailKit.text(c, listOf(who, DetailKit.dateTime(DetailKit.str(m, "createdAt"))).filter { it.isNotBlank() }.joinToString(" · "), 10f, DetailKit.MUTED).apply {
                setPadding(DetailKit.dp(c, 4), 0, DetailKit.dp(c, 4), DetailKit.dp(c, 2))
            })
            val body = DetailKit.str(m, "content").ifBlank { "(사진·파일)" }
            holder.box.addView(DetailKit.text(c, body, 13f, if (mine) Color.WHITE else DetailKit.INK).apply {
                background = if (mine) DetailKit.rounded(DetailKit.BLUE, 12, c) else DetailKit.rounded(Color.WHITE, 12, c, DetailKit.LINE)
                setPadding(DetailKit.dp(c, 11), DetailKit.dp(c, 8), DetailKit.dp(c, 11), DetailKit.dp(c, 8))
                setLineSpacing(0f, 1.2f)
                setTextIsSelectable(true)
                maxWidth = (c.resources.displayMetrics.widthPixels * 0.78f).toInt()
            })
        }
    }

    companion object {
        const val EXTRA_USER_ID = "peerUserId"
        const val EXTRA_USER_NAME = "peerUserName"
    }
}
