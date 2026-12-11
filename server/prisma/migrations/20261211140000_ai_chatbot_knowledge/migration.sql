-- AI 상담봇 학습 자료
CREATE TABLE "ai_chatbot_knowledge_docs" (
    "id" TEXT NOT NULL,
    "tenant_id" TEXT NOT NULL,
    "operating_company_id" TEXT,
    "kind" VARCHAR(20) NOT NULL,
    "title" VARCHAR(200) NOT NULL,
    "body" TEXT NOT NULL,
    "source_name" VARCHAR(260),
    "char_count" INTEGER NOT NULL DEFAULT 0,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_by_id" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "ai_chatbot_knowledge_docs_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "ai_chatbot_knowledge_docs_tenant_id_kind_idx" ON "ai_chatbot_knowledge_docs"("tenant_id", "kind");
CREATE INDEX "ai_chatbot_knowledge_docs_tenant_id_operating_company_id_idx" ON "ai_chatbot_knowledge_docs"("tenant_id", "operating_company_id");
ALTER TABLE "ai_chatbot_knowledge_docs" ADD CONSTRAINT "ai_chatbot_knowledge_docs_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "ai_chatbot_knowledge_docs" ADD CONSTRAINT "ai_chatbot_knowledge_docs_operating_company_id_fkey" FOREIGN KEY ("operating_company_id") REFERENCES "operating_companies"("id") ON DELETE CASCADE ON UPDATE CASCADE;
