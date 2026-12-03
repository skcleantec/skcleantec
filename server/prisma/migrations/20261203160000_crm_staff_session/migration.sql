-- CRM 장기 세션과, 비밀번호 변경·계정 정지 때 세션을 끊는 버전
ALTER TABLE "users" ADD COLUMN "staff_auth_version" INTEGER NOT NULL DEFAULT 0;

CREATE TABLE "crm_staff_sessions" (
    "id" TEXT NOT NULL,
    "tenant_id" TEXT NOT NULL,
    "user_id" TEXT NOT NULL,
    "token_hash" VARCHAR(64) NOT NULL,
    "auth_version" INTEGER NOT NULL,
    "expires_at" TIMESTAMP(3) NOT NULL,
    "revoked_at" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "last_used_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "crm_staff_sessions_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "crm_staff_sessions_token_hash_key" ON "crm_staff_sessions"("token_hash");
CREATE INDEX "crm_staff_sessions_tenant_id_user_id_idx" ON "crm_staff_sessions"("tenant_id", "user_id");
