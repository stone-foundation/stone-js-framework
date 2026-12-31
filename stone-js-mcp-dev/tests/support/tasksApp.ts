import { z } from 'zod'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { mkdtempSync } from 'node:fs'
import { StoneApp } from '@stone-js/core'
import { NodeHttp } from '@stone-js/node-http-adapter'
import { NodeConsole } from '@stone-js/node-cli-adapter'
import { createTestApp } from '@stone-js/testing'
import { JsonHttpResponse } from '@stone-js/http-core'
import { Controller, Delete, Get, Post, Routing } from '@stone-js/router'
import { publishAppContext } from '../../src/appContext'

/** A pipe a controller declares for all of its routes. */
export class Audit {
  async handle (event: unknown, next: (event: unknown) => Promise<unknown>): Promise<unknown> { return await next(event) }
}

/** A pipe one route declares for itself. */
export class AdminOnly {
  async handle (event: unknown, next: (event: unknown) => Promise<unknown>): Promise<unknown> { return await next(event) }
}

/** What a real application declares: a controller, route options of several modules, a schema. */
@Controller('/tasks', { name: 'tasks', middleware: [Audit] })
export class TaskController {
  @Get('/', { name: 'list' })
  @JsonHttpResponse(200)
  list (): unknown { return [{ id: 1 }] }

  @Post('/', { name: 'create', validation: { body: z.object({ title: z.string().min(1) }) } })
  @JsonHttpResponse(201)
  create (): unknown { return { id: 2 } }

  @Get('/:id', { name: 'show', rules: { id: /\d+/ } })
  @JsonHttpResponse(200)
  show (): unknown { return { id: 1 } }

  @Delete('/:id', { name: 'remove', middleware: [AdminOnly] })
  @JsonHttpResponse(200)
  remove (): unknown { return { removed: true } }
}

/** A second controller, with one action answering on two paths. */
@Controller('/users', { name: 'users' })
export class UserController {
  @Get(['/a', '/b'], { name: 'either' })
  @JsonHttpResponse(200)
  either (): unknown { return { user: true } }
}

@Routing({ prefix: '/api' })
@NodeConsole()
@NodeHttp({ default: true })
@StoneApp({ name: 'Tasks' })
export class Application {}

/** A running application, as `stone dev` leaves it: a booted app, and the snapshot it published. */
export interface RunningApp {
  /** The booted application: send real events through its kernel. */
  app: Awaited<ReturnType<typeof createTestApp>>
  /** The blueprint the application resolved, which is what a console boot would hand the tools. */
  blueprint: any
  /** The project root the snapshot was written under. */
  root: string
}

/**
 * Boot the application on a platform and publish its configuration the way the CLI plugin's hook does.
 *
 * @param platform - The platform to boot as.
 * @param modules - More modules, merged after the application's own.
 * @returns The running application.
 */
export async function bootTasksApp (platform: string = 'node_http', modules: unknown[] = []): Promise<RunningApp> {
  const root = mkdtempSync(join(tmpdir(), 'stone-mcp-app-'))
  const captured: { blueprint?: any } = {}

  const app = await createTestApp({
    platform,
    envFile: false,
    modules: [
      Application,
      TaskController,
      UserController,
      ...modules,
      // The `create` route declares `validation`, which only @stone-js/validation enforces. This fixture is
      // read by the introspection tools, not served, so it says that nothing enforces it here instead of
      // enabling a module: an application that declares what no enabled module enforces does not start.
      { stone: { router: { enforcedOptions: ['validation'] } } },
      // The same hook `@stone-js/mcp-dev` injects into a development build.
      { stone: { lifecycleHooks: { onStart: [({ blueprint }: any) => { captured.blueprint = blueprint; publishAppContext(blueprint, root) }] } } }
    ] as any
  })

  return { app, blueprint: captured.blueprint, root }
}
