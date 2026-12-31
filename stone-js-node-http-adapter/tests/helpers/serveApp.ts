import http from 'node:http'
import { NODE_HTTP_PLATFORM } from '../../src/constants'
import { NodeHttpServer } from '../../src/declarations'
import { nodeHttpAdapterBlueprint } from '../../src/options/NodeHttpAdapterBlueprint'
import { defineConfig, defineStoneApp, FunctionalEventHandler, IBlueprint, StoneBlueprint, StoneFactory } from '@stone-js/core'

/**
 * Where the test servers listen: loopback, on a port the system picks.
 */
export const LOOPBACK = 'http://127.0.0.1:0'

/**
 * A running application, and what the test needs to talk to it and to stop it.
 */
export interface RunningApp {
  /** The base URL of the server, with the port the system gave it. */
  url: string
  /** The Node server itself, for a test that needs to see the connections it accepts. */
  server: NodeHttpServer
  /** Closes the server and removes the process listeners the adapter bound. */
  stop: () => Promise<void>
}

/**
 * What a raw response looks like, with no decoding in between: `fetch` would silently decompress a
 * `Content-Encoding` body and merge repeated headers, which are exactly the things these tests read.
 */
export interface RawResponse {
  status: number
  headers: http.IncomingHttpHeaders
  body: Buffer
}

/**
 * The process-level listeners the adapter binds when it starts (`uncaughtException` and the
 * shutdown signals). They outlive the server, and `uncaughtException` aborts the process, so a test
 * that boots the real adapter takes its own listeners off again.
 */
const PROCESS_EVENTS = ['uncaughtException', 'unhandledRejection', 'SIGINT', 'SIGTERM']

/**
 * `process` as the plain emitter it is: its own typings tie each event name to one listener
 * signature, which a loop over several events cannot satisfy.
 */
const emitter: NodeJS.EventEmitter = process

/**
 * Boots modules with the real kernel and the real Node HTTP adapter, on a port the system picks.
 *
 * Nothing is replaced: the request travels through the adapter, the kernel and its middleware, and
 * comes back as bytes on a socket. The modules must declare the Node HTTP adapter as the default one
 * and give it {@link LOOPBACK} as its URL; {@link serveHandler} does both.
 *
 * @param modules - What `StoneFactory` boots: decorated classes or blueprints.
 * @returns The running application.
 */
export async function serveModules (modules: unknown[]): Promise<RunningApp> {
  const before = PROCESS_EVENTS.map((event) => new Set<unknown>(emitter.listeners(event)))
  const server = await StoneFactory.create({ modules }).run<NodeHttpServer>()
  const address = server.address()

  if (address === null || typeof address === 'string') {
    throw new Error('The server did not report a port.')
  }

  return {
    url: `http://127.0.0.1:${address.port}`,
    server,
    stop: async () => {
      PROCESS_EVENTS.forEach((event, index) => {
        emitter.listeners(event).forEach((listener) => {
          if (!before[index].has(listener)) { emitter.removeListener(event, listener as (...args: any[]) => void) }
        })
      })
      server.closeAllConnections()
      await new Promise<void>((resolve) => server.close(() => resolve()))
    }
  }
}

/**
 * Boots an imperative application: one handler, the Node HTTP adapter, and whatever blueprints and
 * configuration the test brings.
 *
 * @param handler - The application's event handler.
 * @param options - The blueprints to merge, and a configuration step that runs after they have.
 * @returns The running application.
 */
export async function serveHandler (
  handler: FunctionalEventHandler<any>,
  options: { blueprints?: Array<StoneBlueprint<any, any> & Record<string, any>>, configure?: (blueprint: IBlueprint) => void } = {}
): Promise<RunningApp> {
  const application = defineStoneApp(
    handler,
    { adapter: { platform: NODE_HTTP_PLATFORM } },
    [nodeHttpAdapterBlueprint, ...(options.blueprints ?? [])]
  )

  const configuration = defineConfig({
    configure: (blueprint: IBlueprint) => {
      blueprint.get<Array<{ platform: string, default?: boolean }>>('stone.adapters', []).forEach((adapter) => {
        if (adapter.platform === NODE_HTTP_PLATFORM) { adapter.default = true }
      })
    },
    afterConfigure: (blueprint: IBlueprint) => {
      options.configure?.(blueprint)
      blueprint.set('stone.adapter.url', LOOPBACK)
    }
  })

  return await serveModules([application, configuration])
}

/**
 * Sends one request and returns exactly what came back.
 *
 * @param url - The absolute URL.
 * @param options - The method and the request headers.
 * @returns The status, the headers as Node parsed them, and the body bytes.
 */
export async function send (
  url: string,
  options: { method?: string, headers?: Record<string, string> } = {}
): Promise<RawResponse> {
  return await new Promise((resolve, reject) => {
    const request = http.request(url, { method: options.method ?? 'GET', headers: options.headers, agent: false }, (response) => {
      const chunks: Buffer[] = []
      response.on('data', (chunk: Buffer) => chunks.push(chunk))
      response.on('end', () => resolve({ status: response.statusCode ?? 0, headers: response.headers, body: Buffer.concat(chunks) }))
    })

    request.on('error', reject)
    request.end()
  })
}
