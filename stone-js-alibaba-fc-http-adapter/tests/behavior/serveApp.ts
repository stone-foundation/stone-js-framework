import { defineStoneApp, stoneApp, type LoggerResolver, type FunctionalEventHandler, type StoneBlueprint } from '@stone-js/core'
import { alibabaFcHttpAdapterBlueprint } from '../../src/options/AlibabaFcHttpAdapterBlueprint'

/** What the FC response object received, which is what the client is sent. */
export interface FcAnswer {
  status: number
  headers: Record<string, string | string[]>
  body: string | Buffer | undefined
}

/** What a logger was told, by level, so a test can read what a refusal says. */
export interface RecordedLogs { error: string[], warn: string[], info: string[] }

/** A logger resolver that fills `logs`, one list per level. */
const recordingLogger = (logs: RecordedLogs): LoggerResolver => () => ({
  error: (message: string) => { logs.error.push(message) },
  warn: (message: string) => { logs.warn.push(message) },
  info: (message: string) => { logs.info.push(message) },
  debug: () => {},
  trace: () => {}
}) as any

/** What a test hands to the real kernel when it needs more than a handler. */
export interface ServeOptions {
  logs?: RecordedLogs
  blueprints?: Array<StoneBlueprint<any, any> & Record<string, any>>
}

/**
 * Boots an imperative application on the real Alibaba FC HTTP adapter and the real kernel, and
 * returns a function that calls it the way the FC runtime does: a plain request object and an
 * imperative response object in, what the response object was told to send out.
 *
 * @param handler - The application's event handler.
 * @param options - The blueprints to merge, and the logs to fill.
 * @returns A function that sends a request and answers with what the client receives.
 */
export async function serveAlibabaApp (
  handler: FunctionalEventHandler<any>,
  options: ServeOptions = {}
): Promise<(request: { method?: string, path?: string, headers?: Record<string, string>, body?: Buffer }) => Promise<FcAnswer>> {
  const logs = options.logs ?? { error: [], warn: [], info: [] }
  const app = defineStoneApp(handler, { name: 'alibaba-test', logger: { resolver: recordingLogger(logs) } }, [alibabaFcHttpAdapterBlueprint])
  const handle: any = await stoneApp({ modules: [app, ...(options.blueprints ?? [])] }).run()

  return async (request) => {
    const answer: FcAnswer = { status: 0, headers: {}, body: undefined }
    const response = {
      setStatusCode: (code: number) => { answer.status = code },
      setHeader: (key: string, value: string | string[]) => { answer.headers[key.toLowerCase()] = value },
      send: (body?: string | Buffer) => { answer.body = body }
    }

    await handle({ method: 'GET', path: '/', headers: { host: 'example.test' }, ...request }, response, {})

    return answer
  }
}
