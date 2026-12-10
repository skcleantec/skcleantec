package com.skcleantec.telecrm.api

import okhttp3.MediaType.Companion.toMediaType
import okhttp3.OkHttpClient
import okhttp3.Request
import okhttp3.RequestBody.Companion.toRequestBody
import org.json.JSONArray
import org.json.JSONObject
import java.util.concurrent.TimeUnit
import android.content.Context
import com.skcleantec.telecrm.auth.TokenStore

data class LoginResult(
    val token: String,
    val userName: String?,
    val userId: String?,
)

data class SmsTemplateDto(
    val id: String,
    val label: String,
    val body: String,
    val imageUrl: String?,
)

class ApiClient(private val baseUrl: String) {
    private val client = OkHttpClient.Builder()
        .connectTimeout(20, TimeUnit.SECONDS)
        .readTimeout(30, TimeUnit.SECONDS)
        .build()

    private val jsonMedia = "application/json; charset=utf-8".toMediaType()

    companion object {
        fun fromContext(context: Context): ApiClient {
            val store = TokenStore.get(context.applicationContext)
            return ApiClient(ApiEnvironment.resolveForUser(store.getLoginId(), store.getApiBaseUrl()))
        }
    }

    fun login(tenantSlug: String, loginId: String, password: String): Result<LoginResult> {
        return runCatching {
            val body = JSONObject()
                .put("tenantSlug", tenantSlug.trim())
                .put("email", loginId.trim().lowercase())
                .put("password", password)
                .toString()
                .toRequestBody(jsonMedia)

            val request = Request.Builder()
                .url("$baseUrl/api/auth/login")
                .post(body)
                .build()

            client.newCall(request).execute().use { response ->
                val raw = response.body?.string().orEmpty()
                if (!response.isSuccessful) {
                    val err = runCatching { JSONObject(raw).optString("error") }.getOrNull()
                    throw IllegalStateException(err?.takeIf { it.isNotBlank() } ?: "로그인에 실패했습니다.")
                }
                val json = JSONObject(raw)
                val token = json.getString("token")
                val userName = json.optJSONObject("user")?.optString("name")
                val userId = json.optJSONObject("user")?.optString("id")
                LoginResult(token = token, userName = userName, userId = userId)
            }
        }
    }

    fun customerLookupBatch(token: String, phones: List<String>): Result<JSONArray> {
        return runCatching {
            val arr = JSONArray()
            phones.distinct().take(30).forEach { arr.put(it) }
            if (arr.length() == 0) return Result.success(JSONArray())
            val body = JSONObject().put("phones", arr).toString().toRequestBody(jsonMedia)
            val request = Request.Builder()
                .url("$baseUrl/api/crm/customer-lookup/batch")
                .addHeader("Authorization", "Bearer $token")
                .post(body)
                .build()
            client.newCall(request).execute().use { response ->
                val raw = response.body?.string().orEmpty()
                if (!response.isSuccessful) {
                    val err = runCatching { JSONObject(raw).optString("error") }.getOrNull()
                    throw IllegalStateException(err?.takeIf { it.isNotBlank() } ?: "고객 조회 실패")
                }
                JSONObject(raw).optJSONArray("items") ?: JSONArray()
            }
        }
    }

    /** 미소 고객번호들의 청소비서 저장 상태 (없는 번호는 빠짐) — 미소 화면 딱지·전화 버튼용 */
    fun misoCustomersLookup(token: String, customerIds: List<String>, workBrand: String): Result<JSONArray> {
        return runCatching {
            val arr = JSONArray()
            customerIds.distinct().take(50).forEach { arr.put(it) }
            if (arr.length() == 0) return Result.success(JSONArray())
            val body = JSONObject().put("customerIds", arr).toString().toRequestBody(jsonMedia)
            val request = Request.Builder()
                // workBrand 가 비면 서버가 이 마케터의 기본 브랜드로 찾는다 (업체코드 sk ≠ 브랜드 이름이라 넣지 않음)
                .url(
                    "$baseUrl/api/crm/miso-customers/lookup" +
                        (if (workBrand.isBlank()) "" else "?workBrand=" + java.net.URLEncoder.encode(workBrand, "UTF-8")),
                )
                .addHeader("Authorization", "Bearer $token")
                .post(body)
                .build()
            client.newCall(request).execute().use { response ->
                val raw = response.body?.string().orEmpty()
                if (!response.isSuccessful) throw IllegalStateException("조회 실패 ${response.code}")
                JSONObject(raw).optJSONArray("customers") ?: JSONArray()
            }
        }
    }

    /** 로그인 연장 — 아직 살아 있는 토큰을 30일짜리 새 토큰으로 바꾼다. 만료됐으면 401 → 다시 로그인 필요 */
    fun renewSession(token: String): Result<String> = runCatching {
        val body = JSONObject().put("scope", "crm").toString().toRequestBody(jsonMedia)
        val request = Request.Builder()
            .url("$baseUrl/api/auth/renew-session")
            .addHeader("Authorization", "Bearer $token")
            .post(body)
            .build()
        client.newCall(request).execute().use { response ->
            val raw = response.body?.string().orEmpty()
            if (!response.isSuccessful) throw IllegalStateException("연장 실패 ${response.code}")
            JSONObject(raw).optString("token").takeIf { it.isNotBlank() } ?: throw IllegalStateException("연장 실패")
        }
    }

    /** 오토봇 딱지 전체 { marks: { 고객번호: {kind, word, at} } } — 청소비서 서버가 오토봇에서 대신 받아 준다 */
    fun misoMarks(token: String, workBrand: String): Result<JSONObject> = runCatching {
        val request = Request.Builder()
            .url("$baseUrl/api/crm/miso-customers/marks?workBrand=" + java.net.URLEncoder.encode(workBrand, "UTF-8"))
            .addHeader("Authorization", "Bearer $token")
            .get()
            .build()
        client.newCall(request).execute().use { response ->
            val raw = response.body?.string().orEmpty()
            if (!response.isSuccessful) throw IllegalStateException("못 받음 ${response.code}")
            JSONObject(raw).optJSONObject("marks") ?: JSONObject()
        }
    }

    /** 숨고 「견적 읽음」 3일치 { 방번호: {customer, region, date, read_at, handled, ...} } — 브랜드 이름별 */
    fun soomgoReads(token: String, brandName: String): Result<JSONObject> = runCatching {
        val request = Request.Builder()
            .url("$baseUrl/api/crm/soomgo-reads?brand=" + java.net.URLEncoder.encode(brandName, "UTF-8"))
            .addHeader("Authorization", "Bearer $token")
            .get()
            .build()
        client.newCall(request).execute().use { response ->
            val raw = response.body?.string().orEmpty()
            if (!response.isSuccessful) throw IllegalStateException("못 받음 ${response.code}")
            JSONObject(raw).optJSONObject("reads") ?: JSONObject()
        }
    }

    /** 미소 방에서 읽은 딱지 한 건을 올린다 (청소비서 서버 → 오토봇) */
    fun misoMarksPost(token: String, workBrand: String, item: JSONObject): Result<Unit> = runCatching {
        val body = JSONObject().put("items", JSONArray().put(item)).toString().toRequestBody(jsonMedia)
        val request = Request.Builder()
            .url("$baseUrl/api/crm/miso-customers/marks?workBrand=" + java.net.URLEncoder.encode(workBrand, "UTF-8"))
            .addHeader("Authorization", "Bearer $token")
            .post(body)
            .build()
        client.newCall(request).execute().use { response ->
            if (!response.isSuccessful) throw IllegalStateException("딱지 올리기 실패")
        }
    }

    fun listCallSessions(token: String, fromYmd: String, toYmd: String, phone: String): Result<JSONArray> {
        val digits = java.net.URLEncoder.encode(phone.filter { it.isDigit() }, Charsets.UTF_8.name())
        return authorizedGet(
            "/api/crm/call-sessions?from=$fromYmd&to=$toYmd&phone=$digits&limit=50&offset=0",
            token,
        ).map { it.optJSONArray("items") ?: JSONArray() }
    }

    fun getInquiry(token: String, inquiryId: String): Result<JSONObject> {
        val id = java.net.URLEncoder.encode(inquiryId, Charsets.UTF_8.name())
        return authorizedGet("/api/inquiries/$id", token)
    }

    fun customerLookup(token: String, phone: String?, name: String?): Result<JSONObject> {
        return runCatching {
            val parts = mutableListOf<String>()
            phone?.trim()?.takeIf { it.isNotEmpty() }?.let {
                parts.add("phone=${java.net.URLEncoder.encode(it, Charsets.UTF_8.name())}")
            }
            name?.trim()?.takeIf { it.isNotEmpty() }?.let {
                parts.add("name=${java.net.URLEncoder.encode(it, Charsets.UTF_8.name())}")
            }
            if (parts.isEmpty()) throw IllegalStateException("전화번호 또는 이름(2자 이상)을 입력해 주세요.")
            authorizedGet("/api/crm/customer-lookup?${parts.joinToString("&")}", token).getOrThrow()
        }
    }

    fun getCallSessionSummary(token: String, dayYmd: String): Result<JSONObject> {
        return authorizedGet("/api/crm/call-sessions/summary?day=$dayYmd", token)
    }

    fun getSmsTemplates(token: String): Result<List<SmsTemplateDto>> {
        return authorizedGet("/api/crm/sms-templates?scope=work", token).map { json ->
            val arr = json.optJSONArray("templates") ?: JSONArray()
            buildList {
                for (i in 0 until arr.length()) {
                    val row = arr.getJSONObject(i)
                    add(
                        SmsTemplateDto(
                            id = row.optString("id"),
                            label = row.optString("label"),
                            body = row.optString("body"),
                            imageUrl = row.optString("imageUrl").takeIf { it.isNotBlank() },
                        ),
                    )
                }
            }
        }
    }

    fun getOrderFormLink(token: String, inquiryId: String): Result<String> {
        return authorizedGet("/api/crm/order-form-link?inquiryId=${java.net.URLEncoder.encode(inquiryId, Charsets.UTF_8.name())}", token)
            .map { it.optString("url") }
    }

    /** 부재·보류 한 건 (메모 저장 직전 최신 메모 읽기용) */
    fun getFollowup(token: String, followupId: String): Result<JSONObject> {
        val id = java.net.URLEncoder.encode(followupId, Charsets.UTF_8.name())
        return authorizedGet("/api/order-followups/$id", token).map { it.optJSONObject("item") ?: it }
    }

    /** 부재·보류 메모 바꾸기 — PC CRM 부재보류 메모와 같은 칸 (기록에 「메모」로 남음) */
    fun patchFollowupMemo(token: String, followupId: String, memo: String): Result<Unit> = runCatching {
        val body = JSONObject().put("memo", memo).toString().toRequestBody(jsonMedia)
        val request = Request.Builder()
            .url("$baseUrl/api/order-followups/${java.net.URLEncoder.encode(followupId, "UTF-8")}")
            .addHeader("Authorization", "Bearer $token")
            .patch(body)
            .build()
        client.newCall(request).execute().use { response ->
            if (!response.isSuccessful) {
                val raw = response.body?.string().orEmpty()
                val err = runCatching { JSONObject(raw).optString("error") }.getOrNull()
                throw IllegalStateException(err?.takeIf { it.isNotBlank() } ?: "메모 저장 실패 (${response.code})")
            }
        }
    }

    /** 접수 메모 바꾸기 — PC 접수 메모와 같은 칸 */
    fun patchInquiryMemo(token: String, inquiryId: String, memo: String): Result<Unit> = runCatching {
        val body = JSONObject().put("memo", memo).toString().toRequestBody(jsonMedia)
        val request = Request.Builder()
            .url("$baseUrl/api/inquiries/${java.net.URLEncoder.encode(inquiryId, "UTF-8")}")
            .addHeader("Authorization", "Bearer $token")
            .patch(body)
            .build()
        client.newCall(request).execute().use { response ->
            if (!response.isSuccessful) {
                val raw = response.body?.string().orEmpty()
                val err = runCatching { JSONObject(raw).optString("error") }.getOrNull()
                throw IllegalStateException(err?.takeIf { it.isNotBlank() } ?: "메모 저장 실패 (${response.code})")
            }
        }
    }

    /** PC CRM 머리 숫자와 같은 오늘 업무 (연결·미연결·연결시간·예약완료·부재보류) */
    fun getWorkdeskStats(token: String, dayYmd: String): Result<JSONObject> =
        authorizedGet("/api/crm/workdesk-stats?day=$dayYmd", token)

    /** 가망 고객 오늘·지난 연락 */
    fun getFollowupHotSummary(token: String): Result<JSONObject> =
        authorizedGet("/api/order-followups/hot-summary", token)

    /** 부재·보류 목록 (PC CRM 부재보류와 같은 목록). platform = soomgo / miso / null */
    /** 부재·보류 한 건의 접촉 이력(통화·부재 등) — 새 서버. 없으면(404) 예전 기록(logs)으로 */
    fun followupContactHistory(token: String, followupId: String): Result<JSONObject> {
        val id = java.net.URLEncoder.encode(followupId, "UTF-8")
        return authorizedGet("/api/order-followups/$id/contact-history", token).recoverCatching {
            val logs = authorizedGet("/api/order-followups/$id/logs", token).getOrThrow()
            JSONObject().put("items", logs.optJSONArray("logs") ?: logs.optJSONArray("items") ?: org.json.JSONArray()).put("legacy", true)
        }
    }

    fun listFollowups(token: String, platform: String?, status: String?, offset: Int, limit: Int = 30, query: String = "", operatingCompanyId: String? = null): Result<JSONObject> {
        val q = mutableListOf("limit=$limit", "offset=$offset")
        if (!operatingCompanyId.isNullOrBlank()) q += "operatingCompanyId=" + java.net.URLEncoder.encode(operatingCompanyId, "UTF-8")
        if (!platform.isNullOrBlank()) q += "platform=$platform"
        if (!status.isNullOrBlank()) q += "status=$status"
        val text = query.trim()
        if (text.isNotEmpty()) {
            val enc = java.net.URLEncoder.encode(text, "UTF-8")
            // q = 이름·아이디(닉네임)·전화번호 중 하나. q 를 모르는 예전 서버도 이름·전화번호로는 찾게 같이 보낸다
            q += "q=$enc"
            val digits = text.filter { it.isDigit() }
            if (digits.length >= 4 && digits.length == text.replace("-", "").replace(" ", "").length) q += "phone=$digits"
            else q += "customerName=$enc"
        }
        return authorizedGet("/api/order-followups?${q.joinToString("&")}", token)
    }

    /** 부재 +1 — PC CRM 「부재+1」과 같음 (부재 횟수 올리고 기록 남김). 바뀐 줄을 돌려준다 */
    fun deferFollowup(token: String, id: String): Result<JSONObject> = runCatching {
        val request = Request.Builder()
            .url("$baseUrl/api/order-followups/${java.net.URLEncoder.encode(id, "UTF-8")}/defer")
            .addHeader("Authorization", "Bearer $token")
            .post(JSONObject().put("note", "").toString().toRequestBody(jsonMedia))
            .build()
        client.newCall(request).execute().use { response ->
            val raw = response.body?.string().orEmpty()
            if (!response.isSuccessful) {
                val err = runCatching { JSONObject(raw).optString("error") }.getOrNull()
                throw IllegalStateException(err?.takeIf { it.isNotBlank() } ?: "부재를 올리지 못했어요 (${response.code})")
            }
            JSONObject(raw)
        }
    }

    /** 부재·보류 상태 바꾸기 */
    fun patchFollowupStatus(token: String, id: String, status: String): Result<Unit> = runCatching {
        val body = JSONObject().put("status", status).toString().toRequestBody(jsonMedia)
        val request = Request.Builder()
            .url("$baseUrl/api/order-followups/${java.net.URLEncoder.encode(id, "UTF-8")}")
            .addHeader("Authorization", "Bearer $token")
            .patch(body)
            .build()
        client.newCall(request).execute().use { response ->
            if (!response.isSuccessful) {
                val raw = response.body?.string().orEmpty()
                val err = runCatching { JSONObject(raw).optString("error") }.getOrNull()
                throw IllegalStateException(err?.takeIf { it.isNotBlank() } ?: "상태를 바꾸지 못했어요 (${response.code})")
            }
        }
    }

    /** 고객에게 보낼 링크(발주서·리뷰 페이백·C/S)와 보낼 글 — 서버가 아직 없으면 실패 */
    fun getCustomerLinks(token: String, inquiryId: String): Result<JSONObject> =
        authorizedGet("/api/crm/customer-links?inquiryId=${java.net.URLEncoder.encode(inquiryId, "UTF-8")}", token)

    /** 내가 쓸 수 있는 작업 브랜드(타나클린·SK클린텍 등) — PC CRM 브랜드 고르기와 같은 목록 */
    fun myOperatingCompanies(token: String): Result<JSONArray> =
        authorizedGet("/api/operating-companies/my", token).map { it.optJSONArray("items") ?: JSONArray() }

    /** 이 브랜드의 숨고 로그인 계정 (숨고 화면 자동 로그인용 — 저장하지 않고 로그인 칸 채울 때만 쓴다) */
    fun soomgoCredentials(token: String, operatingCompanyId: String): Result<JSONObject> =
        authorizedGet("/api/crm/soomgo/credentials?operatingCompanyId=${java.net.URLEncoder.encode(operatingCompanyId, "UTF-8")}", token)

    /** 내 문구(모바일 CRM 「내 문구」와 같은 목록) */
    fun getMessagePresets(token: String): Result<JSONArray> =
        authorizedGet("/api/crm/soomgo-message-presets?scope=work", token).map { it.optJSONArray("presets") ?: JSONArray() }

    fun getMessagePresetUseStates(token: String): Result<JSONArray> =
        authorizedGetRaw("/api/crm/soomgo-message-presets/use-states", token).map { raw ->
            val t = raw.trim()
            if (t.startsWith("[")) JSONArray(t) else JSONObject(t).optJSONArray("states") ?: JSONArray()
        }

    fun markMessagePresetUsed(token: String, id: String): Result<Unit> = runCatching {
        val request = Request.Builder()
            .url("$baseUrl/api/crm/soomgo-message-presets/${java.net.URLEncoder.encode(id, "UTF-8")}/used")
            .addHeader("Authorization", "Bearer $token")
            .post("{}".toRequestBody(jsonMedia))
            .build()
        client.newCall(request).execute().use { }
    }

    fun getMobileConfig(token: String): Result<JSONObject> {
        return authorizedGet("/api/crm/mobile-config", token)
    }

    fun getAdminNavBadges(token: String): Result<JSONObject> =
        authorizedGet("/api/admin/nav-badges", token)

    fun fetchPendingMobileDispatches(token: String): Result<List<com.skcleantec.telecrm.dispatch.TelecrmDispatchPayload>> {
        return authorizedGet("/api/crm/mobile-dispatch/pending", token).map { json ->
            val items = json.optJSONArray("items") ?: JSONArray()
            buildList {
                for (i in 0 until items.length()) {
                    add(com.skcleantec.telecrm.dispatch.TelecrmDispatchPayload.fromJson(items.getJSONObject(i)))
                }
            }
        }
    }

    fun getUnreadMessageCount(token: String): Result<Int> =
        authorizedGet("/api/messages/unread-count", token).map { it.optInt("count", 0) }

    fun getConversations(token: String): Result<JSONArray> =
        authorizedGetArray("/api/messages/conversations", token)

    fun getMessages(token: String, userId: String): Result<JSONArray> =
        authorizedGetArray("/api/messages/$userId", token)

    fun sendMessage(token: String, receiverId: String, content: String): Result<Unit> {
        return runCatching {
            val body = JSONObject()
                .put("receiverId", receiverId)
                .put("content", content.trim())
                .toString()
                .toRequestBody(jsonMedia)
            val request = Request.Builder()
                .url("$baseUrl/api/messages")
                .addHeader("Authorization", "Bearer $token")
                .post(body)
                .build()
            client.newCall(request).execute().use { response ->
                if (!response.isSuccessful) {
                    val raw = response.body?.string().orEmpty()
                    val err = runCatching { JSONObject(raw).optString("error") }.getOrNull()
                    throw IllegalStateException(err ?: "메시지 전송 실패")
                }
            }
        }
    }

    fun postCallSession(token: String, payload: JSONObject): Result<Unit> {
        return runCatching {
            val body = payload.toString().toRequestBody(jsonMedia)
            val request = Request.Builder()
                .url("$baseUrl/api/crm/call-sessions")
                .addHeader("Authorization", "Bearer $token")
                .post(body)
                .build()
            client.newCall(request).execute().use { response ->
                if (!response.isSuccessful) {
                    val raw = response.body?.string().orEmpty()
                    val err = runCatching { JSONObject(raw).optString("error") }.getOrNull()
                    throw IllegalStateException(err ?: "통화 기록 저장 실패")
                }
            }
        }
    }

    fun syncCallSession(token: String, payload: JSONObject): Result<Unit> {
        return runCatching {
            val body = payload.toString().toRequestBody(jsonMedia)
            val request = Request.Builder()
                .url("$baseUrl/api/crm/call-sessions/sync")
                .addHeader("Authorization", "Bearer $token")
                .post(body)
                .build()
            client.newCall(request).execute().use { response ->
                if (!response.isSuccessful) {
                    val raw = response.body?.string().orEmpty()
                    val err = runCatching { JSONObject(raw).optString("error") }.getOrNull()
                    throw IllegalStateException(err ?: "통화 동기화 실패")
                }
            }
        }
    }

    /**
     * 업무에서 이 부재·보류 고객에게 전화를 걸 때 — 켜져 있는 PC CRM 이 그 고객을 불러오고 숨고·미소 채팅방까지 연다.
     * PC CRM 이 안 켜져 있으면 아무 일도 없다. 실패해도 전화에는 영향 없음.
     */
    fun notifyMobileOpenFollowup(token: String, followupId: String): Result<Unit> = runCatching {
        val body = JSONObject().put("followupId", followupId).toString().toRequestBody(jsonMedia)
        val request = Request.Builder()
            .url("$baseUrl/api/crm/mobile-open-followup")
            .addHeader("Authorization", "Bearer $token")
            .post(body)
            .build()
        client.newCall(request).execute().use { /* 응답은 보지 않는다 */ }
    }

    /** SIM 수신 — PC CRM(브라우저)에 고객 lookup 실시간 전달 */
    fun notifyMobileIncomingRing(token: String, phone: String): Result<Unit> {
        return runCatching {
            val digits = phone.filter { it.isDigit() }
            if (digits.length < 4) return Result.success(Unit)
            val body = JSONObject().put("phone", digits).toString().toRequestBody(jsonMedia)
            val request = Request.Builder()
                .url("$baseUrl/api/crm/mobile-incoming-ring")
                .addHeader("Authorization", "Bearer $token")
                .post(body)
                .build()
            client.newCall(request).execute().use { response ->
                if (!response.isSuccessful) {
                    val raw = response.body?.string().orEmpty()
                    val err = runCatching { JSONObject(raw).optString("error") }.getOrNull()
                    throw IllegalStateException(err ?: "PC CRM 수신 알림 실패")
                }
            }
        }
    }

    private fun authorizedGetArray(path: String, token: String): Result<JSONArray> {
        return authorizedGetRaw(path, token).map { raw ->
            JSONArray(raw)
        }
    }

    private fun authorizedGet(path: String, token: String): Result<JSONObject> {
        return authorizedGetRaw(path, token).map { raw -> JSONObject(raw) }
    }

    /** JSON 을 POST 하고 JSON 을 받는다 */
    private fun authorizedPostJson(path: String, token: String, body: JSONObject): Result<JSONObject> = runCatching {
        val request = Request.Builder()
            .url("$baseUrl$path")
            .addHeader("Authorization", "Bearer $token")
            .post(body.toString().toRequestBody(jsonMedia))
            .build()
        client.newCall(request).execute().use { response ->
            val raw = response.body?.string().orEmpty()
            if (!response.isSuccessful) {
                val err = runCatching { JSONObject(raw).optString("error") }.getOrNull()
                throw IllegalStateException(err?.takeIf { it.isNotBlank() } ?: "API 오류 (${response.code})")
            }
            if (raw.isBlank()) JSONObject() else JSONObject(raw)
        }
    }

    /** 숨고·미소 채팅방 「상담완료」 — 그 방 고객을 부재·보류에서 상담완료로(undo 면 되돌림) */
    fun chatConsultDone(token: String, body: JSONObject, operatingCompanyId: String?): Result<JSONObject> =
        authorizedPostJson("/api/crm/chat-consult-done" + brandQuery(operatingCompanyId), token, body)

    /** 숨고 채팅 목록 줄(채팅방 번호·닉네임) → 청소비서에 저장된 상태 */
    fun soomgoCustomersLookup(token: String, rows: JSONArray, operatingCompanyId: String?): Result<JSONObject> =
        authorizedPostJson("/api/crm/soomgo-customers/lookup" + brandQuery(operatingCompanyId), token, JSONObject().put("rows", rows))

    private fun brandQuery(id: String?): String =
        id?.trim()?.takeIf { it.isNotBlank() }?.let { "?operatingCompanyId=" + java.net.URLEncoder.encode(it, "UTF-8") }.orEmpty()

    /** 채팅방 견적보내기 — 평수(와 구조) → AI 견적 금액 + 「견적보내기」 서식을 채운 글 */
    fun mobileQuotePrepare(token: String, body: JSONObject): Result<JSONObject> =
        authorizedPostJson("/api/crm/mobile-quote/prepare", token, body)

    /** 채팅방 견적보내기 — 보낸 뒤 PC 처럼 보낸 견적 기록 */
    fun mobileQuoteSent(token: String, body: JSONObject): Result<JSONObject> =
        authorizedPostJson("/api/crm/mobile-quote/sent", token, body)

    /** 견적 서식 사진 받기 (보낼 때 채팅방에 첨부) */
    fun downloadBytes(url: String): Result<Pair<ByteArray, String>> = runCatching {
        require(url.startsWith("https://")) { "사진 주소가 올바르지 않아요" }
        val request = Request.Builder().url(url).get().build()
        client.newCall(request).execute().use { response ->
            if (!response.isSuccessful) throw IllegalStateException("사진을 받지 못했어요 (${response.code})")
            val bytes = response.body?.bytes() ?: ByteArray(0)
            if (bytes.isEmpty() || bytes.size > 15 * 1024 * 1024) throw IllegalStateException("사진 크기가 올바르지 않아요")
            val type = response.header("Content-Type")?.substringBefore(';')?.trim()?.takeIf { it.startsWith("image/") } ?: "image/jpeg"
            bytes to type
        }
    }

    private fun authorizedGetRaw(path: String, token: String): Result<String> {
        return runCatching {
            val request = Request.Builder()
                .url("$baseUrl$path")
                .addHeader("Authorization", "Bearer $token")
                .get()
                .build()
            client.newCall(request).execute().use { response ->
                val raw = response.body?.string().orEmpty()
                if (!response.isSuccessful) {
                    val err = runCatching { JSONObject(raw).optString("error") }.getOrNull()
                    throw IllegalStateException(err?.takeIf { it.isNotBlank() } ?: "API 오류 (${response.code})")
                }
                raw
            }
        }
    }
}
