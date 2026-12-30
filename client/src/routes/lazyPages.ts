import { lazyWithRetry } from '../utils/lazyWithRetry';

export const AdminDashboardPage = lazyWithRetry(() =>
  import('../pages/admin/AdminDashboardPage').then((m) => ({ default: m.AdminDashboardPage }))
);
export const AdminInquiriesPage = lazyWithRetry(() =>
  import('../pages/admin/AdminInquiriesPage').then((m) => ({ default: m.AdminInquiriesPage }))
);
export const AdminSchedulePage = lazyWithRetry(() =>
  import('../pages/admin/AdminSchedulePage').then((m) => ({ default: m.AdminSchedulePage }))
);
export const AdminAiDispatchPage = lazyWithRetry(() =>
  import('../pages/admin/AdminAiDispatchPage').then((m) => ({ default: m.AdminAiDispatchPage }))
);
export const AdminServiceZonesPage = lazyWithRetry(() =>
  import('../pages/admin/AdminServiceZonesPage').then((m) => ({ default: m.AdminServiceZonesPage }))
);
export const AdminTeamLeadersPage = lazyWithRetry(() =>
  import('../pages/admin/AdminTeamLeadersPage').then((m) => ({ default: m.AdminTeamLeadersPage }))
);
export const AdminInquiryBulkDeletePage = lazyWithRetry(() =>
  import('../pages/admin/AdminInquiryBulkDeletePage').then((m) => ({ default: m.AdminInquiryBulkDeletePage }))
);
export const AdminInquiryTrashPage = lazyWithRetry(() =>
  import('../pages/admin/AdminInquiryTrashPage').then((m) => ({ default: m.AdminInquiryTrashPage }))
);
export const AdminInquiryExcelMappingsPage = lazyWithRetry(() =>
  import('../pages/admin/AdminInquiryExcelMappingsPage').then((m) => ({ default: m.AdminInquiryExcelMappingsPage }))
);
export const AdminInquiryExcelImportPage = lazyWithRetry(() =>
  import('../pages/admin/AdminInquiryExcelImportPage').then((m) => ({ default: m.AdminInquiryExcelImportPage }))
);
export const AdminInquiryExcelHistoryPage = lazyWithRetry(() =>
  import('../pages/admin/AdminInquiryExcelHistoryPage').then((m) => ({ default: m.AdminInquiryExcelHistoryPage }))
);
export const AdminMessagesPage = lazyWithRetry(() =>
  import('../pages/admin/AdminMessagesPage').then((m) => ({ default: m.AdminMessagesPage }))
);
export const AdminOrderFormPage = lazyWithRetry(() =>
  import('../pages/admin/AdminOrderFormPage').then((m) => ({ default: m.AdminOrderFormPage }))
);
export const AdminOrderFormCustomerPreviewPage = lazyWithRetry(() =>
  import('../pages/admin/AdminOrderFormCustomerPreviewPage').then((m) => ({
    default: m.AdminOrderFormCustomerPreviewPage,
  }))
);
export const AdminOrderFormCustomerLinkSettingsPage = lazyWithRetry(() =>
  import('../pages/admin/AdminOrderFormCustomerLinkSettingsPage').then((m) => ({
    default: m.AdminOrderFormCustomerLinkSettingsPage,
  }))
);
export const AdminOrderFormTemplatesPage = lazyWithRetry(() =>
  import('../pages/admin/AdminOrderFormTemplatesPage').then((m) => ({ default: m.AdminOrderFormTemplatesPage }))
);
export const AdminOrderFormLeadSourceSettingsPage = lazyWithRetry(() =>
  import('../pages/admin/AdminOrderFormLeadSourceSettingsPage').then((m) => ({
    default: m.AdminOrderFormLeadSourceSettingsPage,
  }))
);
export const AdminQuotationsListPage = lazyWithRetry(() =>
  import('../pages/admin/AdminQuotationsListPage').then((m) => ({ default: m.AdminQuotationsListPage }))
);
export const AdminQuotationEditorPage = lazyWithRetry(() =>
  import('../pages/admin/AdminQuotationEditorPage').then((m) => ({ default: m.AdminQuotationEditorPage }))
);
export const AdminQuotationSettingsPage = lazyWithRetry(() =>
  import('../pages/admin/AdminQuotationSettingsPage').then((m) => ({ default: m.AdminQuotationSettingsPage }))
);
export const TeamDashboardPage = lazyWithRetry(() =>
  import('../pages/team/TeamDashboardPage').then((m) => ({ default: m.TeamDashboardPage }))
);
export const TeamSchedulePage = lazyWithRetry(() =>
  import('../pages/team/TeamSchedulePage').then((m) => ({ default: m.TeamSchedulePage }))
);
export const TeamMessagesPage = lazyWithRetry(() =>
  import('../pages/team/TeamMessagesPage').then((m) => ({ default: m.TeamMessagesPage }))
);
export const TeamNotificationSettingsPage = lazyWithRetry(() =>
  import('../pages/team/TeamNotificationSettingsPage').then((m) => ({
    default: m.TeamNotificationSettingsPage,
  }))
);
export const TeamDayOffsPage = lazyWithRetry(() =>
  import('../pages/team/TeamDayOffsPage').then((m) => ({ default: m.TeamDayOffsPage }))
);
export const TeamCsPage = lazyWithRetry(() =>
  import('../pages/team/TeamCsPage').then((m) => ({ default: m.TeamCsPage }))
);
export const TeamAssignmentListPage = lazyWithRetry(() =>
  import('../pages/team/TeamAssignmentListPage').then((m) => ({ default: m.TeamAssignmentListPage }))
);
export const TeamInspectionPage = lazyWithRetry(() =>
  import('../pages/team/TeamInspectionPage').then((m) => ({ default: m.TeamInspectionPage }))
);
export const TeamPreCleanPhotoPage = lazyWithRetry(() =>
  import('../pages/team/TeamPreCleanPhotoPage').then((m) => ({ default: m.TeamPreCleanPhotoPage }))
);
export const TeamPostCleanPhotoPage = lazyWithRetry(() =>
  import('../pages/team/TeamPostCleanPhotoPage').then((m) => ({ default: m.TeamPostCleanPhotoPage }))
);
export const TeamExternalSettlementPage = lazyWithRetry(() =>
  import('../pages/team/TeamExternalSettlementPage').then((m) => ({ default: m.TeamExternalSettlementPage }))
);
export const TeamHouseholdLedgerPage = lazyWithRetry(() =>
  import('../pages/team/TeamHouseholdLedgerTabsPage').then((m) => ({ default: m.TeamHouseholdLedgerTabsPage }))
);
export const TeamDbMarketplacePage = lazyWithRetry(() =>
  import('../pages/team/TeamDbMarketplacePage').then((m) => ({ default: m.TeamDbMarketplacePage }))
);
export const TeamEContractListPage = lazyWithRetry(() =>
  import('../pages/team/TeamEContractListPage').then((m) => ({ default: m.TeamEContractListPage }))
);
export const TeamTrainingMaterialPage = lazyWithRetry(() =>
  import('../pages/team/TeamTrainingMaterialPage').then((m) => ({ default: m.TeamTrainingMaterialPage }))
);
export const TeamQuotationEditorPage = lazyWithRetry(() =>
  import('../pages/team/TeamQuotationEditorPage').then((m) => ({ default: m.TeamQuotationEditorPage }))
);
export const TeamCardPaymentPage = lazyWithRetry(() =>
  import('../pages/team/TeamCardPaymentPage').then((m) => ({ default: m.TeamCardPaymentPage }))
);
export const TeamCashbillPage = lazyWithRetry(() =>
  import('../pages/team/TeamCashbillPage').then((m) => ({ default: m.TeamCashbillPage }))
);
export const TeamTaxInvoicePage = lazyWithRetry(() =>
  import('../pages/team/TeamTaxInvoicePage').then((m) => ({ default: m.TeamTaxInvoicePage }))
);
export const StaffInquiryCardPayEntry = lazyWithRetry(() =>
  import('../pages/admin/card-payment/StaffInquiryCardPayEntry').then((m) => ({
    default: m.StaffInquiryCardPayEntry,
  })),
);
export const AdminCardPaymentPage = lazyWithRetry(() =>
  import('../pages/admin/card-payment/AdminCardPaymentPage').then((m) => ({
    default: m.AdminCardPaymentPage,
  }))
);
export const PgPartnerPage = lazyWithRetry(() =>
  import('../pages/public/PgPartnerPage').then((m) => ({ default: m.PgPartnerPage }))
);
export const PgPartnerShell = lazyWithRetry(() =>
  import('../pages/public/pg-partner/PgPartnerShell').then((m) => ({ default: m.PgPartnerShell }))
);
export const PgPartnerApplicationsPage = lazyWithRetry(() =>
  import('../pages/public/pg-partner/PgPartnerApplicationsPage').then((m) => ({ default: m.PgPartnerApplicationsPage }))
);
export const PgPartnerRefundsPage = lazyWithRetry(() =>
  import('../pages/public/pg-partner/PgPartnerRefundsPage').then((m) => ({ default: m.PgPartnerRefundsPage }))
);
export const PgPartnerContractsPage = lazyWithRetry(() =>
  import('../pages/public/pg-partner/PgPartnerContractsPage').then((m) => ({ default: m.PgPartnerContractsPage }))
);
export const PgPartnerFeesPage = lazyWithRetry(() =>
  import('../pages/public/pg-partner/PgPartnerFeesPage').then((m) => ({ default: m.PgPartnerFeesPage }))
);
export const PgJoinReviewPage = lazyWithRetry(() =>
  import('../pages/public/PgJoinReviewPage').then((m) => ({ default: m.PgJoinReviewPage }))
);
export const AdminCardPaymentPgPage = lazyWithRetry(() =>
  import('../pages/admin/card-payment/AdminCardPaymentPgPage').then((m) => ({
    default: m.AdminCardPaymentPgPage,
  }))
);
export const AdminPgContractSignPage = lazyWithRetry(() =>
  import('../pages/admin/card-payment/AdminPgContractSignPage').then((m) => ({
    default: m.AdminPgContractSignPage,
  }))
);
export const PlatformCardPaymentPage = lazyWithRetry(() =>
  import('../pages/platform/card-payment/PlatformCardPaymentPage').then((m) => ({
    default: m.PlatformCardPaymentPage,
  }))
);
export const PlatformBarobillMembersPage = lazyWithRetry(() =>
  import('../pages/platform/PlatformBarobillMembersPage').then((m) => ({
    default: m.PlatformBarobillMembersPage,
  }))
);
export const PlatformAlimtalkPage = lazyWithRetry(() =>
  import('../pages/platform/PlatformAlimtalkPage').then((m) => ({
    default: m.PlatformAlimtalkPage,
  }))
);
export const PlatformPgFeeLedgerPage = lazyWithRetry(() =>
  import('../pages/platform/card-payment/PlatformPgFeeLedgerPage').then((m) => ({
    default: m.PlatformPgFeeLedgerPage,
  }))
);
export const PlatformPgContractSettingsPage = lazyWithRetry(() =>
  import('../pages/platform/card-payment/PlatformPgContractSettingsPage').then((m) => ({
    default: m.PlatformPgContractSettingsPage,
  }))
);
export const PlatformPgContractDeskPage = lazyWithRetry(() =>
  import('../pages/platform/card-payment/PlatformPgContractDeskPage').then((m) => ({
    default: m.PlatformPgContractDeskPage,
  }))
);
export const PgPartnerMerchantsPage = lazyWithRetry(() =>
  import('../pages/public/pg-partner/PgPartnerMerchantsPage').then((m) => ({ default: m.PgPartnerMerchantsPage }))
);
export const PlatformCardChargePage = lazyWithRetry(() =>
  import('../pages/platform/card-payment/PlatformCardChargePage').then((m) => ({
    default: m.PlatformCardChargePage,
  }))
);
export const PublicCardPaymentLinkPage = lazyWithRetry(() =>
  import('../pages/public/PublicCardPaymentLinkPage').then((m) => ({
    default: m.PublicCardPaymentLinkPage,
  }))
);
export const PublicServiceBridgePayPage = lazyWithRetry(() =>
  import('../pages/public/PublicServiceBridgePayPage').then((m) => ({
    default: m.PublicServiceBridgePayPage,
  }))
);
export const PaysisCheckoutOkPage = lazyWithRetry(() =>
  import('../pages/public/PaysisCheckoutResultPage').then((m) => ({
    default: () => m.PaysisCheckoutResultPage({ title: '결제가 완료되었습니다.' }),
  }))
);
export const PaysisCheckoutFailPage = lazyWithRetry(() =>
  import('../pages/public/PaysisCheckoutResultPage').then((m) => ({
    default: () => m.PaysisCheckoutResultPage({ title: '결제가 완료되지 않았습니다.' }),
  }))
);
export const PaysisCheckoutClosePage = lazyWithRetry(() =>
  import('../pages/public/PaysisCheckoutResultPage').then((m) => ({
    default: () => m.PaysisCheckoutResultPage({ title: '결제창을 닫았습니다.' }),
  }))
);
export const OrderFormPage = lazyWithRetry(() =>
  import('../pages/order/OrderFormPage').then((m) => ({ default: m.OrderFormPage }))
);
export const OrderFormQueryEntry = lazyWithRetry(() =>
  import('../pages/order/OrderFormQueryEntry').then((m) => ({ default: m.OrderFormQueryEntry }))
);
export const OrderFormPrefillEditorPage = lazyWithRetry(() =>
  import('../pages/order/OrderFormPage').then((m) => ({ default: m.OrderFormPrefillEditorPage }))
);
export const OrderInfoPage = lazyWithRetry(() =>
  import('../pages/order/OrderInfoPage').then((m) => ({ default: m.OrderInfoPage }))
);
export const CsReportPage = lazyWithRetry(() =>
  import('../pages/cs/CsReportPage').then((m) => ({ default: m.CsReportPage }))
);
export const ReviewPaybackPage = lazyWithRetry(() =>
  import('../pages/review-payback/ReviewPaybackPage').then((m) => ({ default: m.ReviewPaybackPage }))
);
export const PublicDepositConfirmPage = lazyWithRetry(() =>
  import('../pages/public/PublicDepositConfirmPage').then((m) => ({
    default: m.PublicDepositConfirmPage,
  }))
);
export const PublicWalletChargeConfirmPage = lazyWithRetry(() =>
  import('../pages/public/PublicWalletChargeConfirmPage').then((m) => ({
    default: m.PublicWalletChargeConfirmPage,
  }))
);
export const InspectionCustomerViewPage = lazyWithRetry(() =>
  import('../pages/inspection/InspectionCustomerViewPage').then((m) => ({
    default: m.InspectionCustomerViewPage,
  }))
);
export const PublicReceiptPage = lazyWithRetry(() =>
  import('../pages/public/PublicReceiptPage').then((m) => ({
    default: m.PublicReceiptPage,
  }))
);
export const AdminReviewPaybackPage = lazyWithRetry(() =>
  import('../pages/admin/AdminReviewPaybackPage').then((m) => ({ default: m.AdminReviewPaybackPage }))
);
export const AdminBankDepositPage = lazyWithRetry(() =>
  import('../pages/admin/AdminBankDepositPage').then((m) => ({ default: m.AdminBankDepositPage }))
);
export const AdminCsPage = lazyWithRetry(() =>
  import('../pages/admin/AdminCsPage').then((m) => ({ default: m.AdminCsPage }))
);
export const AdminLandingContactLayout = lazyWithRetry(() =>
  import('../components/layout/AdminLandingContactLayout').then((m) => ({
    default: m.AdminLandingContactLayout,
  }))
);
export const AdminLandingContactListPage = lazyWithRetry(() =>
  import('../pages/admin/leads/AdminLandingContactListPage').then((m) => ({
    default: m.AdminLandingContactListPage,
  }))
);
export const AdminLandingContactSettingsPage = lazyWithRetry(() =>
  import('../pages/admin/leads/AdminLandingContactSettingsPage').then((m) => ({
    default: m.AdminLandingContactSettingsPage,
  }))
);
export const ContactInquiryPage = lazyWithRetry(() =>
  import('../pages/contact/ContactInquiryPage').then((m) => ({ default: m.ContactInquiryPage }))
);
export const AdminAdvertisingPage = lazyWithRetry(() =>
  import('../pages/admin/AdminAdvertisingPage').then((m) => ({ default: m.AdminAdvertisingPage }))
);
export const AdminAdvertisingSettingsPage = lazyWithRetry(() =>
  import('../pages/admin/AdminAdvertisingSettingsPage').then((m) => ({ default: m.AdminAdvertisingSettingsPage }))
);
export const AdminTeamsPage = lazyWithRetry(() =>
  import('../pages/admin/AdminTeamsPage').then((m) => ({ default: m.AdminTeamsPage }))
);
export const AdminTeamHolidayCalendarPage = lazyWithRetry(() =>
  import('../pages/admin/AdminTeamHolidayCalendarPage').then((m) => ({ default: m.AdminTeamHolidayCalendarPage }))
);
export const AdminTeamLeaderStatsPage = lazyWithRetry(() =>
  import('../pages/admin/AdminTeamLeaderStatsPage').then((m) => ({ default: m.AdminTeamLeaderStatsPage }))
);
export const AdminChangeHistoryArchivePage = lazyWithRetry(() =>
  import('../pages/admin/AdminChangeHistoryArchivePage').then((m) => ({
    default: m.AdminChangeHistoryArchivePage,
  }))
);
export const AdminExternalCompaniesPage = lazyWithRetry(() =>
  import('../pages/admin/AdminExternalCompaniesPage').then((m) => ({ default: m.AdminExternalCompaniesPage }))
);
export const AdminTenantPartnersPage = lazyWithRetry(() =>
  import('../pages/admin/AdminTenantPartnersPage').then((m) => ({ default: m.AdminTenantPartnersPage }))
);
export const AdminTenantPartnerSettlementPage = lazyWithRetry(() =>
  import('../pages/admin/AdminTenantPartnerSettlementPage').then((m) => ({
    default: m.AdminTenantPartnerSettlementPage,
  }))
);
export const AdminDbMarketplacePage = lazyWithRetry(() =>
  import('../pages/admin/AdminDbMarketplacePage').then((m) => ({ default: m.AdminDbMarketplacePage }))
);
export const AdminOperatingCompaniesPage = lazyWithRetry(() =>
  import('../pages/admin/AdminOperatingCompaniesPage').then((m) => ({ default: m.AdminOperatingCompaniesPage }))
);
export const AdminTenantSubscriptionPage = lazyWithRetry(() =>
  import('../pages/admin/AdminTenantSubscriptionPage').then((m) => ({
    default: m.AdminTenantSubscriptionPage,
  }))
);
export const AdminTenantCompanyBusinessPage = lazyWithRetry(() =>
  import('../pages/admin/AdminTenantCompanyBusinessPage').then((m) => ({
    default: m.AdminTenantCompanyBusinessPage,
  }))
);
export const AdminTenantCompanyOutboundEmailPage = lazyWithRetry(() =>
  import('../pages/admin/AdminTenantCompanyOutboundEmailPage').then((m) => ({
    default: m.AdminTenantCompanyOutboundEmailPage,
  }))
);
export const AdminSkHomepageMailPage = lazyWithRetry(() =>
  import('../pages/admin/AdminSkHomepageMailPage').then((m) => ({
    default: m.AdminSkHomepageMailPage,
  }))
);
export const AdminOperatingCompanyPolicyPage = lazyWithRetry(() =>
  import('../pages/admin/AdminOperatingCompanyPolicyPage').then((m) => ({
    default: m.AdminOperatingCompanyPolicyPage,
  }))
);
export const AdminNotificationPolicyPage = lazyWithRetry(() =>
  import('../pages/admin/AdminNotificationPolicyPage').then((m) => ({
    default: m.AdminNotificationPolicyPage,
  }))
);
export const AdminAlimtalkPage = lazyWithRetry(() =>
  import('../pages/admin/AdminAlimtalkPage').then((m) => ({
    default: m.AdminAlimtalkPage,
  }))
);
export const AdminWalletPage = lazyWithRetry(() =>
  import('../pages/admin/AdminWalletPage').then((m) => ({
    default: m.AdminWalletPage,
  }))
);
export const AdminCashbillSettingsPage = lazyWithRetry(() =>
  import('../pages/admin/AdminCashbillSettingsPage').then((m) => ({
    default: m.AdminCashbillSettingsPage,
  }))
);
export const AdminCashbillListPage = lazyWithRetry(() =>
  import('../pages/admin/AdminCashbillListPage').then((m) => ({
    default: m.AdminCashbillListPage,
  }))
);
export const AdminCashbillIssuePage = lazyWithRetry(() =>
  import('../pages/admin/AdminCashbillIssuePage').then((m) => ({
    default: m.AdminCashbillIssuePage,
  }))
);
export const AdminTaxInvoiceListPage = lazyWithRetry(() =>
  import('../pages/admin/AdminTaxInvoiceListPage').then((m) => ({
    default: m.AdminTaxInvoiceListPage,
  }))
);
export const AdminTaxInvoiceIssuePage = lazyWithRetry(() =>
  import('../pages/admin/AdminTaxInvoiceIssuePage').then((m) => ({
    default: m.AdminTaxInvoiceIssuePage,
  }))
);
export const AdminNotificationSettingsPage = lazyWithRetry(() =>
  import('../pages/admin/AdminNotificationSettingsPage').then((m) => ({
    default: m.AdminNotificationSettingsPage,
  }))
);
export const AdminKakaoLinkPage = lazyWithRetry(() =>
  import('../pages/admin/AdminKakaoLinkPage').then((m) => ({
    default: m.AdminKakaoLinkPage,
  }))
);
export const AdminStaffAccessSettingsPage = lazyWithRetry(() =>
  import('../pages/admin/AdminStaffAccessSettingsPage').then((m) => ({
    default: m.AdminStaffAccessSettingsPage,
  }))
);
export const AdminExternalSettlementPage = lazyWithRetry(() =>
  import('../pages/admin/AdminExternalSettlementPage').then((m) => ({ default: m.AdminExternalSettlementPage }))
);
export const AdminPageSettingsPage = lazyWithRetry(() =>
  import('../pages/admin/AdminPageSettingsPage').then((m) => ({ default: m.AdminPageSettingsPage }))
);
export const AdminTeamLeaderTrainingPage = lazyWithRetry(() =>
  import('../pages/admin/AdminTeamLeaderTrainingPage').then((m) => ({
    default: m.AdminTeamLeaderTrainingPage,
  }))
);
export const AdminInspectionTemplatePage = lazyWithRetry(() =>
  import('../pages/admin/AdminInspectionTemplatePage').then((m) => ({
    default: m.AdminInspectionTemplatePage,
  }))
);
export const AdminPayrollPage = lazyWithRetry(() =>
  import('../pages/admin/AdminPayrollPage').then((m) => ({ default: m.AdminPayrollPage }))
);
export const AdminHouseholdLedgerPage = lazyWithRetry(() =>
  import('../pages/admin/AdminHouseholdLedgerPage').then((m) => ({ default: m.AdminHouseholdLedgerPage }))
);

export const AdminMyLedgerPage = lazyWithRetry(() =>
  import('../pages/admin/AdminMyLedgerPage').then((m) => ({ default: m.AdminMyLedgerPage }))
);
export const AdminEContractListPage = lazyWithRetry(() =>
  import('../pages/admin/AdminEContractListPage').then((m) => ({ default: m.AdminEContractListPage }))
);
export const AdminEContractDefinitionPage = lazyWithRetry(() =>
  import('../pages/admin/AdminEContractDefinitionPage').then((m) => ({ default: m.AdminEContractDefinitionPage }))
);
export const AdminEContractFieldSettingsPage = lazyWithRetry(() =>
  import('../pages/admin/AdminEContractFieldSettingsPage').then((m) => ({
    default: m.AdminEContractFieldSettingsPage,
  }))
);
export const AdminEContractIssuerProfilePage = lazyWithRetry(() =>
  import('../pages/admin/AdminEContractIssuerProfilePage').then((m) => ({
    default: m.AdminEContractIssuerProfilePage,
  }))
);
export const AdminEContractTeamOverviewPage = lazyWithRetry(() =>
  import('../pages/admin/AdminEContractTeamOverviewPage').then((m) => ({
    default: m.AdminEContractTeamOverviewPage,
  }))
);
export const EContractPublicSignPage = lazyWithRetry(() =>
  import('../pages/public/EContractPublicSignPage').then((m) => ({ default: m.EContractPublicSignPage }))
);
export const LegalAgreePublicPage = lazyWithRetry(() =>
  import('../pages/public/LegalAgreePublicPage').then((m) => ({ default: m.LegalAgreePublicPage }))
);
export const CrewHomePage = lazyWithRetry(() =>
  import('../pages/crew/CrewHomePage').then((m) => ({ default: m.CrewHomePage }))
);
export const CrewRosterCalendarPage = lazyWithRetry(() =>
  import('../pages/crew/CrewRosterCalendarPage').then((m) => ({ default: m.CrewRosterCalendarPage }))
);
export const CrewRosterDayPage = lazyWithRetry(() =>
  import('../pages/crew/CrewRosterDayPage').then((m) => ({ default: m.CrewRosterDayPage }))
);
export const CrewDayOffsPage = lazyWithRetry(() =>
  import('../pages/crew/CrewDayOffsPage').then((m) => ({ default: m.CrewDayOffsPage }))
);
export const CrewFieldSchedulePage = lazyWithRetry(() =>
  import('../pages/crew/CrewFieldSchedulePage').then((m) => ({ default: m.CrewFieldSchedulePage }))
);
export const CrewSettingsPage = lazyWithRetry(() =>
  import('../pages/crew/CrewSettingsPage').then((m) => ({ default: m.CrewSettingsPage }))
);
export const CrewSettlementPage = lazyWithRetry(() =>
  import('../pages/crew/CrewSettlementPage').then((m) => ({ default: m.CrewSettlementPage }))
);
export const CrewExpensesRedirect = lazyWithRetry(() =>
  import('../pages/crew/CrewSettlementPage').then((m) => ({ default: m.CrewExpensesRedirect }))
);
export const PlatformTenantListPage = lazyWithRetry(() =>
  import('../pages/platform/PlatformTenantListPage').then((m) => ({ default: m.PlatformTenantListPage }))
);
export const PlatformTenantCreatePage = lazyWithRetry(() =>
  import('../pages/platform/PlatformTenantCreatePage').then((m) => ({ default: m.PlatformTenantCreatePage }))
);
export const PlatformTenantDetailPage = lazyWithRetry(() =>
  import('../pages/platform/PlatformTenantDetailPage').then((m) => ({ default: m.PlatformTenantDetailPage }))
);
export const PlatformPlanUpgradeRequestsPage = lazyWithRetry(() =>
  import('../pages/platform/PlatformPlanUpgradeRequestsPage').then((m) => ({
    default: m.PlatformPlanUpgradeRequestsPage,
  }))
);
export const PlatformLandingContactLinkRequestsPage = lazyWithRetry(() =>
  import('../pages/platform/PlatformLandingContactLinkRequestsPage').then((m) => ({
    default: m.PlatformLandingContactLinkRequestsPage,
  }))
);
export const PlatformSignupInquiriesPage = lazyWithRetry(() =>
  import('../pages/platform/PlatformSignupInquiriesPage').then((m) => ({
    default: m.PlatformSignupInquiriesPage,
  }))
);
export const PlatformReferrersPage = lazyWithRetry(() =>
  import('../pages/platform/PlatformReferrersPage').then((m) => ({
    default: m.PlatformReferrersPage,
  }))
);
export const PlatformReferrerDetailPage = lazyWithRetry(() =>
  import('../pages/platform/PlatformReferrerDetailPage').then((m) => ({
    default: m.PlatformReferrerDetailPage,
  }))
);
export const PlatformBillingPage = lazyWithRetry(() =>
  import('../pages/platform/PlatformBillingPage').then((m) => ({ default: m.PlatformBillingPage }))
);
export const PlatformInboxHubPage = lazyWithRetry(() =>
  import('../pages/platform/PlatformInboxHubPage').then((m) => ({ default: m.PlatformInboxHubPage }))
);
export const PlatformBillingSettlementPage = lazyWithRetry(() =>
  import('../pages/platform/PlatformBillingSettlementPage').then((m) => ({
    default: m.PlatformBillingSettlementPage,
  }))
);
export const PlatformCoinUsagePage = lazyWithRetry(() =>
  import('../pages/platform/PlatformCoinUsagePage').then((m) => ({ default: m.PlatformCoinUsagePage }))
);
export const PlatformSignupTrialEventsPage = lazyWithRetry(() =>
  import('../pages/platform/PlatformSignupTrialEventsPage').then((m) => ({
    default: m.PlatformSignupTrialEventsPage,
  }))
);
export const PlatformSupportAccessPage = lazyWithRetry(() =>
  import('../pages/platform/PlatformSupportAccessPage').then((m) => ({ default: m.PlatformSupportAccessPage }))
);
export const PlatformDbMarketplacePage = lazyWithRetry(() =>
  import('../pages/platform/PlatformDbMarketplacePage').then((m) => ({ default: m.PlatformDbMarketplacePage }))
);
export const PlatformHelpInquirySettingsPage = lazyWithRetry(() =>
  import('../pages/platform/PlatformHelpInquirySettingsPage').then((m) => ({
    default: m.PlatformHelpInquirySettingsPage,
  }))
);
export const PlatformHelpCmsPage = lazyWithRetry(() =>
  import('../pages/platform/PlatformHelpCmsPage').then((m) => ({ default: m.PlatformHelpCmsPage }))
);
export const PlatformHelpCmsCategoriesPage = lazyWithRetry(() =>
  import('../pages/platform/PlatformHelpCmsCategoriesPage').then((m) => ({
    default: m.PlatformHelpCmsCategoriesPage,
  }))
);
export const PlatformHelpCmsArticleEditPage = lazyWithRetry(() =>
  import('../pages/platform/PlatformHelpCmsArticleEditPage').then((m) => ({
    default: m.PlatformHelpCmsArticleEditPage,
  }))
);
export const PlatformSupportMessagesPage = lazyWithRetry(() =>
  import('../pages/platform/PlatformSupportMessagesPage').then((m) => ({
    default: m.PlatformSupportMessagesPage,
  }))
);
export const PlatformCustomerBoardsPage = lazyWithRetry(() =>
  import('../pages/platform/PlatformCustomerBoardsPage').then((m) => ({
    default: m.PlatformCustomerBoardsPage,
  }))
);
export const PlatformCustomerBoardPostEditPage = lazyWithRetry(() =>
  import('../pages/platform/PlatformCustomerBoardPostEditPage').then((m) => ({
    default: m.PlatformCustomerBoardPostEditPage,
  }))
);
export const PlatformCustomerBoardCategoriesPage = lazyWithRetry(() =>
  import('../pages/platform/PlatformCustomerBoardCategoriesPage').then((m) => ({
    default: m.PlatformCustomerBoardCategoriesPage,
  }))
);
export const PlatformUnpaidPopupSettingsPage = lazyWithRetry(() =>
  import('../pages/platform/PlatformUnpaidPopupSettingsPage').then((m) => ({
    default: m.PlatformUnpaidPopupSettingsPage,
  }))
);
export const PlatformPartnerPromoSettingsPage = lazyWithRetry(() =>
  import('../pages/platform/PlatformPartnerPromoSettingsPage').then((m) => ({
    default: m.PlatformPartnerPromoSettingsPage,
  }))
);
export const PlatformSettingsPage = lazyWithRetry(() =>
  import('../pages/platform/PlatformSettingsPage').then((m) => ({
    default: m.PlatformSettingsPage,
  }))
);
export const HelpPage = lazyWithRetry(() =>
  import('../pages/HelpPage').then((m) => ({ default: m.HelpPage }))
);
export const TelecrmAppInstallPage = lazyWithRetry(() =>
  import('../pages/public/TelecrmAppInstallPage').then((m) => ({ default: m.TelecrmAppInstallPage }))
);
export const CrmPage = lazyWithRetry(() =>
  import('../pages/admin/crm/CrmPage').then((m) => ({ default: m.CrmPage }))
);
export const CrmPopupEntry = lazyWithRetry(() =>
  import('../pages/admin/crm/CrmPopupEntry').then((m) => ({ default: m.CrmPopupEntry }))
);
export const CrmAiBotWindowEntry = lazyWithRetry(() =>
  import('../pages/admin/crm/CrmAiBotWindowEntry').then((m) => ({ default: m.CrmAiBotWindowEntry }))
);
export const CrmQuickScheduleWindowEntry = lazyWithRetry(() =>
  import('../pages/admin/crm/CrmQuickScheduleWindowEntry').then((m) => ({ default: m.CrmQuickScheduleWindowEntry }))
);
export const CrmSoomgoCompanionEntry = lazyWithRetry(() =>
  import('../pages/admin/crm/CrmSoomgoCompanionEntry').then((m) => ({ default: m.CrmSoomgoCompanionEntry }))
);
export const AiChatbotPage = lazyWithRetry(() =>
  import('../pages/admin/ai-chatbot/AiChatbotPage').then((m) => ({ default: m.AiChatbotPage }))
);
export const TelecrmSettingsLayout = lazyWithRetry(() =>
  import('../pages/admin/crm/settings/TelecrmSettingsLayout').then((m) => ({ default: m.TelecrmSettingsLayout }))
);
export const TelecrmScriptSettingsPage = lazyWithRetry(() =>
  import('../pages/admin/crm/settings/TelecrmScriptSettingsPage').then((m) => ({
    default: m.TelecrmScriptSettingsPage,
  }))
);
export const TelecrmPricingSettingsPage = lazyWithRetry(() =>
  import('../pages/admin/crm/settings/TelecrmPricingSettingsPage').then((m) => ({
    default: m.TelecrmPricingSettingsPage,
  }))
);
export const TelecrmResponseCardsSettingsPage = lazyWithRetry(() =>
  import('../pages/admin/crm/settings/TelecrmResponseCardsSettingsPage').then((m) => ({
    default: m.TelecrmResponseCardsSettingsPage,
  })),
);
export const TelecrmQuoteLearningSettingsPage = lazyWithRetry(() =>
  import('../pages/admin/crm/settings/TelecrmQuoteLearningSettingsPage').then((m) => ({
    default: m.TelecrmQuoteLearningSettingsPage,
  }))
);
export const TelecrmGeneralSettingsPage = lazyWithRetry(() =>
  import('../pages/admin/crm/settings/TelecrmGeneralSettingsPage').then((m) => ({
    default: m.TelecrmGeneralSettingsPage,
  }))
);
export const TelecrmSoomgoSettingsPage = lazyWithRetry(() =>
  import('../pages/admin/crm/settings/TelecrmSoomgoSettingsPage').then((m) => ({
    default: m.TelecrmSoomgoSettingsPage,
  }))
);
export const TelecrmSoomgoPresetsSettingsPage = lazyWithRetry(() =>
  import('../pages/admin/crm/settings/TelecrmSoomgoPresetsSettingsPage').then((m) => ({
    default: m.TelecrmSoomgoPresetsSettingsPage,
  }))
);
export const TelecrmCallActivityPage = lazyWithRetry(() =>
  import('../pages/admin/crm/settings/TelecrmCallActivityPage').then((m) => ({
    default: m.TelecrmCallActivityPage,
  }))
);
export const MobileFollowupSavePage = lazyWithRetry(() =>
  import('../pages/m/MobileFollowupSavePage').then((m) => ({ default: m.MobileFollowupSavePage })),
);
export const MobileOrderIssuePage = lazyWithRetry(() =>
  import('../pages/m/MobileOrderIssuePage').then((m) => ({ default: m.MobileOrderIssuePage })),
);
export const QuoteHelperPage = lazyWithRetry(() =>
  import('../pages/m/QuoteHelperPage').then((m) => ({ default: m.QuoteHelperPage })),
);
export const PlatformReceiptsPage = lazyWithRetry(() =>
  import('../pages/platform/PlatformReceiptsPage').then((m) => ({
    default: m.PlatformReceiptsPage,
  }))
);
export const EasyLayout = lazyWithRetry(() =>
  import('../pages/easy/EasyLayout').then((m) => ({ default: m.EasyLayout }))
);
export const EasyTodayPage = lazyWithRetry(() =>
  import('../pages/easy/EasyTodayPage').then((m) => ({ default: m.EasyTodayPage }))
);
export const EasyCalendarPage = lazyWithRetry(() =>
  import('../pages/easy/EasyCalendarPage').then((m) => ({ default: m.EasyCalendarPage }))
);
export const EasyCustomersPage = lazyWithRetry(() =>
  import('../pages/easy/EasyCustomersPage').then((m) => ({ default: m.EasyCustomersPage }))
);
export const EasyMoneyPage = lazyWithRetry(() =>
  import('../pages/easy/EasyMoneyPage').then((m) => ({ default: m.EasyMoneyPage }))
);
export const EasyNewBookingPage = lazyWithRetry(() =>
  import('../pages/easy/EasyNewBookingPage').then((m) => ({ default: m.EasyNewBookingPage }))
);
export const EasyJobPage = lazyWithRetry(() =>
  import('../pages/easy/EasyJobPage').then((m) => ({ default: m.EasyJobPage }))
);
export const EasySettingsPage = lazyWithRetry(() =>
  import('../pages/easy/EasySettingsPage').then((m) => ({ default: m.EasySettingsPage }))
);
export const EasyStartPage = lazyWithRetry(() =>
  import('../pages/easy/EasySettingsPage').then((m) => ({ default: m.EasyStartPage }))
);
export const EasyMenuPage = lazyWithRetry(() => import('../pages/easy/EasyMenuPage').then((m) => ({ default: m.EasyMenuPage })));
export const EasyAlertsPage = lazyWithRetry(() => import('../pages/easy/EasyAlertsPage').then((m) => ({ default: m.EasyAlertsPage })));
export const EasyPlanPage = lazyWithRetry(() => import('../pages/easy/EasyPlanPage').then((m) => ({ default: m.EasyPlanPage })));
export const EasyPlanDonePage = lazyWithRetry(() => import('../pages/easy/EasyPlanPage').then((m) => ({ default: m.EasyPlanDonePage })));
export const EasyQuotesPage = lazyWithRetry(() => import('../pages/easy/EasyQuotePages').then((m) => ({ default: m.EasyQuotesPage })));
export const EasyQuoteEditPage = lazyWithRetry(() => import('../pages/easy/EasyQuotePages').then((m) => ({ default: m.EasyQuoteEditPage })));
export const EasyQuoteDonePage = lazyWithRetry(() => import('../pages/easy/EasyQuotePages').then((m) => ({ default: m.EasyQuoteDonePage })));
export const EasyTalkPage = lazyWithRetry(() => import('../pages/easy/EasyTalkPage').then((m) => ({ default: m.EasyTalkPage })));
export const EasyReceiptsPage = lazyWithRetry(() => import('../pages/easy/EasyReceiptsPage').then((m) => ({ default: m.EasyReceiptsPage })));
export const EasyCashReceiptPage = lazyWithRetry(() => import('../pages/easy/EasyReceiptIssuePages').then((m) => ({ default: m.EasyCashReceiptPage })));
export const EasyTaxInvoicePage = lazyWithRetry(() => import('../pages/easy/EasyReceiptIssuePages').then((m) => ({ default: m.EasyTaxInvoicePage })));
export const EasyWalletHistoryPage = lazyWithRetry(() => import('../pages/easy/EasyWalletHistoryPage').then((m) => ({ default: m.EasyWalletHistoryPage })));
