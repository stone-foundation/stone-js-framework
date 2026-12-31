import { OpenApi } from '@stone-js/openapi'
import { Routing } from '@stone-js/router'
import { Validation } from '@stone-js/validation'
import { NodeConsole } from '@stone-js/node-cli-adapter'
import { NodeHttp } from '@stone-js/node-http-adapter'
import { StoneApp, LogLevel } from '@stone-js/core'

/**
 * Application
 *
 * The OpenAPI-contract app entry point. Nothing here describes an endpoint: each route declares what
 * it accepts and what it answers (see TaskController), and the contract is read off those
 * declarations.
 *
 * - `@OpenApi()` publishes the contract: `/openapi.json`, and a Swagger UI explorer at `/docs`. It
 *   reads the routing table, so it needs `@Routing()`.
 * - `@Validation()` is what makes a route's `validation` option run. Without it the contract would
 *   list the schema and nothing would enforce it.
 * - `@NodeConsole()` adds the console adapter, which is what lets `stone openapi export` write the
 *   same document to a file.
 *
 * Where the API is reachable is declared in configurations/OpenApiConfiguration.
 */
@OpenApi({
  info: {
    title: 'Tasks API',
    version: '1.0.0',
    description: 'A tiny task API whose contract is generated from the declarations its routes already carry.'
  }
})
@Validation()
@Routing()
@NodeConsole()
@NodeHttp({ default: true })
@StoneApp({ name: 'OpenApiContract', logger: { level: LogLevel.INFO } })
export class Application {}
