import { defineErrorHandler } from '@stone-js/core'
import { OrderNotFoundError } from '../errors/OrderNotFoundError'

/**
 * The edge decides how a domain error is told to the caller: an order that does not exist is a 404.
 */
export const OrderNotFoundErrorHandler = (error: OrderNotFoundError): { statusCode: number, content: unknown } => ({
  statusCode: 404,
  content: { error: 'order_not_found', id: error.orderId }
})

/**
 * OrderNotFoundErrorHandler Blueprint
 */
export const OrderNotFoundErrorHandlerBlueprint = defineErrorHandler(OrderNotFoundErrorHandler, {
  error: ['OrderNotFoundError']
})
