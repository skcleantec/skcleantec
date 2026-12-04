package com.skcleantec.telecrm.main

import android.content.Intent
import android.os.Bundle
import android.view.View
import androidx.fragment.app.Fragment
import androidx.lifecycle.lifecycleScope
import androidx.recyclerview.widget.LinearLayoutManager
import com.skcleantec.telecrm.api.ApiClient
import com.skcleantec.telecrm.auth.TokenStore
import com.skcleantec.telecrm.databinding.FragmentMessagesBinding
import com.skcleantec.telecrm.messages.MessageThreadActivity
import com.skcleantec.telecrm.realtime.AppEventBus
import com.skcleantec.telecrm.ui.SimpleRow
import com.skcleantec.telecrm.ui.SimpleRowAdapter
import com.skcleantec.telecrm.ui.DetailKit
import com.skcleantec.telecrm.ui.StatusBadgeTone
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import org.json.JSONArray

class MessagesFragment : Fragment() {
    private var _binding: FragmentMessagesBinding? = null
    private val binding get() = _binding!!
    private val tokenStore by lazy { TokenStore.get(requireContext()) }
    private val apiClient by lazy { ApiClient.fromContext(requireContext()) }
    private val adapter = SimpleRowAdapter { pos -> openThread(pos) }
    private var conversations = JSONArray()

    private val refreshListener = { loadConversations() }

    override fun onCreateView(
        inflater: android.view.LayoutInflater,
        container: android.view.ViewGroup?,
        savedInstanceState: Bundle?,
    ): View {
        _binding = FragmentMessagesBinding.inflate(inflater, container, false)
        return binding.root
    }

    override fun onViewCreated(view: View, savedInstanceState: Bundle?) {
        binding.conversationList.layoutManager = LinearLayoutManager(requireContext())
        binding.conversationList.adapter = adapter
        loadConversations()
    }

    override fun onResume() {
        super.onResume()
        AppEventBus.addInboxRefreshListener(refreshListener)
        loadConversations()
    }

    override fun onPause() {
        AppEventBus.removeInboxRefreshListener(refreshListener)
        super.onPause()
    }

    private fun loadConversations() {
        val token = tokenStore.getToken() ?: return
        binding.progress.visibility = View.VISIBLE
        lifecycleScope.launch {
            val result = withContext(Dispatchers.IO) { apiClient.getConversations(token) }
            binding.progress.visibility = View.GONE
            result.onSuccess { arr ->
                // 나에게 온 글·내가 보낸 글이 있는 대화만 (빈 대화·다른 직원 대화는 숨김)
                val myId = tokenStore.resolveUserId().orEmpty()
                val kept = JSONArray()
                val list = mutableListOf<SimpleRow>()
                for (i in 0 until arr.length()) {
                    val c = arr.optJSONObject(i) ?: continue
                    val last = c.optJSONObject("lastMessage")
                    val unread = c.optInt("unreadCount", 0)
                    val mineLast = last != null && (
                        myId.isBlank() ||
                            DetailKit.str(last, "senderId") == myId ||
                            DetailKit.str(last, "receiverId") == myId
                        )
                    if (unread <= 0 && !mineLast) continue
                    // 사무실(관리자·마케터)끼리 주고받은 메시지만 — 팀장·외부 업체 대화는 빼기
                    val role = DetailKit.str(c, "role")
                    if (role.isNotBlank() && role != "ADMIN" && role != "MARKETER") continue
                    kept.put(c)
                    val preview = DetailKit.str(last, "content").ifBlank {
                        if ((last?.optInt("imageCount", 0) ?: 0) > 0) "(사진)" else "(파일)"
                    }
                    val whenStr = DetailKit.short(DetailKit.str(last, "createdAt"))
                    list.add(
                        SimpleRow(
                            DetailKit.str(c, "name"),
                            listOf(whenStr, preview).filter { it.isNotBlank() }.joinToString(" · "),
                            badge = if (unread > 0) "새 글 $unread" else null,
                            badgeTone = StatusBadgeTone.DANGER,
                        ),
                    )
                }
                conversations = kept
                adapter.submit(list)
                binding.emptyText.visibility = if (list.isEmpty()) View.VISIBLE else View.GONE
            }
        }
    }

    private fun openThread(pos: Int) {
        if (pos !in 0 until conversations.length()) return
        val c = conversations.getJSONObject(pos)
        startActivity(
            Intent(requireContext(), MessageThreadActivity::class.java)
                .putExtra(MessageThreadActivity.EXTRA_USER_ID, c.optString("id"))
                .putExtra(MessageThreadActivity.EXTRA_USER_NAME, c.optString("name")),
        )
    }

    override fun onDestroyView() {
        _binding = null
        super.onDestroyView()
    }
}
