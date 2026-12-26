import { OpenApi } from '@stone-js/openapi'
import { Routing } from '@stone-js/router'
import { Validation } from '@stone-js/validation'
import { NodeConsole } from '@stone-js/node-cli-adapter'
import { NodeHttp } from '@stone-js/node-http-adapter'
import { StoneApp, LogLevel } from '@stone-js/core'

/**
 * Application
 *
 * `@Validation()` turns the `validation` option of a route into a check that runs before the handler.
 * `@OpenApi()` serves the contract derived from the routes and schemas (`GET /openapi.json`, with an
 * explorer at `/docs`), and is what `stone openapi export` and the contract test read.
 * `@NodeConsole()` is what lets the `stone` commands (`openapi export`, `mcp`) boot the application.
 */
@OpenApi({ info: { title: 'Tasks API', version: '1.0.0', description: 'Created from specs/001-create-task.md.' } })
@Validation()
@Routing()
@NodeConsole()
@NodeHttp({ default: true })
@StoneApp({ name: 'SpecDriven', logger: { level: LogLevel.INFO } })
export class Application {}
