-- AI 상담봇 방: 고객이 통화를 원해 마케터에게 넘긴 때(통화 완료로 비움). 칸을 더하기만 한다.
ALTER TABLE "ai_chatbot_rooms" ADD COLUMN IF NOT EXISTS "call_wanted_at" TIMESTAMP(3);
