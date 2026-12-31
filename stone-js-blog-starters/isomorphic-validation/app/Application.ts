import { Routing } from '@stone-js/router'
import { Validation } from '@stone-js/validation'
import { NodeHttp } from '@stone-js/node-http-adapter'
import { LogLevel, StoneApp } from '@stone-js/core'

/**
 * Application
 *
 * The application entry point: the context, stated once.
 *
 * @Validation() enables the validation module: the `validation` route option and the `validator` service.
 * @Routing() enables the universal router the controller registers its routes on.
 * @NodeHttp() serves the API over HTTP. An adapter is mandatory.
 * @StoneApp() bootstraps the application, it is required.
 */
@Validation()
@Routing()
@NodeHttp({ default: true })
@StoneApp({ name: 'IsomorphicValidation', logger: { level: LogLevel.INFO } })
export class Application {}
