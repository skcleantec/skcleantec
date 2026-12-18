-- AI 상담봇 관제: 진행 중인 대화
CREATE TABLE "ai_chatbot_rooms" (
    "id" TEXT NOT NULL,
    "tenant_id" TEXT NOT NULL,
    "operating_company_id" TEXT,
    "channel" VARCHAR(20) NOT NULL DEFAULT 'soomgo',
    "chat_id" VARCHAR(40) NOT NULL,
    "customer_label" VARCHAR(40) NOT NULL DEFAULT '고객',
    "meta" VARCHAR(120),
    "messages" JSONB NOT NULL,
    "step" INTEGER NOT NULL DEFAULT 0,
    "human_takeover" BOOLEAN NOT NULL DEFAULT false,
    "last_customer_at" TIMESTAMP(3),
    "last_our_at" TIMESTAMP(3),
    "nudges" INTEGER NOT NULL DEFAULT 0,
    "ended_at" TIMESTAMP(3),
    "ended_reason" VARCHAR(20),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "ai_chatbot_rooms_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "ai_chatbot_rooms_tenant_id_channel_chat_id_key" ON "ai_chatbot_rooms"("tenant_id", "channel", "chat_id");
CREATE INDEX "ai_chatbot_rooms_tenant_id_ended_at_updated_at_idx" ON "ai_chatbot_rooms"("tenant_id", "ended_at", "updated_at");
ALTER TABLE "ai_chatbot_rooms" ADD CONSTRAINT "ai_chatbot_rooms_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;
