-- 부재·보류 건이 어느 숨고 채팅방 / 미소 고객의 것인지 남긴다 (sg:채팅방번호 / miso:고객번호).
-- 저장할 때 같은 방 고객을 한 건으로 묶고, 발주서를 발급하면 그 방의 건을 목록에서 내리는 데 쓴다.
ALTER TABLE "order_followups" ADD COLUMN IF NOT EXISTS "chat_key" VARCHAR(32);
CREATE INDEX IF NOT EXISTS "order_followups_tenant_brand_chat_key_idx" ON "order_followups"("tenant_id", "operating_company_id", "chat_key");
