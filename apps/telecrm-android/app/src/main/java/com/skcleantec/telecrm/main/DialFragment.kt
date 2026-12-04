package com.skcleantec.telecrm.main



import android.os.Bundle

import android.text.Editable

import android.text.TextWatcher

import android.view.View

import androidx.fragment.app.Fragment

import androidx.lifecycle.lifecycleScope

import com.skcleantec.telecrm.R

import com.skcleantec.telecrm.api.ApiClient

import com.skcleantec.telecrm.api.SmsTemplateDto

import com.skcleantec.telecrm.auth.TokenStore

import com.skcleantec.telecrm.databinding.FragmentDialBinding

import com.skcleantec.telecrm.realtime.AppEventBus

import com.skcleantec.telecrm.inquiry.InquiryDetailActivity
import com.skcleantec.telecrm.telephony.TelecrmCallHelper

import com.skcleantec.telecrm.ui.CustomerLookupState

import com.skcleantec.telecrm.ui.CustomerLookupUi

import com.skcleantec.telecrm.ui.SmsTemplateHelper

import kotlinx.coroutines.Dispatchers

import kotlinx.coroutines.Job

import kotlinx.coroutines.launch

import kotlinx.coroutines.withContext



class DialFragment : Fragment() {

    private var _binding: FragmentDialBinding? = null

    private val binding get() = _binding!!

    private val tokenStore by lazy { TokenStore.get(requireContext()) }

    private val apiClient by lazy { ApiClient.fromContext(requireContext()) }

    private val lookupState = CustomerLookupState()

    private var smsTemplates = listOf<SmsTemplateDto>()
    private var pendingPrefill: AppEventBus.DialPrefill? = null
    private var searchJob: Job? = null
    /** 번호 위 이름이 가리키는 번호(숫자만) — 번호를 고치면 이름을 숨긴다 */
    private var nameShownForDigits: String? = null

    private fun showDialCustomerName(label: String?, muted: Boolean, digits: String?) {
        val b = _binding ?: return
        if (label.isNullOrBlank()) {
            b.dialCustomerName.visibility = View.GONE
            nameShownForDigits = null
            return
        }
        b.dialCustomerName.text = label
        b.dialCustomerName.setTextColor(
            androidx.core.content.ContextCompat.getColor(
                requireContext(),
                if (muted) R.color.slate_500 else R.color.slate_900,
            ),
        )
        b.dialCustomerName.textSize = if (muted) 14f else 20f
        b.dialCustomerName.visibility = View.VISIBLE
        nameShownForDigits = digits
    }

    /** 조회 결과에서 「이름 · 닉네임」을 뽑아 번호 위에 보여 준다 */
    private fun applyDialCustomerName(json: org.json.JSONObject, phone: String) {
        val digits = phone.filter { it.isDigit() }
        if (digits.length < 8) {
            showDialCustomerName(null, false, null)
            return
        }
        when (json.optString("match")) {
            "existing" -> {
                val c = json.optJSONObject("customer")
                val name = c?.optString("name").orEmpty().trim()
                val nick = c?.optString("nickname").orEmpty().trim()
                val label = listOfNotNull(name.takeIf { it.isNotEmpty() }, nick.takeIf { it.isNotEmpty() && it != name })
                    .joinToString(" · ")
                showDialCustomerName(label.ifBlank { "이름 없는 고객" }, false, digits)
            }
            "new" -> showDialCustomerName("처음 보는 번호", true, digits)
            else -> showDialCustomerName(null, false, null)
        }
    }

    private val refreshListener = { loadSmsTemplates() }

    private val dialPrefillListener: (AppEventBus.DialPrefill) -> Unit = { prefill ->
        applyPrefill(prefill.phone, prefill.inquiryId, prefill.customerMatch)
    }

    fun applyPrefill(phone: String, inquiryId: String?, customerMatch: String?) {
        searchJob?.cancel()
        searchJob = null
        if (_binding == null) {
            pendingPrefill = AppEventBus.DialPrefill(phone, inquiryId, customerMatch)
            return
        }
        pendingPrefill = null
        CustomerLookupUi.clear(
            binding.candidatesContainer,
            binding.inquiriesContainer,
            binding.actionRow,
            lookupState,
        )
        binding.searchError.visibility = View.GONE
        showDialCustomerName(null, false, null)
        setPhoneSilently(phone)
        lookupState.selectedPhone = phone
        lookupState.selectedInquiryId = inquiryId
        lookupState.match = customerMatch?.takeIf { it.isNotBlank() } ?: "unknown"
        updatePhoneClearUi()
        updateActionRowVisibility()
        val digits = phone.filter { it.isDigit() }
        if (digits.length >= 8) {
            searchCustomer()
        }
    }

    /** lookup·접수 선택 결과를 다이얼 입력란과 맞춤 */
    private fun syncPhoneFieldFromLookup() {
        val digits = lookupState.selectedPhone.filter { it.isDigit() }
        if (digits.length < 8) return
        if (binding.inputPhone.text?.toString()?.filter { it.isDigit() } != digits) setPhoneSilently(digits)
        autoLookedUp = digits
        updatePhoneClearUi()
    }



    private val phoneWatcher = object : TextWatcher {

        override fun beforeTextChanged(s: CharSequence?, start: Int, count: Int, after: Int) = Unit

        override fun onTextChanged(s: CharSequence?, start: Int, before: Int, count: Int) {

            updatePhoneClearUi()

            updateActionRowVisibility()
            val typed = s?.toString()?.filter { it.isDigit() }.orEmpty()
            if (nameShownForDigits != null && typed != nameShownForDigits) {
                showDialCustomerName(null, false, null)
            }
            if (!suppressAuto) {
                if (typed != autoLookedUp) autoLookedUp = null
                scheduleAutoLookup(typed)
            }

        }

        override fun afterTextChanged(s: Editable?) = Unit

    }



    override fun onCreateView(

        inflater: android.view.LayoutInflater,

        container: android.view.ViewGroup?,

        savedInstanceState: Bundle?,

    ): View {

        _binding = FragmentDialBinding.inflate(inflater, container, false)

        return binding.root

    }



    override fun onViewCreated(view: View, savedInstanceState: Bundle?) {

        binding.inputPhone.showSoftInputOnFocus = false

        binding.inputPhone.addTextChangedListener(phoneWatcher)

        setupDialPad()

        binding.clearPhoneButton.setOnClickListener { clearPhone() }

        binding.clearPhoneTextButton.setOnClickListener { clearPhone() }

        binding.searchButton.setOnClickListener { searchFromTopField() }
        binding.inputName.setOnEditorActionListener { _, actionId, _ ->
            if (actionId == android.view.inputmethod.EditorInfo.IME_ACTION_SEARCH) {
                searchFromTopField()
                true
            } else {
                false
            }
        }

        binding.callButton.setOnClickListener { performCall() }

        binding.smsButton.setOnClickListener {

            TelecrmCallHelper.openSms(requireContext(), activePhone())

        }

        // 견적·내 문구 — 통화 상세와 같은 창 (내 문구 번호를 누르면 바로 복사)
        binding.phraseButton.setOnClickListener {
            val host = activity as? androidx.appcompat.app.AppCompatActivity ?: return@setOnClickListener
            com.skcleantec.telecrm.ui.CustomerSheets.openPhrases(
                host,
                com.skcleantec.telecrm.ui.CustomerSheets.Target(
                    binding.dialCustomerName.text?.toString().orEmpty().takeIf { binding.dialCustomerName.visibility == View.VISIBLE }.orEmpty(),
                    activePhone().filter { it.isDigit() },
                    null,
                ),
            )
        }

        loadSmsTemplates()

        updatePhoneClearUi()

        updateActionRowVisibility()

        AppEventBus.addDialPrefillListener(dialPrefillListener)
        pendingPrefill?.let { prefill ->
            applyPrefill(prefill.phone, prefill.inquiryId, prefill.customerMatch)
        }
    }



    private fun setupDialPad() {

        val digitKeys = mapOf(

            R.id.dialKey0 to "0",

            R.id.dialKey1 to "1",

            R.id.dialKey2 to "2",

            R.id.dialKey3 to "3",

            R.id.dialKey4 to "4",

            R.id.dialKey5 to "5",

            R.id.dialKey6 to "6",

            R.id.dialKey7 to "7",

            R.id.dialKey8 to "8",

            R.id.dialKey9 to "9",

            R.id.dialKeyStar to "*",

            R.id.dialKeyHash to "#",

        )

        // 손가락이 닿는 순간 바로 입력 + 짧은 진동 (떼는 순간을 기다리지 않아 빠르게 눌러도 빠지지 않음)
        digitKeys.forEach { (viewId, digit) ->
            val key = binding.root.findViewById<View>(viewId)
            key.setOnTouchListener { v, ev ->
                if (ev.actionMasked == android.view.MotionEvent.ACTION_DOWN) {
                    tapFeedback(v)
                    appendDigit(digit)
                }
                false
            }
            key.isSoundEffectsEnabled = false
        }

        binding.dialKeyBackspace.setOnClickListener {
            tapFeedback(it)
            backspaceDigit()
        }

        binding.dialKeyBackspace.setOnLongClickListener {
            it.performHapticFeedback(android.view.HapticFeedbackConstants.LONG_PRESS)
            clearPhone()
            true
        }

        fitDialToScreen()
    }

    private val vibrator by lazy {
        val c = requireContext()
        if (android.os.Build.VERSION.SDK_INT >= 31) {
            (c.getSystemService(android.content.Context.VIBRATOR_MANAGER_SERVICE) as? android.os.VibratorManager)?.defaultVibrator
        } else {
            @Suppress("DEPRECATION")
            c.getSystemService(android.content.Context.VIBRATOR_SERVICE) as? android.os.Vibrator
        }
    }

    /** 다이얼 누름 진동 — 휴대폰 터치 진동이 꺼져 있어도 아주 짧게 */
    private fun tapFeedback(v: View) {
        val done = v.performHapticFeedback(android.view.HapticFeedbackConstants.KEYBOARD_TAP)
        if (done && android.provider.Settings.System.getInt(
                requireContext().contentResolver, android.provider.Settings.System.HAPTIC_FEEDBACK_ENABLED, 1,
            ) == 1
        ) return
        runCatching {
            val vib = vibrator ?: return
            if (android.os.Build.VERSION.SDK_INT >= 29) {
                vib.vibrate(android.os.VibrationEffect.createPredefined(android.os.VibrationEffect.EFFECT_TICK))
            } else {
                vib.vibrate(android.os.VibrationEffect.createOneShot(12, 80))
            }
        }
    }

    /** 화면 폭·높이에 맞춰 다이얼 키와 아래 버튼(글자·아이콘)을 줄인다 */
    private fun fitDialToScreen() {
        val dm = resources.displayMetrics
        val wDp = dm.widthPixels / dm.density
        val hDp = dm.heightPixels / dm.density
        val fw = (wDp / 400f).coerceIn(0.7f, 1f)
        val fh = (hDp / 820f).coerceIn(0.72f, 1f)
        val f = minOf(fw, fh)
        fun px(dp: Float) = (dp * dm.density).toInt()

        listOf(
            R.id.dialKey0, R.id.dialKey1, R.id.dialKey2, R.id.dialKey3, R.id.dialKey4, R.id.dialKey5,
            R.id.dialKey6, R.id.dialKey7, R.id.dialKey8, R.id.dialKey9, R.id.dialKeyStar, R.id.dialKeyHash,
        ).forEach { id ->
            val key = binding.root.findViewById<com.google.android.material.button.MaterialButton>(id)
            key.layoutParams = key.layoutParams.apply { height = px(52f * f) }
            key.textSize = 22f * fw
            key.minimumHeight = 0
            key.minHeight = 0
        }
        binding.dialKeyBackspace.layoutParams = binding.dialKeyBackspace.layoutParams.apply { height = px(44f * f) }

        listOf(binding.callButton, binding.smsButton, binding.phraseButton).forEach { b ->
            b.textSize = 14f * fw
            b.iconSize = px(17f * fw)
            b.minWidth = 0
            b.minimumWidth = 0
            b.minHeight = px(44f * f)
            b.minimumHeight = px(44f * f)
            b.setPadding(px(4f * fw), 0, px(4f * fw), 0)
            b.iconPadding = px(3f * fw)
            // 그래도 칸이 좁으면 글자를 더 줄인다
            androidx.core.widget.TextViewCompat.setAutoSizeTextTypeUniformWithConfiguration(
                b, 9, (14f * fw).toInt().coerceAtLeast(10), 1, android.util.TypedValue.COMPLEX_UNIT_SP,
            )
        }
    }



    private fun appendDigit(digit: String) {

        val edit = binding.inputPhone.text
        if (edit == null) {
            binding.inputPhone.setText(digit)
        } else {
            edit.append(digit)
        }
        binding.inputPhone.setSelection(binding.inputPhone.text?.length ?: 0)

    }



    private fun backspaceDigit() {

        val current = binding.inputPhone.text?.toString().orEmpty()

        if (current.isEmpty()) return

        binding.inputPhone.setText(current.dropLast(1))

        binding.inputPhone.setSelection(binding.inputPhone.text?.length ?: 0)

    }



    private fun clearPhone() {

        binding.inputPhone.text?.clear()

        CustomerLookupUi.clear(binding.candidatesContainer, binding.inquiriesContainer, binding.actionRow, lookupState)

        updatePhoneClearUi()

        updateActionRowVisibility()

    }



    private fun updatePhoneClearUi() {

        val hasText = binding.inputPhone.text?.isNotEmpty() == true

        val vis = if (hasText) View.VISIBLE else View.GONE

        binding.clearPhoneButton.visibility = vis

        binding.clearPhoneTextButton.visibility = vis

    }



    /**
     * 「내 문구」 번호 줄 — 모바일 CRM 내 문구와 같은 목록·순서.
     * 누르면 입력된 번호로 문자 앱을 열고(번호가 없으면 복사만), 예전 문자 템플릿이 있으면 뒤에 붙인다.
     */
    private fun loadSmsTemplates() {
        val token = tokenStore.getToken() ?: return
        lifecycleScope.launch {
            val presets = withContext(Dispatchers.IO) { com.skcleantec.telecrm.ui.CustomerSheets.loadPresets(apiClient, token) }
            val templates = withContext(Dispatchers.IO) { apiClient.getSmsTemplates(token).getOrDefault(emptyList()) }
            if (_binding == null) return@launch
            smsTemplates = templates
            val c = requireContext()
            val strip = binding.smsTemplateChips
            strip.removeAllViews()
            presets.forEachIndexed { i, p ->
                val chip = com.skcleantec.telecrm.ui.CustomerSheets.phraseChip(c, i + 1, p.label)
                chip.setOnClickListener {
                    val phone = activePhone().filter { ch -> ch.isDigit() }
                    if (phone.length < 4) {
                        com.skcleantec.telecrm.ui.CustomerSheets.copy(c, p.text, "번호가 없어 「${p.label}」 복사만 했어요")
                    } else {
                        TelecrmCallHelper.openSms(c, phone, p.text)
                    }
                    lifecycleScope.launch(Dispatchers.IO) { apiClient.markMessagePresetUsed(token, p.id) }
                }
                strip.addView(chip, android.widget.LinearLayout.LayoutParams(
                    android.view.ViewGroup.LayoutParams.WRAP_CONTENT,
                    com.skcleantec.telecrm.ui.DetailKit.dp(c, 32),
                ).apply { if (i > 0) marginStart = com.skcleantec.telecrm.ui.DetailKit.dp(c, 6) })
            }
            templates.forEach { template ->
                val chip = com.skcleantec.telecrm.ui.CustomerSheets.phraseChip(c, 0, template.label).apply { text = template.label }
                chip.setOnClickListener { sendSmsTemplate(template) }
                strip.addView(chip, android.widget.LinearLayout.LayoutParams(
                    android.view.ViewGroup.LayoutParams.WRAP_CONTENT,
                    com.skcleantec.telecrm.ui.DetailKit.dp(c, 32),
                ).apply { if (strip.childCount > 0) marginStart = com.skcleantec.telecrm.ui.DetailKit.dp(c, 6) })
            }
            binding.smsTemplateEmpty.text = "저장된 내 문구가 없어요. 「견적·문구」 → 「문구 관리 ›」에서 만들 수 있어요."
            binding.smsTemplateEmpty.visibility = if (strip.childCount == 0) View.VISIBLE else View.GONE
        }
    }



    private fun sendSmsTemplate(template: SmsTemplateDto) {

        val token = tokenStore.getToken() ?: return

        val phone = activePhone()

        lifecycleScope.launch {

            var ctx = SmsTemplateHelper.placeholderCtxFromState(phone, lookupState)

            ctx = SmsTemplateHelper.enrichOrderLink(apiClient, token, ctx, lookupState.selectedInquiryId)

            lookupState.orderLink = ctx.orderLink

            SmsTemplateHelper.sendTemplate(requireContext(), phone, template, ctx)

        }

    }



    override fun onResume() {

        super.onResume()

        AppEventBus.addInboxRefreshListener(refreshListener)

        loadSmsTemplates()

        pendingPrefill?.let { prefill ->
            applyPrefill(prefill.phone, prefill.inquiryId, prefill.customerMatch)
        }

    }



    override fun onPause() {

        AppEventBus.removeInboxRefreshListener(refreshListener)

        super.onPause()

    }



    private fun updateActionRowVisibility() {

        val digits = binding.inputPhone.text?.toString()?.filter { it.isDigit() }.orEmpty()

        binding.actionRow.visibility =

            if (digits.length >= 8 || lookupState.selectedPhone.filter { it.isDigit() }.length >= 8) {

                View.VISIBLE

            } else {

                View.GONE

            }

    }



    /** 맨 위 검색칸 — 숫자면 번호로, 글자가 있으면 이름으로 찾는다 */
    private fun searchFromTopField() {
        val q = binding.inputName.text?.toString().orEmpty().trim()
        val digits = q.filter { it.isDigit() }
        val looksPhone = digits.length >= 4 && q.none { it.isLetter() }
        (requireContext().getSystemService(android.content.Context.INPUT_METHOD_SERVICE) as android.view.inputmethod.InputMethodManager)
            .hideSoftInputFromWindow(binding.inputName.windowToken, 0)
        if (looksPhone) {
            setPhoneSilently(digits)
            searchCustomer(phoneArg = digits, nameArg = "")
        } else {
            searchCustomer(phoneArg = "", nameArg = q)
        }
    }

    private var autoLookupJob: Job? = null
    private var autoLookedUp: String? = null

    /** 다이얼에 번호를 다 누르면(통화를 안 눌러도) 잠깐 뒤 고객 정보를 아래에 보여 준다 */
    private fun scheduleAutoLookup(digits: String) {
        autoLookupJob?.cancel()
        val complete = (digits.startsWith("01") && digits.length in 10..11) ||
            (digits.startsWith("0504") && digits.length == 12) ||
            (digits.startsWith("050") && !digits.startsWith("0504") && digits.length in 11..12) ||
            (digits.startsWith("02") && digits.length in 9..10) ||
            (digits.startsWith("0") && !digits.startsWith("01") && !digits.startsWith("02") && !digits.startsWith("050") && digits.length in 10..11)
        if (!complete || digits == autoLookedUp) return
        autoLookupJob = lifecycleScope.launch {
            kotlinx.coroutines.delay(450)
            if (_binding == null) return@launch
            val now = binding.inputPhone.text?.toString()?.filter { it.isDigit() }.orEmpty()
            if (now != digits || autoLookedUp == digits) return@launch
            searchCustomer(phoneArg = digits, nameArg = "", quiet = true)
        }
    }

    private fun searchCustomer(phoneArg: String? = null, nameArg: String? = null, quiet: Boolean = false) {
        val token = tokenStore.getToken() ?: return
        val phone = (phoneArg ?: binding.inputPhone.text?.toString().orEmpty()).trim()
        val name = nameArg.orEmpty().trim()
        // 이 번호는 조회했다고 적어 둔다 — 번호 칸이 다시 바뀌어도 같은 번호면 또 조회하지 않음
        phone.filter { it.isDigit() }.takeIf { it.length >= 8 }?.let { autoLookedUp = it }
        if (!quiet) binding.searchError.visibility = View.GONE
        if (phone.isBlank() && name.length < 2) {
            if (quiet) return
            binding.searchError.text = "전화번호 또는 이름(2자 이상)을 입력해 주세요."
            binding.searchError.visibility = View.VISIBLE
            return
        }
        CustomerLookupUi.clear(binding.candidatesContainer, binding.inquiriesContainer, binding.actionRow, lookupState)
        binding.progress.visibility = View.VISIBLE
        binding.searchButton.isEnabled = false
        searchJob?.cancel()
        searchJob = lifecycleScope.launch {
            val result = withContext(Dispatchers.IO) {
                apiClient.customerLookup(token, phone.takeIf { it.isNotBlank() }, name.takeIf { it.isNotBlank() })
            }
            if (_binding == null) return@launch
            binding.progress.visibility = View.GONE
            binding.searchButton.isEnabled = true
            result.onSuccess { json ->
                applyDialCustomerName(json, phone)
                CustomerLookupUi.render(
                    requireContext(),
                    json,
                    phone,
                    binding.candidatesContainer,
                    binding.inquiriesContainer,
                    binding.actionRow,
                    lookupState,
                    onPickSearch = { p, n ->
                        setPhoneSilently(p)
                        searchCustomer(phoneArg = p, nameArg = n)
                    },
                    onInquirySelected = {
                        syncPhoneFieldFromLookup()
                        updateActionRowVisibility()
                    },
                    onOpenDetail = { lookup, index ->
                        InquiryDetailActivity.open(requireContext(), lookup, index)
                    },
                )
                // 자동 조회는 손으로 누른 번호를 바꾸지 않는다
                if (!quiet) syncPhoneFieldFromLookup()
                if (!lookupState.selectedInquiryId.isNullOrBlank()) {
                    val link = withContext(Dispatchers.IO) {
                        apiClient.getOrderFormLink(token, lookupState.selectedInquiryId!!).getOrNull()
                    }
                    lookupState.orderLink = link
                }
                updateActionRowVisibility()
            }.onFailure {
                if (!quiet) {
                    binding.searchError.text = it.message
                    binding.searchError.visibility = View.VISIBLE
                }
                updateActionRowVisibility()
            }
        }
    }

    /** 번호 칸을 프로그램이 바꿀 때 — 자동 조회를 다시 부르지 않게 */
    private var suppressAuto = false

    private fun setPhoneSilently(value: String) {
        suppressAuto = true
        binding.inputPhone.setText(value)
        binding.inputPhone.setSelection(binding.inputPhone.text?.length ?: 0)
        suppressAuto = false
    }

    private fun performCall() {

        val phone = resolvedCallPhone()

        val activity = requireActivity()

        val match =
            if (lookupState.match in listOf("existing", "new", "pick")) lookupState.match else "unknown"

        if (activity is MainActivity) {
            TelecrmCallHelper.placeCall(activity, phone, lookupState.selectedInquiryId, match)
        } else {
            TelecrmCallHelper.dial(requireContext(), phone)
        }

        val token = tokenStore.getToken() ?: return

        TelecrmCallHelper.logOutboundCall(
            requireContext(), apiClient, token, phone, lookupState.selectedInquiryId, match,
        )

    }



    private fun resolvedCallPhone(): String {
        val fieldDigits = binding.inputPhone.text?.toString()?.filter { it.isDigit() }.orEmpty()
        if (fieldDigits.length >= 4) return fieldDigits
        val lookupDigits = lookupState.selectedPhone.filter { it.isDigit() }
        return lookupDigits
    }

    private fun activePhone(): String = resolvedCallPhone()



    override fun onDestroyView() {

        AppEventBus.removeDialPrefillListener(dialPrefillListener)

        binding.inputPhone.removeTextChangedListener(phoneWatcher)

        _binding = null

        super.onDestroyView()

    }

}


