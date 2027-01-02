-- 상담봇 목록 「닫기」 — 직원마다 따로(그 직원에게만 안 보임)
CREATE TABLE IF NOT EXISTS "ai_chatbot_room_hides" (
  "id" TEXT NOT NULL,
  "tenant_id" TEXT NOT NULL,
  "room_id" TEXT NOT NULL,
  "user_id" TEXT NOT NULL,
  "hidden_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "ai_chatbot_room_hides_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX IF NOT EXISTS "ai_chatbot_room_hides_room_id_user_id_key" ON "ai_chatbot_room_hides"("room_id", "user_id");
CREATE INDEX IF NOT EXISTS "ai_chatbot_room_hides_tenant_id_user_id_hidden_at_idx" ON "ai_chatbot_room_hides"("tenant_id", "user_id", "hidden_at");
