import { CheckCommand, checkCommandOptions } from '../src/commands/CheckCommand'
import { previewCommandOptions, serveCommandOptions } from '@stone-js/cli'
import { DEV_COMMANDS, GENERATED_MODULE, generatedModule, mcpDevCliPlugin, SetMcpCommandsMiddleware } from '../src/cli'

const makeContext = (command: string): any => ({
  command,
  blueprint: { get: (_key: string, fallback: unknown) => fallback },
  writeFile: vi.fn((path: string) => `/base/.stone/tmp/${path}`),
  addModule: vi.fn(),
  addBlueprint: vi.fn()
})

describe('the MCP dev CLI plugin', () => {
  it('names itself, so a developer sees what participated in the build', () => {
    expect(mcpDevCliPlugin()).toEqual(expect.objectContaining({ name: '@stone-js/mcp-dev' }))
  })

  it('injects the publisher while a developer is working', async () => {
    // Introspection is a development concern, so the build decides it: the application never mentions
    // this module, and never depends on it.
    for (const command of DEV_COMMANDS) {
      const context = makeContext(command)

      await mcpDevCliPlugin().onPrepare?.(context)

      expect(context.writeFile).toHaveBeenCalledWith(GENERATED_MODULE, expect.stringContaining('publishAppContext'))
      expect(context.addModule).toHaveBeenCalledWith(`./${GENERATED_MODULE}`)
    }
  })

  it('names the development commands the way the CLI registers them, which is what a plugin is handed', () => {
    // `stone dev` and `stone p` are aliases: the CLI hands plugins `serve` and `preview`, so a list of
    // typed words would never match them. Read from the CLI itself, so the two cannot drift apart.
    expect(DEV_COMMANDS).toEqual([serveCommandOptions.name, previewCommandOptions.name])
  })

  it('injects nothing into a production build', async () => {
    // The one property that matters most: a shipped artifact carries none of this.
    const context = makeContext('build')

    await mcpDevCliPlugin().onPrepare?.(context)

    expect(context.writeFile).not.toHaveBeenCalled()
    expect(context.addModule).not.toHaveBeenCalled()
  })

  it('lets a failure of the build reach the step that runs the hook, which awaits it', async () => {
    const context = makeContext('serve')
    context.writeFile = vi.fn(() => { throw new Error('disk full') })

    // The CLI awaits every hook inside an async step: whether the hook is synchronous or not, a throw
    // in it is a rejection of that step, never an exception that escapes it.
    const step = async (): Promise<void> => { await mcpDevCliPlugin().onPrepare?.(context) }

    await expect(step()).rejects.toThrow('disk full')
  })

  it('injects a hook that publishes, and restates nothing', () => {
    // The redaction rules and the file format stay in the package; the generated module only wires
    // them into the app that is running.
    const source = generatedModule()

    expect(source).toContain("import { publishAppContext } from '@stone-js/mcp-dev'")
    expect(source).toContain('onStart:')
    expect(source).toContain('export const mcpDevContextBlueprint')
  })
})

describe('turning it off', () => {
  it('injects nothing when the project opts out', async () => {
    // Presence is a build decision, so opting out means nothing is generated at all — not code that
    // ships and then decides not to run.
    const context = makeContext('dev')
    context.blueprint = { get: (_key: string, _fallback: unknown) => false }

    await mcpDevCliPlugin().onPrepare?.(context)

    expect(context.writeFile).not.toHaveBeenCalled()
  })
})

describe('the command the plugin contributes', () => {
  it('registers `stone mcp` on the console platform', async () => {
    // Contributed by the build, not by the application: an app should not have to declare a
    // development tool to get one.
    const added: any[] = []
    const blueprint: any = {
      get: () => 'node_console',
      add: (key: string, value: unknown[]) => { added.push([key, value]) }
    }

    await SetMcpCommandsMiddleware({ blueprint } as any, async () => blueprint)

    expect(added[0][0]).toBe('stone.adapter.commands')
    expect(added[0][1][0]).toEqual(expect.objectContaining({ isClass: true }))
  })

  it('registers `stone check` beside it, as a class the console can resolve', async () => {
    const added: any[] = []
    const blueprint: any = { get: () => 'node_console', add: (key: string, value: unknown[]) => { added.push([key, value]) } }

    await SetMcpCommandsMiddleware({ blueprint } as any, async () => blueprint)

    expect(added[0][1].map((command: any) => command.options.name)).toEqual(['mcp', 'check'])
    expect(added[0][1][1]).toEqual({ options: checkCommandOptions, isClass: true, module: CheckCommand })
  })

  it('registers nothing on any other platform', async () => {
    const blueprint: any = { get: () => 'node_http', add: vi.fn() }

    await SetMcpCommandsMiddleware({ blueprint } as any, async () => blueprint)

    expect(blueprint.add).not.toHaveBeenCalled()
  })

  it('declares that middleware on the plugin itself', () => {
    expect(mcpDevCliPlugin().blueprintMiddleware).toEqual([
      { module: SetMcpCommandsMiddleware, priority: 5 }
    ])
  })
})
