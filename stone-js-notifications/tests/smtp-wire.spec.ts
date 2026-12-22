import { createServer, type Server } from 'node:net'
import { SmtpChannel } from '../src/channels/SmtpChannel'
import { RenderedNotification } from '../src/declarations'

/**
 * The other channel tests stand a double in for `nodemailer`, which proves how this package treats an
 * answer and nothing about whether the real library still gives the answer it is read for. These
 * talk to the real one over a real socket, so a nodemailer release that renamed `messageId` or
 * `responseCode`, or stopped sending the message, fails here rather than in somebody's retry queue.
 */

const message: RenderedNotification = {
  template: 'guardianship.consent_needed',
  params: {},
  subject: 'Your consent is needed',
  body: 'Please confirm.',
  locale: 'en'
}

interface FakeSmtp {
  port: number
  received: string[]
  close: () => Promise<void>
}

/** A minimal SMTP server: accepts everything, except what `refuseSender` answers instead. */
async function smtpServer (refuseSender?: string): Promise<FakeSmtp> {
  const received: string[] = []

  const server: Server = createServer((socket) => {
    let inData = false
    let buffer = ''
    socket.write('220 localhost ESMTP ready\r\n')

    socket.on('data', (chunk) => {
      buffer += chunk.toString()
      let end = buffer.indexOf('\r\n')

      while (end !== -1) {
        const line = buffer.slice(0, end)
        buffer = buffer.slice(end + 2)
        end = buffer.indexOf('\r\n')

        if (inData) {
          if (line === '.') {
            inData = false
            socket.write('250 2.0.0 Ok: queued as wire-test\r\n')
          } else {
            received.push(line)
          }
        } else if (/^(EHLO|HELO)/i.test(line)) {
          socket.write('250 localhost\r\n')
        } else if (/^MAIL FROM/i.test(line)) {
          socket.write(refuseSender !== undefined ? `${refuseSender}\r\n` : '250 2.1.0 Ok\r\n')
        } else if (/^RCPT TO/i.test(line)) {
          received.push(line)
          socket.write('250 2.1.5 Ok\r\n')
        } else if (/^DATA/i.test(line)) {
          inData = true
          socket.write('354 End data with <CR><LF>.<CR><LF>\r\n')
        } else if (/^QUIT/i.test(line)) {
          socket.end('221 Bye\r\n')
        } else {
          socket.write('250 Ok\r\n')
        }
      }
    })
  })

  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve))
  const address = server.address()
  const port = typeof address === 'object' && address !== null ? address.port : 0

  return {
    port,
    received,
    close: async () => await new Promise<void>((resolve) => server.close(() => resolve()))
  }
}

const channelFor = (port: number): SmtpChannel =>
  SmtpChannel.create({
    name: 'smtp',
    from: 'noreply@x.test',
    transport: { host: '127.0.0.1', port, secure: false, ignoreTLS: true }
  })

describe('the SMTP channel against the real nodemailer', () => {
  let smtp: FakeSmtp | undefined

  afterEach(async () => {
    await smtp?.close()
    smtp = undefined
  })

  it('hands the message to a server and reports the id the library gave it', async () => {
    smtp = await smtpServer()

    const outcome = await channelFor(smtp.port).send(message, { email: 'parent@x.test' })

    expect(outcome).toMatchObject({ status: 'sent' })
    expect((outcome as any).id).toMatch(/^<.+@.+>$/)
    // What reached the wire is the message, to the person, not just a successful call.
    expect(smtp.received).toContain('RCPT TO:<parent@x.test>')
    expect(smtp.received).toContain('Subject: Your consent is needed')
    expect(smtp.received).toContain('Please confirm.')
  })

  it('does not retry a sender or address the server refused for good (5xx)', async () => {
    smtp = await smtpServer('550 5.1.1 Mailbox unavailable')

    await expect(channelFor(smtp.port).send(message, { email: 'parent@x.test' })).resolves.toMatchObject({
      status: 'failed',
      retryable: false,
      reason: expect.stringContaining('Mailbox unavailable')
    })
  })

  it('retries what the server asked to try again later (4xx)', async () => {
    smtp = await smtpServer('451 4.3.0 Try again later')

    await expect(channelFor(smtp.port).send(message, { email: 'parent@x.test' })).resolves.toMatchObject({
      status: 'failed',
      retryable: true,
      reason: expect.stringContaining('Try again later')
    })
  })

  it('retries when nothing is listening at all', async () => {
    smtp = await smtpServer()
    const { port } = smtp
    await smtp.close()
    smtp = undefined

    await expect(channelFor(port).send(message, { email: 'parent@x.test' })).resolves.toMatchObject({
      status: 'failed',
      retryable: true
    })
  })
})
