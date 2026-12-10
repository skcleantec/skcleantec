-- 부재·보류 「상담완료」 상태: 더 상담하지 않아도 되는 고객(다시 저장하지 않고, 전화 목록에서 빠짐)
ALTER TYPE "OrderFollowupStatus" ADD VALUE IF NOT EXISTS 'CONSULT_DONE';
