import { defineStoneApp, stoneApp, type LoggerResolver, type FunctionalEventHandler, type StoneBlueprint } from '@stone-js/core'
import { fetchAdapterBlueprint } from '../../src/options/FetchAdapterBlueprint'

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
 * Boots an imperative application on the real Fetch adapter and the real kernel, and returns the
 * Fetch handler the platform would call: the request travels through the adapter, the kernel and its
 * middleware, and comes back as a real Web `Response`.
 *
 * @param handler - The application's event handler.
 * @param options - The blueprints to merge, and the logs to fill.
 * @returns The Fetch handler.
 */
export async function serveFetchApp (
  handler: FunctionalEventHandler<any>,
  options: ServeOptions = {}
): Promise<(request: Request) => Promise<Response>> {
  const logs = options.logs ?? { error: [], warn: [], info: [] }
  const app = defineStoneApp(handler, { name: 'fetch-test', logger: { resolver: recordingLogger(logs) } }, [fetchAdapterBlueprint])

  return await stoneApp({ modules: [app, ...(options.blueprints ?? [])] }).run<(request: Request) => Promise<Response>>() as unknown as (request: Request) => Promise<Response>
}
