import { render } from '@testing-library/react'
import * as published from '../dist/index.js'

/**
 * What an application gets when it imports the package: the built entry point, not the sources.
 *
 * The unit specs import each component from `src/`, so they stayed green while the build left the
 * three components out: the bundle took only `.ts` files, and `StoneClient`, `StonePage` and
 * `StoneServer` were types in `index.d.ts` and `undefined` at run time. An application that wrote
 * `<StoneClient>` compiled and then failed on its first render.
 *
 * It needs the package built (`pnpm build`).
 */
describe('@stone-js/use-react-core, as published', () => {
  it.each(['StoneClient', 'StonePage', 'StoneServer'] as const)('exports %s as a component', (name) => {
    expect(typeof published[name]).toBe('function')
  })

  it('renders a published component', () => {
    const { container } = render(<published.StonePage context={{} as any}><p>inside a page</p></published.StonePage>)

    expect(container.innerHTML).toBe('<p>inside a page</p>')
  })
})
