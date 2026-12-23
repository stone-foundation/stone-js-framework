import { Auth } from '@stone-js/auth'
import { Routing } from '@stone-js/router'
import { NodeHttp } from '@stone-js/node-http-adapter'
import { StoneApp, LogLevel } from '@stone-js/core'

/**
 * Application
 *
 * `@Auth()` registers the authentication service and the kernel middleware that verifies the
 * `Authorization: Bearer` token of every request that carries one. How tokens are signed and what
 * they must claim is set in `configurations/AuthConfiguration`. Guards (`requireAuth()`,
 * `requireScopes()`, or the `auth` route option) then decide, route by route, who gets in.
 *
 * The adapter decorator is the only line that names where the app runs: swap `@NodeHttp` for another
 * HTTP adapter and nothing else changes. Nothing is stored between requests, so there is no session
 * to look up.
 */
@Auth()
@Routing()
@NodeHttp({ default: true })
@StoneApp({ name: 'StatelessAuth', logger: { level: LogLevel.INFO } })
export class Application {}
