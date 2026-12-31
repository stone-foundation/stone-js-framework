import { defineStoneApp, stoneApp, type LoggerResolver, type FunctionalEventHandler, type StoneBlueprint } from '@stone-js/core'
import { azureFunctionsHttpAdapterBlueprint } from '../../src/options/AzureFunctionsHttpAdapterBlueprint'

/** A logger that records what it is told, by level, so a test can read what a refusal says. */
export interface RecordedLogs { error: string[], warn: string[], info: string[] }

/** A logger resolver that fills `logs`, one list per level. */
export const recordingLogger = (logs: RecordedLogs): LoggerResolver => () => ({
  error: (message: string) => { logs.error.push(message) },
  warn: (message: string) => { logs.warn.push(message) },
  info: (message: string) => { logs.info.push(message) },
  debug: () => {},
  trace: () => {}
}) as any

/** What a test hands to the real kernel: one handler and, when it needs them, blueprints and logs. */
export interface ServeOptions {
  logs?: RecordedLogs
  blueprints?: Array<StoneBlueprint<any, any> & Record<string, any>>
}

/**
 * Boots an imperative application on the real Azure Functions HTTP adapter and the real kernel, and
 * returns a function that calls it the way the Functions host does: a Web request in, an
 * `HttpResponseInit` out, which is then read as the Web `Response` the host writes on the wire.
 *
 * @param handler - The application's event handler.
 * @param options - The blueprints to merge, and the logs to fill.
 * @returns A function that sends a request and answers with what the client receives.
 */
export async function serveAzureApp (
  handler: FunctionalEventHandler<any>,
  options: ServeOptions = {}
): Promise<(request: Request) => Promise<Response>> {
  const logs = options.logs ?? { error: [], warn: [], info: [] }
  const app = defineStoneApp(handler, { name: 'azure-test', logger: { resolver: recordingLogger(logs) } }, [azureFunctionsHttpAdapterBlueprint])
  const handle: any = await stoneApp({ modules: [app, ...(options.blueprints ?? [])] }).run()

  return async (request: Request) => {
    const init = await handle(request, {})
    // A body-less status cannot be given a body, here as on the wire.
    const body = [204, 205, 304].includes(init.status) ? null : init.body

    return new Response(body, { status: init.status, headers: init.headers })
  }
}
