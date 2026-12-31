// Run by lambda.spec.ts, in a process of its own: load the built bundle the way Lambda does and call
// its `stone` export with an API Gateway HTTP API (payload 2.0) event. Prints one line: RESULT:<json>.
const [entry, path] = process.argv.slice(2)
const module = await import(new URL(entry, `file://${process.cwd()}/`).href)

const event = {
  version: '2.0',
  routeKey: '$default',
  rawPath: path,
  rawQueryString: '',
  headers: { accept: 'application/json', host: 'abc123.execute-api.eu-west-1.amazonaws.com' },
  requestContext: {
    http: { method: 'GET', path, protocol: 'HTTP/1.1', sourceIp: '203.0.113.7', userAgent: 'bench' },
    domainName: 'abc123.execute-api.eu-west-1.amazonaws.com',
    requestId: 'request-1',
    stage: '$default',
    time: '01/Jan/2027:00:00:00 +0000',
    timeEpoch: 1798761600000
  },
  isBase64Encoded: false
}

const context = { awsRequestId: 'request-1', functionName: 'bench', getRemainingTimeInMillis: () => 30_000 }
const answer = typeof module.stone === 'function' ? await module.stone(event, context) : { notAFunction: typeof module.stone }
console.log(`RESULT:${JSON.stringify(answer)}`)
process.exit(0)
