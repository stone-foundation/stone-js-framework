import {
  defineConfig, defineLogger, defineMiddleware, defineStoneApp, LogLevel,
  type ILogger, type IncomingEvent, type LoggerConfig, type MiddlewareOptions, type NextMiddleware, type OutgoingResponse
} from '@stone-js/core'

/**
 * What an application writes, and what the runtime has always accepted.
 *
 * Every type here is an INPUT: a callback the application hands over, an option it sets. Widening one
 * cannot break code that already compiles. Compiled under `strict` and `exactOptionalPropertyTypes`,
 * which is what a strict application turns on, against the built declarations.
 */

// `logger.level`: the runtime reads the string, and the documentation writes the string.
export const levelAsString: LoggerConfig = { level: 'info' }
export const levelAsEnum: LoggerConfig = { level: LogLevel.DEBUG }
export const everyLevel: LoggerConfig[] = (['info', 'warn', 'error', 'debug', 'trace'] as const).map((level) => ({ level }))

// A string that is not a level is still refused.
// @ts-expect-error 'verbose' is not a log level
export const notALevel: LoggerConfig = { level: 'verbose' }

// Only compiled, never run: the class has to satisfy `ILogger` for `defineLogger` to accept it, and
// nothing here ever logs, which is why the bodies are empty.
export class Logger implements ILogger {
  info (): void { /* never called: the type check is the test */ }
  debug (): void { /* never called: the type check is the test */ }
  warn (): void { /* never called: the type check is the test */ }
  error (): void { /* never called: the type check is the test */ }
}
export const loggerByString = defineLogger(Logger, { isClass: true, level: 'debug' })
export const loggerByEnum = defineLogger(Logger, { isClass: true, level: LogLevel.DEBUG })
export const factoryByString = defineLogger(() => new Logger(), { isFactory: true, level: 'info' })

// `defineConfig`: the callback is read for its effect, so what it returns is nobody's business. An
// expression body (`blueprint.set(...)` returns the blueprint) is the shortest way to write it.
export const expressionBody = defineConfig((blueprint) => blueprint.set('stone.logger.level', 'info'))
export const blockBody = defineConfig((blueprint) => { blueprint.set('stone.logger.level', 'info') })
// An async callback is what an application writes when it has something to wait for, so it awaits.
const levelFromSettings = (): Promise<string> => Promise.resolve('info')
export const asyncBody = defineConfig(async (blueprint) => { blueprint.set('stone.logger.level', await levelFromSettings()) })
export const asyncExpressionBody = defineConfig(async (blueprint) => blueprint.set('stone.logger.level', await levelFromSettings()))
export const bothSteps = defineConfig({
  configure: (blueprint) => blueprint.set('stone.logger.level', 'info'),
  afterConfigure: (blueprint) => blueprint.set('stone.logger.useTimestamp', true)
})

// `defineStoneApp(options, blueprints)`: what `defineMiddleware` and its siblings return is a partial
// blueprint, which is what a blueprint to merge is.
export const middleware = async (event: IncomingEvent, next: NextMiddleware<IncomingEvent, OutgoingResponse>): Promise<OutgoingResponse> => await next(event)
export const application = defineStoneApp({ name: 'Inputs' }, [defineMiddleware(middleware)])

// `layer`: the core knows its own two layers and no module. A module that has a pipeline declares its layer
// by merging into `MiddlewareLayers` (the router does it for `router`), so a layer is accepted for the code
// that imports the module that declares it, and refused everywhere else.
export const appLayer: MiddlewareOptions = { layer: 'app' }
export const kernelLayer: MiddlewareOptions = { layer: 'kernel' }
// @ts-expect-error the core does not know the router: its layer exists once `@stone-js/router` is imported
export const routerLayerNeedsTheRouter: MiddlewareOptions = { layer: 'router' }
