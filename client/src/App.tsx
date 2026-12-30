import { Suspense, type ReactNode } from 'react';
import { ToastHost } from './components/ui/Toast';
import { CustomerChangeNoticeHost } from './components/alimtalk/CustomerChangeNoticeHost';
import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom';
import { AdminLayout } from './components/layout/AdminLayout';
import { TeamLayout } from './components/layout/TeamLayout';
import { CrewLayout } from './components/layout/CrewLayout';
import { FeatureGate } from './components/auth/FeatureGate';
import { ProtectedRoute } from './components/auth/ProtectedRoute';
import { StaffKakaoLinkRoute } from './components/auth/StaffKakaoLinkRoute';
import { TeamProtectedRoute } from './components/auth/TeamProtectedRoute';
import { CrewProtectedRoute } from './components/auth/CrewProtectedRoute';
import { LoginPage } from './pages/LoginPage';
import { TenantSignupPage } from './pages/TenantSignupPage';
import { ReferrerSignupRedirectPage } from './pages/ReferrerSignupRedirectPage';
import { TenantForgotPasswordPage } from './pages/TenantForgotPasswordPage';
import { LegalDocumentViewPage } from './pages/public/LegalDocumentViewPage';
import { AdminInquiriesLayout } from './components/layout/AdminInquiriesLayout';
import { AdminTeamLeadersLayout } from './components/layout/AdminTeamLeadersLayout';
import { AdminAdvertisingLayout } from './components/layout/AdminAdvertisingLayout';
import { AdminEContractLayout } from './components/layout/AdminEContractLayout';
import { CrewRosterLayout } from './pages/crew/CrewRosterLayout';
import { PlatformProtectedRoute } from './components/auth/PlatformProtectedRoute';
import { PlatformLayout } from './components/layout/PlatformLayout';
import { PlatformLoginPage } from './pages/platform/PlatformLoginPage';
import { RoutePageFallback } from './components/ui/RoutePageFallback';
import {
  AdminDashboardPage,
  AdminInquiriesPage,
  AdminSchedulePage,
  AdminAiDispatchPage,
  AdminServiceZonesPage,
  AdminTeamLeadersPage,
  AdminInquiryBulkDeletePage,
  AdminInquiryTrashPage,
  AdminInquiryExcelMappingsPage,
  AdminInquiryExcelImportPage,
  AdminInquiryExcelHistoryPage,
  AdminMessagesPage,
  AdminOrderFormPage,
  AdminOrderFormCustomerPreviewPage,
  AdminOrderFormCustomerLinkSettingsPage,
  AdminOrderFormTemplatesPage,
  AdminOrderFormLeadSourceSettingsPage,
  AdminQuotationsListPage,
  AdminQuotationEditorPage,
  AdminQuotationSettingsPage,
  TeamDashboardPage,
  TeamSchedulePage,
  TeamMessagesPage,
  TeamNotificationSettingsPage,
  TeamDayOffsPage,
  TeamCsPage,
  TeamAssignmentListPage,
  TeamInspectionPage,
  TeamPreCleanPhotoPage,
  TeamPostCleanPhotoPage,
  TeamExternalSettlementPage,
  TeamHouseholdLedgerPage,
  TeamDbMarketplacePage,
  TeamEContractListPage,
  TeamTrainingMaterialPage,
  TeamQuotationEditorPage,
  TeamCardPaymentPage,
  TeamCashbillPage,
  TeamTaxInvoicePage,
  StaffInquiryCardPayEntry,
  AdminCardPaymentPage,
  AdminCardPaymentPgPage,
  AdminPgContractSignPage,
  PgJoinReviewPage,
  PgPartnerPage,
  PgPartnerShell,
  PgPartnerApplicationsPage,
  PgPartnerContractsPage,
  PgPartnerMerchantsPage,
  PgPartnerFeesPage,
  PgPartnerRefundsPage,
  PlatformPgContractSettingsPage,
  PlatformPgContractDeskPage,
  PlatformCardPaymentPage,
  PlatformBarobillMembersPage,
  PlatformAlimtalkPage,
  PlatformPgFeeLedgerPage,
  PlatformCardChargePage,
  PublicCardPaymentLinkPage,
  PublicServiceBridgePayPage,
  PaysisCheckoutOkPage,
  PaysisCheckoutFailPage,
  PaysisCheckoutClosePage,
  OrderFormPage,
  OrderFormQueryEntry,
  OrderFormPrefillEditorPage,
  OrderInfoPage,
  CsReportPage,
  ReviewPaybackPage,
  PublicDepositConfirmPage,
  PublicWalletChargeConfirmPage,
  InspectionCustomerViewPage,
  PublicReceiptPage,
  AdminReviewPaybackPage,
  AdminBankDepositPage,
  AdminCsPage,
  AdminLandingContactLayout,
  AdminLandingContactListPage,
  AdminLandingContactSettingsPage,
  ContactInquiryPage,
  AdminAdvertisingPage,
  AdminAdvertisingSettingsPage,
  AdminTeamsPage,
  AdminTeamHolidayCalendarPage,
  AdminTeamLeaderStatsPage,
  AdminChangeHistoryArchivePage,
  AdminExternalCompaniesPage,
  AdminTenantPartnersPage,
  AdminTenantPartnerSettlementPage,
  AdminDbMarketplacePage,
  AdminOperatingCompaniesPage,
  AdminTenantSubscriptionPage,
  AdminTenantCompanyBusinessPage,
  AdminTenantCompanyOutboundEmailPage,
  AdminSkHomepageMailPage,
  AdminOperatingCompanyPolicyPage,
  AdminNotificationPolicyPage,
  AdminAlimtalkPage,
  AdminWalletPage,
  AdminCashbillSettingsPage,
  AdminCashbillListPage,
  AdminCashbillIssuePage,
  AdminTaxInvoiceListPage,
  AdminTaxInvoiceIssuePage,
  AdminNotificationSettingsPage,
  AdminKakaoLinkPage,
  AdminStaffAccessSettingsPage,
  AdminExternalSettlementPage,
  AdminPageSettingsPage,
  AdminTeamLeaderTrainingPage,
  AdminInspectionTemplatePage,
  AdminPayrollPage,
  AdminHouseholdLedgerPage,
  AdminMyLedgerPage,
  EasyCalendarPage,
  EasyCustomersPage,
  EasyJobPage,
  EasyLayout,
  EasyMoneyPage,
  EasyNewBookingPage,
  EasySettingsPage,
  EasyMenuPage,
  EasyAlertsPage,
  EasyPlanPage,
  EasyPlanDonePage,
  EasyQuotesPage,
  EasyQuoteEditPage,
  EasyQuoteDonePage,
  EasyTalkPage,
  EasyWalletHistoryPage,
  EasyReceiptsPage,
  EasyCashReceiptPage,
  EasyTaxInvoicePage,
  EasyStartPage,
  EasyTodayPage,
  AdminEContractListPage,
  AdminEContractDefinitionPage,
  AdminEContractFieldSettingsPage,
  AdminEContractIssuerProfilePage,
  AdminEContractTeamOverviewPage,
  EContractPublicSignPage,
  LegalAgreePublicPage,
  CrewHomePage,
  CrewRosterCalendarPage,
  CrewRosterDayPage,
  CrewDayOffsPage,
  CrewFieldSchedulePage,
  CrewSettingsPage,
  CrewSettlementPage,
  CrewExpensesRedirect,
  PlatformTenantListPage,
  PlatformTenantCreatePage,
  PlatformTenantDetailPage,
  PlatformPlanUpgradeRequestsPage,
  PlatformLandingContactLinkRequestsPage,
  PlatformSignupInquiriesPage,
  PlatformReferrersPage,
  PlatformReferrerDetailPage,
  PlatformBillingPage,
  PlatformInboxHubPage,
  PlatformBillingSettlementPage,
  PlatformCoinUsagePage,
  PlatformSignupTrialEventsPage,
  PlatformSupportAccessPage,
  PlatformSupportMessagesPage,
  PlatformDbMarketplacePage,
  PlatformHelpCmsPage,
  PlatformHelpCmsCategoriesPage,
  PlatformHelpCmsArticleEditPage,
  PlatformCustomerBoardsPage,
  PlatformCustomerBoardPostEditPage,
  PlatformCustomerBoardCategoriesPage,
  PlatformUnpaidPopupSettingsPage,
  PlatformPartnerPromoSettingsPage,
  PlatformSettingsPage,
  PlatformReceiptsPage,
  HelpPage,
  TelecrmAppInstallPage,
  CrmPopupEntry,
  CrmQuickScheduleWindowEntry,
  CrmAiBotWindowEntry,
  CrmSoomgoCompanionEntry,
  TelecrmSettingsLayout,
  AiChatbotPage,
  TelecrmScriptSettingsPage,
  TelecrmPricingSettingsPage,
  TelecrmQuoteLearningSettingsPage,
  TelecrmResponseCardsSettingsPage,
  TelecrmGeneralSettingsPage,
  TelecrmSoomgoSettingsPage,
  TelecrmSoomgoPresetsSettingsPage,
  TelecrmCallActivityPage,
  QuoteHelperPage,
  MobileOrderIssuePage,
  MobileFollowupSavePage,
} from './routes/lazyPages';
import { CrmShortcutEntry } from './pages/admin/crm/CrmShortcutEntry';

function SuspensePage({ children }: { children: ReactNode }) {
  return <Suspense fallback={<RoutePageFallback />}>{children}</Suspense>;
}

function App() {
  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <BrowserRouter>
      <Routes>
        <Route path="/" element={<Navigate to="/login" replace />} />
        <Route path="/login" element={<LoginPage />} />
        <Route
          path="/m/order-issue"
          element={
            <ProtectedRoute>
              <SuspensePage>
                <MobileOrderIssuePage />
              </SuspensePage>
            </ProtectedRoute>
          }
        />
        <Route
          path="/m/followup-save"
          element={
            <ProtectedRoute>
              <SuspensePage>
                <MobileFollowupSavePage />
              </SuspensePage>
            </ProtectedRoute>
          }
        />
        <Route
          path="/m/quote"
          element={
            <ProtectedRoute>
              <SuspensePage>
                <QuoteHelperPage />
              </SuspensePage>
            </ProtectedRoute>
          }
        />
        <Route path="/signup" element={<TenantSignupPage />} />
        <Route path="/r/:code" element={<ReferrerSignupRedirectPage />} />
        <Route path="/forgot-password" element={<TenantForgotPasswordPage />} />
        <Route path="/legal/:slug" element={<LegalDocumentViewPage />} />
        <Route path="/platform/login" element={<PlatformLoginPage />} />
        <Route
          path="/platform"
          element={
            <PlatformProtectedRoute>
              <PlatformLayout />
            </PlatformProtectedRoute>
          }
        >
          <Route path="tenants" element={<SuspensePage><PlatformTenantListPage /></SuspensePage>} />
          <Route path="tenants/new" element={<SuspensePage><PlatformTenantCreatePage /></SuspensePage>} />
          <Route path="tenants/:id" element={<SuspensePage><PlatformTenantDetailPage /></SuspensePage>} />
          <Route path="plan-upgrade-requests" element={<SuspensePage><PlatformPlanUpgradeRequestsPage /></SuspensePage>} />
          <Route path="landing-contact-link-requests" element={<SuspensePage><PlatformLandingContactLinkRequestsPage /></SuspensePage>} />
          <Route path="signup-inquiries" element={<SuspensePage><PlatformSignupInquiriesPage /></SuspensePage>} />
          <Route path="inbox" element={<SuspensePage><PlatformInboxHubPage /></SuspensePage>} />
          <Route path="referrers" element={<SuspensePage><PlatformReferrersPage /></SuspensePage>} />
          <Route path="referrers/:id" element={<SuspensePage><PlatformReferrerDetailPage /></SuspensePage>} />
          <Route path="billing" element={<SuspensePage><PlatformBillingPage /></SuspensePage>} />
          <Route path="billing/settlement" element={<SuspensePage><PlatformBillingSettlementPage /></SuspensePage>} />
          <Route path="card-payment" element={<SuspensePage><PlatformCardPaymentPage /></SuspensePage>} />
          <Route path="barobill-members" element={<SuspensePage><PlatformBarobillMembersPage /></SuspensePage>} />
          <Route path="alimtalk" element={<SuspensePage><PlatformAlimtalkPage /></SuspensePage>} />
          <Route path="card-payment/fees" element={<SuspensePage><PlatformPgFeeLedgerPage /></SuspensePage>} />
          <Route path="card-payment/e-contract" element={<SuspensePage><PlatformPgContractSettingsPage /></SuspensePage>} />
          <Route path="card-payment/charge" element={<SuspensePage><PlatformCardChargePage /></SuspensePage>} />
          <Route path="coin-usage" element={<SuspensePage><PlatformCoinUsagePage /></SuspensePage>} />
          <Route path="signup-trial-events" element={<SuspensePage><PlatformSignupTrialEventsPage /></SuspensePage>} />
          <Route path="support-access" element={<SuspensePage><PlatformSupportAccessPage /></SuspensePage>} />
          <Route path="messages" element={<SuspensePage><PlatformSupportMessagesPage /></SuspensePage>} />
          <Route path="db-marketplace" element={<SuspensePage><PlatformDbMarketplacePage /></SuspensePage>} />
          <Route path="help-inquiry" element={<Navigate to="/platform/customer-boards?board=inquiry" replace />} />
          <Route path="customer-boards" element={<SuspensePage><PlatformCustomerBoardsPage /></SuspensePage>} />
          <Route path="customer-boards/categories" element={<SuspensePage><PlatformCustomerBoardCategoriesPage /></SuspensePage>} />
          <Route path="customer-boards/:boardSlug/posts/new" element={<SuspensePage><PlatformCustomerBoardPostEditPage /></SuspensePage>} />
          <Route path="customer-boards/posts/:id/edit" element={<SuspensePage><PlatformCustomerBoardPostEditPage /></SuspensePage>} />
          <Route path="help-cms" element={<SuspensePage><PlatformHelpCmsPage /></SuspensePage>} />
          <Route path="help-cms/categories" element={<SuspensePage><PlatformHelpCmsCategoriesPage /></SuspensePage>} />
          <Route path="help-cms/articles/new" element={<SuspensePage><PlatformHelpCmsArticleEditPage /></SuspensePage>} />
          <Route path="help-cms/articles/:id/edit" element={<SuspensePage><PlatformHelpCmsArticleEditPage /></SuspensePage>} />
          <Route path="popups/unpaid" element={<SuspensePage><PlatformUnpaidPopupSettingsPage /></SuspensePage>} />
          <Route path="popups/partner-promo" element={<SuspensePage><PlatformPartnerPromoSettingsPage /></SuspensePage>} />
          <Route path="popups" element={<Navigate to="unpaid" replace />} />
          <Route path="settings" element={<Navigate to="smtp" replace />} />
          <Route path="receipts" element={<SuspensePage><PlatformReceiptsPage /></SuspensePage>} />
          <Route path="settings/:tab" element={<SuspensePage><PlatformSettingsPage /></SuspensePage>} />
          <Route index element={<Navigate to="tenants" replace />} />
        </Route>
        <Route path="/admin/login" element={<Navigate to="/login" replace />} />
        <Route
          path="/admin/account/kakao-link"
          element={
            <StaffKakaoLinkRoute>
              <SuspensePage>
                <AdminKakaoLinkPage />
              </SuspensePage>
            </StaffKakaoLinkRoute>
          }
        />
        {/* 간편 화면(1인 사업자) — 전체 관리자 틀과 따로 연다 */}
        <Route
          path="/admin/easy"
          element={
            <ProtectedRoute>
              <SuspensePage><EasyLayout /></SuspensePage>
            </ProtectedRoute>
          }
        >
          <Route index element={<SuspensePage><EasyTodayPage /></SuspensePage>} />
          <Route path="calendar" element={<SuspensePage><EasyCalendarPage /></SuspensePage>} />
          <Route path="customers" element={<SuspensePage><EasyCustomersPage /></SuspensePage>} />
          <Route path="money" element={<SuspensePage><EasyMoneyPage /></SuspensePage>} />
          <Route path="new" element={<SuspensePage><EasyNewBookingPage /></SuspensePage>} />
          <Route path="job/:id" element={<SuspensePage><EasyJobPage /></SuspensePage>} />
          <Route path="settings" element={<SuspensePage><EasySettingsPage /></SuspensePage>} />
          <Route path="menu" element={<SuspensePage><EasyMenuPage /></SuspensePage>} />
          <Route path="alerts" element={<SuspensePage><EasyAlertsPage /></SuspensePage>} />
          <Route path="plan" element={<SuspensePage><EasyPlanPage /></SuspensePage>} />
          <Route path="quotes" element={<SuspensePage><EasyQuotesPage /></SuspensePage>} />
          <Route path="quotes/new" element={<SuspensePage><EasyQuoteEditPage /></SuspensePage>} />
          <Route path="quotes/:id" element={<SuspensePage><EasyQuoteDonePage /></SuspensePage>} />
          <Route path="quotes/:id/edit" element={<SuspensePage><EasyQuoteEditPage /></SuspensePage>} />
          <Route path="talk/history" element={<SuspensePage><EasyWalletHistoryPage /></SuspensePage>} />
          <Route path="talk" element={<SuspensePage><EasyTalkPage /></SuspensePage>} />
          <Route path="receipts" element={<SuspensePage><EasyReceiptsPage /></SuspensePage>} />
          <Route path="receipts/cash" element={<SuspensePage><EasyCashReceiptPage /></SuspensePage>} />
          <Route path="receipts/tax" element={<SuspensePage><EasyTaxInvoicePage /></SuspensePage>} />
          <Route path="plan/done" element={<SuspensePage><EasyPlanDonePage /></SuspensePage>} />
          <Route path="start" element={<SuspensePage><EasyStartPage /></SuspensePage>} />
          <Route path="*" element={<Navigate to="/admin/easy" replace />} />
        </Route>
        <Route
          path="/admin"
          element={
            <ProtectedRoute>
              <AdminLayout />
            </ProtectedRoute>
          }
        >
          <Route path="dashboard" element={<SuspensePage><AdminDashboardPage /></SuspensePage>} />
          <Route path="my-ledger" element={<SuspensePage><AdminMyLedgerPage /></SuspensePage>} />
          <Route path="subscription" element={<SuspensePage><AdminTenantSubscriptionPage /></SuspensePage>} />
          <Route path="inquiries" element={<AdminInquiriesLayout />}>
            <Route index element={<SuspensePage><AdminInquiriesPage /></SuspensePage>} />
            <Route path="bulk-excel/mappings" element={<SuspensePage><AdminInquiryExcelMappingsPage /></SuspensePage>} />
            <Route path="bulk-excel/import" element={<SuspensePage><AdminInquiryExcelImportPage /></SuspensePage>} />
            <Route path="bulk-excel/history" element={<SuspensePage><AdminInquiryExcelHistoryPage /></SuspensePage>} />
            <Route path="followup" element={<SuspensePage><AdminOrderFormPage /></SuspensePage>} />
            <Route path="review-payback" element={<SuspensePage><AdminReviewPaybackPage /></SuspensePage>} />
            <Route path="deposits" element={<SuspensePage><AdminBankDepositPage /></SuspensePage>} />
            <Route path="card-payment/pg/apply" element={<Navigate to="/admin/team-leaders/pg-onboarding/apply" replace />} />
            <Route path="card-payment/pg" element={<Navigate to="/admin/team-leaders/card-payment/pg" replace />} />
            <Route path="card-payment" element={<Navigate to="/admin/team-leaders/card-payment" replace />} />
            <Route path="order-forms" element={<SuspensePage><AdminOrderFormPage /></SuspensePage>} />
            <Route path="order-issue" element={<SuspensePage><AdminOrderFormPage /></SuspensePage>} />
            <Route
              path="order-settings"
              element={<Navigate to="/admin/inquiries/order-customer-preview" replace />}
            />
            <Route path="order-templates" element={<SuspensePage><AdminOrderFormTemplatesPage /></SuspensePage>} />
            <Route
              path="order-customer-link"
              element={<SuspensePage><AdminOrderFormCustomerLinkSettingsPage /></SuspensePage>}
            />
            <Route path="order-customer-preview" element={<SuspensePage><AdminOrderFormCustomerPreviewPage /></SuspensePage>} />
            <Route path="quotations" element={<SuspensePage><AdminQuotationsListPage /></SuspensePage>} />
            <Route path="quotations/new" element={<SuspensePage><AdminQuotationEditorPage /></SuspensePage>} />
            <Route path="quotations/settings" element={<SuspensePage><AdminQuotationSettingsPage /></SuspensePage>} />
            <Route
              path="receipts/cashbill"
              element={
                <FeatureGate module="mod_cashbill">
                  <SuspensePage><AdminCashbillListPage /></SuspensePage>
                </FeatureGate>
              }
            />
            <Route
              path="receipts/cashbill/new"
              element={
                <FeatureGate module="mod_cashbill">
                  <SuspensePage><AdminCashbillIssuePage /></SuspensePage>
                </FeatureGate>
              }
            />
            <Route
              path="receipts/taxinvoice"
              element={
                <FeatureGate module="mod_cashbill">
                  <SuspensePage><AdminTaxInvoiceListPage /></SuspensePage>
                </FeatureGate>
              }
            />
            <Route
              path="receipts/taxinvoice/new"
              element={
                <FeatureGate module="mod_cashbill">
                  <SuspensePage><AdminTaxInvoiceIssuePage /></SuspensePage>
                </FeatureGate>
              }
            />
            <Route path="quotations/:id" element={<SuspensePage><AdminQuotationEditorPage /></SuspensePage>} />
            <Route
              path="cs"
              element={
                <FeatureGate module="mod_cs">
                  <SuspensePage><AdminCsPage /></SuspensePage>
                </FeatureGate>
              }
            />
            <Route
              path="leads"
              element={
                <FeatureGate module="mod_landing_inquiry">
                  <SuspensePage><AdminLandingContactLayout /></SuspensePage>
                </FeatureGate>
              }
            >
              <Route index element={<SuspensePage><AdminLandingContactListPage /></SuspensePage>} />
              <Route path="settings" element={<SuspensePage><AdminLandingContactSettingsPage /></SuspensePage>} />
            </Route>
          </Route>
          <Route
            path="schedule/ai-dispatch"
            element={
              <FeatureGate module="mod_ai_dispatch">
                <SuspensePage><AdminAiDispatchPage /></SuspensePage>
              </FeatureGate>
            }
          />
          <Route path="schedule" element={<SuspensePage><AdminSchedulePage /></SuspensePage>} />
          <Route
            path="db-marketplace"
            element={
              <FeatureGate module="mod_db_marketplace">
                <SuspensePage><AdminDbMarketplacePage /></SuspensePage>
              </FeatureGate>
            }
          />
          <Route path="service-zones" element={<SuspensePage><AdminServiceZonesPage /></SuspensePage>} />
          <Route path="team-leaders" element={<AdminTeamLeadersLayout />}>
            <Route index element={<SuspensePage><AdminTeamLeadersPage /></SuspensePage>} />
            <Route path="team-members" element={<SuspensePage><AdminTeamsPage /></SuspensePage>} />
            <Route path="holiday-calendar" element={<SuspensePage><AdminTeamHolidayCalendarPage /></SuspensePage>} />
            <Route path="leader-stats" element={<SuspensePage><AdminTeamLeaderStatsPage /></SuspensePage>} />
            <Route path="change-history" element={<SuspensePage><AdminChangeHistoryArchivePage /></SuspensePage>} />
            <Route path="page-settings" element={<SuspensePage><AdminPageSettingsPage /></SuspensePage>} />
            <Route
              path="team-leader-training"
              element={<SuspensePage><AdminTeamLeaderTrainingPage /></SuspensePage>}
            />
            <Route path="inquiry-trash" element={<SuspensePage><AdminInquiryTrashPage /></SuspensePage>} />
            <Route path="inquiry-delete" element={<SuspensePage><AdminInquiryBulkDeletePage /></SuspensePage>} />
            <Route path="operating-companies" element={<SuspensePage><AdminOperatingCompaniesPage /></SuspensePage>} />
            <Route path="company-profile" element={<Navigate to="company-profile/subscription" replace />} />
            <Route
              path="company-profile/subscription"
              element={<SuspensePage><AdminTenantSubscriptionPage /></SuspensePage>}
            />
            <Route
              path="company-profile/business"
              element={<SuspensePage><AdminTenantCompanyBusinessPage /></SuspensePage>}
            />
            <Route
              path="pg-onboarding"
              element={
                <FeatureGate module="mod_card_payment">
                  <SuspensePage><AdminCardPaymentPgPage /></SuspensePage>
                </FeatureGate>
              }
            />
            <Route
              path="card-payment"
              element={
                <FeatureGate module="mod_card_payment">
                  <SuspensePage><AdminCardPaymentPage /></SuspensePage>
                </FeatureGate>
              }
            />
            <Route
              path="card-payment/pg/contract"
              element={<Navigate to="/pg-contract" replace />}
            />
            <Route
              path="card-payment/pg"
              element={
                <FeatureGate module="mod_card_payment">
                  <SuspensePage><AdminCardPaymentPgPage /></SuspensePage>
                </FeatureGate>
              }
            />
            <Route
              path="pg-onboarding/contract"
              element={<Navigate to="/pg-contract" replace />}
            />
            <Route
              path="pg-onboarding/apply"
              element={
                <FeatureGate module="mod_card_payment">
                  <SuspensePage><AdminCardPaymentPgPage /></SuspensePage>
                </FeatureGate>
              }
            />
            <Route
              path="company-profile/outbound-email"
              element={<SuspensePage><AdminTenantCompanyOutboundEmailPage /></SuspensePage>}
            />
            <Route
              path="company-profile/homepage-mail"
              element={<SuspensePage><AdminSkHomepageMailPage /></SuspensePage>}
            />
            <Route path="operating-policy" element={<SuspensePage><AdminOperatingCompanyPolicyPage /></SuspensePage>} />
            <Route path="notification-policy" element={<SuspensePage><AdminNotificationPolicyPage /></SuspensePage>} />
            <Route
              path="wallet"
              element={<SuspensePage><AdminWalletPage /></SuspensePage>}
            />
            <Route
              path="alimtalk"
              element={
                <FeatureGate module="mod_alimtalk">
                  <SuspensePage><AdminAlimtalkPage /></SuspensePage>
                </FeatureGate>
              }
            />
            <Route
              path="cashbill"
              element={
                <FeatureGate module="mod_cashbill">
                  <SuspensePage><AdminCashbillSettingsPage /></SuspensePage>
                </FeatureGate>
              }
            />
            <Route
              path="notification-settings"
              element={<Navigate to="/admin/notification-settings" replace />}
            />
            <Route path="staff-access" element={<SuspensePage><AdminStaffAccessSettingsPage /></SuspensePage>} />
            <Route
              path="inspection-template"
              element={
                <FeatureGate module="mod_inspection">
                  <SuspensePage><AdminInspectionTemplatePage /></SuspensePage>
                </FeatureGate>
              }
            />
            <Route
              path="external-companies"
              element={
                <FeatureGate module="mod_external_co">
                  <SuspensePage><AdminExternalCompaniesPage /></SuspensePage>
                </FeatureGate>
              }
            />
            <Route
              path="tenant-partners"
              element={
                <FeatureGate module="mod_tenant_exchange">
                  <SuspensePage><AdminTenantPartnersPage /></SuspensePage>
                </FeatureGate>
              }
            />
            <Route
              path="tenant-partner-settlement"
              element={
                <FeatureGate module="mod_tenant_exchange">
                  <SuspensePage><AdminTenantPartnerSettlementPage /></SuspensePage>
                </FeatureGate>
              }
            />
            <Route
              path="external-settlement"
              element={
                <FeatureGate module="mod_external_co">
                  <SuspensePage><AdminExternalSettlementPage /></SuspensePage>
                </FeatureGate>
              }
            />
            <Route path="payroll" element={<FeatureGate module="mod_payroll"><SuspensePage><AdminPayrollPage /></SuspensePage></FeatureGate>} />
            <Route path="household-ledger" element={<SuspensePage><AdminHouseholdLedgerPage /></SuspensePage>} />
            <Route path="e-contracts" element={<FeatureGate module="mod_e_contract"><AdminEContractLayout /></FeatureGate>}>
              <Route index element={<SuspensePage><AdminEContractListPage /></SuspensePage>} />
              <Route path="field-settings" element={<SuspensePage><AdminEContractFieldSettingsPage /></SuspensePage>} />
              <Route path="issuer-profile" element={<SuspensePage><AdminEContractIssuerProfilePage /></SuspensePage>} />
              <Route path="definition/:definitionId" element={<SuspensePage><AdminEContractDefinitionPage /></SuspensePage>} />
              <Route path="overview" element={<SuspensePage><AdminEContractTeamOverviewPage /></SuspensePage>} />
            </Route>
          </Route>
          <Route path="teams" element={<Navigate to="/admin/team-leaders/team-members" replace />} />
          <Route path="teams/holidays" element={<Navigate to="/admin/team-leaders/holiday-calendar" replace />} />
          <Route path="teams/leader-stats" element={<Navigate to="/admin/team-leaders/leader-stats" replace />} />
          <Route path="messages" element={<FeatureGate module="core_messages" lockedFallback={<SuspensePage><AdminMessagesPage supportOnly /></SuspensePage>}><SuspensePage><AdminMessagesPage /></SuspensePage></FeatureGate>} />
          <Route
            path="notification-settings"
            element={<SuspensePage><AdminNotificationSettingsPage /></SuspensePage>}
          />
          <Route path="orderforms" element={<Navigate to="/admin/inquiries/order-issue" replace />} />
          <Route path="orderforms/notice" element={<Navigate to="/admin/inquiries/order-customer-preview?section=guide" replace />} />
          <Route path="orderforms/followup" element={<Navigate to="/admin/inquiries/followup" replace />} />
          <Route path="cs" element={<Navigate to="/admin/inquiries/cs" replace />} />
          <Route path="advertising" element={<FeatureGate module="mod_advertising"><AdminAdvertisingLayout /></FeatureGate>}>
            <Route index element={<SuspensePage><AdminAdvertisingPage /></SuspensePage>} />
            <Route path="settings" element={<SuspensePage><AdminAdvertisingSettingsPage /></SuspensePage>} />
          </Route>
          <Route
            path="ai-chatbot"
            element={
              <FeatureGate module="mod_telecrm">
                <FeatureGate module="mod_ai_chatbot">
                  <SuspensePage>
                    <AiChatbotPage />
                  </SuspensePage>
                </FeatureGate>
              </FeatureGate>
            }
          />
          <Route
            path="crm/settings"
            element={
              <FeatureGate module="mod_telecrm">
                <SuspensePage>
                  <TelecrmSettingsLayout />
                </SuspensePage>
              </FeatureGate>
            }
          >
            <Route index element={<Navigate to="scripts" replace />} />
            <Route path="scripts" element={<SuspensePage><TelecrmScriptSettingsPage /></SuspensePage>} />
            <Route path="pricing" element={<SuspensePage><TelecrmPricingSettingsPage /></SuspensePage>} />
            <Route path="quote-learning" element={<SuspensePage><TelecrmQuoteLearningSettingsPage /></SuspensePage>} />
            <Route path="response-cards" element={<SuspensePage><TelecrmResponseCardsSettingsPage /></SuspensePage>} />
            <Route path="general" element={<SuspensePage><TelecrmGeneralSettingsPage /></SuspensePage>} />
            <Route
              path="lead-sources"
              element={
                <SuspensePage>
                  <AdminOrderFormLeadSourceSettingsPage />
                </SuspensePage>
              }
            />
            <Route path="soomgo" element={<SuspensePage><TelecrmSoomgoSettingsPage /></SuspensePage>} />
            <Route path="soomgo-presets" element={<SuspensePage><TelecrmSoomgoPresetsSettingsPage /></SuspensePage>} />
            <Route path="call-activity" element={<SuspensePage><TelecrmCallActivityPage /></SuspensePage>} />
          </Route>
          <Route index element={<Navigate to="dashboard" replace />} />
        </Route>
        <Route path="/crm" element={<CrmShortcutEntry />} />
        <Route
          path="/admin/crm/aibot-window"
          element={
            <SuspensePage>
              <CrmAiBotWindowEntry />
            </SuspensePage>
          }
        />
        <Route
          path="/admin/crm/quick-schedule-window"
          element={
            <SuspensePage>
              <CrmQuickScheduleWindowEntry />
            </SuspensePage>
          }
        />
        <Route
          path="/admin/crm"
          element={
            <SuspensePage>
              <CrmPopupEntry />
            </SuspensePage>
          }
        />
        <Route
          path="/admin/crm/soomgo"
          element={
            <SuspensePage>
              <CrmSoomgoCompanionEntry />
            </SuspensePage>
          }
        />
        <Route path="/e-contract/sign/:token" element={<SuspensePage><EContractPublicSignPage /></SuspensePage>} />
        <Route
          path="/pg-contract"
          element={
            <ProtectedRoute>
              <SuspensePage><AdminPgContractSignPage /></SuspensePage>
            </ProtectedRoute>
          }
        />
        <Route
          path="/platform/pg-contract"
          element={
            <PlatformProtectedRoute>
              <SuspensePage><PlatformPgContractDeskPage /></SuspensePage>
            </PlatformProtectedRoute>
          }
        />
        <Route path="/legal/agree/:token" element={<SuspensePage><LegalAgreePublicPage /></SuspensePage>} />
        <Route
          path="/admin/order-prefill/:orderFormId"
          element={
            <ProtectedRoute>
              <SuspensePage><OrderFormPrefillEditorPage /></SuspensePage>
            </ProtectedRoute>
          }
        />
        <Route path="/order" element={<SuspensePage><OrderFormQueryEntry /></SuspensePage>} />
        <Route path="/order/:token" element={<SuspensePage><OrderFormPage /></SuspensePage>} />
        <Route path="/info" element={<SuspensePage><OrderInfoPage /></SuspensePage>} />
        <Route path="/help" element={<SuspensePage><HelpPage /></SuspensePage>} />
        <Route path="/telecrm-app" element={<SuspensePage><TelecrmAppInstallPage /></SuspensePage>} />
        <Route path="/cs" element={<SuspensePage><CsReportPage /></SuspensePage>} />
        <Route path="/contact" element={<SuspensePage><ContactInquiryPage /></SuspensePage>} />
        <Route path="/c/:code" element={<SuspensePage><ContactInquiryPage /></SuspensePage>} />
        <Route path="/review-payback/:token" element={<SuspensePage><ReviewPaybackPage /></SuspensePage>} />
        <Route path="/pay/card/:token" element={<SuspensePage><PublicCardPaymentLinkPage /></SuspensePage>} />
        <Route path="/pay/sb/:token" element={<SuspensePage><PublicServiceBridgePayPage /></SuspensePage>} />
        <Route path="/pg-partner" element={<SuspensePage><PgPartnerPage /></SuspensePage>} />
        <Route element={<SuspensePage><PgPartnerShell /></SuspensePage>}>
          <Route path="/pg-partner/applications" element={<PgPartnerApplicationsPage />} />
          <Route path="/pg-partner/contracts" element={<PgPartnerContractsPage />} />
          <Route path="/pg-partner/merchants" element={<PgPartnerMerchantsPage />} />
          <Route path="/pg-partner/payments" element={<PgPartnerRefundsPage />} />
          <Route path="/pg-partner/fees" element={<PgPartnerFeesPage />} />
          <Route path="/pg-partner/refunds" element={<PgPartnerRefundsPage />} />
        </Route>
        <Route path="/pg-join/:token" element={<SuspensePage><PgJoinReviewPage /></SuspensePage>} />
        <Route path="/pay/paysis/ok" element={<SuspensePage><PaysisCheckoutOkPage /></SuspensePage>} />
        <Route path="/pay/paysis/fail" element={<SuspensePage><PaysisCheckoutFailPage /></SuspensePage>} />
        <Route path="/pay/paysis/close" element={<SuspensePage><PaysisCheckoutClosePage /></SuspensePage>} />
        <Route path="/ops/deposit-confirm" element={<SuspensePage><PublicDepositConfirmPage /></SuspensePage>} />
        <Route path="/ops/wallet-charge-confirm" element={<SuspensePage><PublicWalletChargeConfirmPage /></SuspensePage>} />
        <Route path="/inspection/:token" element={<SuspensePage><InspectionCustomerViewPage /></SuspensePage>} />
        <Route
          path="/admin/inquiries/card-pay"
          element={
            <ProtectedRoute>
              <SuspensePage>
                <StaffInquiryCardPayEntry />
              </SuspensePage>
            </ProtectedRoute>
          }
        />
        <Route path="/receipt/:token" element={<SuspensePage><PublicReceiptPage /></SuspensePage>} />
        <Route path="/team/login" element={<Navigate to="/login" replace />} />
        <Route
          path="/team/card-payment"
          element={
            <TeamProtectedRoute>
              <SuspensePage>
                <TeamCardPaymentPage />
              </SuspensePage>
            </TeamProtectedRoute>
          }
        />
        <Route
          path="/crew"
          element={
            <CrewProtectedRoute>
              <CrewLayout />
            </CrewProtectedRoute>
          }
        >
          <Route index element={<SuspensePage><CrewHomePage /></SuspensePage>} />
          <Route path="roster" element={<CrewRosterLayout />}>
            <Route index element={<SuspensePage><CrewRosterCalendarPage /></SuspensePage>} />
            <Route path=":ymd" element={<SuspensePage><CrewRosterDayPage /></SuspensePage>} />
          </Route>
          <Route path="schedule" element={<SuspensePage><CrewFieldSchedulePage /></SuspensePage>} />
          <Route path="day-offs" element={<SuspensePage><CrewDayOffsPage /></SuspensePage>} />
          <Route path="settlement" element={<SuspensePage><CrewSettlementPage /></SuspensePage>} />
          <Route path="expenses" element={<SuspensePage><CrewExpensesRedirect /></SuspensePage>} />
          <Route path="settings" element={<SuspensePage><CrewSettingsPage /></SuspensePage>} />
        </Route>
        <Route
          path="/team"
          element={
            <TeamProtectedRoute>
              <TeamLayout />
            </TeamProtectedRoute>
          }
        >
          <Route path="dashboard" element={<SuspensePage><TeamDashboardPage /></SuspensePage>} />
          <Route path="assignments" element={<SuspensePage><TeamAssignmentListPage /></SuspensePage>} />
          <Route path="pre-clean/:inquiryId" element={<FeatureGate module="mod_inspection" redirectTo="/team/dashboard"><SuspensePage><TeamPreCleanPhotoPage /></SuspensePage></FeatureGate>} />
          <Route path="post-clean/:inquiryId" element={<FeatureGate module="mod_inspection" redirectTo="/team/dashboard"><SuspensePage><TeamPostCleanPhotoPage /></SuspensePage></FeatureGate>} />
          <Route path="inspection/:inquiryId" element={<FeatureGate module="mod_inspection" redirectTo="/team/dashboard"><SuspensePage><TeamInspectionPage /></SuspensePage></FeatureGate>} />
          <Route path="schedule" element={<SuspensePage><TeamSchedulePage /></SuspensePage>} />
          <Route path="dayoffs" element={<SuspensePage><TeamDayOffsPage /></SuspensePage>} />
          <Route
            path="settlement"
            element={
              <FeatureGate module="mod_external_co" redirectTo="/team/dashboard">
                <SuspensePage><TeamExternalSettlementPage /></SuspensePage>
              </FeatureGate>
            }
          />
          <Route path="household-ledger" element={<SuspensePage><TeamHouseholdLedgerPage /></SuspensePage>} />
          <Route
            path="cashbill"
            element={
              <FeatureGate module="mod_cashbill" redirectTo="/team/dashboard">
                <SuspensePage>
                  <TeamCashbillPage />
                </SuspensePage>
              </FeatureGate>
            }
          />
          <Route
            path="taxinvoice"
            element={
              <FeatureGate module="mod_cashbill" redirectTo="/team/dashboard">
                <SuspensePage>
                  <TeamTaxInvoicePage />
                </SuspensePage>
              </FeatureGate>
            }
          />
          <Route
            path="db-marketplace"
            element={
              <FeatureGate module="mod_db_marketplace" redirectTo="/team/dashboard">
                <SuspensePage>
                  <TeamDbMarketplacePage />
                </SuspensePage>
              </FeatureGate>
            }
          />
          <Route path="cs" element={<SuspensePage><TeamCsPage /></SuspensePage>} />
          <Route path="messages" element={<SuspensePage><TeamMessagesPage /></SuspensePage>} />
          <Route path="notification-settings" element={<SuspensePage><TeamNotificationSettingsPage /></SuspensePage>} />
          <Route path="e-contracts" element={<SuspensePage><TeamEContractListPage /></SuspensePage>} />
          <Route path="training" element={<SuspensePage><TeamTrainingMaterialPage /></SuspensePage>} />
          <Route path="quotations/new" element={<SuspensePage><TeamQuotationEditorPage /></SuspensePage>} />
          <Route path="quotations/:id" element={<SuspensePage><TeamQuotationEditorPage /></SuspensePage>} />
          <Route index element={<Navigate to="dashboard" replace />} />
        </Route>
        <Route path="*" element={<Navigate to="/login" replace />} />
      </Routes>
      <ToastHost />
      <CustomerChangeNoticeHost />
    </BrowserRouter>
    </div>
  );
}

export default App;
