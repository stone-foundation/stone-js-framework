// @vitest-environment jsdom
import { act } from 'react'
import { createRoot, Root } from 'react-dom/client'
import { IContainer } from '@stone-js/core'
import { NewTask, Task } from '../app/schemas'
import { NewTaskForm } from '../frontend/NewTaskForm'
import { EventHandler, Get } from '@stone-js/router'
import { StoneContext, StoneContextType, ReactIncomingEvent } from '@stone-js/use-react'
import { createTestApp, discoverAppModules, TestClient } from '@stone-js/testing'
import { makeIncomingHttpEvent } from '@stone-js/testing/http'

/**
 * The form from the article, rendered in a DOM and wired to the real application.
 *
 * Two things here are real: the container (the `validator` service the form resolves comes from the
 * application's own `@Validation()` module, handed over by a probe route) and the API (the form's
 * POST is dispatched through the kernel, the same one `tasks.spec.ts` asks). Only the network is
 * replaced, because jsdom has no server to call.
 */

/** A route that hands the test the container and the event a real request was given. */
let captured: { container: IContainer, event: ReactIncomingEvent } | undefined

@EventHandler('/__probe')
class ContainerProbe {
  constructor (private readonly services: { container: IContainer }) {}

  @Get('/')
  read (event: ReactIncomingEvent): { ok: boolean } {
    captured = { container: this.services.container, event }
    return { ok: true }
  }
}

/** `fetch`, answered by the application instead of a socket. */
function fetchFrom (app: TestClient): typeof fetch {
  return (async (url: string, init: RequestInit) => {
    const response = await app.send(makeIncomingHttpEvent({ method: init.method, url, body: JSON.parse(String(init.body)) }))
    return new Response(JSON.stringify(response.json()), { status: response.statusCode, headers: { 'content-type': 'application/json' } })
  }) as typeof fetch
}

describe('NewTaskForm', () => {
  let app: TestClient
  let root: Root
  let host: HTMLDivElement
  const created: Task[] = []

  const render = async (): Promise<void> => {
    await act(async () => {
      root.render(
        <StoneContext.Provider value={{ ...(captured as StoneContextType), data: undefined }}>
          <NewTaskForm onCreated={(task) => created.push(task)} />
        </StoneContext.Provider>
      )
    })
  }

  const field = (): HTMLInputElement => host.querySelector('input') as HTMLInputElement

  const submit = async (title: string): Promise<void> => {
    field().value = title
    await act(async () => { (host.querySelector('form') as HTMLFormElement).dispatchEvent(new Event('submit', { bubbles: true, cancelable: true })) })
  }

  const alerts = (): string[] => Array.from(host.querySelectorAll('[role=alert]')).map((node) => node.textContent ?? '')

  beforeEach(async () => {
    ;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
    created.length = 0
    app = await createTestApp({ modules: [...await discoverAppModules(), ContainerProbe] })
    await app.send(makeIncomingHttpEvent({ method: 'GET', url: '/__probe' }))
    host = document.createElement('div')
    document.body.appendChild(host)
    root = createRoot(host)
    await render()
  })

  afterEach(async () => {
    await act(async () => { root.unmount() })
    host.remove()
    vi.unstubAllGlobals()
  })

  it('resolves the validator the application registered', () => {
    expect(captured?.container.make('validator')).toBeDefined()
  })

  it('shows the schema\'s own message and sends nothing for an empty title', async () => {
    const fetchSpy = vi.fn(fetchFrom(app))
    vi.stubGlobal('fetch', fetchSpy)
    const expected = NewTask.safeParse({ title: '' }).error?.issues[0].message

    await submit('')

    expect(alerts()).toEqual([expected])
    expect(fetchSpy).not.toHaveBeenCalled()
  })

  it('sends a value the API accepts, then reports the created task and clears the field', async () => {
    vi.stubGlobal('fetch', fetchFrom(app))

    await submit('Written by the form')

    expect(alerts()).toEqual([])
    expect(created).toEqual([{ id: expect.any(Number), title: 'Written by the form', done: false }])
    expect(field().value).toBe('')

    const listed = (await app.send(makeIncomingHttpEvent({ method: 'GET', url: '/tasks' }))).json<Task[]>()
    expect(listed.map(({ title }) => title)).toContain('Written by the form')
  })

  it('says so when the server refuses the task', async () => {
    // The network is what is replaced here: a server that answers 503.
    vi.stubGlobal('fetch', async () => new Response('{}', { status: 503 }))

    await submit('Refused')

    expect(alerts()).toEqual(['The server refused the task.'])
    expect(created).toEqual([])
    expect(field().value).toBe('Refused')
  })

  it('says so when the server cannot be reached', async () => {
    vi.stubGlobal('fetch', async () => { throw new TypeError('Failed to fetch') })

    await submit('Offline')

    expect(alerts()).toEqual(['The server could not be reached.'])
    expect(created).toEqual([])
  })
})
