-- 텔레CRM AI 견적 — 규칙으로 못 바꾸는 말(지침)
CREATE TABLE IF NOT EXISTS "telecrm_ai_quote_guidelines" (
    "id" TEXT NOT NULL,
    "tenant_id" TEXT NOT NULL,
    "operating_company_id" TEXT,
    "text" TEXT NOT NULL,
    "summary" VARCHAR(200) NOT NULL,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "sort_order" INTEGER NOT NULL DEFAULT 0,
    "created_by_id" TEXT,
    "created_by_name" VARCHAR(120),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "telecrm_ai_quote_guidelines_pkey" PRIMARY KEY ("id")
);

CREATE INDEX IF NOT EXISTS "telecrm_ai_quote_guidelines_tenant_id_sort_order_idx" ON "telecrm_ai_quote_guidelines"("tenant_id", "sort_order");

DO $$ BEGIN
  ALTER TABLE "telecrm_ai_quote_guidelines"
    ADD CONSTRAINT "telecrm_ai_quote_guidelines_tenant_id_fkey"
    FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;
