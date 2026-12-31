import {
  defineConfig, defineLogger, defineMiddleware, defineStoneApp, LogLevel,
  type ILogger, type IncomingEvent, type LoggerConfig, type NextMiddleware, type OutgoingResponse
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

export class Logger implements ILogger {
  info (): void {}
  debug (): void {}
  warn (): void {}
  error (): void {}
}
export const loggerByString = defineLogger(Logger, { isClass: true, level: 'debug' })
export const loggerByEnum = defineLogger(Logger, { isClass: true, level: LogLevel.DEBUG })
export const factoryByString = defineLogger(() => new Logger(), { isFactory: true, level: 'info' })

// `defineConfig`: the callback is read for its effect, so what it returns is nobody's business. An
// expression body (`blueprint.set(...)` returns the blueprint) is the shortest way to write it.
export const expressionBody = defineConfig((blueprint) => blueprint.set('stone.logger.level', 'info'))
export const blockBody = defineConfig((blueprint) => { blueprint.set('stone.logger.level', 'info') })
export const asyncBody = defineConfig(async (blueprint) => { blueprint.set('stone.logger.level', 'info') })
export const asyncExpressionBody = defineConfig(async (blueprint) => blueprint.set('stone.logger.level', 'info'))
export const bothSteps = defineConfig({
  configure: (blueprint) => blueprint.set('stone.logger.level', 'info'),
  afterConfigure: (blueprint) => blueprint.set('stone.logger.useColors', true)
})

// `defineStoneApp(options, blueprints)`: what `defineMiddleware` and its siblings return is a partial
// blueprint, which is what a blueprint to merge is.
export const middleware = async (event: IncomingEvent, next: NextMiddleware<IncomingEvent, OutgoingResponse>): Promise<OutgoingResponse> => await next(event)
export const application = defineStoneApp({ name: 'Inputs' }, [defineMiddleware(middleware)])
