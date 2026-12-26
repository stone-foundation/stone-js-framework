import net, { AddressInfo } from 'node:net'
import { Server } from 'node:http'
import { defineStoneApp, StoneFactory } from '@stone-js/core'
import { httpCoreBlueprint, jsonHttpResponse } from '@stone-js/http-core'
import { NODE_HTTP_PLATFORM } from '../src/constants'
import { nodeHttpAdapterBlueprint } from '../src/options/NodeHttpAdapterBlueprint'

/**
 * A real server, a real socket. `fetch` and `http.request` refuse to send a Host header that is not a
 * host, which is the whole point here, so the request is written by hand.
 */
const request = async (port: number, host: string): Promise<{ status: number, body: string }> => {
  return await new Promise((resolve, reject) => {
    let raw = ''
    const socket = net.connect(port, '127.0.0.1', () => {
      socket.write(`GET /hello HTTP/1.1\r\nHost: ${host}\r\nConnection: close\r\n\r\n`)
    })
    socket.on('data', (chunk) => { raw += String(chunk) })
    socket.on('error', reject)
    socket.on('close', () => {
      resolve({ status: Number(/^HTTP\/1\.1 (\d{3})/.exec(raw)?.[1]), body: raw.split('\r\n\r\n')[1] ?? '' })
    })
  })
}

describe('a Host header that is not a host', () => {
  it('answers 400 without running any handler, and a valid Host still answers 200', async () => {
    const handled: string[] = []

    // The blueprint of the adapter, listening on a free loopback port.
    const adapter = {
      stone: { adapters: [{ ...nodeHttpAdapterBlueprint.stone.adapters[0], url: 'http://127.0.0.1:0' }] }
    }
    const Application = defineStoneApp(
      (event: any) => { handled.push(String(event.host)); return jsonHttpResponse({ hello: 'world' }, 200) },
      { adapter: { platform: NODE_HTTP_PLATFORM } },
      [httpCoreBlueprint, adapter as any]
    )
    const server = await StoneFactory.create({ modules: [Application] }).run<Server>()
    const { port } = server.address() as AddressInfo

    try {
      // What a client really sends: a name, a name and a port, an IPv6 literal, any case.
      for (const host of [`localhost:${port}`, 'LOCALHOST', 'Sub.Example.COM', `[::1]:${port}`, '[2001:db8::1]', '127.0.0.1']) {
        const { status, body } = await request(port, host)
        expect.soft({ host, status }).toEqual({ host, status: 200 })
        expect.soft(body).toContain('hello')
      }

      expect(handled).toHaveLength(6)
      handled.length = 0

      // What is not a host: a space, a lone bracket, an empty value, a path, credentials, a query.
      for (const host of ['ex ample', '[', 'a b:80', '', 'evil.com/path', 'user@evil.com', 'example.com:abc', 'evil.com?x=1']) {
        expect.soft(await request(port, host), `Host: ${JSON.stringify(host)}`).toMatchObject({ status: 400 })
      }

      // Not one of them reached the application.
      expect(handled).toEqual([])
    } finally {
      await new Promise<void>((resolve) => { server.closeAllConnections(); server.close(() => resolve()) })
    }
  })
})
