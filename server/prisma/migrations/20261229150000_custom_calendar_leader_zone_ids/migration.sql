-- 개별 캘린더 담당 그룹(권역) — 그룹 팀장 자동 포함
ALTER TABLE "user_custom_calendars" ADD COLUMN IF NOT EXISTS "leader_zone_ids" JSONB;
