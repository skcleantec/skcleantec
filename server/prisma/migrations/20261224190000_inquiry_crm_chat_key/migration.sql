-- CRM 에서 발주서를 발급한 접수가 어느 숨고 채팅방 / 미소 고객의 것인지 남긴다 (sg:채팅방번호 / miso:고객번호).
-- 그 방에 다시 들어가면 이름이 달라도 이 접수(전화번호·발주서)를 바로 찾는 데 쓴다.
ALTER TABLE "inquiries" ADD COLUMN IF NOT EXISTS "crm_chat_key" VARCHAR(32);
CREATE INDEX IF NOT EXISTS "inquiries_tenant_crm_chat_key_idx" ON "inquiries"("tenant_id", "crm_chat_key");
