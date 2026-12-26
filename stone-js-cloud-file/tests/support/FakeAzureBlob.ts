import { createHmac } from 'node:crypto'
import type { AddressInfo } from 'node:net'
import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http'

export interface FakeBlob {
  body: Buffer
  contentType: string
}

export interface FakeAzureBlobOptions {
  account: string
  /** The storage account key, base64 as Azure hands it out. */
  accountKey: string
}

/**
 * A small Azure Blob service on a local port, so the tests run the real Azure driver and the real
 * `@azure/storage-blob` signing code with no Azure account.
 *
 * A request that carries a SAS is checked the way the service checks a service SAS, from the
 * documentation of "Create a service SAS" (version 2020-12-06 and later): the string-to-sign is
 * rebuilt from the query string and the blob addressed, signed with the account key (HMAC-SHA256),
 * and compared; the permission, the expiry and the resource are then enforced. Nothing in a service
 * SAS speaks of a request header, so none is looked at.
 *
 * `Put Blob` stores the content type the way its documentation says: the standard `Content-Type`
 * header, or `x-ms-blob-content-type` when only that is sent, or `application/octet-stream`.
 * `x-ms-blob-type` is required. A request with no SAS (the SDK's own `HEAD` and `DELETE`, authorized
 * by a Shared Key header) is answered without checking that header.
 *
 * It is not a model of Azure: no containers, leases, versions, tiers or encryption scopes.
 */
export class FakeAzureBlob {
  readonly blobs = new Map<string, FakeBlob>()
  /** What each `PUT` and `GET` that carried a SAS got, so a test can say what the service decided. */
  readonly calls: Array<{ method: string, blob: string, status: number }> = []

  /** The clock the fake checks expiry against; a test moves it to let a SAS grow old. */
  now: () => number = () => Date.now()

  private server?: Server

  constructor (private readonly options: FakeAzureBlobOptions) {}

  /** Start on a free local port and return the `BlobEndpoint` of a connection string for it. */
  async listen (): Promise<string> {
    this.server = createServer((req, res) => this.handle(req, res))
    await new Promise<void>((resolve) => this.server?.listen(0, '127.0.0.1', resolve))
    return `http://127.0.0.1:${(this.server?.address() as AddressInfo).port}/${this.options.account}`
  }

  async close (): Promise<void> {
    await new Promise<void>((resolve) => this.server?.close(() => resolve()))
  }

  private handle (req: IncomingMessage, res: ServerResponse): void {
    const url = new URL(req.url ?? '/', 'http://127.0.0.1')
    // Path-style addressing, as the emulator does: /<account>/<container>/<blob>
    const [account, container, ...rest] = decodeURIComponent(url.pathname).split('/').filter((part, index) => index > 0 || part !== '')
    const blob = `${container}/${rest.join('/')}`
    const chunks: Buffer[] = []

    req.on('data', (chunk: Buffer) => chunks.push(chunk))
    req.on('end', () => {
      if (account !== this.options.account) { return this.reply(res, 404, '') }

      const hasSas = url.searchParams.has('sig')
      if (hasSas) {
        const status = this.authorize(req.method ?? '', url.searchParams, blob)
        this.calls.push({ method: req.method ?? '', blob, status })
        if (status !== 200) { return this.reply(res, status, '<Error><Code>AuthenticationFailed</Code></Error>') }
      }

      if (req.method === 'PUT') {
        if (req.headers['x-ms-blob-type'] !== 'BlockBlob') { return this.reply(res, 400, '<Error><Code>MissingRequiredHeader</Code></Error>', { 'x-ms-error-code': 'MissingRequiredHeader' }) }
        const contentType = req.headers['content-type'] ?? req.headers['x-ms-blob-content-type'] ?? 'application/octet-stream'
        this.blobs.set(blob, { body: Buffer.concat(chunks), contentType: String(contentType) })
        this.reply(res, 201, '', { etag: '"0x1"', 'last-modified': new Date().toUTCString() })
      } else if (req.method === 'HEAD') {
        const found = this.blobs.get(blob)
        if (found === undefined) { return this.reply(res, 404, '', { 'x-ms-error-code': 'BlobNotFound' }) }
        this.reply(res, 200, '', {
          etag: '"0x1"',
          'content-length': String(found.body.length),
          'content-type': found.contentType,
          'last-modified': new Date().toUTCString(),
          'x-ms-blob-type': 'BlockBlob'
        })
      } else if (req.method === 'GET') {
        const found = this.blobs.get(blob)
        if (found === undefined) { return this.reply(res, 404, '', { 'x-ms-error-code': 'BlobNotFound' }) }
        // "Specify query parameters to override response headers": rsct and rscd shape this response only.
        const headers: Record<string, string> = { 'content-type': url.searchParams.get('rsct') ?? found.contentType }
        const disposition = url.searchParams.get('rscd')
        if (disposition !== null) { headers['content-disposition'] = disposition }
        res.writeHead(200, headers)
        res.end(found.body)
      } else if (req.method === 'DELETE') {
        if (!this.blobs.delete(blob)) { return this.reply(res, 404, '', { 'x-ms-error-code': 'BlobNotFound' }) }
        this.reply(res, 202, '')
      } else {
        this.reply(res, 405, '')
      }
    })
  }

  private reply (res: ServerResponse, status: number, body: string, headers: Record<string, string> = {}): void {
    res.writeHead(status, headers)
    res.end(body)
  }

  /** The status a request carrying this SAS gets: 200 to go on, 403 otherwise. */
  private authorize (method: string, query: URLSearchParams, blob: string): number {
    const param = (name: string): string => query.get(name) ?? ''
    const expiry = Date.parse(param('se'))

    // "Create a service SAS": the fields, in this order, one per line; an absent optional field is empty.
    const stringToSign = [
      param('sp'), param('st'), param('se'),
      `/blob/${this.options.account}/${blob}`,
      param('si'), param('sip'), param('spr'), param('sv'), param('sr'),
      '', // signedSnapshotTime
      param('ses'),
      param('rscc'), param('rscd'), param('rsce'), param('rscl'), param('rsct')
    ].join('\n')
    const expected = createHmac('sha256', Buffer.from(this.options.accountKey, 'base64')).update(stringToSign, 'utf8').digest('base64')

    if (expected !== param('sig')) { return 403 }
    if (Number.isNaN(expiry) || this.now() > expiry) { return 403 }
    if (param('sr') !== 'b') { return 403 }

    const permissions = param('sp')
    if (method === 'PUT') { return permissions.includes('w') || (permissions.includes('c') && !this.blobs.has(blob)) ? 200 : 403 }
    if (method === 'GET' || method === 'HEAD') { return permissions.includes('r') ? 200 : 403 }
    return method === 'DELETE' && permissions.includes('d') ? 200 : 403
  }
}
