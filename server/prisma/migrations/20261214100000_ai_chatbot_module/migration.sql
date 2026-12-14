-- AI 상담봇 기능(mod_ai_chatbot): 플랫폼에서 켠 업체만 쓴다.
-- 이미 AI 상담봇 설정을 저장해 쓰던 업체는 켠 상태로 시작한다(없으면 아무 일도 없다).
INSERT INTO "tenant_features" ("tenant_id", "module_id", "enabled", "meta")
SELECT t."id", 'mod_ai_chatbot', true, '{}'::jsonb
FROM "tenants" t
WHERE t."config" ? 'aiChatbot'
ON CONFLICT ("tenant_id", "module_id") DO NOTHING;
