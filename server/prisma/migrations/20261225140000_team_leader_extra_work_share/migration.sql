-- 팀장 추가 시공 비율 (null = 따로 계산하지 않음)
ALTER TABLE "users" ADD COLUMN IF NOT EXISTS "team_leader_extra_work_share_bps" INTEGER;
-- 마케터 추가 시공 수당 비율 (null = 지급하지 않음, 설정만 저장)
ALTER TABLE "users" ADD COLUMN IF NOT EXISTS "marketer_extra_work_bonus_bps" INTEGER;
