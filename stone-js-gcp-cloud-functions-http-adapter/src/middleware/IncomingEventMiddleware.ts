import {
  HttpError,
  isMultipart,
  getProtocol,
  isIpTrusted,
  refusalNotice,
  CookieSameSite,
  CookieCollection,
  resolveRequestUrl
} from '@stone-js/http-core'
import proxyAddr from 'proxy-addr'
import { TLSSocket } from 'node:tls'
import { IncomingMessage } from 'node:http'
import { resolveMethodOverride } from '../method-override'
import { GCP_CLOUD_FUNCTIONS_HTTP_PLATFORM } from '../constants'
import { IBlueprint, ILogger, NextMiddleware, type MetaMiddleware } from '@stone-js/core'
import { BodyEventMiddleware } from './BodyEventMiddleware'
import { FilesEventMiddleware } from './FilesEventMiddleware'
import { GcpCloudFunctionsHttpAdapterError } from '../errors/GcpCloudFunctionsHttpAdapterError'
import { GcpHttpFunctionRequest, GcpCloudFunctionsHttpAdapterContext, GcpCloudFunctionsHttpAdapterResponseBuilder } from '../declarations'

/**
 * Represents the options for the IncomingEventMiddleware.
 */
interface HttpProxyOptions {
  trusted: string[]
  trustedIp: string[]
  untrustedIp: string[]
}

/**
 * Represents the options for cookies in IncomingEventMiddleware.
 */
interface HttpCommonCookieOptions {
  path?: string
  expires?: Date
  domain?: string
  maxAge?: number
  secure?: boolean
  httpOnly?: boolean
  sameSite?: CookieSameSite
}

/**
 * Middleware for handling incoming events and transforming them into Stone.js events.
 *
 * This class processes incoming HTTP requests, extracting relevant data such as URL, IP addresses,
 * headers, cookies, and more, and forwards them to the next middleware in the pipeline.
 */
export class IncomingEventMiddleware {
  /**
   * The blueprint for resolving configuration and dependencies.
   */
  private readonly blueprint: IBlueprint

  /**
   * The logger the refusal of an upload nothing parses is explained to, when the application has one.
   */
  private readonly logger?: ILogger

  /**
   * Create an IncomingEventMiddleware instance.
   *
   * @param {blueprint} options - Options containing the blueprint for resolving configuration and dependencies.
   */
  constructor ({ blueprint, logger }: { blueprint: IBlueprint, logger?: ILogger }) {
    this.logger = logger
    this.blueprint = blueprint
  }

  /**
   * Handles the incoming event, processes it, and invokes the next middleware in the pipeline.
   *
   * @param context - The adapter context containing the raw event, execution context, and other data.
   * @param next - The next middleware to be invoked in the pipeline.
   * @returns A promise that resolves to the processed context.
   * @throws {GcpCloudFunctionsHttpAdapterError} If required components are missing in the context.
   */
  async handle (context: GcpCloudFunctionsHttpAdapterContext, next: NextMiddleware<GcpCloudFunctionsHttpAdapterContext, GcpCloudFunctionsHttpAdapterResponseBuilder>): Promise<GcpCloudFunctionsHttpAdapterResponseBuilder> {
    if ((context.rawEvent == null) || ((context.incomingEventBuilder?.add) == null)) {
      throw new GcpCloudFunctionsHttpAdapterError('The context is missing required components.')
    }

    const proxyOptions = this.getProxyOptions()
    const cookieOptions = this.getCookieOptions()
    const url = this.extractUrl(context.rawEvent, proxyOptions)
    const ipAddresses = this.extractIpAddresses(context.rawEvent, proxyOptions)

    context
      .incomingEventBuilder
      .add('url', url)
      .add('ips', ipAddresses)
      .add('queryString', url.search)
      .add('source', this.getSource(context))
      .add('headers', context.rawEvent.headers)
      // If not defined by other middleware
      // In fullstack forms, the method is spoofed and sent as a hidden field
      .addIf('method', context.rawEvent.method)
      .add('protocol', this.getProtocol(context.rawEvent, proxyOptions))
      .add('ip', proxyAddr(context.rawEvent, isIpTrusted(proxyOptions.trustedIp, proxyOptions.untrustedIp)))
      .add('cookies', CookieCollection.create(context.rawEvent.headers.cookie, cookieOptions, this.getCookieSecret()))

    await this.addBody(context)

    return await next(context)
  }

  /**
   * Populates the body and raw payload from the bytes the Functions Framework kept.
   *
   * Cloud Functions consumes the request stream before the handler runs and hands the handler the
   * untouched `rawBody`, so the body is exposed for free, no separate body-parsing middleware is
   * required (unlike the Node HTTP adapter, which reads the live stream). It is read by the rule every
   * HTTP adapter shares, not taken as the framework's own parser left it: see `BodyEventMiddleware.read`.
   * `addIf` leaves the body untouched if another middleware already set it.
   *
   * A `multipart/form-data` request is not read here: `FilesEventMiddleware` parses it, and when it is not
   * registered the request is refused, as it is on the other adapters, instead of losing the upload.
   *
   * @param context - The adapter context containing the raw event.
   * @throws {HttpError} `415` for a multipart request nothing parses; a body that cannot be read is `400`, `413` or `415`.
   */
  private async addBody (context: GcpCloudFunctionsHttpAdapterContext): Promise<void> {
    const rawEvent = context.rawEvent as GcpHttpFunctionRequest
    const rawBody = rawEvent.rawBody

    if (isMultipart(rawEvent)) {
      this.assertMultipartIsParsed()
      context.incomingEventBuilder.addIf('body', {}).add('metadata', { rawBody: rawBody?.toString('utf-8') })
      return
    }

    const { body } = await new BodyEventMiddleware({ blueprint: this.blueprint }).read(rawEvent)

    context
      .incomingEventBuilder
      .addIf('body', body)
      // Expose the untouched payload (webhook signatures, etc.) without confusing it with the parsed body.
      .add('metadata', { rawBody: rawBody === undefined ? undefined : rawBody.toString('utf-8') })

    // In fullstack forms, the method is spoofed; only honour a safe, gated override.
    const method = resolveMethodOverride(this.blueprint, rawEvent, (body as any)?.$method$)
    if (method !== undefined) { context.incomingEventBuilder.add('method', method) }
  }

  /**
   * Refuse a multipart request that nothing is going to parse.
   *
   * Multipart parsing is opt-in, through `MetaFilesEventMiddleware`: a parsed file is written to disk
   * and stays there until the application moves or deletes it, which is a decision for the application,
   * not a default. When nothing parses the request the handler would receive no body and no file, and
   * the client would be answered `200`: an upload lost without a word. It is refused with `415` instead,
   * and the error says how to turn the parser on.
   *
   * @throws {HttpError} `415` when no middleware parses uploads.
   */
  private assertMultipartIsParsed (): void {
    const registered = this.blueprint
      .get<Array<MetaMiddleware<any, any>>>('stone.adapter.middleware', [])
      .some(({ module }) => typeof module === 'function' && (module === FilesEventMiddleware || module.prototype instanceof FilesEventMiddleware))

    if (registered) { return }

    this.logger?.info(refusalNotice({
      status: 415,
      reason: 'it is a multipart/form-data request and no middleware parses uploads',
      advice: 'To accept uploads, add MetaFilesEventMiddleware (from @stone-js/gcp-cloud-functions-http-adapter) to the ' +
        'adapter middleware, and bound them with stone.http.files.upload.limits.'
    }))

    throw Object.assign(
      new HttpError(
        'This function does not accept multipart/form-data: no middleware parses it, and the upload would be lost. ' +
        'To accept uploads, add MetaFilesEventMiddleware (from @stone-js/gcp-cloud-functions-http-adapter) to the adapter middleware, ' +
        'for example @GcpCloudFunctionsHttp({ middleware: [MetaFilesEventMiddleware] }), and bound them with stone.http.files.upload.limits.',
        415
      ),
      { expose: true }
    )
  }

  /**
   * Create the IncomingEventSource from the context.
   *
   * @param context - The adapter context containing the raw event, execution context, and other data.
   * @returns The Incoming Event Source.
   */
  private getSource (context: GcpCloudFunctionsHttpAdapterContext): unknown {
    return {
      rawEvent: context.rawEvent,
      platform: GCP_CLOUD_FUNCTIONS_HTTP_PLATFORM,
      rawResponse: context.rawResponse,
      rawContext: context.executionContext
    }
  }

  /**
   * Extracts proxy-related options from the blueprint.
   *
   * @returns Proxy options.
   */
  private getProxyOptions (): HttpProxyOptions {
    const defaultProxyOptions: HttpProxyOptions = { trusted: [], trustedIp: [], untrustedIp: [] }
    const proxyOptions = this.blueprint.get<HttpProxyOptions>('stone.http.proxies', defaultProxyOptions)
    proxyOptions.trusted = this.blueprint.get<string[]>('stone.http.hosts.trusted', [])
    return proxyOptions
  }

  /**
   * Retrieves cookie-related options from the blueprint.
   *
   * @returns Cookie options.
   */
  private getCookieOptions (): HttpCommonCookieOptions {
    return this.blueprint.get<HttpCommonCookieOptions>('stone.http.cookie.options', {})
  }

  /**
   * Retrieves the cookie secret from the blueprint.
   *
   * @returns The cookie secret string.
   */
  private getCookieSecret (): string {
    return this.blueprint.get<string>('stone.http.cookie.secret', this.blueprint.get<string>('stone.secret', ''))
  }

  /**
   * Extracts and parses the URL from the incoming message.
   *
   * The host is the one of the `Host` header, checked, and the request line only gives the path and
   * the query: see `resolveRequestUrl`.
   *
   * @param message - The incoming HTTP message.
   * @param options - Proxy options.
   * @returns The parsed URL object.
   * @throws {BadRequestError} `400` when the host or the request line is not one.
   */
  private extractUrl (message: IncomingMessage, options: HttpProxyOptions): URL {
    return resolveRequestUrl({
      ip: message.socket.remoteAddress ?? '',
      headers: message.headers,
      target: message.url,
      encrypted: message.socket instanceof TLSSocket
    }, options)
  }

  /**
   * Extracts a list of IP addresses from the incoming message.
   *
   * @param message - The incoming HTTP message.
   * @param options - Proxy options.
   * @returns An array of IP addresses.
   */
  private extractIpAddresses (message: IncomingMessage, options: HttpProxyOptions): string[] {
    const isTrusted = isIpTrusted(options.trustedIp, options.untrustedIp)
    return proxyAddr.all(message, isTrusted).slice(1).reverse()
  }

  /**
   * Determines the protocol from the incoming message.
   *
   * @param message - The incoming message.
   * @param options - Proxy options.
   * @returns The protocol string.
   */
  private getProtocol (message: IncomingMessage, options: HttpProxyOptions): string {
    return getProtocol(message.socket.remoteAddress ?? '', message.headers, message.socket instanceof TLSSocket, options)
  }
}

/**
 * Meta Middleware for processing incoming events.
 */
export const MetaIncomingEventMiddleware: MetaMiddleware<any, any> = { module: IncomingEventMiddleware, isClass: true }
