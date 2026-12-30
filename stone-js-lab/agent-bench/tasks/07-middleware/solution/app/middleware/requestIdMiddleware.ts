import { randomUUID } from 'node:crypto'
import { NextMiddleware, defineMiddleware } from '@stone-js/core'
import { IncomingHttpEvent, OutgoingHttpResponse } from '@stone-js/http-core'

/**
 * Every response carries the id of the request it answers.
 */
export const RequestIdMiddleware = async (
  event: IncomingHttpEvent,
  next: NextMiddleware<IncomingHttpEvent, OutgoingHttpResponse>
): Promise<OutgoingHttpResponse> => {
  const response = await next(event)

  return response.setHeader('x-request-id', event.getHeader('x-request-id') ?? randomUUID())
}

/**
 * RequestIdMiddleware Blueprint
 */
export const RequestIdMiddlewareBlueprint = defineMiddleware(RequestIdMiddleware, { global: true })
