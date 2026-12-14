CREATE TABLE IF NOT EXISTS "telecrm_ai_quote_learn_logs" (
  "id" TEXT NOT NULL,
  "tenant_id" TEXT NOT NULL,
  "operating_company_id" TEXT,
  "user_id" TEXT,
  "user_name" VARCHAR(120),
  "source" VARCHAR(30) NOT NULL DEFAULT '설정 화면',
  "instruction" TEXT,
  "lines" JSONB NOT NULL,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "telecrm_ai_quote_learn_logs_pkey" PRIMARY KEY ("id")
);
CREATE INDEX IF NOT EXISTS "telecrm_ai_quote_learn_logs_tenant_id_created_at_idx" ON "telecrm_ai_quote_learn_logs"("tenant_id", "created_at");
