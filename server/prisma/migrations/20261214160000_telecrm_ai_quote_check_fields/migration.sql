CREATE TABLE IF NOT EXISTS "telecrm_ai_quote_check_fields" (
  "id" TEXT NOT NULL,
  "tenant_id" TEXT NOT NULL,
  "label" VARCHAR(30) NOT NULL,
  "is_active" BOOLEAN NOT NULL DEFAULT true,
  "sort_order" INTEGER NOT NULL DEFAULT 0,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "telecrm_ai_quote_check_fields_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX IF NOT EXISTS "telecrm_ai_quote_check_fields_tenant_id_label_key" ON "telecrm_ai_quote_check_fields"("tenant_id", "label");
