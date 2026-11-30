-- 미소 저장 문구·새 방 자동 메시지. 기존 테이블은 바꾸지 않는다.

CREATE TABLE IF NOT EXISTS "telecrm_miso_message_presets" (
  "id" TEXT NOT NULL,
  "tenant_id" TEXT NOT NULL,
  "owner_user_id" TEXT,
  "operating_company_id" TEXT NOT NULL,
  "slot_number" INTEGER NOT NULL DEFAULT 0,
  "label" VARCHAR(120) NOT NULL,
  "steps_json" TEXT NOT NULL,
  "sort_order" INTEGER NOT NULL DEFAULT 0,
  "is_active" BOOLEAN NOT NULL DEFAULT true,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "telecrm_miso_message_presets_pkey" PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "telecrm_miso_preset_uses" (
  "id" TEXT NOT NULL,
  "tenant_id" TEXT NOT NULL,
  "user_id" TEXT NOT NULL,
  "preset_id" TEXT NOT NULL,
  "favorite" BOOLEAN NOT NULL DEFAULT false,
  "use_count" INTEGER NOT NULL DEFAULT 0,
  "last_used_at" TIMESTAMP(3),
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "telecrm_miso_preset_uses_pkey" PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "telecrm_miso_new_room_auto_messages" (
  "id" TEXT NOT NULL,
  "tenant_id" TEXT NOT NULL,
  "operating_company_id" TEXT NOT NULL,
  "enabled" BOOLEAN NOT NULL DEFAULT false,
  "preset_id" TEXT,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "telecrm_miso_new_room_auto_messages_pkey" PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "telecrm_miso_auto_message_claims" (
  "id" TEXT NOT NULL,
  "tenant_id" TEXT NOT NULL,
  "operating_company_id" TEXT NOT NULL,
  "chat_id" VARCHAR(128) NOT NULL,
  "user_id" TEXT NOT NULL,
  "claimed_at" TIMESTAMP(3) NOT NULL,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "telecrm_miso_auto_message_claims_pkey" PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "telecrm_miso_auto_message_logs" (
  "id" TEXT NOT NULL,
  "tenant_id" TEXT NOT NULL,
  "operating_company_id" TEXT NOT NULL,
  "chat_id" VARCHAR(128) NOT NULL,
  "title" VARCHAR(200) NOT NULL DEFAULT '',
  "service_summary" TEXT NOT NULL DEFAULT '',
  "preset_id" TEXT,
  "result" VARCHAR(16) NOT NULL,
  "error" TEXT,
  "user_id" TEXT,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "telecrm_miso_auto_message_logs_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "telecrm_miso_auto_message_logs_result_check" CHECK ("result" IN ('sent', 'failed', 'skipped'))
);

CREATE INDEX IF NOT EXISTS "telecrm_miso_presets_brand_sort_idx"
  ON "telecrm_miso_message_presets"("tenant_id", "operating_company_id", "owner_user_id", "sort_order");
CREATE INDEX IF NOT EXISTS "telecrm_miso_presets_brand_active_idx"
  ON "telecrm_miso_message_presets"("tenant_id", "operating_company_id", "is_active");

CREATE UNIQUE INDEX IF NOT EXISTS "telecrm_miso_preset_uses_user_preset_key"
  ON "telecrm_miso_preset_uses"("tenant_id", "user_id", "preset_id");
CREATE INDEX IF NOT EXISTS "telecrm_miso_preset_uses_tenant_user_idx"
  ON "telecrm_miso_preset_uses"("tenant_id", "user_id");

CREATE UNIQUE INDEX IF NOT EXISTS "telecrm_miso_new_room_auto_brand_key"
  ON "telecrm_miso_new_room_auto_messages"("tenant_id", "operating_company_id");
CREATE INDEX IF NOT EXISTS "telecrm_miso_new_room_auto_preset_idx"
  ON "telecrm_miso_new_room_auto_messages"("tenant_id", "preset_id");

CREATE UNIQUE INDEX IF NOT EXISTS "telecrm_miso_auto_claims_brand_chat_key"
  ON "telecrm_miso_auto_message_claims"("tenant_id", "operating_company_id", "chat_id");
CREATE INDEX IF NOT EXISTS "telecrm_miso_auto_claims_brand_at_idx"
  ON "telecrm_miso_auto_message_claims"("tenant_id", "operating_company_id", "claimed_at");

CREATE INDEX IF NOT EXISTS "telecrm_miso_auto_logs_brand_chat_idx"
  ON "telecrm_miso_auto_message_logs"("tenant_id", "operating_company_id", "chat_id");
CREATE INDEX IF NOT EXISTS "telecrm_miso_auto_logs_brand_result_idx"
  ON "telecrm_miso_auto_message_logs"("tenant_id", "operating_company_id", "result");
CREATE UNIQUE INDEX IF NOT EXISTS "telecrm_miso_auto_message_logs_sent_chat_key"
  ON "telecrm_miso_auto_message_logs"("tenant_id", "operating_company_id", "chat_id")
  WHERE "result" = 'sent';

DO $$ BEGIN
  ALTER TABLE "telecrm_miso_message_presets"
    ADD CONSTRAINT "telecrm_miso_message_presets_tenant_id_fkey"
    FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;
DO $$ BEGIN
  ALTER TABLE "telecrm_miso_message_presets"
    ADD CONSTRAINT "telecrm_miso_message_presets_owner_user_id_fkey"
    FOREIGN KEY ("owner_user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;
DO $$ BEGIN
  ALTER TABLE "telecrm_miso_message_presets"
    ADD CONSTRAINT "telecrm_miso_message_presets_operating_company_id_fkey"
    FOREIGN KEY ("operating_company_id") REFERENCES "operating_companies"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  ALTER TABLE "telecrm_miso_preset_uses"
    ADD CONSTRAINT "telecrm_miso_preset_uses_tenant_id_fkey"
    FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;
DO $$ BEGIN
  ALTER TABLE "telecrm_miso_preset_uses"
    ADD CONSTRAINT "telecrm_miso_preset_uses_user_id_fkey"
    FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;
DO $$ BEGIN
  ALTER TABLE "telecrm_miso_preset_uses"
    ADD CONSTRAINT "telecrm_miso_preset_uses_preset_id_fkey"
    FOREIGN KEY ("preset_id") REFERENCES "telecrm_miso_message_presets"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  ALTER TABLE "telecrm_miso_new_room_auto_messages"
    ADD CONSTRAINT "telecrm_miso_new_room_auto_messages_tenant_id_fkey"
    FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;
DO $$ BEGIN
  ALTER TABLE "telecrm_miso_new_room_auto_messages"
    ADD CONSTRAINT "telecrm_miso_new_room_auto_messages_operating_company_id_fkey"
    FOREIGN KEY ("operating_company_id") REFERENCES "operating_companies"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;
DO $$ BEGIN
  ALTER TABLE "telecrm_miso_new_room_auto_messages"
    ADD CONSTRAINT "telecrm_miso_new_room_auto_messages_preset_id_fkey"
    FOREIGN KEY ("preset_id") REFERENCES "telecrm_miso_message_presets"("id") ON DELETE SET NULL ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  ALTER TABLE "telecrm_miso_auto_message_claims"
    ADD CONSTRAINT "telecrm_miso_auto_message_claims_tenant_id_fkey"
    FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;
DO $$ BEGIN
  ALTER TABLE "telecrm_miso_auto_message_claims"
    ADD CONSTRAINT "telecrm_miso_auto_message_claims_operating_company_id_fkey"
    FOREIGN KEY ("operating_company_id") REFERENCES "operating_companies"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;
DO $$ BEGIN
  ALTER TABLE "telecrm_miso_auto_message_claims"
    ADD CONSTRAINT "telecrm_miso_auto_message_claims_user_id_fkey"
    FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  ALTER TABLE "telecrm_miso_auto_message_logs"
    ADD CONSTRAINT "telecrm_miso_auto_message_logs_tenant_id_fkey"
    FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;
DO $$ BEGIN
  ALTER TABLE "telecrm_miso_auto_message_logs"
    ADD CONSTRAINT "telecrm_miso_auto_message_logs_operating_company_id_fkey"
    FOREIGN KEY ("operating_company_id") REFERENCES "operating_companies"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;
DO $$ BEGIN
  ALTER TABLE "telecrm_miso_auto_message_logs"
    ADD CONSTRAINT "telecrm_miso_auto_message_logs_user_id_fkey"
    FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;
