import http from 'node:http'
import { defineConfig, defineStoneApp, FunctionalEventHandler, IBlueprint, StoneBlueprint, StoneFactory } from '@stone-js/core'
// The real Node HTTP adapter, reached by path: this package declares no dependency on it, and declaring
// one is a lockfile change. A locale is read from the request an adapter builds, so that is the request
// worth testing with: raw bytes in, through the adapter and the kernel, bytes out.
import { NODE_HTTP_PLATFORM } from '../../../stone-js-node-http-adapter/src/constants'
import { NodeHttpServer } from '../../../stone-js-node-http-adapter/src/declarations'
import { nodeHttpAdapterBlueprint } from '../../../stone-js-node-http-adapter/src/options/NodeHttpAdapterBlueprint'

/** What the test needs to talk to a running application and to stop it. */
export interface RunningApp {
  /** The base URL, with the port the system gave the server. */
  url: string
  /** Closes the server and takes off the process listeners the adapter bound. */
  stop: () => Promise<void>
}

/** What came back, with no decoding in between. */
export interface RawResponse {
  status: number
  headers: http.IncomingHttpHeaders
  body: string
}

/**
 * The process-level listeners the adapter binds when it starts. They outlive the server, and
 * `uncaughtException` aborts the process, so a test that boots the real adapter removes its own.
 */
const PROCESS_EVENTS = ['uncaughtException', 'unhandledRejection', 'SIGINT', 'SIGTERM']

/** `process` as the plain emitter it is: its typings tie each event name to one listener signature. */
const emitter: NodeJS.EventEmitter = process

/**
 * Boots an application with the real kernel and the real Node HTTP adapter, on a port the system picks.
 *
 * @param handler - The application's event handler.
 * @param blueprints - The module blueprints to merge.
 * @param configure - A configuration step that runs after the blueprints have merged.
 * @returns The running application.
 */
export async function serveHandler (
  handler: FunctionalEventHandler<any>,
  blueprints: Array<StoneBlueprint<any, any> & Record<string, any>>,
  configure: (blueprint: IBlueprint) => void
): Promise<RunningApp> {
  const application = defineStoneApp(handler, { adapter: { platform: NODE_HTTP_PLATFORM } }, [nodeHttpAdapterBlueprint, ...blueprints])

  const configuration = defineConfig({
    configure: (blueprint: IBlueprint) => {
      blueprint.get<Array<{ platform: string, default?: boolean }>>('stone.adapters', []).forEach((adapter) => {
        if (adapter.platform === NODE_HTTP_PLATFORM) { adapter.default = true }
      })
    },
    afterConfigure: (blueprint: IBlueprint) => {
      configure(blueprint)
      blueprint.set('stone.adapter.url', 'http://127.0.0.1:0')
    }
  })

  const before = PROCESS_EVENTS.map((event) => new Set<unknown>(emitter.listeners(event)))
  const server = await StoneFactory.create({ modules: [application, configuration] }).run<NodeHttpServer>()
  const address = server.address()

  if (address === null || typeof address === 'string') {
    throw new Error('The server did not report a port.')
  }

  return {
    url: `http://127.0.0.1:${address.port}`,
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
 * Sends one GET request and returns exactly what came back.
 *
 * @param url - The absolute URL.
 * @param headers - The request headers.
 * @returns The status, the headers as Node parsed them, and the body.
 */
export async function get (url: string, headers: Record<string, string> = {}): Promise<RawResponse> {
  return await new Promise((resolve, reject) => {
    const request = http.request(url, { method: 'GET', headers, agent: false }, (response) => {
      const chunks: Buffer[] = []
      response.on('data', (chunk: Buffer) => chunks.push(chunk))
      response.on('end', () => resolve({ status: response.statusCode ?? 0, headers: response.headers, body: Buffer.concat(chunks).toString() }))
    })

    request.on('error', reject)
    request.end()
  })
}
