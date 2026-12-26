import { createHash, createHmac } from 'node:crypto'
import type { AddressInfo } from 'node:net'
import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http'

export interface FakeObject {
  body: Buffer
  size: number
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
 * It does what the tests need from the storage side. A presigned PUT is checked the way S3 checks it
 * (Signature Version 4: key, method, expiry and every header the URL signed, so a body of another
 * length is refused), and the object is stored. HEAD and DELETE are answered without checking the
 * SDK's own signature. It is not a model of S3: it knows nothing about ACLs, multipart or versions.
 */
export class FakeS3 {
  readonly objects = new Map<string, FakeObject>()
  readonly requests: Array<{ method: string, path: string }> = []
  /** Answer 403 to HEAD, the way a bucket does when the role lost its permission. */
  denyHead = false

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

  /** An object that is there without its bytes: stands for a file too large to send in a test. */
  putVirtual (key: string, size: number, type: string): void {
    this.objects.set(key, { body: Buffer.alloc(0), size, type })
  }

  private handle (req: IncomingMessage, res: ServerResponse): void {
    const [rawPath, rawQuery = ''] = (req.url ?? '/').split('?')
    const prefix = `/${this.options.bucket}/`
    const key = decodeURIComponent(rawPath.startsWith(prefix) ? rawPath.slice(prefix.length) : rawPath)
    this.requests.push({ method: req.method ?? '', path: key })

    if (req.method === 'PUT') {
      const chunks: Buffer[] = []
      req.on('data', (chunk: Buffer) => chunks.push(chunk))
      req.on('end', () => {
        if (!this.signatureMatches(req, rawPath, rawQuery)) {
          return this.reply(res, 403, '<Error><Code>SignatureDoesNotMatch</Code></Error>')
        }
        const body = Buffer.concat(chunks)
        this.objects.set(key, { body, size: body.length, type: req.headers['content-type'] })
        this.reply(res, 200, '', { etag: '"fake"' })
      })
    } else if (req.method === 'HEAD') {
      const found = this.objects.get(key)
      if (this.denyHead) return this.reply(res, 403, '')
      if (found === undefined) return this.reply(res, 404, '')
      this.reply(res, 200, '', {
        'content-length': String(found.size),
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

    if (accessKeyId !== this.options.accessKeyId || Number.isNaN(issued)) return false
    if (Date.now() > issued + Number(query.get('X-Amz-Expires')) * 1000) return false

    const canonicalQuery = [...query.entries()]
      .filter(([name]) => name !== 'X-Amz-Signature')
      .map(([name, value]) => [encode(name), encode(value)])
      .sort(byName)
      .map(([name, value]) => `${name}=${value}`)
      .join('&')
    const canonicalHeaders = signedHeaders.split(';').map((name) => `${name}:${String(req.headers[name] ?? '').trim()}\n`).join('')
    const canonicalRequest = [req.method, rawPath, canonicalQuery, canonicalHeaders, signedHeaders, 'UNSIGNED-PAYLOAD'].join('\n')
    const stringToSign = ['AWS4-HMAC-SHA256', date, `${day}/${region}/${service}/${scope}`, sha256(canonicalRequest)].join('\n')
    const signingKey = [day, region, service, scope].reduce<Buffer>((key, part) => hmac(key, part), Buffer.from(`AWS4${this.options.secretAccessKey}`))
    return hmac(signingKey, stringToSign).toString('hex') === query.get('X-Amz-Signature')
  }
}
