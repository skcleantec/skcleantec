-- AI 상담봇 방: 맡은 사람(누가 접촉 중인지)
ALTER TABLE "ai_chatbot_rooms" ADD COLUMN IF NOT EXISTS "takeover_by_id" TEXT;
ALTER TABLE "ai_chatbot_rooms" ADD COLUMN IF NOT EXISTS "takeover_by_name" VARCHAR(60);
ALTER TABLE "ai_chatbot_rooms" ADD COLUMN IF NOT EXISTS "takeover_at" TIMESTAMP(3);
