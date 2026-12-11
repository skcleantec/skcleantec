-- 초안: 봇이 한 확인 메모, 사람이 확인 뒤 실행할 일(발주서 발급)
ALTER TABLE "ai_chatbot_drafts" ADD COLUMN "note" VARCHAR(300);
ALTER TABLE "ai_chatbot_drafts" ADD COLUMN "action" JSONB;
