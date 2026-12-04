import { analyticsService } from './analytics'
import { auditLogService } from './audit-logs'
import { backofficeAuthService } from './auth'
import { backofficeCatalogService } from './catalog'
import { backofficeCmsService } from './cms'
import { crmService } from './crm'
import { expenseService } from './expenses'
import { backofficeOrdersService } from './orders'
import { backofficePaymentsService } from './payments'
import { promoCodeService } from './promo-codes'
import { reportService } from './reports'
import { rewardService } from './rewards'
import { shiftService } from './shifts'
import { staffService } from './staff'

export const backofficeApi = {
  auth: backofficeAuthService,
  orders: backofficeOrdersService,
  payments: backofficePaymentsService,
  crm: crmService,
  catalog: backofficeCatalogService,
  cms: backofficeCmsService,
  promoCodes: promoCodeService,
  analytics: analyticsService,
  expenses: expenseService,
  reports: reportService,
  shifts: shiftService,
  rewards: rewardService,
  staff: staffService,
  auditLogs: auditLogService,
}

export {
  analyticsService,
  auditLogService,
  backofficeAuthService,
  backofficeCatalogService,
  backofficeCmsService,
  crmService,
  expenseService,
  backofficeOrdersService,
  backofficePaymentsService,
  promoCodeService,
  reportService,
  rewardService,
  shiftService,
  staffService,
}
