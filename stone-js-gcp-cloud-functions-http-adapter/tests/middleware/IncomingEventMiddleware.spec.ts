import proxyAddr from 'proxy-addr'
import { NextMiddleware } from '@stone-js/core'
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { GcpCloudFunctionsHttpAdapterError } from '../../src/errors/GcpCloudFunctionsHttpAdapterError'
import { FilesEventMiddleware, MetaFilesEventMiddleware } from '../../src/middleware/FilesEventMiddleware'
import { IncomingEventMiddleware } from '../../src/middleware/IncomingEventMiddleware'
import { GcpCloudFunctionsHttpAdapterContext, GcpCloudFunctionsHttpAdapterResponseBuilder } from '../../src/declarations'
import {
  getProtocol,
  CookieCollection,
  isIpTrusted,
  resolveRequestUrl
} from '@stone-js/http-core'

vi.mock('proxy-addr')

vi.mock('@stone-js/http-core', async (importOriginal) => ({
  // The rules that read a body, and the one that tells a multipart request, are the real ones.
  ...(await importOriginal<typeof import('@stone-js/http-core')>()),
  getProtocol: vi.fn(),
  resolveRequestUrl: vi.fn(),
  isIpTrusted: vi.fn(),
  // The real rule: it is a pure function, and what this middleware does with its answer is what is tested.
  resolveHttpMethodOverride: (await vi.importActual<typeof import('@stone-js/http-core')>('@stone-js/http-core')).resolveHttpMethodOverride,
  CookieCollection: {
    create: vi.fn()
  }
}))

describe('IncomingEventMiddleware', () => {
  let mockBlueprint: any
  let middleware: IncomingEventMiddleware
  let mockContext: GcpCloudFunctionsHttpAdapterContext
  let next: NextMiddleware<GcpCloudFunctionsHttpAdapterContext, GcpCloudFunctionsHttpAdapterResponseBuilder>

  beforeEach(() => {
    mockBlueprint = {
      get: vi.fn((key: string, defaultValue: any) => defaultValue)
    }

    middleware = new IncomingEventMiddleware({ blueprint: mockBlueprint })

    mockContext = {
      rawEvent: {
        method: 'GET',
        url: '/test',
        headers: { cookie: 'testCookie' },
        socket: {
          remoteAddress: '127.0.0.1'
        }
      },
      rawResponse: {},
      incomingEventBuilder: {
        add: vi.fn().mockReturnThis(),
        addIf: vi.fn().mockReturnThis()
      }
    } as unknown as GcpCloudFunctionsHttpAdapterContext

    next = vi.fn()

    vi.mocked(proxyAddr).mockRestore()
    vi.mocked(proxyAddr.all).mockRestore()
  })

  it('should throw error if context is missing rawEvent or incomingEventBuilder', async () => {
    // @ts-expect-error
    mockContext.rawEvent = null

    await expect(middleware.handle(mockContext, next)).rejects.toThrow(GcpCloudFunctionsHttpAdapterError)

    // @ts-expect-error
    mockContext.rawEvent = { foo: 'bar' } as any
    // @ts-expect-error
    mockContext.incomingEventBuilder = null

    await expect(middleware.handle(mockContext, next)).rejects.toThrow(GcpCloudFunctionsHttpAdapterError)
  })

  it('should call next with the modified context', async () => {
    vi.mocked(resolveRequestUrl).mockReturnValue(new URL('http://localhost/test'))
    vi.mocked(getProtocol).mockReturnValue('http')
    vi.mocked(proxyAddr).mockReturnValue('127.0.0.1')
    vi.mocked(proxyAddr.all).mockReturnValue(['127.0.0.1'])
    vi.mocked(isIpTrusted).mockReturnValue(vi.fn().mockReturnValue(true))
    vi.mocked(CookieCollection.create).mockReturnValue({ testCookie: 'value' } as any)

    await middleware.handle(mockContext, next)

    expect(next).toHaveBeenCalledWith(mockContext)
    expect(mockContext.incomingEventBuilder?.add).toHaveBeenCalledWith('ips', [])
    expect(mockContext.incomingEventBuilder?.addIf).toHaveBeenCalledWith('method', 'GET')
    expect(mockContext.incomingEventBuilder?.add).toHaveBeenCalledWith('url', expect.any(URL))
    expect(mockContext.incomingEventBuilder?.add).toHaveBeenCalledWith('cookies', { testCookie: 'value' })
    expect(mockContext.incomingEventBuilder?.add).toHaveBeenCalledWith('headers', mockContext.rawEvent?.headers)
  })

  it('adds the framework-parsed body, the raw payload, and a safe method override, once the application turned it on', async () => {
    mockBlueprint.get.mockImplementation((key: string, defaultValue: any) => key === 'stone.http.allowMethodOverride' ? true : defaultValue)
    vi.mocked(resolveRequestUrl).mockReturnValue(new URL('http://localhost/test'))
    vi.mocked(getProtocol).mockReturnValue('http')
    vi.mocked(proxyAddr).mockReturnValue('127.0.0.1')
    vi.mocked(proxyAddr.all).mockReturnValue(['127.0.0.1'])
    vi.mocked(isIpTrusted).mockReturnValue(vi.fn().mockReturnValue(true))
    vi.mocked(CookieCollection.create).mockReturnValue({} as any)

    mockContext.rawEvent.method = 'POST'
    mockContext.rawEvent.headers['content-type'] = 'application/json'
    ;(mockContext.rawEvent as any).body = { $method$: 'DELETE', name: 'x' }
    ;(mockContext.rawEvent as any).rawBody = Buffer.from('{"$method$":"DELETE","name":"x"}')

    await middleware.handle(mockContext, next)

    expect(mockContext.incomingEventBuilder?.addIf).toHaveBeenCalledWith('body', { $method$: 'DELETE', name: 'x' })
    expect(mockContext.incomingEventBuilder?.add).toHaveBeenCalledWith('metadata', { rawBody: '{"$method$":"DELETE","name":"x"}' })
    expect(mockContext.incomingEventBuilder?.add).toHaveBeenCalledWith('method', 'DELETE')
    expect(next).toHaveBeenCalledWith(mockContext)
  })

  it('leaves the method of a POST alone until the application turns the override on', async () => {
    vi.mocked(resolveRequestUrl).mockReturnValue(new URL('http://localhost/test'))
    vi.mocked(getProtocol).mockReturnValue('http')
    vi.mocked(proxyAddr).mockReturnValue('127.0.0.1')
    vi.mocked(proxyAddr.all).mockReturnValue(['127.0.0.1'])
    vi.mocked(isIpTrusted).mockReturnValue(vi.fn().mockReturnValue(true))
    vi.mocked(CookieCollection.create).mockReturnValue({} as any)

    mockContext.rawEvent.method = 'POST'
    mockContext.rawEvent.headers['content-type'] = 'application/json'
    ;(mockContext.rawEvent as any).rawBody = Buffer.from('{"$method$":"DELETE","name":"x"}')

    await middleware.handle(mockContext, next)

    expect(mockContext.incomingEventBuilder?.add).not.toHaveBeenCalledWith('method', 'DELETE')
  })

  describe('a request body', () => {
    beforeEach(() => {
      vi.mocked(resolveRequestUrl).mockReturnValue(new URL('http://localhost/test'))
      vi.mocked(getProtocol).mockReturnValue('http')
      vi.mocked(proxyAddr).mockReturnValue('127.0.0.1')
      vi.mocked(proxyAddr.all).mockReturnValue(['127.0.0.1'])
      vi.mocked(isIpTrusted).mockReturnValue(vi.fn().mockReturnValue(true))
      vi.mocked(CookieCollection.create).mockReturnValue({} as any)
      mockContext.rawEvent.method = 'POST'
    })

    it('is read from the bytes the framework kept, by the rule every HTTP adapter shares', async () => {
      mockContext.rawEvent.headers['content-type'] = 'application/vnd.api+json'
      ;(mockContext.rawEvent as any).body = '{"data":1}'
      ;(mockContext.rawEvent as any).rawBody = Buffer.from('{"data":1}')

      await middleware.handle(mockContext, next)

      expect(mockContext.incomingEventBuilder?.addIf).toHaveBeenCalledWith('body', { data: 1 })
    })

    it('is refused with a 400 when it is a JSON scalar', async () => {
      mockContext.rawEvent.headers['content-type'] = 'application/json'
      ;(mockContext.rawEvent as any).rawBody = Buffer.from('42')

      await expect(middleware.handle(mockContext, next)).rejects.toThrow(/only an object or an array is accepted/)
      expect(next).not.toHaveBeenCalled()
    })

    it('is refused with a 415 when it is multipart and nothing parses uploads, and the log says how to turn it on', async () => {
      const logger = { info: vi.fn() }
      middleware = new IncomingEventMiddleware({ blueprint: mockBlueprint, logger: logger as any })
      mockContext.rawEvent.headers['content-type'] = 'multipart/form-data; boundary=x'
      mockContext.rawEvent.headers['content-length'] = '5'
      ;(mockContext.rawEvent as any).rawBody = Buffer.from('--x--')

      const failure = await middleware.handle(mockContext, next).catch((error: any) => error)

      expect(failure.statusCode).toBe(415)
      expect(failure.expose).toBe(true)
      expect(failure.message).toMatch(/MetaFilesEventMiddleware/)
      expect(logger.info).toHaveBeenCalledWith(expect.stringContaining('MetaFilesEventMiddleware'))
      expect(next).not.toHaveBeenCalled()
    })

    it('is refused with a 415 without a logger as well', async () => {
      mockContext.rawEvent.headers['content-type'] = 'multipart/form-data; boundary=x'
      mockContext.rawEvent.headers['content-length'] = '5'

      await expect(middleware.handle(mockContext, next)).rejects.toThrow(/does not accept multipart/)
    })

    it('is left to the files middleware when the application registered it', async () => {
      mockBlueprint.get.mockImplementation((key: string, defaultValue: any) => key === 'stone.adapter.middleware' ? [MetaFilesEventMiddleware] : defaultValue)
      mockContext.rawEvent.headers['content-type'] = 'multipart/form-data; boundary=x'
      mockContext.rawEvent.headers['content-length'] = '5'
      ;(mockContext.rawEvent as any).rawBody = Buffer.from('--x--')

      await middleware.handle(mockContext, next)

      expect(mockContext.incomingEventBuilder?.addIf).toHaveBeenCalledWith('body', {})
      expect(mockContext.incomingEventBuilder?.add).toHaveBeenCalledWith('metadata', { rawBody: '--x--' })
      expect(next).toHaveBeenCalledWith(mockContext)
    })

    it('is left to a subclass of the files middleware as well', async () => {
      class MyFiles extends FilesEventMiddleware {}
      mockBlueprint.get.mockImplementation((key: string, defaultValue: any) => key === 'stone.adapter.middleware' ? [{ module: MyFiles, isClass: true }, { module: () => undefined }] : defaultValue)
      mockContext.rawEvent.headers['content-type'] = 'multipart/form-data; boundary=x'
      mockContext.rawEvent.headers['content-length'] = '5'

      await middleware.handle(mockContext, next)

      expect(mockContext.incomingEventBuilder?.addIf).toHaveBeenCalledWith('body', {})
      expect(mockContext.incomingEventBuilder?.add).toHaveBeenCalledWith('metadata', { rawBody: undefined })
    })
  })

  it('should extract URL correctly', () => {
    vi.mocked(getProtocol).mockImplementation((a, b, c, d) => 'http')
    vi.mocked(resolveRequestUrl).mockReturnValue(new URL('http://localhost/'))
    mockContext.rawEvent.url = undefined
    // @ts-expect-error
    mockContext.rawEvent.socket.remoteAddress = undefined
    // @ts-expect-error
    const url = middleware.extractUrl(mockContext.rawEvent, {
      trusted: [],
      trustedIp: [],
      untrustedIp: []
    })

    expect(url).toBeInstanceOf(URL)
    expect(url.toString()).toBe('http://localhost/')
    expect(resolveRequestUrl).toHaveBeenCalledWith(
      { ip: '', headers: mockContext.rawEvent.headers, target: undefined, encrypted: false },
      { trusted: [], trustedIp: [], untrustedIp: [] }
    )
  })

  it('should extract protocol correctly', () => {
    vi.mocked(getProtocol).mockImplementation((a, b, c, d) => 'http')
    // @ts-expect-error
    mockContext.rawEvent.socket.remoteAddress = undefined
    // @ts-expect-error
    const proto = middleware.getProtocol(mockContext.rawEvent, {
      trusted: [],
      trustedIp: [],
      untrustedIp: []
    })

    expect(proto).toBe('http')
  })

  it('should extract IP addresses correctly', () => {
    vi.mocked(proxyAddr.all).mockReturnValue(['127.0.0.1', '192.168.1.1'])
    vi.mocked(isIpTrusted).mockReturnValue(() => true)

    // @ts-expect-error
    const ips = middleware.extractIpAddresses(mockContext.rawEvent, {
      trusted: [],
      trustedIp: [],
      untrustedIp: []
    })

    expect(ips).toEqual(['192.168.1.1'])
    expect(proxyAddr.all).toHaveBeenCalled()
  })

  it('should retrieve proxy options from blueprint', () => {
    // @ts-expect-error
    const proxyOptions = middleware.getProxyOptions()

    expect(proxyOptions).toEqual({ trusted: [], trustedIp: [], untrustedIp: [] })
    expect(mockBlueprint.get).toHaveBeenCalledWith('stone.http.proxies', {
      trusted: [],
      trustedIp: [],
      untrustedIp: []
    })
  })

  it('should retrieve cookie options from blueprint', () => {
    // @ts-expect-error
    const cookieOptions = middleware.getCookieOptions()

    expect(cookieOptions).toEqual({})
    expect(mockBlueprint.get).toHaveBeenCalledWith('stone.http.cookie.options', {})
  })

  it('should retrieve cookie secret from blueprint', () => {
    mockBlueprint.get.mockImplementation((key: string) => {
      if (key === 'stone.http.cookie.secret') return 'secret'
      return 'defaultSecret'
    })

    // @ts-expect-error
    const secret = middleware.getCookieSecret()

    expect(secret).toBe('secret')
    expect(mockBlueprint.get).toHaveBeenCalledWith('stone.http.cookie.secret', 'defaultSecret')
  })
})
