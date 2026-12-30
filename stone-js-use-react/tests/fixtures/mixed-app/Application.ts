import { Routing } from '@stone-js/router'
import { Validation } from '@stone-js/validation'
import { NodeHttp } from '@stone-js/node-http-adapter'
import { LogLevel, StoneApp } from '@stone-js/core'
import { UseReact } from '../../../src/server/decorators/UseReact'

/**
 * The shape of a full-stack Stone.js application: pages and an API in one place.
 *
 * `@UseReact()` renders the pages and the error pages, `@Validation()` and `@Routing()` serve the
 * controller. `@NodeHttp()` states the platform, as it does in production: `createTestApp()` swaps the
 * adapter for an in-memory one and keeps everything else.
 */
@UseReact()
@Validation()
@Routing()
@NodeHttp({ default: true })
@StoneApp({ name: 'MixedApp', logger: { level: LogLevel.ERROR } })
export class Application {}
