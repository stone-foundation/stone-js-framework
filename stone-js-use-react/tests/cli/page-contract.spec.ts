// @vitest-environment node
import { join } from 'node:path'
import { assertBuilt, build, cleanup, createProject, eventually, freePort, start, stop } from './helpers/mixedProject'

/**
 * What a page declares and what its `handle` returns, on a built server.
 *
 * Nothing is mocked: the CLI is the real `stone` binary of this workspace, the application is a
 * temporary project, it is built and started, and what is asserted is what a client receives and what
 * the server says.
 *
 * It needs the packages built (`pnpm build`).
 */
describe.skipIf(process.platform === 'win32')('a page of a built server', () => {
  beforeAll(assertBuilt)

  afterAll(cleanup)

  const pages = {
    // `headers` is an option of `@Page`, and was accepted and ignored.
    'app/pages/HeadersPage.tsx': `
      import { JSX } from 'react'
      import { Page, PageStatus } from '@stone-js/use-react'

      @Page('/headers', { headers: { 'X-From-Option': 'yes', 'X-Overridden': 'option' } })
      export class HeadersPage {
        @PageStatus(200, { 'X-Overridden': 'handler' })
        handle (): { n: number } { return { n: 1 } }

        render (): JSX.Element { return <main><h1>Headers page</h1></main> }
      }
    `,
    // A `data` key is how a handler hands the page its data, so the page gets the rows and not the object.
    'app/pages/RowsPage.tsx': `
      import { JSX } from 'react'
      import { Page } from '@stone-js/use-react'

      @Page('/rows')
      export class RowsPage {
        handle (): { data: string[], total: number } { return { data: ['a', 'b'], total: 2 } }

        render ({ data }: { data: string[] }): JSX.Element { return <main>{'rows:' + data.join(',')}</main> }
      }
    `,
    'app/pages/WholePage.tsx': `
      import { JSX } from 'react'
      import { Page } from '@stone-js/use-react'

      @Page('/whole')
      export class WholePage {
        handle (): { items: string[], total: number } { return { items: ['a', 'b'], total: 2 } }

        render ({ data }: { data: { items: string[], total: number } }): JSX.Element { return <main>{'total:' + data.total}</main> }
      }
    `
  }

  /** Build the project, start its server, and run the check against it. */
  const serving = async (check: (port: number, output: string[]) => Promise<void>): Promise<void> => {
    const dir = createProject({ files: pages })

    await build(dir)

    const port = await freePort()
    const { child, output } = start([join(dir, 'dist/server.mjs')], dir, { PORT: String(port) })

    try {
      await eventually('the built server to answer', async () => await fetch(`http://127.0.0.1:${port}/`).catch(() => undefined))
      await check(port, output)
    } finally {
      await stop(child)
    }
  }

  it('sends the headers its `@Page` options declare, which the handler can still override', async () => {
    await serving(async (port) => {
      const response = await fetch(`http://127.0.0.1:${port}/headers`)

      expect(response.status).toBe(200)
      expect(response.headers.get('x-from-option')).toBe('yes')
      expect(response.headers.get('x-overridden')).toBe('handler')
    })
  }, 240_000)

  it('keeps handing the page the `data` of a handler result, and says what is left behind', async () => {
    await serving(async (port, output) => {
      const response = await fetch(`http://127.0.0.1:${port}/rows`)

      expect(await response.text()).toContain('rows:a,b')

      // The unwrapping is the documented way a handler wraps its data, and `total` goes with the envelope:
      // a development server says so, naming the key, instead of dropping it without a word.
      await eventually('the server to name the dropped key', async () => output.join('').includes('total') ? true : undefined, 5_000)
      expect(output.join('')).toMatch(/\[@stone-js\/use-react-core\].*`total`/)
    })
  }, 240_000)

  it('says nothing about a handler result that is not wrapped: it reaches the page whole', async () => {
    await serving(async (port, output) => {
      const response = await fetch(`http://127.0.0.1:${port}/whole`)

      expect(await response.text()).toContain('total:2')
      expect(output.join('')).not.toContain('[@stone-js/use-react-core]')
    })
  }, 240_000)
})
