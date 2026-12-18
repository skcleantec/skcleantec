-- AI 상담봇 대화 기록: 사람이 실제로 보낸 답과, 초안을 보고 남긴 평가(좋아요·고침)
ALTER TABLE "ai_chatbot_drafts" ADD COLUMN "human_reply" TEXT;
ALTER TABLE "ai_chatbot_drafts" ADD COLUMN "review" VARCHAR(8);
ALTER TABLE "ai_chatbot_drafts" ADD COLUMN "review_text" TEXT;
ALTER TABLE "ai_chatbot_drafts" ADD COLUMN "review_note" VARCHAR(300);
ALTER TABLE "ai_chatbot_drafts" ADD COLUMN "reviewed_by_id" TEXT;
ALTER TABLE "ai_chatbot_drafts" ADD COLUMN "reviewed_at" TIMESTAMP(3);
CREATE INDEX "ai_chatbot_drafts_tenant_id_reviewed_at_idx" ON "ai_chatbot_drafts"("tenant_id", "reviewed_at");
