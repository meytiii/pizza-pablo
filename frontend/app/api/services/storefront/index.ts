import { authService } from './auth'
import { catalogService } from './catalog'
import { cmsService } from './cms'
import { notificationsService } from './notifications'
import { ordersService } from './orders'
import { paymentsService } from './payments'
import { rewardsService } from './rewards'

export const storefrontApi = {
  auth: authService,
  catalog: catalogService,
  notifications: notificationsService,
  rewards: rewardsService,
  cms: cmsService,
  orders: ordersService,
  payments: paymentsService,
}

export {
  authService,
  catalogService,
  cmsService,
  notificationsService,
  ordersService,
  paymentsService,
  rewardsService,
}
