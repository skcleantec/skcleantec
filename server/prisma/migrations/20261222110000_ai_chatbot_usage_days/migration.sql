-- AI 상담봇이 쓴 양(하루·일 종류·모델별)
CREATE TABLE IF NOT EXISTS "ai_chatbot_usage_days" (
  "id" TEXT NOT NULL,
  "tenant_id" TEXT NOT NULL,
  "day" TEXT NOT NULL,
  "kind" TEXT NOT NULL,
  "model" TEXT NOT NULL,
  "calls" INTEGER NOT NULL DEFAULT 0,
  "input_tokens" INTEGER NOT NULL DEFAULT 0,
  "cache_write_tokens" INTEGER NOT NULL DEFAULT 0,
  "cache_read_tokens" INTEGER NOT NULL DEFAULT 0,
  "output_tokens" INTEGER NOT NULL DEFAULT 0,
  "updated_at" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "ai_chatbot_usage_days_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX IF NOT EXISTS "ai_chatbot_usage_days_tenant_id_day_kind_model_key" ON "ai_chatbot_usage_days"("tenant_id", "day", "kind", "model");
CREATE INDEX IF NOT EXISTS "ai_chatbot_usage_days_tenant_id_day_idx" ON "ai_chatbot_usage_days"("tenant_id", "day");
