import { StoneApp, LogLevel } from '@stone-js/core'
import { Routing } from '@stone-js/router'
import { NodeHttp } from '@stone-js/node-http-adapter'

/**
 * Application
 *
 * The multi-tenant app entry point.
 *
 * @Routing() enables the universal router.
 * @NodeHttp() serves it over HTTP and is the app's adapter (an app needs one).
 * @StoneApp() is the application itself, it is required.
 *
 * The tenant is not found by routing. A guard turns the host into a tenant before any handler
 * runs, see ./ResolveTenant.
 */
@Routing()
@NodeHttp({ default: true })
@StoneApp({ name: 'MultiTenant', logger: { level: LogLevel.INFO } })
export class Application {}
