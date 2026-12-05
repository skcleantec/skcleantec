-- 휴대폰 「청소비서 마케터」 앱 연결 안내 끄기 · 마지막 연결 시각
ALTER TABLE "users" ADD COLUMN "telecrm_app_notice_off" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "users" ADD COLUMN "telecrm_app_last_seen_at" TIMESTAMP(3);
