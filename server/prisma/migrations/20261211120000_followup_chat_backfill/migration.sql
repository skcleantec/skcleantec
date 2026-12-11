-- 전화번호 없이 「요청」「부재」로 저장된 최근 30일 숨고·미소 고객을 「채팅」으로 — 목록에서 채팅 고객이 구분되게
UPDATE "order_followups"
SET "status" = 'CHAT'
WHERE "status" IN ('REQUESTED', 'ABSENT')
  AND "created_at" >= NOW() - INTERVAL '30 days'
  AND regexp_replace(COALESCE("customer_phone", '') || COALESCE("customer_phone_2", ''), '\D', '', 'g') = ''
  AND ("lead_source" LIKE '%숨고%' OR "lead_source" LIKE '%미소%');
