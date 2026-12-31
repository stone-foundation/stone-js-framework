import net from 'node:net'
import { once } from 'node:events'
import { resolve, sep } from 'node:path'
import { getStoneBuilderConfig } from '@stone-js/cli'
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { IncomingMessage, RequestListener, Server, ServerResponse } from 'node:http'
import { basePath, buildPath } from '@stone-js/filesystem'
import type { LoadResult, PluginContext } from 'rollup'
import { createServer, mergeConfig, Plugin, UserConfig, ViteDevServer } from 'vite'
import { getViteConfig, runDevServer } from './react-utils'
import { removeImportsVitePlugin } from './RemoveImportsVitePlugin'
import { APP_MODULES_GLOB_EAGER } from './stubs'

/**
 * The environment variable the generated development entry reads to know whether the adapter
 * should print its URLs: the first boot says where the application is, a reload does not repeat it.
 */
export const SSR_DEV_PRINT_URLS_ENV = 'STONE_DEV_PRINT_URLS'

/**
 * The source files whose change means the server side has to be loaded again.
 */
const SERVER_MODULE_FILE = /\.(?:[cm]?[jt]sx?|mjsx|json)$/i

/**
 * What an application leaves on the process when it boots, and has to be taken off when it is
 * replaced: the HTTP adapter binds a handler per signal and per fatal error, and a second boot in
 * the same process would stack a second one that answers for a server which is already gone.
 */
const PROCESS_EVENTS = ['SIGINT', 'SIGTERM', 'uncaughtException', 'unhandledRejection'] as const

/**
 * The application as one boot left it.
 */
interface RunningApplication {
  /** Undefined when the application failed to start: the session waits for a change. */
  server?: Server
  release: () => void
}

/**
 * A port nothing is listening on, asked of the kernel rather than guessed.
 *
 * @returns A free port.
 */
const freePort = async (): Promise<number> => {
  const probe = net.createServer()

  probe.listen(0, '127.0.0.1')
  await once(probe, 'listening')
  const { port } = probe.address() as net.AddressInfo
  probe.close()
  await once(probe, 'close')

  return port
}

/**
 * What to tell the developer about something that was thrown: the stack when it has one.
 *
 * @param error - What was thrown, which is not always an `Error`.
 * @returns The text to log.
 */
const describeError = (error: unknown): string => String((error as Error | undefined)?.stack ?? error)

/**
 * Whether what the entry exported is a Node HTTP server the dev server can sit in front of.
 *
 * Another adapter (a function handler, a CLI) boots too, and answers nothing over HTTP: that is a
 * client-only dev session, not an error.
 *
 * @param value - What the entry exported as `stone`.
 * @returns True for an HTTP(S) server that is listening.
 */
export const isListeningHttpServer = (value: unknown): value is Server => {
  const server = value as Partial<Server> | undefined

  return typeof server?.listeners === 'function' &&
    typeof server.close === 'function' &&
    server.listening === true
}

/**
 * Keep a plugin for the browser only.
 *
 * `removeImportsVitePlugin` strips the server-only imports out of the client graph. The same Vite
 * server loads the application for the server too, and there those imports are the point.
 *
 * @param plugin - The plugin to restrict.
 * @returns The same plugin, a no-op for server loads.
 */
export const forBrowserOnly = (plugin: Plugin): Plugin => {
  const load = plugin.load as unknown as (this: PluginContext, id: string) => LoadResult | Promise<LoadResult>

  return {
    ...plugin,
    load (this: PluginContext, id: string, options?: { ssr?: boolean }): LoadResult | Promise<LoadResult> {
      return options?.ssr === true ? undefined : load.call(this, id)
    }
  }
}

/**
 * Put Vite's middlewares in front of the application's own request handling.
 *
 * Vite answers what is its own (its client, the transformed modules, the files in `public/`, the
 * hot-update socket's page) and passes every other request on, untouched, to the application: the
 * kernel decides whether a path is a page or a route, which is the point of one application.
 *
 * @param server - The application's HTTP server.
 * @param middlewares - Vite's connect stack.
 */
const mountInFrontOf = (server: Server, middlewares: ViteDevServer['middlewares']): void => {
  const listeners = server.listeners('request') as RequestListener[]

  server.removeAllListeners('request')
  server.on('request', (request: IncomingMessage, response: ServerResponse) => {
    // Vite reports its own errors (to the log, and to the browser's overlay) and then passes the
    // request on: it is never given an error to answer.
    middlewares(request, response, () => {
      listeners.forEach((listener) => listener.call(server, request, response))
    })
  })
}

/**
 * Close an HTTP server and wait until its port is released.
 *
 * @param server - The server to close.
 */
const closeServer = async (server: Server): Promise<void> => {
  if (!server.listening) { return }

  const closed = once(server, 'close')

  server.close()
  server.closeAllConnections()
  await closed
}

/**
 * Runs the development server of an application that serves pages AND routes.
 *
 * `runDevServer` is a client-only dev server: Vite serves the browser bundle and nothing in Node
 * answers, so a controller of the same application is not there and a page is not rendered on the
 * server. An application that stacks a server adapter with the Browser adapter is one application
 * with two contexts, and `stone dev` has to run both.
 *
 * So the application is booted for real: Vite in middleware mode loads the entry the CLI generated
 * (`.stone/server.dev.*`) in this process (`ssrLoadModule`), the Node HTTP adapter listens where
 * the application says it does, and Vite's middlewares are mounted in front of it for the client,
 * with hot module replacement. A change to a source file loads the server side again, and the old
 * server closes first, so the port is never held twice.
 *
 * When the entry does not end up as an HTTP server (the adapter stacked is not a Node HTTP one),
 * this is a client-only session and `runDevServer` takes over.
 *
 * @param userConfig - Vite configuration merged last.
 * @returns What `stone dev` stops when it exits.
 */
export const runSsrDevServer = async (
  userConfig?: UserConfig
): Promise<Pick<ViteDevServer, 'close'>> => {
  const entry = ['server.dev.ts', 'server.dev.mjs'].map((name) => buildPath(name)).find((path) => existsSync(path))

  if (entry === undefined) {
    throw new Error('The server entry for the development server was not generated: expected .stone/server.dev.ts or .stone/server.dev.mjs.')
  }

  const stoneConfig = await getStoneBuilderConfig()
  const excludedModules = stoneConfig.browser?.excludedModules ?? []
  const sourceRoot = resolve(basePath(), (stoneConfig.input?.all ?? APP_MODULES_GLOB_EAGER).split('/')[0])

  const baseConfig = await getViteConfig('serve', 'development')
  const hmrPort = await freePort()

  const merged = mergeConfig(
    mergeConfig({ server: { hmr: { port: hmrPort } } }, baseConfig),
    mergeConfig({
      root: buildPath(),
      appType: 'custom',
      publicDir: basePath('public'),
      server: { middlewareMode: true },
      plugins: [forBrowserOnly(removeImportsVitePlugin(excludedModules))]
    }, userConfig ?? {})
  )

  // The production build bundles every dependency into the server file, which is what `noExternal`
  // asks for. Loaded through Vite, a dependency that is not ESM could not be evaluated at all: they
  // are imported by Node itself, from `node_modules`, as they are when the application runs.
  merged.ssr = { ...merged.ssr, noExternal: merged.ssr?.noExternal === true ? [] : merged.ssr?.noExternal }

  const vite = await createServer(merged)

  writeFileSync(
    buildPath('template.dev.mjs'),
    `export const indexHtmlTemplate = ${JSON.stringify(
      await vite.transformIndexHtml('/', readFileSync(buildPath('index.html'), 'utf-8'))
    )}\n`,
    'utf-8'
  )

  let running: RunningApplication | undefined
  let first = true

  const boot = async (): Promise<RunningApplication | undefined> => {
    process.env[SSR_DEV_PRINT_URLS_ENV] = String(first)
    first = false

    const before = PROCESS_EVENTS.map((event) => [event, process.listeners(event as any)] as const)
    const release = (): void => {
      before.forEach(([event, listeners]) => {
        process.listeners(event as any).filter((listener) => !listeners.includes(listener)).forEach((listener) => {
          process.off(event as any, listener as any)
        })
      })
    }

    try {
      const { stone } = await vite.ssrLoadModule(entry)

      if (!isListeningHttpServer(stone)) {
        release()
        return undefined
      }

      mountInFrontOf(stone, vite.middlewares)

      return { server: stone, release }
    } catch (error: any) {
      release()
      vite.ssrFixStacktrace(error)
      vite.config.logger.error(`The application could not start: ${describeError(error)}\nWaiting for a change…`)
      return { release: () => {} }
    }
  }

  running = await boot()

  if (running === undefined) {
    // Nothing answers over HTTP here: the client is all there is to serve.
    vite.config.logger.warn('The application does not listen over HTTP: serving the client only.')
    await vite.close()
    return await runDevServer(userConfig)
  }

  let pending: Promise<void> = Promise.resolve()
  let timer: NodeJS.Timeout | undefined
  let reloading = false
  let changed = false
  let closed = false

  const reload = async (): Promise<void> => {
    // Everything the new boot needs is made ready while the old server still answers, so the time
    // the port is closed is the time it takes to evaluate, not the time it takes to compile.
    vite.moduleGraph.invalidateAll()
    await vite.warmupRequest(entry, { ssr: true } as any)

    if (running?.server !== undefined) { await closeServer(running.server) }
    running?.release()
    running = await boot()
  }

  const watched = (file: string): boolean => {
    return (file === sourceRoot || file.startsWith(sourceRoot + sep)) && SERVER_MODULE_FILE.test(file)
  }

  /**
   * Reloads, and once more if a change came in while it did.
   *
   * A reload takes as long as the application takes to boot, and a save made meanwhile may have
   * come too late for it. Reloads are not queued one per change (a burst of saves would keep the
   * port closed for as long as the queue is long): every change that arrives during one asks for
   * the same thing, one more reload after it.
   */
  const settle = async (): Promise<void> => {
    reloading = true

    try {
      do {
        // Stopped while the last reload ran: nothing is left to load again.
        if (closed) { break }

        changed = false
        await reload()
      } while (changed)
    } catch (error: unknown) {
      vite.config.logger.error(`The application could not restart: ${describeError(error)}`)
    } finally {
      reloading = false
    }
  }

  vite.watcher.add(sourceRoot)
  vite.watcher.on('all', (event, file) => {
    if (!['add', 'change', 'unlink'].includes(event) || !watched(file)) { return }

    clearTimeout(timer)
    timer = setTimeout(() => {
      if (reloading) {
        changed = true
        return
      }

      pending = settle()
    }, 120)
  })

  return {
    close: async () => {
      closed = true
      clearTimeout(timer)
      await pending

      try {
        if (running?.server !== undefined) { await closeServer(running.server) }
      } finally {
        // Vite is stopped whatever the application did: it holds the watcher and the socket.
        running?.release()
        await vite.close()
      }
    }
  }
}
