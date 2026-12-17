-- 텔레CRM 고객 갖고오기: 조건 1행 + 접촉 대상 목록
CREATE TABLE IF NOT EXISTS "telecrm_customer_fetch_configs" (
    "id" TEXT NOT NULL,
    "tenant_id" TEXT NOT NULL,
    "operating_company_id" TEXT,
    "config" JSONB NOT NULL,
    "last_scan_at" TIMESTAMP(3),
    "last_scan_count" INTEGER,
    "updated_at" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "telecrm_customer_fetch_configs_pkey" PRIMARY KEY ("id")
);

CREATE INDEX IF NOT EXISTS "telecrm_customer_fetch_configs_brand_idx"
  ON "telecrm_customer_fetch_configs"("tenant_id", "operating_company_id");

CREATE UNIQUE INDEX IF NOT EXISTS "telecrm_customer_fetch_configs_brand_key"
  ON "telecrm_customer_fetch_configs"("tenant_id", "operating_company_id")
  WHERE "operating_company_id" IS NOT NULL;

CREATE UNIQUE INDEX IF NOT EXISTS "telecrm_customer_fetch_configs_common_key"
  ON "telecrm_customer_fetch_configs"("tenant_id")
  WHERE "operating_company_id" IS NULL;

DO $$ BEGIN
  ALTER TABLE "telecrm_customer_fetch_configs"
    ADD CONSTRAINT "telecrm_customer_fetch_configs_tenant_id_fkey"
    FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

CREATE TABLE IF NOT EXISTS "telecrm_customer_fetch_items" (
    "id" TEXT NOT NULL,
    "tenant_id" TEXT NOT NULL,
    "operating_company_id" TEXT,
    "chat_id" VARCHAR(64) NOT NULL,
    "customer_name" VARCHAR(120),
    "preview" TEXT,
    "region" VARCHAR(120),
    "time_text" VARCHAR(40),
    "matched" JSONB NOT NULL,
    "status" VARCHAR(8) NOT NULL DEFAULT 'todo',
    "seq" INTEGER NOT NULL,
    "is_new" BOOLEAN NOT NULL DEFAULT false,
    "done_at" TIMESTAMP(3),
    "done_by_id" TEXT,
    "done_by_name" VARCHAR(120),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "telecrm_customer_fetch_items_pkey" PRIMARY KEY ("id")
);

CREATE INDEX IF NOT EXISTS "telecrm_customer_fetch_items_status_seq_idx"
  ON "telecrm_customer_fetch_items"("tenant_id", "operating_company_id", "status", "seq");

CREATE INDEX IF NOT EXISTS "telecrm_customer_fetch_items_chat_idx"
  ON "telecrm_customer_fetch_items"("tenant_id", "operating_company_id", "chat_id");

DO $$ BEGIN
  ALTER TABLE "telecrm_customer_fetch_items"
    ADD CONSTRAINT "telecrm_customer_fetch_items_tenant_id_fkey"
    FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;
