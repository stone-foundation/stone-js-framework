import type { Server } from 'node:http'
import { StoneFactory, BlueprintContext, ClassType, IBlueprint, NextMiddleware } from '@stone-js/core'
import { discoverAppModules } from '@stone-js/testing'
import { NODE_HTTP_PLATFORM } from '@stone-js/node-http-adapter'
import { AWS_LAMBDA_HTTP_PLATFORM } from '@stone-js/aws-lambda-http-adapter'
import edge from '../edge'

/**
 * What a client sees, in a shape the same for every runtime: the status, the content type and the
 * JSON body, when it has one. Each runtime answers in its own form (a socket, a `{ statusCode, body }` object, a Web
 * `Response`); `Runtime.send()` reads that form and nothing else.
 */
export interface Answer {
  status: number
  contentType: string
  json: unknown
}

/** A runtime, running the real application, asked in the language of its platform. */
export interface Runtime {
  /** Send one operation, the way this platform receives it. The body is JSON unless it is a string. */
  send: (method: string, path: string, body?: unknown) => Promise<Answer>
  /** Release whatever the runtime holds, a port for instance. */
  stop: () => Promise<void>
}

/** The headers of a JSON client. */
const JSON_HEADERS = { accept: 'application/json', 'content-type': 'application/json' }

/** The JSON in a body, or nothing for a body with nothing in it. */
const parse = (text: string | undefined): unknown => text === undefined || text === '' ? undefined : JSON.parse(text)

/** A string is sent as it is, anything else as JSON. */
const encode = (body: unknown): string | undefined => body === undefined ? undefined : typeof body === 'string' ? body : JSON.stringify(body)

/** A blueprint middleware that tells the selected server adapter where to listen. */
const listenAt = (url: string) => async (
  context: BlueprintContext<IBlueprint, ClassType>,
  next: NextMiddleware<BlueprintContext<IBlueprint, ClassType>, IBlueprint>
): Promise<IBlueprint> => {
  context.blueprint.set('stone.adapter.url', url)
  return await next(context)
}

/**
 * Boot the real application on one platform's adapter, the way a build entry does: the platform is
 * requested in the blueprint and the kernel selects the adapter that matches. Everything the
 * application declares under `app/` is what the CLI builds.
 *
 * @param platform - The platform to run on.
 * @param url - Where a server adapter listens, when the platform is one.
 * @returns What the adapter's `run()` returns: a server on Node, a handler on Lambda.
 */
async function boot<Result> (platform: string, url?: string): Promise<Result> {
  return await StoneFactory.create({ modules: await discoverAppModules() })
    .configure((blueprint) => {
      blueprint.set('stone.adapter.platform', platform)
      // After the adapter is selected, so the address lands on the adapter that runs.
      if (url !== undefined) { blueprint.add('stone.blueprint.middleware', [{ module: listenAt(url) }]) }
    })
    .run<Result>()
}

/**
 * Node: the application listens on a free port of the loopback interface and is asked over a real
 * HTTP connection. What the adapter receives is a Node `IncomingMessage`.
 */
export async function startNode (): Promise<Runtime> {
  // Port 0 lets the system pick a free one, so suites never fight over a port.
  const server = await boot<Server>(NODE_HTTP_PLATFORM, 'http://127.0.0.1:0')
  const address = server.address()
  const origin = `http://127.0.0.1:${String(typeof address === 'object' && address !== null ? address.port : 0)}`

  return {
    send: async (method, path, body) => {
      const response = await fetch(origin + path, { method, headers: JSON_HEADERS, body: encode(body) })
      return { status: response.status, contentType: response.headers.get('content-type') ?? '', json: parse(await response.text()) }
    },
    stop: async () => {
      server.closeAllConnections()
      await new Promise<void>((resolve) => { server.close(() => { resolve() }) })
    }
  }
}

/**
 * The event API Gateway (HTTP API, payload format 2.0) hands a Lambda function for one request.
 * Function URLs send the same shape.
 *
 * API Gateway always sends `content-length` with a body, and the adapter reads a body only when the
 * event carries that header (or `transfer-encoding`): an event written by hand without it arrives
 * with no body, and the only trace is a line at the `debug` level. This one carries it, as a real
 * one does.
 */
function apiGatewayEvent (method: string, path: string, body?: unknown): Record<string, unknown> {
  const domainName = 'abc123.execute-api.us-east-1.amazonaws.com'
  const payload = encode(body)
  const length = payload === undefined ? {} : { 'content-length': String(Buffer.byteLength(payload)) }

  return {
    version: '2.0',
    routeKey: '$default',
    rawPath: path,
    rawQueryString: '',
    headers: { ...JSON_HEADERS, ...length, host: domainName, 'user-agent': 'one-domain-three-runtimes' },
    requestContext: {
      accountId: '123456789012',
      apiId: 'abc123',
      domainName,
      domainPrefix: 'abc123',
      http: { method, path, protocol: 'HTTP/1.1', sourceIp: '203.0.113.9', userAgent: 'one-domain-three-runtimes' },
      requestId: 'request-1',
      routeKey: '$default',
      stage: '$default',
      time: '02/Jan/2027:12:00:00 +0000',
      timeEpoch: 1798891200000
    },
    body: payload,
    isBase64Encoded: false
  }
}

type LambdaHandler = (event: Record<string, unknown>, context: Record<string, unknown>) => Promise<{ statusCode: number, headers?: Record<string, string>, body?: string }>

/**
 * AWS Lambda: the application is a handler, and the event is an API Gateway v2 event. What the
 * adapter receives is that object, and what it answers is the `{ statusCode, headers, body }` object
 * Lambda hands back to API Gateway.
 */
export async function startLambda (): Promise<Runtime> {
  const handler = await boot<LambdaHandler>(AWS_LAMBDA_HTTP_PLATFORM)

  return {
    send: async (method, path, body) => {
      const result = await handler(apiGatewayEvent(method, path, body), { awsRequestId: 'request-1', functionName: 'tasks' })
      return { status: result.statusCode, contentType: result.headers?.['content-type'] ?? '', json: parse(result.body) }
    },
    stop: async () => {}
  }
}

/**
 * The edge: the entry file (`edge.ts`) is the handler, the way a fetch host calls it, and the event
 * is a Web `Request`. What the adapter answers is a Web `Response`.
 */
export async function startFetch (): Promise<Runtime> {
  return {
    send: async (method, path, body) => {
      const response = await edge.fetch(new Request('https://tasks.example.workers.dev' + path, { method, headers: JSON_HEADERS, body: encode(body) }))
      return { status: response.status, contentType: response.headers.get('content-type') ?? '', json: parse(await response.text()) }
    },
    stop: async () => {}
  }
}

/** The three runtimes, by the name of the context they stand for. */
export const CONTEXTS: Array<{ name: string, start: () => Promise<Runtime> }> = [
  { name: 'Node HTTP', start: startNode },
  { name: 'AWS Lambda', start: startLambda },
  { name: 'fetch (edge)', start: startFetch }
]
