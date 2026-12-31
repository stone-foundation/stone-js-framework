import { defineService } from '@stone-js/core'
import { OrderNotFoundError } from '../errors/OrderNotFoundError'

export interface Order {
  id: string
  total: number
}

/**
 * The orders of the application. The list is fixed: where orders are really kept is not the point here.
 */
const ORDERS: Record<string, Order> = {
  'ord-1': { id: 'ord-1', total: 42 }
}

/**
 * Order Service Type
 */
export type OrderService = ReturnType<typeof OrderService>

/**
 * Order Service
 */
/* eslint-disable-next-line @typescript-eslint/no-redeclare */
export const OrderService = (): Record<PropertyKey, any> => ({
  /**
   * Find an order.
   *
   * @param id - The id of the order.
   * @returns The order.
   * @throws {OrderNotFoundError} When there is no such order.
   */
  find (id: string): Order {
    const order = ORDERS[id]
    if (order === undefined) throw new OrderNotFoundError(id)
    return order
  }
})

/**
 * Order Service Blueprint
 */
export const OrderServiceBlueprint = defineService(OrderService, { alias: 'orderService', isFactory: true })
