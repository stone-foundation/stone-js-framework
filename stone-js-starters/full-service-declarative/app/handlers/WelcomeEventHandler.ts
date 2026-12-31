import { EventHandler, Get } from '@stone-js/router'
import { IncomingHttpEvent, JsonHttpResponse } from '@stone-js/http-core'

/**
 * Framework brand descriptor returned by the welcome endpoint.
 */
export interface FrameworkBrand {
  name: string
  tagline: string
  docs: string
  github: string
}

/**
 * Branded welcome payload.
 */
export interface WelcomePayload {
  message: string
  framework: FrameworkBrand
}

/**
 * Welcome Event Handler
 *
 * Greets the caller at the application root with a branded Stone.js payload.
 * The `name` query param keeps the domain behavior meaningful.
 */
@EventHandler('/', { name: 'welcome' })
export class WelcomeEventHandler {
  /**
   * Return the branded welcome payload.
   */
  @Get('/', { name: 'index' })
  @JsonHttpResponse(200)
  welcome (event: IncomingHttpEvent): WelcomePayload {
    // Read from the query string only, and kept short: a body or a route parameter does not name the caller.
    const asked = event.query.get('name')?.trim().slice(0, 64) ?? ''
    const name = asked === '' ? 'Stone' : asked
    return {
      message: `Hello ${name}! Welcome to Stone.js.`,
      framework: {
        name: 'Stone.js',
        tagline: 'The continuum framework',
        docs: 'https://stonejs.dev',
        github: 'https://github.com/stone-foundation/stone-js-framework'
      }
    }
  }
}
