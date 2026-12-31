import { defineRoute } from '@stone-js/router'
import { IncomingHttpEvent } from '@stone-js/http-core'
import { Order, OrderService } from '../services/orderService'

export interface OrderEventHandlerOptions {
  orderService: OrderService
}

/**
 * Show an order
 */
export const OrderEventHandler = ({ orderService }: OrderEventHandlerOptions) => (event: IncomingHttpEvent): Order => {
  return orderService.find(String(event.get('id')))
}

/**
 * OrderEventHandler Blueprint
 */
export const OrderEventHandlerBlueprint = defineRoute(OrderEventHandler, { path: '/orders/:id', isFactory: true })
