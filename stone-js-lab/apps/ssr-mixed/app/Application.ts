import { Routing } from '@stone-js/router'
import { UseReact } from '@stone-js/use-react'
import { Browser } from '@stone-js/browser-adapter'
import { NodeHttp } from '@stone-js/node-http-adapter'
import { NodeConsole } from '@stone-js/node-cli-adapter'
import { StoneApp, LogLevel } from '@stone-js/core'

/**
 * Application: server-side rendering and an API, in one.
 *
 * `@NodeHttp({ default: true })` serves both the pages (`@Page`) and the routes (`@Get`, `@Post`) of
 * the same application on one server, and `@Browser()` hydrates the pages in the client. It is the
 * shape of most real applications: `stone dev` runs all of it, and `stone build` writes one server
 * that serves the pages, their assets and the routes.
 */
@Routing()
@Browser()
@UseReact()
@NodeConsole()
@NodeHttp({ default: true })
@StoneApp({ name: 'LabSsrMixed', logger: { level: LogLevel.INFO } })
export class Application {}
