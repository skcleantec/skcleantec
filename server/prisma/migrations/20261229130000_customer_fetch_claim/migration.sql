-- 고객 갖고오기: 누가 잡았는지·무엇으로 접촉했는지
ALTER TABLE "telecrm_customer_fetch_items" ADD COLUMN IF NOT EXISTS "done_kind" VARCHAR(16);
ALTER TABLE "telecrm_customer_fetch_items" ADD COLUMN IF NOT EXISTS "claimed_by_id" TEXT;
ALTER TABLE "telecrm_customer_fetch_items" ADD COLUMN IF NOT EXISTS "claimed_by_name" VARCHAR(120);
ALTER TABLE "telecrm_customer_fetch_items" ADD COLUMN IF NOT EXISTS "claimed_at" TIMESTAMP(3);
ALTER TABLE "telecrm_customer_fetch_items" ADD COLUMN IF NOT EXISTS "touch_kind" VARCHAR(16);
ALTER TABLE "telecrm_customer_fetch_items" ADD COLUMN IF NOT EXISTS "touch_at" TIMESTAMP(3);
ALTER TABLE "telecrm_customer_fetch_items" ADD COLUMN IF NOT EXISTS "touch_by_name" VARCHAR(120);
ALTER TABLE "telecrm_customer_fetch_items" ADD COLUMN IF NOT EXISTS "todo_since" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP;
