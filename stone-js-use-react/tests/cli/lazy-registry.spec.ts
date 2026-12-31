// @vitest-environment node
import { jsx } from 'react/jsx-runtime'
import { renderToString } from 'react-dom/server'
import { IContainer } from '@stone-js/core'
import { generateImperativeLazyPages } from '../../src/cli/react-utils'
import {
  definePage,
  defineErrorPage,
  definePageLayout,
  resolveComponent,
  defineAdapterErrorPage,
  resolveLazyComponent
} from '@stone-js/use-react-core'

/**
 * What the lazy registry hands the runtime has to be what the eager registry hands it.
 *
 * Eager, a page is its blueprint's `handler.module`: the factory or the class the author wrote. Lazy,
 * the build writes a function that loads the view's file and returns something, and the runtime
 * treats that something exactly like the eager module. A function that returns the blueprint instead
 * (an object with a `stone` key, not a component) makes a page that renders to an empty element, with
 * no error.
 *
 * These cases run the function the build writes, against a module shaped like the real view file (its
 * exports), with the real `define*` helpers on one side and the runtime's own resolution on the other.
 */

/** The runtime never asks these tests' components for anything: no container is needed to build them. */
const container = {} as unknown as IContainer

/** The path the view file has in the registry, and the export that carries its blueprint. */
const VIEW = '../../app/pages/View.tsx'

/**
 * Evaluate what the build wrote as a module, against a registry holding a single view.
 *
 * @param source - What the build wrote in place of `module`.
 * @param view - The view file's exports.
 * @returns The loader the runtime will call.
 */
function loaderOf (source: unknown, view: Record<string, unknown>): () => Promise<unknown> {
  expect(typeof source, 'the lazy module has to be code the pages file can run').toBe('string')
  const modules = { [VIEW]: async () => view }
  return new Function('modules', `return (${String(source)})`)(modules)
}

/**
 * Render what the runtime resolves from a lazy meta, as it would for the current route.
 *
 * @param meta - The lazy meta the build produced.
 * @param view - The view file's exports.
 * @param props - What the runtime passes to the component.
 * @returns The markup.
 */
async function render (
  meta: Record<string, unknown>,
  view: Record<string, unknown>,
  props: Record<string, unknown> = {}
): Promise<string> {
  const resolved = await resolveLazyComponent({ ...meta, module: loaderOf(meta.module, view) } as any)
  const handler: any = await resolveComponent(container, resolved as any)
  return renderToString(jsx(handler.render.bind(handler), props))
}

describe('the lazy registry of an imperative view', () => {
  it('loads a page: the factory the eager registry would hold', async () => {
    const HomePage = (): any => ({ render: ({ data }: any) => jsx('main', { children: data.message }) })
    const view = { HomePage, HomePageBlueprint: definePage(HomePage, { path: '/', layout: 'shell' }) }
    const eager: any = (view.HomePageBlueprint as any).stone?.router?.definitions?.[0]

    const { definitions }: any = generateImperativeLazyPages(view.HomePageBlueprint as any, VIEW, 'HomePageBlueprint')

    expect(definitions).toHaveLength(1)
    expect(await loaderOf(definitions[0].handler.module, view)()).toBe(eager.handler.module)
    expect(definitions[0].handler).toMatchObject({ lazy: true, isComponent: true, isFactory: true, layout: 'shell' })
    expect(definitions[0]).toMatchObject({ path: '/', method: 'GET' })
    expect(await render(definitions[0].handler as any, view, { data: { message: 'rendered' } })).toContain('rendered')
  })

  it('loads a page whose factory is not exported: the blueprint is all the view has to export', async () => {
    const HomePage = (): any => ({ render: () => jsx('main', { children: 'private factory' }) })
    const view = { HomePageBlueprint: definePage(HomePage, { path: '/' }) }

    const { definitions }: any = generateImperativeLazyPages(view.HomePageBlueprint as any, VIEW, 'HomePageBlueprint')

    expect(await render(definitions[0].handler as any, view)).toContain('private factory')
  })

  it('loads a page written as a class', async () => {
    class HomePage { render (): any { return jsx('main', { children: 'class page' }) } }
    const view = { HomePage, HomePageBlueprint: definePage(HomePage, { path: '/', isClass: true }) }

    const { definitions }: any = generateImperativeLazyPages(view.HomePageBlueprint as any, VIEW, 'HomePageBlueprint')

    expect(await loaderOf(definitions[0].handler.module, view)()).toBe(HomePage)
    expect(definitions[0].handler).toMatchObject({ lazy: true, isClass: true })
  })

  it('loads each route of a blueprint with its own page', async () => {
    const First = (): any => ({ render: () => jsx('main', { children: 'first' }) })
    const Second = (): any => ({ render: () => jsx('main', { children: 'second' }) })
    const blueprint = {
      stone: {
        router: {
          definitions: [
            ...(definePage(First, { path: '/first' }) as any).stone?.router?.definitions ?? [],
            ...(definePage(Second, { path: '/second' }) as any).stone?.router?.definitions ?? []
          ]
        }
      }
    }

    const { definitions }: any = generateImperativeLazyPages(blueprint as any, VIEW, 'Routes')
    const view = { Routes: blueprint }

    expect(definitions.map(({ path }: any) => path)).toEqual(['/first', '/second'])
    expect(await loaderOf(definitions[0].handler.module, view)()).toBe(First)
    expect(await loaderOf(definitions[1].handler.module, view)()).toBe(Second)
  })

  it('loads a layout: the factory the eager registry would hold', async () => {
    const Shell = (): any => ({ render: ({ children }: any) => jsx('div', { children: ['layout-header', children] }) })
    const view = { Shell, ShellBlueprint: definePageLayout(Shell, { name: 'shell' }) }
    const eager: any = (view.ShellBlueprint as any).stone?.useReact?.layouts?.shell

    const { layouts } = generateImperativeLazyPages(view.ShellBlueprint as any, VIEW, 'ShellBlueprint')

    expect(Object.keys(layouts)).toEqual(['shell'])
    expect(await loaderOf(layouts.shell.module, view)()).toBe(eager.module)
    expect(layouts.shell).toMatchObject({ lazy: true, isFactory: true })
    expect(await render(layouts.shell as any, view, { children: 'inside' })).toContain('layout-header')
  })

  it('loads an error page under each name it serves', async () => {
    const Oops = (): any => ({ render: () => jsx('p', { children: 'oops' }) })
    const view = { OopsBlueprint: defineErrorPage(Oops, { error: ['NotFound', 'Forbidden'] }) }

    const { errorPages } = generateImperativeLazyPages(view.OopsBlueprint as any, VIEW, 'OopsBlueprint')

    expect(Object.keys(errorPages)).toEqual(['NotFound', 'Forbidden'])
    for (const name of ['NotFound', 'Forbidden']) {
      expect(await loaderOf(errorPages[name].module, view)()).toBe(Oops)
      expect(errorPages[name]).toMatchObject({ lazy: true, isFactory: true, error: name })
      expect(await render(errorPages[name] as any, view)).toContain('oops')
    }
  })

  it('loads an adapter error page: the factory the eager registry would hold', async () => {
    const Crash = (): any => ({ render: () => jsx('p', { children: 'crash' }) })
    const view = { CrashBlueprint: defineAdapterErrorPage(Crash, { error: 'default' }) }

    const { adapterErrorPages } = generateImperativeLazyPages(view.CrashBlueprint as any, VIEW, 'CrashBlueprint')

    expect(await loaderOf(adapterErrorPages.default.module, view)()).toBe(Crash)
    expect(adapterErrorPages.default).toMatchObject({ lazy: true, isFactory: true })
    expect(await render(adapterErrorPages.default as any, view)).toContain('crash')
  })
})
