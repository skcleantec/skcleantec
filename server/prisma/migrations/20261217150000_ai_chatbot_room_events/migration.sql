-- AI 상담봇 채팅방 작업 기록(누가 무엇을 했는지)
CREATE TABLE IF NOT EXISTS "ai_chatbot_room_events" (
  "id" TEXT NOT NULL,
  "tenant_id" TEXT NOT NULL,
  "room_id" TEXT,
  "channel" VARCHAR(20) NOT NULL DEFAULT 'soomgo',
  "chat_id" VARCHAR(40) NOT NULL,
  "customer_label" VARCHAR(40) NOT NULL DEFAULT '',
  "operating_company_id" TEXT,
  "user_id" TEXT,
  "user_name" VARCHAR(60) NOT NULL DEFAULT '',
  "action" VARCHAR(20) NOT NULL,
  "detail" VARCHAR(300) NOT NULL DEFAULT '',
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "ai_chatbot_room_events_pkey" PRIMARY KEY ("id")
);
CREATE INDEX IF NOT EXISTS "ai_chatbot_room_events_tenant_id_created_at_idx" ON "ai_chatbot_room_events"("tenant_id", "created_at");
CREATE INDEX IF NOT EXISTS "ai_chatbot_room_events_tenant_id_channel_chat_id_created_at_idx" ON "ai_chatbot_room_events"("tenant_id", "channel", "chat_id", "created_at");
DO $$ BEGIN
  ALTER TABLE "ai_chatbot_room_events" ADD CONSTRAINT "ai_chatbot_room_events_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
