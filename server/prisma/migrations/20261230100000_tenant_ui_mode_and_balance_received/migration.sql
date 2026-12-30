-- 간편 화면(1인 사업자) 표시와 잔금 받음 기록. 칸을 더하기만 한다.
ALTER TABLE "tenants" ADD COLUMN IF NOT EXISTS "ui_mode" VARCHAR(16);
ALTER TABLE "tenants" ADD COLUMN IF NOT EXISTS "simple_mode_since" TIMESTAMP(3);
ALTER TABLE "inquiries" ADD COLUMN IF NOT EXISTS "balance_received_at" TIMESTAMP(3);
