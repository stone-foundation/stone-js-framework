import { defineStoneApp, stoneApp, type LoggerResolver, type FunctionalEventHandler } from '@stone-js/core'
import { alibabaFcHttpAdapterBlueprint } from '../../src/options/AlibabaFcHttpAdapterBlueprint'

/** What the FC response object received, which is what the client is sent. */
export interface FcAnswer {
  status: number
  headers: Record<string, string | string[]>
  body: string | Buffer | undefined
}

const quietLogger: LoggerResolver = () => ({ error: () => {}, warn: () => {}, info: () => {}, debug: () => {}, trace: () => {} }) as any

/**
 * Boots an imperative application on the real Alibaba FC HTTP adapter and the real kernel, and
 * returns a function that calls it the way the FC runtime does: a plain request object and an
 * imperative response object in, what the response object was told to send out.
 *
 * @param handler - The application's event handler.
 * @returns A function that sends a request and answers with what the client receives.
 */
export async function serveAlibabaApp (
  handler: FunctionalEventHandler<any>
): Promise<(request: { method?: string, path?: string, headers?: Record<string, string> }) => Promise<FcAnswer>> {
  const app = defineStoneApp(handler, { name: 'alibaba-test', logger: { resolver: quietLogger } }, [alibabaFcHttpAdapterBlueprint])
  const handle: any = await stoneApp({ modules: [app] }).run()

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
