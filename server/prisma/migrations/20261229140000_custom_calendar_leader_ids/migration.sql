-- 개별 캘린더 담당 팀장(자리·마감 계산)
ALTER TABLE "user_custom_calendars" ADD COLUMN IF NOT EXISTS "leader_ids" JSONB;
