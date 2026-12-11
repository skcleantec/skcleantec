-- 고객 채팅으로 보낸 글 기록: 누가(직원·봇) 무엇을 보냈는지
CREATE TABLE "chat_sent_logs" (
    "id" TEXT NOT NULL,
    "tenant_id" TEXT NOT NULL,
    "channel" VARCHAR(20) NOT NULL DEFAULT 'soomgo',
    "chat_id" VARCHAR(40) NOT NULL,
    "user_id" TEXT,
    "user_name" VARCHAR(60) NOT NULL DEFAULT '',
    "kind" VARCHAR(12) NOT NULL,
    "text" TEXT NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "chat_sent_logs_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "chat_sent_logs_tenant_id_channel_chat_id_created_at_idx" ON "chat_sent_logs"("tenant_id", "channel", "chat_id", "created_at");
ALTER TABLE "chat_sent_logs" ADD CONSTRAINT "chat_sent_logs_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;
