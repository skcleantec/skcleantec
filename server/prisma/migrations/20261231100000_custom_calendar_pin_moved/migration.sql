-- 맞춤 캘린더 「옮기기」 — 옮긴 접수는 다른 지역별 캘린더에서 숨김
ALTER TABLE "user_custom_calendar_inquiry_pins" ADD COLUMN IF NOT EXISTS "moved" BOOLEAN NOT NULL DEFAULT false;
