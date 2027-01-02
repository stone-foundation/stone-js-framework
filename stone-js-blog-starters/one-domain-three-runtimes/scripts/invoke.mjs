#!/usr/bin/env node
/**
 * Call the built application the way a platform calls it, without the platform.
 *
 *   node scripts/invoke.mjs lambda GET  /tasks/42
 *   node scripts/invoke.mjs fetch  POST /tasks '{"title":"Write the docs"}'
 *
 * `lambda` loads dist/server.mjs (`npm run build`) as Lambda does and calls its `stone` export, the
 * handler, with an API Gateway v2 event. `fetch` loads dist/edge.mjs (`npm run build:edge`) and calls
 * the `fetch` of its default export with a Web `Request`. The Node context needs no script, it is a
 * server: `PORT=3000 node dist/server.mjs`, then any HTTP client.
 */
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'

const [context, method = 'GET', path = '/tasks/42', body] = process.argv.slice(2)
const headers = { accept: 'application/json', 'content-type': 'application/json' }

/** The event API Gateway (HTTP API, payload format 2.0) sends for one request. */
function apiGatewayEvent () {
  const domainName = 'abc123.execute-api.us-east-1.amazonaws.com'
  // API Gateway always sends content-length with a body, and the adapter reads a body only with it.
  const length = body === undefined ? {} : { 'content-length': String(Buffer.byteLength(body)) }

  return {
    version: '2.0',
    routeKey: '$default',
    rawPath: path,
    rawQueryString: '',
    headers: { ...headers, ...length, host: domainName },
    requestContext: {
      domainName,
      http: { method, path, protocol: 'HTTP/1.1', sourceIp: '203.0.113.9', userAgent: 'invoke.mjs' },
      requestId: 'request-1',
      routeKey: '$default',
      stage: '$default'
    },
    body,
    isBase64Encoded: false
  }
}

async function load (file) {
  return await import(pathToFileURL(resolve(file)).href)
}

if (context === 'lambda') {
  // Lambda sets this for every function, and it is how the Lambda adapter knows it is on Lambda.
  process.env.AWS_LAMBDA_FUNCTION_NAME ??= 'tasks'
  const { stone: handler } = await load('dist/server.mjs')
  const result = await handler(apiGatewayEvent(), { awsRequestId: 'request-1', functionName: 'tasks' })

  console.log(result.statusCode, result.headers?.['content-type'] ?? '')
  console.log(result.body)
} else if (context === 'fetch') {
  const { default: edge } = await load('dist/edge.mjs')
  const response = await edge.fetch(new Request('https://tasks.example.workers.dev' + path, { method, headers, body }))

  console.log(response.status, response.headers.get('content-type') ?? '')
  console.log(await response.text())
} else {
  console.error('Usage: node scripts/invoke.mjs <lambda|fetch> [METHOD] [PATH] [JSON BODY]')
  process.exit(2)
}

// The handlers hold no server: nothing keeps the process open, so leave it at once.
process.exit(0)
