import { Kernel } from '../../src/Kernel'
import { Config } from '@stone-js/config'
import { Logger } from '../../src/logger/Logger'
import { Container } from '@stone-js/service-container'
import { EventEmitter } from '../../src/events/EventEmitter'
import { IncomingEvent } from '../../src/events/IncomingEvent'
import { OutgoingResponse } from '../../src/events/OutgoingResponse'

/**
 * A handler may answer with a bare value (it becomes the content) or with response options
 * (`{ statusCode, content }`). The kernel tells them apart by the presence of a status code, and
 * `0` is a status code: the console platform answers with an exit code, and a successful command
 * exits with `0`. A `0` that read as "no status code" sent the whole object out as the content.
 *
 * Everything here goes through a real kernel, a real container and a real event, with the same
 * response resolver the console platform installs (`stone.kernel.responseResolver`).
 */

class TestEvent extends IncomingEvent {
  static create (): TestEvent {
    return new TestEvent({ source: { platform: 'test', rawEvent: '', rawContext: '' } })
  }
}

/** The resolver the console platform installs: a status code the answer does not carry is `0`. */
const consoleResolver = async (options: any): Promise<OutgoingResponse> => OutgoingResponse.create({ statusCode: 0, ...options })

/** The resolver an HTTP platform installs: a status code the answer does not carry is `200`. */
const httpResolver = async (options: any): Promise<OutgoingResponse> => OutgoingResponse.create({ statusCode: 200, ...options })

async function answerWith (returned: unknown, resolver = consoleResolver): Promise<OutgoingResponse> {
  const blueprint = Config.create()
  blueprint.set('stone.kernel.eventHandler', () => returned)
  blueprint.set('stone.kernel.responseResolver', resolver)
  Logger.init(blueprint)

  const kernel = Kernel.create<TestEvent, OutgoingResponse>({
    blueprint,
    container: Container.create(),
    eventEmitter: EventEmitter.create()
  })

  await kernel.onInit()
  return await kernel.handle(TestEvent.create())
}

describe('a handler that answers with response options', () => {
  it('keeps a status code of 0 and the content next to it', async () => {
    const response = await answerWith({ statusCode: 0, content: 'ok' })

    expect(response.statusCode).toBe(0)
    expect(response.content).toBe('ok')
  })

  it.each([
    ['an empty string', ''],
    ['false', false],
    ['zero', 0],
    ['a string', 'ok'],
    ['an object', { id: 7 }]
  ])('keeps the content when it is %s, whether the status code is 0 or 204', async (_, content) => {
    for (const statusCode of [0, 204]) {
      const response = await answerWith({ statusCode, content })

      expect(response.statusCode).toBe(statusCode)
      expect(response.content).toStrictEqual(content)
    }
  })

  it('answers with a status code of 0 and no content when the options carry no content', async () => {
    const response = await answerWith({ statusCode: 0 })

    expect(response.statusCode).toBe(0)
    expect(response.content).toBeUndefined()
  })

  it('does not turn a 0 into the default status code of the platform', async () => {
    const response = await answerWith({ statusCode: 0, content: 'ok' }, httpResolver)

    expect(response.statusCode).toBe(0)
  })
})

describe('a handler that answers with a bare value', () => {
  it('sends the value as the content and lets the platform choose the status code', async () => {
    const response = await answerWith({ id: 7, name: 'Stone' }, httpResolver)

    expect(response.statusCode).toBe(200)
    expect(response.content).toStrictEqual({ id: 7, name: 'Stone' })
  })

  it.each([
    ['an empty string', ''],
    ['false', false],
    ['null', null]
  ])('keeps an object whose statusCode is %s as the content: it is not a status code', async (_, statusCode) => {
    const returned = { statusCode, label: 'not a response' }
    const response = await answerWith(returned, httpResolver)

    expect(response.statusCode).toBe(200)
    expect(response.content).toStrictEqual(returned)
  })

  it('sends a string, a number and an array as the content', async () => {
    expect((await answerWith('done')).content).toBe('done')
    expect((await answerWith(42)).content).toBe(42)
    expect((await answerWith([1, 2])).content).toStrictEqual([1, 2])
  })
})
