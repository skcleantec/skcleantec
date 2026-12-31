-- AI 상담봇 방: 접속 중·즐겨찾기·고용 때. 칸을 더하기만 한다.
ALTER TABLE "ai_chatbot_rooms" ADD COLUMN IF NOT EXISTS "hired_at" TIMESTAMP(3);
ALTER TABLE "ai_chatbot_rooms" ADD COLUMN IF NOT EXISTS "customer_user_id" VARCHAR(30);
ALTER TABLE "ai_chatbot_rooms" ADD COLUMN IF NOT EXISTS "customer_online" BOOLEAN;
ALTER TABLE "ai_chatbot_rooms" ADD COLUMN IF NOT EXISTS "customer_online_at" TIMESTAMP(3);
ALTER TABLE "ai_chatbot_rooms" ADD COLUMN IF NOT EXISTS "customer_checked_at" TIMESTAMP(3);
ALTER TABLE "ai_chatbot_rooms" ADD COLUMN IF NOT EXISTS "favorite" BOOLEAN;
-- 전에 「내 고용」으로 닫힌 방은 사후관리 방으로 되살린다(다른 고수 고용은 그대로)
UPDATE "ai_chatbot_rooms" SET "hired_at" = COALESCE("hired_at", "ended_at"), "ended_at" = NULL, "ended_reason" = NULL
WHERE "ended_reason" = 'hired_me' AND "ended_at" > NOW() - INTERVAL '30 days';
