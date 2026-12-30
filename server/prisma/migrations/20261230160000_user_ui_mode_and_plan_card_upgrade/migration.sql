-- 계정마다 여는 화면과 카드 요금제 변경 표시. 칸을 더하기만 한다.
ALTER TABLE "users" ADD COLUMN IF NOT EXISTS "ui_mode" VARCHAR(16);
ALTER TABLE "usage_fee_card_payments" ADD COLUMN IF NOT EXISTS "upgrade_plan" VARCHAR(32);
-- 현금영수증·세금계산서가 Standard부터 포함된다. 전에 「플랜에 없음」으로 적혀 있던 표시만 지워 플랜을 따르게 한다.
DELETE FROM "tenant_features" f USING "tenants" t
WHERE f."tenant_id" = t."id" AND f."module_id" = 'mod_cashbill' AND f."enabled" = false
  AND t."plan" IN ('starter', 'standard', 'standard_plus');
