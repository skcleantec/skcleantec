package com.skcleantec.telecrm.ui

enum class StatusBadgeTone(val fgRes: Int, val bgRes: Int) {
    SUCCESS(com.skcleantec.telecrm.R.color.emerald_600, com.skcleantec.telecrm.R.drawable.bg_badge_emerald),
    WARN(com.skcleantec.telecrm.R.color.amber_500, com.skcleantec.telecrm.R.drawable.bg_badge_amber),
    DANGER(com.skcleantec.telecrm.R.color.rose_500, com.skcleantec.telecrm.R.drawable.bg_badge_rose),
    INFO(com.skcleantec.telecrm.R.color.blue_600, com.skcleantec.telecrm.R.drawable.bg_badge_blue),
    NEUTRAL(com.skcleantec.telecrm.R.color.slate_600, com.skcleantec.telecrm.R.drawable.bg_badge_slate),
}

object TelecrmInquiryLabels {
    private val STATUS = mapOf(
        "PENDING" to "대기",
        "RECEIVED" to "예약완료",
        "DEPOSIT_PENDING" to "입금대기",
        "DEPOSIT_COMPLETED" to "입금완료",
        "ORDER_FORM_PENDING" to "미제출",
        "ASSIGNED" to "분배완료",
        "IN_PROGRESS" to "진행중",
        "COMPLETED" to "완료",
        "ON_HOLD" to "보류",
        "CANCELLED" to "취소",
    )

    fun statusLabel(code: String?): String {
        val key = code?.trim().orEmpty()
        if (key.isEmpty()) return "-"
        return STATUS[key] ?: key
    }

    fun statusTone(code: String?): StatusBadgeTone = when (code?.trim()) {
        "RECEIVED", "ASSIGNED", "IN_PROGRESS", "COMPLETED" -> StatusBadgeTone.SUCCESS
        "DEPOSIT_PENDING", "DEPOSIT_COMPLETED", "ORDER_FORM_PENDING", "PENDING" -> StatusBadgeTone.WARN
        "CANCELLED", "ON_HOLD" -> StatusBadgeTone.DANGER
        else -> StatusBadgeTone.NEUTRAL
    }

    /** 부재·보류(후속 DB) 상태 — PC CRM 처리 구분과 같은 이름 (미소·숨고 고객 대부분이 여기에 저장된다) */
    private val FOLLOWUP_STATUS = mapOf(
        "REQUESTED" to "요청",
        "ABSENT" to "부재",
        "DEPOSIT_PENDING" to "예약금 대기",
        "ON_HOLD" to "보류·고민",
        "RESERVED" to "입금 완료",
        "FULFILLED" to "처리 완료",
        "OTHER_COMPANY_HIRED" to "다른업체고용",
        "CHAT" to "💬 채팅",
        "CONSULT_DONE" to "✓ 상담완료",
    )

    fun followupStatusLabel(code: String?): String {
        val key = code?.trim().orEmpty()
        if (key.isEmpty()) return "-"
        return FOLLOWUP_STATUS[key] ?: key
    }

    fun matchLabel(match: String?): String = when (match) {
        "existing" -> "기존 고객"
        "new" -> "신규 고객"
        "pick" -> "동명이인 선택"
        else -> match?.takeIf { it.isNotBlank() } ?: "-"
    }
}
