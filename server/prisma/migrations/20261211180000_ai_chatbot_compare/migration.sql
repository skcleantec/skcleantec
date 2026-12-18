-- AI 상담봇 모델 비교 시험
CREATE TABLE "ai_chatbot_compare_items" (
    "id" TEXT NOT NULL,
    "tenant_id" TEXT NOT NULL,
    "run_id" VARCHAR(40) NOT NULL,
    "operating_company_id" TEXT,
    "doc_id" TEXT,
    "context" JSONB NOT NULL,
    "customer_message" TEXT NOT NULL,
    "human_reply" TEXT NOT NULL,
    "model_a" VARCHAR(80) NOT NULL,
    "model_b" VARCHAR(80) NOT NULL,
    "answer_a" JSONB,
    "answer_b" JSONB,
    "first_shown" VARCHAR(1) NOT NULL DEFAULT 'a',
    "vote" VARCHAR(8),
    "voted_by_id" TEXT,
    "voted_at" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "ai_chatbot_compare_items_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "ai_chatbot_compare_items_tenant_id_run_id_idx" ON "ai_chatbot_compare_items"("tenant_id", "run_id");
ALTER TABLE "ai_chatbot_compare_items" ADD CONSTRAINT "ai_chatbot_compare_items_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;
