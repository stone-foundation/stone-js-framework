import { createHash, createHmac } from 'node:crypto'
import type { AddressInfo } from 'node:net'
import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http'

export interface FakeObject {
  body: Buffer
  type?: string
}

export interface FakeS3Options {
  bucket: string
  accessKeyId: string
  secretAccessKey: string
}

const sha256 = (data: string): string => createHash('sha256').update(data).digest('hex')
const hmac = (key: Buffer | string, data: string): Buffer => createHmac('sha256', key).update(data).digest()
const encode = (value: string): string => encodeURIComponent(value).replace(/[!'()*]/g, (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`)
const byName = ([a]: string[], [b]: string[]): number => a < b ? -1 : a > b ? 1 : 0

/**
 * A small S3 on a local port, so the tests run the real S3 driver and the real AWS presigner with no
 * AWS account.
 *
 * A presigned `PUT` is checked the way S3 checks it (Signature Version 4). The canonical request is
 * rebuilt from what the server actually received: the method, the path, the query string and, for
 * every name listed in `X-Amz-SignedHeaders`, the value of that header on the request. So:
 *
 * - a header the URL signed and the client changed or left out is refused (`SignatureDoesNotMatch`);
 * - a header the URL did not sign is not looked at, whatever the client sends. That is the whole
 *   point of this fake: it accepts what S3 accepts, so a test that passes here has shown that the
 *   signature, and nothing else, is what holds the client to a value.
 *
 * It is not a model of S3: it knows nothing about ACLs, multipart or versions, and it answers
 * `HEAD` and `DELETE` without checking the SDK's own (header) signature.
 */
export class FakeS3 {
  readonly objects = new Map<string, FakeObject>()
  /** What each `PUT` brought, so a test can say what the storage was handed. */
  readonly puts: Array<{ key: string, status: number, headers: Record<string, string | string[] | undefined> }> = []

  /** The clock the fake checks expiry against; a test moves it to let a URL grow old. */
  now: () => number = () => Date.now()

  private server?: Server

  constructor (private readonly options: FakeS3Options) {}

  /** Start on a free local port and return the endpoint to hand to the S3 driver. */
  async listen (): Promise<string> {
    this.server = createServer((req, res) => this.handle(req, res))
    await new Promise<void>((resolve) => this.server?.listen(0, '127.0.0.1', resolve))
    return `http://127.0.0.1:${(this.server?.address() as AddressInfo).port}`
  }

  async close (): Promise<void> {
    await new Promise<void>((resolve) => this.server?.close(() => resolve()))
  }

  private handle (req: IncomingMessage, res: ServerResponse): void {
    const [rawPath, rawQuery = ''] = (req.url ?? '/').split('?')
    const prefix = `/${this.options.bucket}/`
    const key = decodeURIComponent(rawPath.startsWith(prefix) ? rawPath.slice(prefix.length) : rawPath)

    if (req.method === 'PUT') {
      const chunks: Buffer[] = []
      req.on('data', (chunk: Buffer) => chunks.push(chunk))
      req.on('end', () => {
        const signed = this.signatureMatches(req, rawPath, rawQuery)
        this.puts.push({ key, status: signed ? 200 : 403, headers: req.headers })
        if (!signed) { return this.reply(res, 403, '<Error><Code>SignatureDoesNotMatch</Code></Error>') }
        this.objects.set(key, { body: Buffer.concat(chunks), type: req.headers['content-type'] })
        this.reply(res, 200, '', { etag: '"fake"' })
      })
    } else if (req.method === 'HEAD') {
      const found = this.objects.get(key)
      if (found === undefined) { return this.reply(res, 404, '') }
      this.reply(res, 200, '', {
        'content-length': String(found.body.length),
        'content-type': found.type ?? 'binary/octet-stream',
        'last-modified': new Date().toUTCString()
      })
    } else if (req.method === 'DELETE') {
      this.objects.delete(key)
      this.reply(res, 204, '')
    } else {
      this.reply(res, 405, '')
    }
  }

  private reply (res: ServerResponse, status: number, body: string, headers: Record<string, string> = {}): void {
    res.writeHead(status, headers)
    res.end(body)
  }

  /** Signature Version 4 for a presigned URL: recompute the signature the way S3 does and compare. */
  private signatureMatches (req: IncomingMessage, rawPath: string, rawQuery: string): boolean {
    const query = new URLSearchParams(rawQuery)
    const [accessKeyId, day, region, service, scope] = (query.get('X-Amz-Credential') ?? '').split('/')
    const signedHeaders = query.get('X-Amz-SignedHeaders') ?? ''
    const date = query.get('X-Amz-Date') ?? ''
    const issued = Date.parse(date.replace(/^(\d{4})(\d{2})(\d{2})T(\d{2})(\d{2})(\d{2})Z$/, '$1-$2-$3T$4:$5:$6Z'))

    if (accessKeyId !== this.options.accessKeyId || Number.isNaN(issued)) { return false }
    if (!signedHeaders.split(';').includes('host')) { return false }
    if (this.now() > issued + Number(query.get('X-Amz-Expires')) * 1000) { return false }

    const canonicalQuery = [...query.entries()]
      .filter(([name]) => name !== 'X-Amz-Signature')
      .map(([name, value]) => [encode(name), encode(value)])
      .sort(byName)
      .map(([name, value]) => `${name}=${value}`)
      .join('&')
    // SigV4: the header value as received, trimmed, with runs of spaces folded into one.
    const canonicalHeaders = signedHeaders.split(';')
      .map((name) => `${name}:${String(req.headers[name] ?? '').trim().replace(/\s+/g, ' ')}\n`)
      .join('')
    const canonicalRequest = [req.method, rawPath, canonicalQuery, canonicalHeaders, signedHeaders, 'UNSIGNED-PAYLOAD'].join('\n')
    const stringToSign = ['AWS4-HMAC-SHA256', date, `${day}/${region}/${service}/${scope}`, sha256(canonicalRequest)].join('\n')
    const signingKey = [day, region, service, scope].reduce<Buffer>((key, part) => hmac(key, part), Buffer.from(`AWS4${this.options.secretAccessKey}`))
    return hmac(signingKey, stringToSign).toString('hex') === query.get('X-Amz-Signature')
  }
}
