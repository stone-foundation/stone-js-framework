import { IncomingHttpEvent } from '@stone-js/http-core'
import { WelcomeService, WelcomeResponse } from '../services/welcomeService'
import { defineRoute, FactoryEventHandler, FunctionalEventHandler } from '@stone-js/router'

/**
 * Welcome Event Handler Options
*/
export interface WelcomeEventHandlerOptions {
  welcomeService: WelcomeService
}

/**
 * Response data
 */
export type ResponseData = WelcomeResponse

/**
 * Welcome
*/
export const WelcomeEventHandler: FactoryEventHandler<IncomingHttpEvent> = (
  { welcomeService }: WelcomeEventHandlerOptions
): FunctionalEventHandler<IncomingHttpEvent> => (event: IncomingHttpEvent): ResponseData => {
  // The path names the caller (`/Ada`, as the route says), and so may the query string (`?name=Ada`). A body does not.
  return welcomeService.welcome(event.getParam<string>('name') ?? event.query.get('name') ?? 'World')
}

/**
 * WelcomeEventHandler Blueprint
 */
export const WelcomeEventHandlerBlueprint = defineRoute(WelcomeEventHandler, { path: '/:name?', isFactory: true })
