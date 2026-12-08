-- 예약 변경·취소 알림톡. 같은 변경 이력은 진행 중인 발송이 있으면 한 번만 보낸다.

ALTER TABLE "alimtalk_send_logs"
  ADD COLUMN IF NOT EXISTS "change_log_id" TEXT;

CREATE INDEX IF NOT EXISTS "alimtalk_send_logs_change_log_id_idx"
  ON "alimtalk_send_logs" ("change_log_id");

CREATE UNIQUE INDEX IF NOT EXISTS "alimtalk_send_logs_change_log_open"
  ON "alimtalk_send_logs" ("change_log_id")
  WHERE "change_log_id" IS NOT NULL
    AND "charge_status" IN ('FREE', 'PAID', 'PENDING', 'AWAITING_RESULT');

INSERT INTO "alimtalk_templates" (
  "id",
  "code",
  "solapi_template_id",
  "name",
  "trigger_type",
  "is_active",
  "provider",
  "barobill_template_name",
  "barobill_sms_subject",
  "barobill_sms_message",
  "created_at",
  "updated_at"
) VALUES (
  gen_random_uuid(),
  'CBISEO_CUST_CHANGE',
  '',
  '[고객] 예약 내용 변경 안내',
  'manual',
  true,
  'barobill',
  '[고객] 예약 내용 변경 안내',
  $chg_subject$[청소비서] #{브랜드명} 예약 변경 안내$chg_subject$,
  $chg_body$#{고객명}님, 예약 내용이 바뀌어 안내드립니다.

#{변경내용}

발주계약서 확인
https://www.cbiseo.com/order/#{발주토큰}?tenant=#{업체코드}&brand=#{브랜드코드}

[취소·변경·문의]
업체명 #{업체명}
전화번호 #{문의전화}$chg_body$,
  NOW(),
  NOW()
)
ON CONFLICT ("code") DO UPDATE SET
  "barobill_template_name" = EXCLUDED."barobill_template_name",
  "barobill_sms_subject" = EXCLUDED."barobill_sms_subject",
  "barobill_sms_message" = EXCLUDED."barobill_sms_message",
  "updated_at" = NOW();
