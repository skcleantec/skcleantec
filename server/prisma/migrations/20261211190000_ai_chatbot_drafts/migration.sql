-- AI 상담봇 답 초안
CREATE TABLE "ai_chatbot_drafts" (
    "id" TEXT NOT NULL,
    "tenant_id" TEXT NOT NULL,
    "operating_company_id" TEXT,
    "channel" VARCHAR(20) NOT NULL DEFAULT 'soomgo',
    "chat_id" VARCHAR(40) NOT NULL,
    "customer_label" VARCHAR(40) NOT NULL DEFAULT '고객',
    "customer_message" TEXT NOT NULL,
    "message_key" VARCHAR(64) NOT NULL,
    "context" JSONB NOT NULL,
    "draft_text" TEXT NOT NULL,
    "disclosure" TEXT,
    "handoff_reason" VARCHAR(200),
    "model" VARCHAR(80) NOT NULL,
    "status" VARCHAR(12) NOT NULL DEFAULT 'PENDING',
    "final_text" TEXT,
    "decided_by_id" TEXT,
    "decided_via" VARCHAR(12),
    "decided_at" TIMESTAMP(3),
    "sent_at" TIMESTAMP(3),
    "error" VARCHAR(300),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "ai_chatbot_drafts_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "ai_chatbot_drafts_tenant_id_channel_chat_id_message_key_key" ON "ai_chatbot_drafts"("tenant_id", "channel", "chat_id", "message_key");
CREATE INDEX "ai_chatbot_drafts_tenant_id_status_created_at_idx" ON "ai_chatbot_drafts"("tenant_id", "status", "created_at");
ALTER TABLE "ai_chatbot_drafts" ADD CONSTRAINT "ai_chatbot_drafts_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;
