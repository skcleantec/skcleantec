-- 건축물 유형 선택지(업체 공통) — 발급 화면 톱니바퀴에서 저장
ALTER TABLE "order_form_config" ADD COLUMN IF NOT EXISTS "property_type_options_json" JSONB;
