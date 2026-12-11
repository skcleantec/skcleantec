import type { AdminSideNavItem } from '../components/layout/AdminSectionSideNav';

/** 관리자 전용(/admin/team-leaders/*) — PC 사이드·모바일 햄버거 드로어 공통 정의 */
export const ADMIN_TEAM_LEADERS_NAV_ITEMS: AdminSideNavItem[] = [
  {
    type: 'group',
    label: '업체등록정보',
    children: [
      {
        to: '/admin/team-leaders/company-profile/subscription',
        end: true,
        label: '가입정보',
        title: '청소비서 플랜·서비스·사용량',
      },
      {
        to: '/admin/team-leaders/company-profile/business',
        end: true,
        label: '사업자정보',
        title: '업체 기본 사업자 정보·견적 직인',
      },
      {
        to: '/admin/team-leaders/wallet',
        label: '청소비서 지갑',
        title: '잔액·충전·건당 요금·충전·사용 내역',
      },
      {
        to: '/admin/team-leaders/cashbill',
        label: '계산서 연결',
        title: '브랜드별 현금영수증 회원사 가입',
      },
    ],
  },
  {
    type: 'group',
    label: '결제·PG',
    children: [
      { to: '/admin/team-leaders/card-payment', end: true, label: '결제 내역' },
      {
        to: '/admin/team-leaders/pg-onboarding',
        label: 'PG 신청',
        title: '원성페이먼츠 PG 신청',
      },
      { to: '/admin/team-leaders/card-payment/pg', label: 'PG 연동' },
    ],
  },
  {
    type: 'group',
    label: '메일·알림',
    children: [
      {
        to: '/admin/team-leaders/company-profile/outbound-email',
        end: true,
        label: '발송이메일',
        title: '고객 발송 메일 SMTP',
      },
      {
        to: '/admin/team-leaders/company-profile/homepage-mail',
        end: true,
        label: '홈페이지 문의메일',
        title: '옛 홈페이지 문의가 들어오는 네이버 메일',
      },
      {
        to: '/admin/team-leaders/alimtalk',
        label: '알림톡',
        title: '알림톡 이용·충전·발송 설정',
      },
      {
        to: '/admin/team-leaders/notification-policy',
        label: '알림설정',
        title: '앱·푸시 알림 정책',
      },
    ],
  },
  {
    type: 'group',
    label: '사용자등록',
    children: [
      {
        to: '/admin/team-leaders',
        end: true,
        label: '사용자 등록',
        title: '팀장·마케터·사무직 등록',
      },
      {
        to: '/admin/team-leaders/operating-companies',
        label: '영업브랜드',
        title: '영업 브랜드 등록',
      },
      {
        to: '/admin/team-leaders/external-companies',
        label: '타업체등록',
        title: '타업체 등록',
      },
      {
        to: '/admin/team-leaders/tenant-partners',
        label: '파트너연결',
        title: '파트너 연결',
      },
      {
        to: '/admin/team-leaders/e-contracts',
        label: '전자계약',
        title: '전자계약',
      },
    ],
  },
  {
    type: 'group',
    label: '정산',
    children: [
      {
        to: '/admin/team-leaders/external-settlement',
        label: '타업체정산',
        title: '타업체 정산',
      },
      {
        to: '/admin/team-leaders/tenant-partner-settlement',
        label: '파트너정산',
        title: '파트너 정산',
      },
      {
        to: '/admin/team-leaders/payroll',
        label: '월정산표',
      },
      {
        to: '/admin/team-leaders/household-ledger',
        label: '팀장 가계부',
        title: '팀장 개인 가계부 열람',
      },
    ],
  },
  {
    type: 'group',
    label: '직원관리',
    children: [
      {
        to: '/admin/team-leaders/leader-stats',
        label: '팀장',
        title: '팀장별 실적',
      },
      {
        to: '/admin/team-leaders/team-members',
        label: '팀원',
        title: '팀원 관리',
      },
      {
        to: '/admin/team-leaders/holiday-calendar',
        label: '휴일캘린더',
        title: '휴일 캘린더',
      },
      {
        to: '/admin/team-leaders/staff-access',
        label: '직원권한',
        title: '마케터 관리자 권한',
      },
    ],
  },
  {
    type: 'group',
    label: '운영 설정',
    children: [
      {
        to: '/admin/ai-chatbot',
        label: 'AI 상담봇',
        title: '숨고·미소 채팅을 응대하는 AI 상담도우미 설정',
      },
      {
        to: '/admin/team-leaders/page-settings',
        label: '페이지설정',
        title: '페이지 설정',
      },
      {
        to: '/admin/team-leaders/operating-policy',
        label: '브랜드정책',
        title: '영업 브랜드 운영 정책',
      },
      {
        to: '/admin/team-leaders/inspection-template',
        label: '검수템플릿',
        title: '현장 검수 체크리스트 템플릿',
      },
      {
        to: '/admin/team-leaders/team-leader-training',
        label: '팀장교육자료',
        title: '현장팀장 교육자료 PDF',
      },
    ],
  },
  {
    type: 'group',
    label: '접수 정리',
    children: [
      {
        to: '/admin/team-leaders/inquiry-trash',
        label: '휴지통',
        title: '삭제된 접수 보관·복구',
      },
      {
        to: '/admin/team-leaders/change-history',
        label: '변경 이력',
        title: '접수 변경 이력 전체 조회',
      },
      {
        to: '/admin/team-leaders/inquiry-delete',
        label: '접수 삭제',
        title: '접수 일괄 휴지통 이동',
      },
    ],
  },
];
