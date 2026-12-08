-- 공지 「확인 요청」: 받는 사람이 「확인했습니다」를 누를 때까지 10분마다 다시 알림
ALTER TABLE "messages" ADD COLUMN IF NOT EXISTS "ack_required" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "messages" ADD COLUMN IF NOT EXISTS "ack_at" TIMESTAMP(3);
ALTER TABLE "messages" ADD COLUMN IF NOT EXISTS "ack_reminded_at" TIMESTAMP(3);
ALTER TABLE "messages" ADD COLUMN IF NOT EXISTS "ack_remind_count" INTEGER NOT NULL DEFAULT 0;
ALTER TABLE "messages" ADD COLUMN IF NOT EXISTS "ack_stopped_at" TIMESTAMP(3);
CREATE INDEX IF NOT EXISTS "messages_ack_required_ack_at_idx" ON "messages"("ack_required", "ack_at");
