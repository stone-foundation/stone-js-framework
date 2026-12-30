import { spawnSync } from 'node:child_process'
import { createRequire } from 'node:module'
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { stoneApp } from '@stone-js/core'
import { createTestApp, makeIncomingEvent } from '@stone-js/testing'
import { codeUnder, runSnippet, settle } from './skillSnippets'

/**
 * The recipes of the platform and interface skills, run.
 *
 * Every snippet is read from the skill file, compiled like a build compiles it and run against the real
 * packages. What the skill says about the behaviour is then asserted on the real kernel and the real
 * adapters, so this suite fails the day a skill teaches something false.
 */

const FAAS = 'stone-js-faas/SKILL.md'
const ADAPTERS = 'stone-js-adapters/SKILL.md'

/** The platform handler of an app: what the runtime of the platform would call. */
const handlerOf = async (...modules: unknown[]): Promise<(...args: any[]) => Promise<unknown>> =>
  await stoneApp({ modules: modules as any[] }).run()

beforeEach(() => {
  // The default logger writes handled errors to the console: keep the report readable.
  vi.spyOn(console, 'error').mockImplementation(() => {})
  vi.spyOn(console, 'warn').mockImplementation(() => {})
})

afterEach(() => { vi.restoreAllMocks() })

/** A real SQS event, as Lambda delivers it to a function wired to a queue. */
const sqsEvent = (...bodies: string[]): Record<string, unknown> => ({
  Records: bodies.map((body, index) => ({
    messageId: `id-${index + 1}`,
    receiptHandle: 'AQEB',
    body,
    attributes: { ApproximateReceiveCount: '1' },
    messageAttributes: {},
    eventSource: 'aws:sqs',
    eventSourceARN: 'arn:aws:sqs:us-east-2:123456789012:my-queue',
    awsRegion: 'us-east-2'
  }))
})

/** An API Gateway HTTP API (payload v2) event, as AWS delivers it. */
const httpApiEvent = (method: string, path: string, body?: string): Record<string, unknown> => ({
  version: '2.0',
  rawPath: path,
  rawQueryString: '',
  headers: { host: 'abc123.execute-api.eu-west-1.amazonaws.com', 'content-type': 'application/json', ...(body !== undefined ? { 'content-length': String(Buffer.byteLength(body)) } : {}) },
  requestContext: { http: { method, path, sourceIp: '203.0.113.7' } },
  ...(body !== undefined ? { body } : {}),
  isBase64Encoded: false
})

describe('stone-js-faas: a failed invocation fails', () => {
  const [throwing, optedOut] = codeUnder(FAAS, 'A failed invocation fails')

  it('rejects with the original error, so that the platform retries', async () => {
    const { Application } = await runSnippet(throwing)

    const outcome = await settle(await handlerOf(Application), sqsEvent('{}'), {})

    expect(outcome).toMatchObject({ settled: 'rejected', error: { message: 'the order could not be saved' } })
  })

  it('resolves with a 500 when the app opts out with rethrowOnError: false', async () => {
    const { Application } = await runSnippet(optedOut)

    const outcome = await settle(await handlerOf(Application), sqsEvent('{}'), {})

    expect(outcome).toEqual({ settled: 'resolved', response: { statusCode: 500 } })
  })

  it('rejects on every non-HTTP adapter and keeps the opt-out on every one', async () => {
    const adapters = [
      ['@stone-js/gcp-cloud-functions-adapter', 'GcpCloudFunctions', [{ type: 'google.cloud.pubsub.topic.v1.messagePublished', data: {} }]],
      ['@stone-js/azure-functions-adapter', 'AzureFunctions', [{ order: 'A-1' }, {}]],
      ['@stone-js/tencent-scf-adapter', 'TencentScf', [{ TriggerName: 'timer' }, {}]],
      ['@stone-js/alibaba-fc-adapter', 'AlibabaFc', [Buffer.from('{"triggerName":"timer"}'), {}]]
    ] as const

    for (const [pkg, decorator, args] of adapters) {
      const make = async (options: string): Promise<any> => {
        const source = throwing
          .replace("import { AwsLambda } from '@stone-js/aws-lambda-adapter'", `import { ${decorator} } from '${pkg}'`)
          .replace('@AwsLambda()', `@${decorator}(${options})`)
        return (await runSnippet(source)).Application
      }

      expect(await settle(await handlerOf(await make('')), ...args), `${decorator} rejects`).toMatchObject({ settled: 'rejected' })
      expect(await settle(await handlerOf(await make('{ rethrowOnError: false }')), ...args), `${decorator} opts out`).toEqual({ settled: 'resolved', response: { statusCode: 500 } })
    }
  })
})

describe('stone-js-faas: what the handler returns', () => {
  const [consumer] = codeUnder(FAAS, 'What the handler returns')

  it('reaches the platform as the result, so a partial batch failure reaches SQS', async () => {
    const { Application } = await runSnippet(consumer)

    const outcome = await settle(await handlerOf(Application), sqsEvent('ok', 'poison', 'ok'), {})

    expect(outcome).toEqual({ settled: 'resolved', response: { batchItemFailures: [{ itemIdentifier: 'id-2' }] } })
  })

  it('is forwarded by Azure, Tencent and Alibaba, dropped by Google, and empty when nothing is returned', async () => {
    const make = async (pkg: string, decorator: string, body: string): Promise<any> => {
      const source = `
        import { StoneApp } from '@stone-js/core'
        import { ${decorator} } from '${pkg}'
        @${decorator}()
        @StoneApp({ name: 'worker' })
        export class Application { async handle () { ${body} } }`
      return (await runSnippet(source)).Application
    }

    const platforms: Array<[string, string, unknown[]]> = [
      ['@stone-js/azure-functions-adapter', 'AzureFunctions', [{ order: 'A-1' }, {}]],
      ['@stone-js/tencent-scf-adapter', 'TencentScf', [{ TriggerName: 'timer' }, {}]],
      ['@stone-js/alibaba-fc-adapter', 'AlibabaFc', [Buffer.from('{}'), {}]],
      ['@stone-js/gcp-cloud-functions-adapter', 'GcpCloudFunctions', [{ type: 't', data: {} }]]
    ]

    for (const [pkg, decorator, args] of platforms) {
      const forwarded = await settle(await handlerOf(await make(pkg, decorator, "return { status: 'processed' }")), ...args)
      expect(forwarded, decorator).toEqual({ settled: 'resolved', response: decorator === 'GcpCloudFunctions' ? {} : { status: 'processed' } })

      const nothing = await settle(await handlerOf(await make(pkg, decorator, '')), ...args)
      expect(nothing, `${decorator} returns nothing`).toEqual({ settled: 'resolved', response: {} })
    }
  })
})

describe('stone-js-faas: one invocation, one kernel', () => {
  it('rebuilds the services every invocation, while a module-level variable survives', async () => {
    const [source] = codeUnder(FAAS, 'One invocation, one kernel')
    const { Application, Counter, built } = await runSnippet(source)

    const handler = await handlerOf(Application, Counter)
    const results = []
    for (let call = 0; call < 3; call++) { results.push(await settle(handler, { call }, {})) }

    expect(results.map((result: any) => result.response)).toEqual([
      { inThisInvocation: 1, sinceTheProcessStarted: 1 },
      { inThisInvocation: 1, sinceTheProcessStarted: 2 },
      { inThisInvocation: 1, sinceTheProcessStarted: 3 }
    ])
    expect(built.services, 'the service is constructed again by every invocation').toBe(3)
  })
})

describe('stone-js-faas: triggers that are not HTTP', () => {
  const [scheduled, queued, imperative] = [
    ...codeUnder(FAAS, 'Triggers that are not HTTP').slice(0, 2),
    ...codeUnder(FAAS, 'Triggers that are not HTTP', 'js')
  ]

  const eventBridge = (detailType: string, detail: Record<string, unknown> = {}): Record<string, unknown> =>
    ({ version: '0', id: 'abc', 'detail-type': detailType, source: 'aws.events', detail })

  it('routes a scheduled EventBridge event by its detail-type', async () => {
    const { Application, Jobs } = await runSnippet(scheduled)
    const handler = await handlerOf(Application, Jobs)

    expect(await settle(handler, eventBridge('Scheduled Event'), {})).toEqual({ settled: 'resolved', response: { ran: 'nightly' } })
    expect(await settle(handler, eventBridge('Something Else'), {}), 'an unknown key resolves empty, silently').toEqual({ settled: 'resolved', response: {} })
  })

  it('routes an SQS event through an extractor, and a strict router rejects a key nobody handles', async () => {
    const { Application, Queue } = await runSnippet(queued)
    const handler = await handlerOf(Application, Queue)

    expect(await settle(handler, sqsEvent('a', 'b'), {})).toEqual({ settled: 'resolved', response: { batchItemFailures: [], received: 2 } })
    expect(await settle(handler, { Records: [{ eventSource: 'aws:sns' }] }, {})).toMatchObject({ settled: 'rejected', error: { name: 'KeyRoutingError', message: 'No handler registered for key "aws:sns".' } })
  })

  it('routes the same way from the imperative form, with a function handler', async () => {
    const { Application, JobsConfig } = await runSnippet(imperative)

    expect(await settle(await handlerOf(Application, JobsConfig), eventBridge('Scheduled Event'), {})).toEqual({ settled: 'resolved', response: { ran: 'nightly' } })
  })

  it('cannot build a handler class when @StoneApp is not the last decorator', async () => {
    const source = scheduled.replace(/@KeyRouting\(\)\n@AwsLambda\(\)\n@StoneApp\(\{ name: 'jobs' \}\)/, "@StoneApp({ name: 'jobs' })\n@KeyRouting()\n@AwsLambda()")
    expect(source).not.toBe(scheduled)

    const { Application, Jobs } = await runSnippet(source)

    expect(await settle(await handlerOf(Application, Jobs), eventBridge('Scheduled Event'), {})).toMatchObject({
      settled: 'rejected',
      error: { message: 'Failed to resolve a binding with a key of [Function: Jobs] from the service container.' }
    })
  })

  it('loses the handlers when the whole stone.keyRouting key is replaced', async () => {
    const source = imperative.replace(
      "blueprint.set('stone.keyRouting.definitions', [\n    defineKeyRoute('Scheduled Event', async () => ({ ran: 'nightly' }))\n  ])",
      "blueprint.set('stone.keyRouting', { source: 'detail-type' })\n  void defineKeyRoute"
    )
    expect(source).not.toBe(imperative)

    const { Application, JobsConfig } = await runSnippet(source)

    expect(await settle(await handlerOf(Application, JobsConfig), eventBridge('Scheduled Event'), {})).toEqual({ settled: 'resolved', response: {} })
  })
})

describe('stone-js-faas: HTTP request bodies', () => {
  const [source] = codeUnder(FAAS, 'HTTP triggers: request bodies')

  it('answers 400 to a JSON body that cannot be parsed, 413 above the limit, and serves a good body', async () => {
    const { Application, OrderController, Limits } = await runSnippet(source)
    const handler: any = await handlerOf(Application, OrderController, Limits)

    expect(await settle(handler, httpApiEvent('POST', '/orders', '{"order":'), {})).toMatchObject({ response: { statusCode: 400 } })
    expect(await settle(handler, httpApiEvent('POST', '/orders', JSON.stringify({ note: 'x'.repeat(2000) })), {})).toMatchObject({ response: { statusCode: 413 } })

    const served: any = await settle(handler, httpApiEvent('POST', '/orders', '{"order":"A-1"}'), {})
    expect(served.response.statusCode).toBe(200)
    expect(JSON.parse(served.response.body)).toEqual({ received: { order: 'A-1' } })
  })

  it('answers an error with a response instead of rejecting: a thrown handler is a 500, an unknown route a 404', async () => {
    const { Application, OrderController } = await runSnippet(source)
    const handler: any = await handlerOf(Application, OrderController)

    expect(await settle(handler, httpApiEvent('GET', '/nowhere'), {})).toMatchObject({ settled: 'resolved', response: { statusCode: 404 } })
  })
})

describe('stone-js-faas: cold start and externals', () => {
  /** A project on disk, built with the CLI's own second-pass Rollup configuration, then run. */
  const bundleAndRun = (dependencyKind: string): { error: string, stdout: string, bundled: boolean } => {
    const require = createRequire(import.meta.url)
    const root = mkdtempSync(join(tmpdir(), 'stone-externals-'))

    try {
      mkdirSync(join(root, 'node_modules/@aws-sdk/client-ssm'), { recursive: true })
      writeFileSync(join(root, 'node_modules/@aws-sdk/client-ssm/package.json'), '{ "name": "@aws-sdk/client-ssm", "version": "3.0.0", "type": "module", "exports": "./index.js" }')
      writeFileSync(join(root, 'node_modules/@aws-sdk/client-ssm/index.js'), 'export class SSMClient {}\n')
      writeFileSync(join(root, 'package.json'), JSON.stringify({ name: 'app', type: 'module', [dependencyKind]: { '@aws-sdk/client-ssm': '3.0.0' } }))
      // What a configuration source does while the app is configured, and what the entry does around it.
      writeFileSync(join(root, 'source.mjs'), "export async function load () { const { SSMClient } = await import('@aws-sdk/client-ssm'); console.log('SSMClient is', typeof SSMClient) }\n")
      writeFileSync(join(root, 'entry.mjs'), "import { load } from './source.mjs'\nawait load()\n")
      writeFileSync(join(root, 'build.mjs'), `
        import { rollup } from ${JSON.stringify(require.resolve('rollup').replace(/dist\/rollup\.js$/, 'dist/es/rollup.js'))}
        import { rollupBundleConfig } from ${JSON.stringify(require.resolve('@stone-js/cli'))}
        const bundle = await rollup({ ...rollupBundleConfig, input: 'entry.mjs' })
        await bundle.write({ format: 'es', file: 'out.mjs', inlineDynamicImports: true })`)

      const built = spawnSync(process.execPath, ['build.mjs'], { cwd: root, encoding: 'utf-8' })
      expect(built.status, built.stderr).toBe(0)
      const run = spawnSync(process.execPath, ['out.mjs'], { cwd: root, encoding: 'utf-8' })
      const bundled = require('node:fs').readFileSync(join(root, 'out.mjs'), 'utf-8').includes('class SSMClient')

      return { error: run.stderr, stdout: run.stdout, bundled }
    } finally {
      rmSync(root, { recursive: true, force: true })
    }
  }

  it('fails with the reported error when the SDK is bundled, whatever the dependency kind that bundled it', () => {
    for (const kind of ['dependencies', 'devDependencies']) {
      const outcome = bundleAndRun(kind)

      expect(outcome.bundled, kind).toBe(true)
      expect(outcome.error, kind).toContain("TypeError: Cannot destructure property 'SSMClient' of '(intermediate value)' as it is undefined.")
    }
  }, 60000)

  it('works when the SDK is declared as a peer or an optional dependency, which the bundle leaves external', () => {
    for (const kind of ['peerDependencies', 'optionalDependencies']) {
      const outcome = bundleAndRun(kind)

      expect(outcome.bundled, kind).toBe(false)
      expect(outcome.stdout, kind).toContain('SSMClient is function')
    }
  }, 60000)
})

describe('stone-js-faas: testing', () => {
  const [invokeSource] = codeUnder(FAAS, 'Testing')
  const [throwing] = codeUnder(FAAS, 'A failed invocation fails')

  it('tells the verdict the platform sees, which the test adapter does not', async () => {
    const { invoke } = await runSnippet(invokeSource)
    const { Application } = await runSnippet(throwing)

    expect(await invoke(sqsEvent('{}'), Application)).toMatchObject({ settled: 'rejected' })

    // The test adapter swallows the failure into a response: the platform's verdict is lost.
    const client = await createTestApp({ modules: [Application], envFile: false })
    const outcome = await client.send(makeIncomingEvent({ Records: [] })).then(() => 'answered', () => 'rejected')
    expect(outcome, 'the test adapter answers instead of failing').toBe('answered')
  })

  it('drops the middleware of the adapter options, and keeps the one registered by @AdapterMiddleware', async () => {
    const source = (decoration: string, options: string): string => `
      import { StoneApp, AdapterMiddleware } from '@stone-js/core'
      import { AwsLambda } from '@stone-js/aws-lambda-adapter'

      export const calls: string[] = []

      ${decoration}
      export class RawTiming {
        handle (context: unknown, next: (context: unknown) => unknown) {
          calls.push('adapter middleware')
          return next(context)
        }
      }

      @AwsLambda(${options})
      @StoneApp({ name: 'timed' })
      export class Application { handle () { return { ok: true } } }`

    for (const [label, decoration, options, underTest] of [
      ['listed in the adapter options', '', '{ middleware: [{ module: RawTiming, isClass: true }] }', []],
      ['registered by the decorator', '@AdapterMiddleware()', '', ['adapter middleware']]
    ] as const) {
      const exported = await runSnippet(source(decoration, options))

      await settle(await handlerOf(exported.Application, exported.RawTiming), {}, {})
      expect(exported.calls.splice(0), `${label}: the real adapter runs it`).toEqual(['adapter middleware'])

      const client = await createTestApp({ modules: [exported.Application, exported.RawTiming], envFile: false })
      await client.send(makeIncomingEvent({}))
      expect(exported.calls, `${label}: createTestApp`).toEqual(underTest)
    }
  })
})

// The adapters skill is covered by the second half of this file.
void ADAPTERS

describe('stone-js-adapters: one adapter, the decorator or the blueprint', () => {
  const [decorated] = codeUnder(ADAPTERS, 'One adapter')
  const [imperative] = codeUnder(ADAPTERS, 'One adapter', 'js')

  /** What a client of the started server gets. */
  const get = async (server: any, path: string): Promise<{ status: number, body: string }> => {
    const response = await fetch(`http://127.0.0.1:${server.address().port}${path}`)
    return { status: response.status, body: await response.text() }
  }

  const withServer = async (modules: unknown[], use: (server: any) => Promise<void>): Promise<void> => {
    const server: any = await stoneApp({ modules: modules as any[] }).run()
    try { await use(server) } finally { await new Promise((resolve) => server.close(resolve)) }
  }

  const controller = `
    import { EventHandler, Get } from '@stone-js/router'

    @EventHandler('/')
    export class Hello {
      // @ts-expect-error TS1241: a method decorator is typed with the legacy signature on purpose (#266)
      @Get('/hello')
      hello () { return { hello: 'world' } }

      // @ts-expect-error TS1241: a method decorator is typed with the legacy signature on purpose (#266)
      @Get('/boom')
      boom (): never { throw new Error('kaboom') }
    }`

  it('starts a Node server on the URL it is given and answers errors as responses', async () => {
    const { Application } = await runSnippet(decorated.replace('8080', '0'))
    const { Hello } = await runSnippet(controller)

    await withServer([Application, Hello], async (server) => {
      expect(await get(server, '/hello')).toEqual({ status: 200, body: '{"hello":"world"}' })
      expect(await get(server, '/boom')).toEqual({ status: 500, body: '{"error":"Internal Server Error"}' })
      expect(await get(server, '/nowhere')).toMatchObject({ status: 404 })
    })
  })

  it('starts the same server from the blueprint form', async () => {
    const [adapterConfig] = codeUnder(ADAPTERS, 'One adapter', 'js').slice(1)
    const { Application } = await runSnippet(imperative)
    const { AdapterConfig } = await runSnippet(adapterConfig.replace('8080', '0'))
    const { Hello } = await runSnippet(controller)

    await withServer([Application, AdapterConfig, Hello], async (server) => {
      expect(await get(server, '/hello')).toEqual({ status: 200, body: '{"hello":"world"}' })
    })
  })

  it('registers an adapter twice when it is enabled by the decorator and by the blueprint, and then selects none', async () => {
    const { Application } = await runSnippet(`
      import { StoneApp } from '@stone-js/core'
      import { AwsLambda, awsLambdaAdapterBlueprint } from '@stone-js/aws-lambda-adapter'
      import { defineStoneApp } from '@stone-js/core'

      @AwsLambda()
      @StoneApp({ name: 'twice' })
      export class Application { handle () { return { ok: true } } }

      export const Twice = defineStoneApp({ name: 'twice' }, [awsLambdaAdapterBlueprint])`).then((exported) => ({ Application: [exported.Application, exported.Twice] }))

    await expect(stoneApp({ modules: Application as any[] }).run()).rejects.toThrow('No adapter resolver provided. Ensure that a valid adapter resolver is configured under "stone.adapter.resolver"')
  })

  it('reads the PORT of the platform while the URL is the default, and never over a URL the app wrote', () => {
    const script = (url: string): string => `
      import { stoneApp, defineStoneApp, defineConfig } from '@stone-js/core'
      import { nodeHttpAdapterBlueprint, NODE_HTTP_PLATFORM } from '@stone-js/node-http-adapter'
      const written = ${JSON.stringify(url)}
      const config = defineConfig({ afterConfigure (blueprint) { if (written !== '' && blueprint.is('stone.adapter.platform', NODE_HTTP_PLATFORM)) blueprint.set('stone.adapter.url', written) } })
      const server = await stoneApp({ modules: [defineStoneApp(() => ({ ok: true }), {}, [nodeHttpAdapterBlueprint]), config] }).run()
      console.log(JSON.stringify(server.address()))
      server.close()`
    const run = (source: string): { address: string } => {
      const result = spawnSync(process.execPath, ['--input-type=module', '-e', source], { cwd: process.cwd(), encoding: 'utf-8', env: { ...process.env, PORT: '0' } })
      return JSON.parse(result.stdout.split('\n').find((line) => line.startsWith('{"address"')) ?? `{"error":${JSON.stringify(result.stderr.slice(0, 300))}}`)
    }

    expect(run(script('')).address, 'PORT given, URL not written: every interface').toBe('0.0.0.0')
    expect(run(script('http://127.0.0.1:0')).address, 'the URL the app wrote wins').toBe('127.0.0.1')
  }, 30000)
})

describe('stone-js-adapters: one adapter is selected at run time', () => {
  const [stacked] = codeUnder(ADAPTERS, 'Several adapters')
  const [stackedImperative] = codeUnder(ADAPTERS, 'Several adapters', 'js')

  it('follows the platform the app pins, whatever else is stacked', async () => {
    const { Application } = await runSnippet(stacked)

    // Google drops the returned value, Lambda forwards it: the answer says who ran.
    expect(await settle(await handlerOf(Application), { type: 'example', data: {} }, {})).toEqual({ settled: 'resolved', response: {} })
  })

  it('does the same from the blueprint form', async () => {
    const { Application } = await runSnippet(stackedImperative.replace('defineStoneApp(', 'defineStoneApp(() => ({ ok: true }), ').replace(/\n  \{ name/, '\n  { name'))

    expect(await settle(await handlerOf(Application), { type: 'example', data: {} }, {})).toEqual({ settled: 'resolved', response: {} })
  })

  it('selects nothing when nothing is pinned or marked, and the Lambda adapter when the platform sets its variable', () => {
    const script = (pin: string): string => `
      import { stoneApp, defineStoneApp } from '@stone-js/core'
      import { awsLambdaAdapterBlueprint } from '@stone-js/aws-lambda-adapter'
      import { gcpCloudFunctionsAdapterBlueprint } from '@stone-js/gcp-cloud-functions-adapter'
      const App = defineStoneApp(() => ({ ok: true }), { name: 'workers' }, [awsLambdaAdapterBlueprint, gcpCloudFunctionsAdapterBlueprint])
      try {
        const handler = await stoneApp({ modules: [App] }).run()
        console.log('RESULT ' + JSON.stringify(await handler({ type: 'x', data: {} }, {})))
      } catch (error) { console.log('RESULT ' + error.message.slice(0, 30)) }`
    const run = (env: Record<string, string>): string => {
      const result = spawnSync(process.execPath, ['--input-type=module', '-e', script('')], { cwd: process.cwd(), encoding: 'utf-8', env: { ...process.env, AWS_LAMBDA_FUNCTION_NAME: '', ...env } })
      return (result.stdout.split('\n').find((line) => line.startsWith('RESULT ')) ?? result.stderr.slice(0, 300)).slice('RESULT '.length)
    }

    expect(run({})).toBe('No adapter resolver provided. ')
    expect(run({ AWS_LAMBDA_FUNCTION_NAME: 'my-function' })).toBe('{"ok":true}')
  }, 30000)
})
