-- AI 상담봇 방: 접속 중·즐겨찾기·고용 때. 칸을 더하기만 한다.
ALTER TABLE "ai_chatbot_rooms" ADD COLUMN IF NOT EXISTS "hired_at" TIMESTAMP(3);
ALTER TABLE "ai_chatbot_rooms" ADD COLUMN IF NOT EXISTS "customer_user_id" VARCHAR(30);
ALTER TABLE "ai_chatbot_rooms" ADD COLUMN IF NOT EXISTS "customer_online" BOOLEAN;
ALTER TABLE "ai_chatbot_rooms" ADD COLUMN IF NOT EXISTS "customer_online_at" TIMESTAMP(3);
ALTER TABLE "ai_chatbot_rooms" ADD COLUMN IF NOT EXISTS "customer_checked_at" TIMESTAMP(3);
ALTER TABLE "ai_chatbot_rooms" ADD COLUMN IF NOT EXISTS "favorite" BOOLEAN;
