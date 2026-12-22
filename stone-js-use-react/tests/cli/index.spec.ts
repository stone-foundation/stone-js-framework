// @vitest-environment node
import { glob } from 'glob'
import { Pipeline } from '@stone-js/pipeline'
import { ReactBuilder } from '../../src/cli/ReactBuilder'
import reactPlugin, {
  REACT_TARGET,
  reactCliPlugin,
  hasReactViews,
  reactBuilderDefinition,
  SetReactBuilderMiddleware
} from '../../src/cli/index'

vi.mock('glob', () => ({ glob: { sync: vi.fn() } }))

vi.mock('@stone-js/filesystem', () => ({
  basePath: (path: string) => `/project/${path}`,
  buildPath: (path: string) => `/project/.stone/${path}`
}))

const blueprintWith = (values: Record<string, unknown> = {}): any => ({
  get: vi.fn((key: string, fallback?: unknown) => values[key] ?? fallback),
  set: vi.fn()
})

beforeEach(() => {
  vi.mocked(glob.sync).mockReset()
})

describe('hasReactViews', () => {
  it('says a project is a React application when it has views', () => {
    vi.mocked(glob.sync).mockReturnValue(['/project/app/pages/Home.tsx'])

    expect(hasReactViews(blueprintWith())).toBe(true)
  })

  it('says it is not when no view exists', () => {
    vi.mocked(glob.sync).mockReturnValue([])

    expect(hasReactViews(blueprintWith())).toBe(false)
  })

  it('looks where the project said its views are, and in app/ otherwise', () => {
    vi.mocked(glob.sync).mockReturnValue([])

    hasReactViews(blueprintWith({ 'stone.builder.input.views': 'src/screens/**/*.tsx' }))
    hasReactViews(blueprintWith())

    expect(glob.sync).toHaveBeenNthCalledWith(1, '/project/src/screens/**/*.tsx')
    expect(glob.sync).toHaveBeenNthCalledWith(2, '/project/app/**/*.{tsx,jsx,mjsx}')
  })
})

describe('the React build target', () => {
  it('is named react, and the dev server it launches owns hot reloading', () => {
    expect(reactBuilderDefinition.target).toBe(REACT_TARGET)
    expect(REACT_TARGET).toBe('react')
    expect(reactBuilderDefinition.devMode).toBe('self-hosted')
  })

  it('launches the generated dev server and preview server', () => {
    expect((reactBuilderDefinition.devEntry as () => string)()).toBe('/project/.stone/server.mjs')
    expect((reactBuilderDefinition.previewEntry as () => string)()).toBe('/project/.stone/preview.mjs')
  })

  it('matches exactly the projects that have views', () => {
    vi.mocked(glob.sync).mockReturnValue(['/project/app/Home.tsx'])
    expect(reactBuilderDefinition.match?.(blueprintWith(), {} as any)).toBe(true)

    vi.mocked(glob.sync).mockReturnValue([])
    expect(reactBuilderDefinition.match?.(blueprintWith(), {} as any)).toBe(false)
  })

  it('builds the application with a ReactBuilder holding the console context', () => {
    const context: any = { blueprint: blueprintWith() }

    const builder = reactBuilderDefinition.resolver(context)

    expect(builder).toBeInstanceOf(ReactBuilder)
    expect((builder as any).context).toBe(context)
  })
})

describe('SetReactBuilderMiddleware', () => {
  it('registers the target on the build blueprint, then lets the pipeline continue', async () => {
    const blueprint = blueprintWith()
    const next = vi.fn(async (context: any) => context.blueprint)

    const result = await SetReactBuilderMiddleware({ blueprint } as any, next)

    expect(blueprint.set).toHaveBeenCalledWith('stone.builder.builders.react', reactBuilderDefinition)
    expect(result).toBe(blueprint)
  })
})

describe('the React CLI plugin', () => {
  it('names itself after the package and says what it adds', () => {
    const plugin = reactCliPlugin()

    expect(plugin.name).toBe('@stone-js/use-react')
    expect(plugin.description).toMatch(/React build target/)
  })

  it('registers its target early in the config phase, through the pipeline', async () => {
    const [middleware] = reactCliPlugin().blueprintMiddleware ?? []
    const blueprint = blueprintWith()

    await Pipeline.create<any, any>().send({ blueprint }).through(middleware).then((context: any) => context.blueprint)

    expect(middleware.priority).toBe(4)
    expect(blueprint.set).toHaveBeenCalledWith('stone.builder.builders.react', reactBuilderDefinition)
  })

  it('is what auto-discovery reads: a ready instance as the default export', () => {
    expect(reactPlugin.name).toBe('@stone-js/use-react')
    expect(reactPlugin.blueprintMiddleware).toHaveLength(1)
  })
})
