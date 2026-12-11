import { Router } from 'express';
import { authMiddleware } from '../auth/auth.middleware.js';
import { requireFeature } from '../tenants/requireTenantFeature.js';
import { requireTelecrmPlatform, requireTelecrmUserAccess } from './requireTelecrmAccess.js';
import {
  telecrmScriptCategoriesRouter,
  telecrmScriptTabsRouter,
} from './telecrmScripts.routes.js';
import {
  telecrmPriceCategoriesRouter,
  telecrmPriceItemsRouter,
  telecrmPricingCatalogRouter,
} from './telecrmPricing.routes.js';
import { telecrmCustomerLookupRouter } from './telecrmCustomerLookup.routes.js';
import { telecrmOrderOptionsRouter } from './telecrmOrderOptions.routes.js';
import { telecrmMobileRouter } from './telecrmMobile.routes.js';
import { telecrmMobileQuoteRouter } from './telecrmMobileQuote.routes.js';
import { telecrmAppPresenceRouter } from './telecrmAppPresence.routes.js';
import { telecrmChatConsultDoneRouter } from './telecrmChatConsultDone.routes.js';
import { aiChatbotRouter } from '../ai-chatbot/aiChatbot.routes.js';
import { telecrmSoomgoConnectModeRouter } from './telecrmSoomgoConnectMode.routes.js';
import { telecrmSmsTemplatesRouter } from './telecrmSmsTemplates.routes.js';
import { telecrmCallNotesRouter } from './telecrmCallNotes.routes.js';
import { telecrmConsultationQuotesRouter } from './telecrmConsultationQuotes.routes.js';
import { telecrmSoomgoRouter } from './telecrmSoomgo.routes.js';
import { telecrmSoomgoMessagePresetsRouter } from './telecrmSoomgoMessagePresets.routes.js';
import { telecrmMisoMessagePresetsRouter } from './telecrmMisoMessagePresets.routes.js';
import { telecrmMisoAutoMessageLogRouter } from './telecrmMisoAutoMessageLog.routes.js';
import { telecrmMisoCustomersRouter } from './telecrmMisoCustomers.routes.js';
import { telecrmSoomgoCustomersRouter } from './telecrmSoomgoCustomers.routes.js';
import { telecrmMisoMarksRouter } from './telecrmMisoMarks.routes.js';
import { telecrmSoomgoReadsRouter } from './telecrmSoomgoReads.routes.js';
import { telecrmAiRouter } from './telecrmAi.routes.js';
import { telecrmQuoteCrewLearningRouter } from './telecrmQuoteCrewLearning.routes.js';
import { crmQuickScheduleRouter } from './crmQuickSchedule.routes.js';
import { telecrmQuickQuoteRouter } from './telecrmQuickQuote.routes.js';
import { telecrmResponseCardsRouter } from './telecrmResponseCards.routes.js';
import { telecrmWorkHistoryRouter } from './telecrmWorkHistory.routes.js';

const router = Router();
router.use(authMiddleware, requireFeature('mod_telecrm'), requireTelecrmUserAccess);

router.use('/script-categories', telecrmScriptCategoriesRouter);
router.use('/script-tabs', telecrmScriptTabsRouter);
router.use('/price-categories', telecrmPriceCategoriesRouter);
router.use('/price-items', telecrmPriceItemsRouter);
router.use('/pricing', telecrmPricingCatalogRouter);
router.use('/customer-lookup', telecrmCustomerLookupRouter);
router.use('/order-options', telecrmOrderOptionsRouter);
router.use('/sms-templates', telecrmSmsTemplatesRouter);
router.use('/call-notes', telecrmCallNotesRouter);
router.use('/consultation-quotes', telecrmConsultationQuotesRouter);
router.use('/mobile-quote', telecrmMobileQuoteRouter);
router.use('/soomgo-reads', telecrmSoomgoReadsRouter);
router.use('/soomgo', requireTelecrmPlatform('soomgo'), telecrmSoomgoRouter);
router.use('/soomgo-message-presets', telecrmSoomgoMessagePresetsRouter);
router.use('/miso-message-presets', telecrmMisoMessagePresetsRouter);
router.use('/miso-auto-message-log', telecrmMisoAutoMessageLogRouter);
router.use('/miso-customers', telecrmMisoMarksRouter);
router.use('/miso-customers', telecrmMisoCustomersRouter);
router.use('/soomgo-customers', telecrmSoomgoCustomersRouter);
router.use('/ai', telecrmAiRouter);
router.use('/quote-learning', telecrmQuoteCrewLearningRouter);
router.use('/quick-schedule', crmQuickScheduleRouter);
router.use('/quick-quote', telecrmQuickQuoteRouter);
router.use('/response-cards', telecrmResponseCardsRouter);
router.use('/work-history', telecrmWorkHistoryRouter);
router.use('/mobile-app', telecrmAppPresenceRouter);
router.use('/chat-consult-done', telecrmChatConsultDoneRouter);
router.use('/ai-chatbot', aiChatbotRouter);
router.use('/settings/soomgo-connect-mode', telecrmSoomgoConnectModeRouter);
router.use('/', telecrmMobileRouter);

export const telecrmRoutes = router;
