import { spawn } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { vi } from 'vitest'
import { Client, ChatServer, startChat } from './support'

/**
 * The whole application, booted for real and talked to over real WebSockets.
 *
 * Nothing is mocked: `startChat()` starts the same `Application` and `ChatGateway` that `npm run dev`
 * runs, with the real Node WebSocket adapter on a free port, and the clients below are `ws` sockets
 * sending the three JSON frames of the wire protocol. If these pass, the chat works.
 */
describe('the chat room', () => {
  let chat: ChatServer

  beforeEach(async () => { chat = await startChat() })
  afterEach(async () => { await chat?.stop() })

  it('tells the room who joined, and how many are in it', async () => {
    const ana = await chat.connect()
    const anaId = await ana.join('room:general')
    expect(ana.frames.at(-1)).toEqual({ channel: 'room:general', event: 'presence', payload: { joined: anaId, online: 1 } })

    const bob = await chat.connect()
    const bobId = await bob.join('room:general')

    expect(bobId).not.toBe(anaId)
    const bobJoined = { channel: 'room:general', event: 'presence', payload: { joined: bobId, online: 2 } }
    await ana.waitFor((frame) => frame.payload.joined === bobId)
    expect(ana.frames).toContainEqual(bobJoined)
    expect(bob.frames).toContainEqual(bobJoined)
  })

  it('delivers a message to every member of the room, the sender included', async () => {
    const ana = await chat.connect()
    const bob = await chat.connect()
    await ana.join('room:general')
    await bob.join('room:general')

    ana.send('room:general', 'message', { from: 'ana', text: 'hello' })

    const message = { channel: 'room:general', event: 'message', payload: { from: 'ana', text: 'hello' } }
    await ana.waitFor((frame) => frame.event === 'message')
    await bob.waitFor((frame) => frame.event === 'message')
    expect(ana.frames.filter((frame) => frame.event === 'message')).toEqual([message])
    expect(bob.frames.filter((frame) => frame.event === 'message')).toEqual([message])
  })

  it('tells the room who left, with the count after they left', async () => {
    const ana = await chat.connect()
    const bob = await chat.connect()
    await ana.join('room:general')
    const bobId = await bob.join('room:general')
    await ana.waitFor((frame) => frame.payload.joined === bobId)

    await bob.close()

    const left = await ana.waitFor((frame) => frame.payload.left !== undefined)
    expect(left).toEqual({ channel: 'room:general', event: 'presence', payload: { left: bobId, online: 1 } })
  })

  it('announces a join on the channel that was joined, with that channel\'s own count', async () => {
    const ana = await chat.connect()
    const bob = await chat.connect()
    await ana.join('room:general')

    const bobId = await bob.join('room:dev')

    expect(bob.frames.at(-1)).toEqual({ channel: 'room:dev', event: 'presence', payload: { joined: bobId, online: 1 } })
    // Ana is in another room: a round trip in her own room proves nothing from room:dev reached her.
    ana.send('room:general', 'message', { from: 'ana', text: 'ping' })
    await ana.waitFor((frame) => frame.event === 'message')
    expect(ana.frames.filter((frame) => frame.channel === 'room:dev')).toEqual([])
  })

  it('says nothing to a socket that is connected but has not joined', async () => {
    const ana = await chat.connect()
    const lurker = await chat.connect()
    await ana.join('room:general')

    ana.send('room:general', 'message', { from: 'ana', text: 'anyone there?' })
    await ana.waitFor((frame) => frame.event === 'message')

    expect(lurker.frames).toEqual([])
  })

  it('keeps a message on its own channel: only the room hears it', async () => {
    const ana = await chat.connect()
    const carol = await chat.connect()
    await ana.join('room:general')
    await carol.join('room:dev')

    ana.send('room:general', 'message', { from: 'ana', text: 'for the room' })
    await ana.waitFor((frame) => frame.event === 'message')

    expect(carol.frames.filter((frame) => frame.event === 'message')).toEqual([])
  })

  it('ignores a frame that names no event: a message needs `event`, not `type`', async () => {
    const ana = await chat.connect()
    await ana.join('room:general')

    ana.sendRaw({ type: 'message', channel: 'room:general', payload: { from: 'ana', text: 'lost' } })
    ana.send('room:general', 'message', { from: 'ana', text: 'found' })
    await ana.waitFor((frame) => frame.event === 'message')

    expect(ana.frames.filter((frame) => frame.event === 'message').map((frame) => frame.payload.text)).toEqual(['found'])
  })
})

describe('the terminal client of the README (npm run chat)', () => {
  let chat: ChatServer

  beforeEach(async () => { chat = await startChat() })
  afterEach(async () => { await chat?.stop() })

  it('joins the room, prints what it hears and sends what is typed', async () => {
    const child = spawn(process.execPath, [fileURLToPath(new URL('../scripts/chat.mjs', import.meta.url)), 'ana'], { env: { ...process.env, CHAT_URL: chat.url } })
    let output = ''
    child.stdout.on('data', (chunk) => { output += String(chunk) })

    try {
      await vi.waitFor(() => { expect(output).toMatch(/\* conn_\d+ joined, 1 online/) })

      const bob: Client = await chat.connect()
      await bob.join('room:general')
      bob.send('room:general', 'message', { from: 'bob', text: 'hi ana' })
      await vi.waitFor(() => { expect(output).toContain('bob: hi ana') })

      child.stdin.write('hello bob\n')
      await bob.waitFor((frame) => frame.event === 'message' && frame.payload.from === 'ana')
      expect(bob.frames.find((frame) => frame.payload.from === 'ana')).toEqual({ channel: 'room:general', event: 'message', payload: { from: 'ana', text: 'hello bob' } })
    } finally {
      child.kill()
    }
  })
})
