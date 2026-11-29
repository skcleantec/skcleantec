-- 공지 알림·다시 보내기 기록과, 안 읽은 사람에게 띄울 안내 창.
CREATE TABLE IF NOT EXISTS "message_notice_actions" (
  "id" TEXT NOT NULL,
  "tenant_id" TEXT NOT NULL,
  "batch_id" VARCHAR(64) NOT NULL,
  "kind" VARCHAR(16) NOT NULL,
  "actor_id" TEXT NOT NULL,
  "actor_name" VARCHAR(80) NOT NULL,
  "count" INTEGER NOT NULL,
  "names" JSONB NOT NULL DEFAULT '[]',
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "message_notice_actions_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "message_notice_actions_kind_check" CHECK ("kind" IN ('remind', 'resend'))
);

CREATE TABLE IF NOT EXISTS "message_notice_prompts" (
  "id" TEXT NOT NULL,
  "tenant_id" TEXT NOT NULL,
  "batch_id" VARCHAR(64) NOT NULL,
  "target_kind" VARCHAR(8) NOT NULL,
  "target_id" TEXT NOT NULL,
  "message_id" TEXT,
  "crew_notice_id" TEXT,
  "sender_id" TEXT NOT NULL,
  "prompted_at" TIMESTAMP(3) NOT NULL,
  "last_resend_at" TIMESTAMP(3),
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "message_notice_prompts_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "message_notice_prompts_target_kind_check" CHECK ("target_kind" IN ('user', 'crew'))
);

CREATE INDEX IF NOT EXISTS "message_notice_actions_tenant_id_batch_id_created_at_idx"
  ON "message_notice_actions"("tenant_id", "batch_id", "created_at");
CREATE UNIQUE INDEX IF NOT EXISTS "message_notice_prompts_tenant_id_batch_id_target_kind_target_id_key"
  ON "message_notice_prompts"("tenant_id", "batch_id", "target_kind", "target_id");
CREATE INDEX IF NOT EXISTS "message_notice_prompts_tenant_id_target_kind_target_id_prompted_at_idx"
  ON "message_notice_prompts"("tenant_id", "target_kind", "target_id", "prompted_at");

DO $$ BEGIN
  ALTER TABLE "message_notice_actions" ADD CONSTRAINT "message_notice_actions_tenant_id_fkey"
    FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  ALTER TABLE "message_notice_prompts" ADD CONSTRAINT "message_notice_prompts_tenant_id_fkey"
    FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
