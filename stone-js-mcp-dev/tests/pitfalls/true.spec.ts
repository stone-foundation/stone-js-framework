import { readdirSync, readFileSync, mkdirSync, writeFileSync, rmSync } from 'node:fs'
import { join, dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { Service, SetupError, StoneApp, StoneFactory, IntegrationError } from '@stone-js/core'
import { NodeHttp } from '@stone-js/node-http-adapter'
import { createTestApp, discoverAppModules } from '@stone-js/testing'
import { decoratorSemantics } from '@stone-js/testing/vitest'
import { makeIncomingHttpEvent } from '@stone-js/testing/http'
import { IncomingHttpEvent, JsonHttpResponse, jsonHttpResponse } from '@stone-js/http-core'
import { Controller, Get, Post, Routing, defineRoutes } from '@stone-js/router'
import { pitfalls } from '../../src/pitfalls'
import { cleanup, makeTemp } from '../assistants/support'

/**
 * A pitfall is a claim about the framework, so each one that can be shown on a running application is
 * shown on one: the real kernel, the real router, the real container, no mock of any of them. What
 * cannot (it needs a module this package does not depend on) says so in `ELSEWHERE`, and a test fails
 * when an entry is added to the list without being placed in one or the other.
 */
const ELSEWHERE: Record<string, string> = {
  state: 'proven on a real application by tests/knowledge.spec.ts (a singleton is a singleton of one event)',
  'validation-option': 'proven by the source of @stone-js/validation: the middleware reads the route option `validation` and nothing reads `validate` (this package does not depend on it)'
}

const WORKSPACE = resolve(dirname(fileURLToPath(import.meta.url)), '../../..')

/** What a handler is given to look at, so the tests below can say what each accessor returns. */
interface Seen { [key: string]: unknown }

@Service({ alias: 'tasks' })
class TaskService {
  all (): string[] { return ['write', 'test'] }
}

/** A service registered with no alias: it has no name to destructure. */
@Service()
class UnnamedService {
  all (): string[] { return ['x'] }
}

/** Routes declared on the application class itself, which has no `@Controller()`. */
@Routing()
@NodeHttp({ default: true })
@StoneApp({ name: 'Pitfalls' })
class Application {
  @Get('/on-the-app')
  onTheApp (): unknown { return { reached: true } }
}

@Controller('/on-a-controller')
class OnAController {
  @Get('/')
  reached (): unknown { return { reached: true } }
}

@Controller('/data')
class DataController {
  @Post('/echo/:id')
  @JsonHttpResponse(200)
  echo (event: IncomingHttpEvent): Seen {
    return {
      getBody: event.getBody(),
      getOfBody: event.get('body'),
      getOfParams: event.get('params'),
      getOfAuthorization: event.get('authorization'),
      header: event.getHeader('authorization'),
      param: event.getParam('id'),
      query: event.query.get('q')
    }
  }
}

/** What an assistant writes from habit: a parameter property, which keeps the container. */
@Controller('/by-type')
class ByTypeController {
  constructor (private readonly tasks: TaskService) {}

  @Get('/')
  @JsonHttpResponse(200)
  list (): unknown { return this.tasks.all() }
}

@Controller('/by-alias')
class ByAliasController {
  private readonly tasks: TaskService

  constructor ({ tasks }: { tasks: TaskService }) { this.tasks = tasks }

  @Get('/')
  @JsonHttpResponse(200)
  list (): unknown { return this.tasks.all() }
}

@Controller('/unnamed')
class UnnamedController {
  private readonly unnamedService: UnnamedService

  constructor ({ unnamedService }: { unnamedService: UnnamedService }) { this.unnamedService = unnamedService }

  @Get('/')
  @JsonHttpResponse(200)
  list (): unknown { return this.unnamedService.all() }
}

@Controller('/answer')
class AnswerController {
  @Get('/bare') bare (): unknown { return { ok: true } }
  @Get('/object') asObject (): unknown { return { statusCode: 201, body: 'created' } }
  @Get('/declared') @JsonHttpResponse(201) declared (): unknown { return { ok: true } }
  @Get('/helper') helper (): unknown { return jsonHttpResponse({ ok: true }, 201) }
}

/** The calls a function-form handler and a factory-form handler receive. */
const received: { fn?: unknown[], factory?: unknown } = {}

const functionForms = defineRoutes([
  { path: '/forms/function', method: 'GET', handler: ((...args: unknown[]) => { received.fn = args; return { form: 'function' } }) as any },
  { path: '/forms/factory', method: 'GET', handler: { module: ((container: any) => { received.factory = container; return () => ({ form: 'factory', tasks: container.tasks.all().length }) }) as any, isFactory: true } as any }
] as any)

const captured: { blueprint?: any } = {}
const capture = { stone: { lifecycleHooks: { onStart: [({ blueprint }: any) => { captured.blueprint = blueprint }] } } }

let app: Awaited<ReturnType<typeof createTestApp>>
const send = async (url: string, extra: Record<string, unknown> = {}): Promise<any> => await app.send(makeIncomingHttpEvent({ url, ...extra }))

beforeAll(async () => {
  app = await createTestApp({
    platform: 'node_http',
    envFile: false,
    modules: [Application, OnAController, DataController, TaskService, UnnamedService, ByTypeController, ByAliasController, UnnamedController, AnswerController, functionForms, capture] as any
  })
})

afterAll(cleanup)

describe('every entry of the list is placed', () => {
  it('is shown on a running application below, or says where else it is proven', () => {
    const shown = ['request-data', 'routes', 'injection', 'imports', 'reflect-metadata', 'test-runner', 'adapter', 'wiring', 'tests', 'response', 'validated-value', 'config-bucket', 'function-form']

    expect([...shown, ...Object.keys(ELSEWHERE)].sort()).toEqual(pitfalls.map((entry) => entry.id).sort())
  })
})

describe('request-data: `get(key)` is a field named `key`, not the request', () => {
  it('finds no body, no params and no header under those names, and the accessors find the real ones', async () => {
    const response = await send('/data/echo/7?q=1', { method: 'POST', body: { title: 'Plan', body: 'a field called body' }, headers: { authorization: 'Bearer token' } })
    const seen = response.json()

    expect(response.statusCode).toBe(200)
    expect(seen.getBody).toEqual({ title: 'Plan', body: 'a field called body' })
    // `get('body')` found the FIELD named body, not the body.
    expect(seen.getOfBody).toBe('a field called body')
    // `get('params').id` would throw: there is no param named params.
    expect(seen.getOfParams).toBeUndefined()
    // A header is never reachable through `get`.
    expect(seen.getOfAuthorization).toBeUndefined()
    expect(seen.header).toBe('Bearer token')
    expect(seen.param).toBe('7')
    expect(seen.query).toBe('1')
  })
})

describe('routes: a method decorator registers a route only on a controller', () => {
  it('answers 404 for a route declared on the application class, and 200 for the same route on a controller', async () => {
    expect((await send('/on-the-app')).statusCode).toBe(404)
    expect((await send('/on-a-controller')).statusCode).toBe(200)
  })
})

describe('injection: the container is destructured by name', () => {
  it('serves a class that destructures a registered alias', async () => {
    const response = await send('/by-alias')

    expect(response.statusCode).toBe(200)
    expect(response.json()).toEqual(['write', 'test'])
  })

  it('answers 500 for a parameter property, which holds the container and not the service', async () => {
    expect((await send('/by-type')).statusCode).toBe(500)
  })

  it('answers 500 for a name no service was registered under: `@Service()` without an alias registers none', async () => {
    expect((await send('/unnamed')).statusCode).toBe(500)
  })

  it('has no @Inject() to reach for: no package exports one', () => {
    const exported = readdirSync(join(WORKSPACE, 'api')).flatMap((file) => readFileSync(join(WORKSPACE, 'api', file), 'utf-8').split('\n'))

    expect(exported.filter((line) => /\b(Inject|Injectable)\s*$/.test(line))).toEqual([])
  })
})

describe('imports: every name has one home', () => {
  const api = (name: string): string => readFileSync(join(WORKSPACE, 'api', `${name}.api.txt`), 'utf-8')
  const exports = (name: string): string[] => api(name).split('\n').map((line) => line.trim().split(/\s+/).pop() as string)

  it('finds each name the list teaches in the package the list names', () => {
    const homes: Record<string, string[]> = {
      core: ['StoneApp', 'Service', 'Hook'],
      router: ['Routing', 'Controller', 'EventHandler', 'Get', 'Post'],
      'node-http-adapter': ['NodeHttp'],
      'http-core': ['IncomingHttpEvent', 'JsonHttpResponse', 'jsonHttpResponse'],
      testing: ['createTestApp']
    }

    for (const [name, names] of Object.entries(homes)) {
      for (const exported of names) { expect(exports(name), `${exported} is not exported by @stone-js/${name}`).toContain(exported) }
    }
  })

  it('does not find the routing decorators in the core, where an assistant looks first', () => {
    for (const name of ['Controller', 'EventHandler', 'Get', 'Post', 'Routing']) { expect(exports('core'), name).not.toContain(name) }
  })

  it('writes every package the list names in the text, and each of them is a published package', () => {
    const packages = new Set(readdirSync(WORKSPACE).filter((dir) => dir.startsWith('stone-js')))
    const named = new Set(pitfalls.flatMap((entry) => [entry.always, entry.never]).join(' ').match(/@stone-js\/[a-z-]+/g) ?? [])

    expect(named.size).toBeGreaterThan(3)
    for (const name of named) { expect(packages.has(`stone-js-${name.slice('@stone-js/'.length)}`), name).toBe(true) }
  })
})

describe('reflect-metadata: the decorators keep their data on Symbol.metadata', () => {
  it('stores what a decorator declares under the metadata symbol, and loads nothing that reads reflect-metadata', () => {
    const key = (Symbol as any).metadata ?? Symbol.for('Symbol.metadata')

    expect(Reflect.ownKeys((TaskService as any)[key] ?? {}).length).toBeGreaterThan(0)
    expect(typeof (Reflect as any).getMetadata).toBe('undefined')
  })
})

describe('test-runner: a runner that emits legacy decorators is refused', () => {
  it('rejects a decorator called in the legacy shape, and the error says to run `stone test`', () => {
    const legacyCall = (): unknown => (Service({ alias: 'late' }) as any)(class Late {})

    expect(legacyCall).toThrow(SetupError)
    expect(legacyCall).toThrow(/stone test/)
    expect(legacyCall).toThrow(/experimentalDecorators/)
  })

  it('is cured by a runner that turns the flag off for esbuild alone, which is what `decoratorSemantics` is', () => {
    expect(decoratorSemantics.tsconfigRaw.compilerOptions.experimentalDecorators).toBe(false)
    expect(decoratorSemantics.tsconfigRaw.compilerOptions.useDefineForClassFields).toBe(true)
  })

  it('keeps the flag in the tsconfig.json of the starters, for the checker', () => {
    const tsconfig = readFileSync(join(WORKSPACE, 'stone-js-starters/standard-service-declarative/tsconfig.json'), 'utf-8')

    expect(tsconfig).toMatch(/"experimentalDecorators":\s*true/)
  })
})

describe('adapter: an application without one does not start', () => {
  it('stops with an IntegrationError that says an adapter is needed', async () => {
    // It has a router for its event handler, so the one thing missing is the adapter.
    @Routing()
    @StoneApp({ name: 'NoAdapter' })
    class Bare {}

    const run = async (): Promise<unknown> => await StoneFactory.create({ modules: [Bare] as any }).run()

    await expect(run()).rejects.toThrow(IntegrationError)
    // The message the list quotes is the one the kernel throws.
    const quoted = /"([^"]+)"/.exec(pitfalls.find((entry) => entry.id === 'adapter')?.why ?? '')?.[1] as string
    expect(quoted).toBeDefined()
    await expect(run()).rejects.toThrow(quoted)
  })
})

describe('wiring: the build boots the exports of the files under app/', () => {
  it('registers an exported class and never sees one that is not exported', async () => {
    const root = makeTemp('stone-wiring-')
    mkdirSync(join(root, 'app'), { recursive: true })
    writeFileSync(join(root, 'package.json'), '{ "type": "module" }')
    writeFileSync(join(root, 'app/Tasks.js'), 'export class Exported {}\nclass Forgotten {}\nexport const marker = Forgotten.name\n')

    const modules = await discoverAppModules({ appDir: join(root, 'app') })

    expect(modules.map((entry) => (typeof entry === 'function' ? entry.name : entry))).toEqual(['Exported', 'Forgotten'])
    // The class is reachable only through a value someone exported: the class itself was never an export.
    expect(modules.filter((entry) => typeof entry === 'function').map((entry: any) => entry.name)).toEqual(['Exported'])
    rmSync(root, { recursive: true, force: true })
  })
})

describe('tests: a handler called by hand passes where the kernel answers 500', () => {
  it('shows the defect only to a test that boots the application', async () => {
    const tasks = new TaskService()
    // Called by hand with the service an assistant assumes will be injected: green.
    expect(((await new ByTypeController(tasks).list()) as any).content).toEqual(['write', 'test'])
    // Through the kernel, which is what production runs: the same controller fails.
    expect((await send('/by-type')).statusCode).toBe(500)
  })
})

describe('response: a bare value answers 200 and an object with a statusCode is response options', () => {
  it('answers 200 for a bare value', async () => {
    const response = await send('/answer/bare')

    expect(response.statusCode).toBe(200)
    expect(response.json()).toEqual({ ok: true })
  })

  it('answers an empty 201 for { statusCode: 201, body }, because `body` is not read', async () => {
    const response = await send('/answer/object')

    expect(response.statusCode).toBe(201)
    expect(String(response.content ?? '')).toBe('')
  })

  it('answers 201 with its content for a declared status and for a built response', async () => {
    for (const url of ['/answer/declared', '/answer/helper']) {
      const response = await send(url)
      expect(response.statusCode, url).toBe(201)
      expect(response.json(), url).toEqual({ ok: true })
    }
  })
})

describe('validated-value: `get(key)` is not where the validated value is stored', () => {
  it('reads the stored value with getMetadataValue, while get and getBody answer from the request', () => {
    const event = makeIncomingHttpEvent({ method: 'POST', url: '/tasks?validatedBody=from-the-query', body: { validatedBody: 'from-the-body', title: ' raw ' } })
    event.setMetadataValue({ validatedBody: { title: 'raw' } })

    expect(event.getMetadataValue('validatedBody')).toEqual({ title: 'raw' })
    // The request is looked at first: it is the body that `get` answers with, not what was stored.
    expect(event.get('validatedBody')).toBe('from-the-body')
    expect(event.getBody()).toEqual({ validatedBody: 'from-the-body', title: ' raw ' })
  })
})

describe('config-bucket: a key and an object replace the bucket', () => {
  it('drops what was there, while a dotted key adds to it', () => {
    const blueprint = captured.blueprint

    blueprint.set('stone.pitfalls.replaced', { locale: 'en', fallback: 'en' })
    blueprint.set('stone.pitfalls.replaced', { locale: 'fr' })
    blueprint.set('stone.pitfalls.merged', { locale: 'en', fallback: 'en' })
    blueprint.set('stone.pitfalls.merged.locale', 'fr')

    expect(blueprint.get('stone.pitfalls.replaced')).toEqual({ locale: 'fr' })
    expect(blueprint.get('stone.pitfalls.merged')).toEqual({ locale: 'fr', fallback: 'en' })
  })
})

describe('function-form: a function handler is called with the event alone', () => {
  it('gives the function the event only, and the factory the container, which a class would get in its constructor', async () => {
    const asFunction = await send('/forms/function')
    const asFactory = await send('/forms/factory')

    expect(asFunction.json()).toEqual({ form: 'function' })
    expect(received.fn).toHaveLength(1)
    expect(asFactory.json()).toEqual({ form: 'factory', tasks: 2 })
    expect(typeof received.factory).toBe('object')
  })
})
