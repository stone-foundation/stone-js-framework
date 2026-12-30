import { EventHandler, Get } from '@stone-js/router'
import { JsonHttpResponse } from '@stone-js/http-core'

/**
 * HealthController
 *
 * An endpoint for the platform, not for API consumers: `contract: false` keeps it out of the
 * published document.
 */
@EventHandler('/health')
export class HealthController {
  @Get('/', { name: 'health', contract: false })
  @JsonHttpResponse(200)
  check (): { status: string } {
    return { status: 'ok' }
  }
}
