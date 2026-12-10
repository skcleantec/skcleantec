-- 부재·보류 「채팅」 상태: 전화번호 없이 채팅으로만 상담 중인 고객
ALTER TYPE "OrderFollowupStatus" ADD VALUE IF NOT EXISTS 'CHAT';
