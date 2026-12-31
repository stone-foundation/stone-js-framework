import { initMcpJson } from '../src/mcpJson'
import { McpDevError } from '../src/errors/McpDevError'
import { startMcpDevServer } from '../src/McpDevServer'
import { McpCommand, mcpCommandOptions } from '../src/commands/McpCommand'

vi.mock('../src/McpDevServer', () => ({ startMcpDevServer: vi.fn(async () => {}) }))
vi.mock('../src/mcpJson', () => ({ initMcpJson: vi.fn(() => ({ file: '/proj/.mcp.json', changed: true })) }))

const makeContainer = (config: Record<string, unknown> = {}): any => {
  const store: Record<string, unknown> = { 'stone.builder.mcpDev': config }
  const blueprint = { get: vi.fn((k: string, fb: unknown) => (k in store ? store[k] : fb)) }
  return { make: vi.fn(() => blueprint), blueprint }
}

describe('McpCommand', () => {
  beforeEach(() => vi.clearAllMocks())

  it('throws when no container is provided', () => {
    expect(() => new McpCommand(undefined as any)).toThrow(McpDevError)
  })

  it('declares the --init, --name and --quiet options', () => {
    const option = vi.fn().mockReturnThis()
    mcpCommandOptions.options?.({ option } as any)
    expect(option).toHaveBeenCalledWith('init', expect.any(Object))
    expect(option).toHaveBeenCalledWith('name', expect.any(Object))
    expect(option).toHaveBeenCalledWith('quiet', expect.any(Object))
  })

  it('declares that it reserves stdout, because stdout carries the protocol', () => {
    expect(mcpCommandOptions.reservesStdout).toBe(true)
  })

  it('with --init writes .mcp.json and does NOT start the server', async () => {
    const spy = vi.spyOn(process.stderr, 'write').mockImplementation(() => true)
    const container = makeContainer()
    const event = { getMetadataValue: vi.fn((k: string, fb: unknown) => (k === 'init' ? true : fb)) } as any

    await new McpCommand(container).handle(event)

    expect(initMcpJson).toHaveBeenCalled()
    expect(spy).toHaveBeenCalledWith(expect.stringContaining('registered this server'))
    expect(startMcpDevServer).not.toHaveBeenCalled()
    spy.mockRestore()
  })

  it('reads the server name and quiet flag from the application\'s configuration when no flag is given', async () => {
    const container = makeContainer({ name: 'from-config', quiet: true })
    const event = { getMetadataValue: vi.fn((_k: string, fb: unknown) => fb) } as any

    await new McpCommand(container).handle(event)

    expect((startMcpDevServer as any).mock.calls[0][0]).toMatchObject({ name: 'from-config', quiet: true })
  })

  it('starts with the defaults when the application configures nothing', async () => {
    const container = makeContainer({})
    const event = { getMetadataValue: vi.fn((_k: string, fb: unknown) => fb) } as any

    await new McpCommand(container).handle(event)

    const arg = (startMcpDevServer as any).mock.calls[0][0]
    expect(arg.quiet).toBe(false)
    expect(arg.name).toBeUndefined()
    expect(arg.tools.every((t: any) => t.name.startsWith('stone_'))).toBe(true)
  })

  it('offers the agent stone_check beside the introspection tools, and before the application\'s own', async () => {
    const own = { name: 'own_tool', handler: () => 'x' }
    const container = makeContainer({ tools: [own] })
    const event = { getMetadataValue: vi.fn((_k: string, fb: unknown) => fb) } as any

    await new McpCommand(container).handle(event)

    const names = (startMcpDevServer as any).mock.calls[0][0].tools.map((t: any) => t.name)
    expect(names).toContain('stone_check')
    expect(names.indexOf('stone_check')).toBeLessThan(names.indexOf('own_tool'))
    expect(names.filter((name: string) => name === 'stone_check')).toHaveLength(1)
  })

  it('with --init says so when .mcp.json already registers the server', async () => {
    const spy = vi.spyOn(process.stderr, 'write').mockImplementation(() => true)
    ;(initMcpJson as any).mockReturnValueOnce({ file: '/proj/.mcp.json', changed: false })
    const event = { getMetadataValue: vi.fn((k: string, fb: unknown) => (k === 'init' ? true : fb)) } as any

    await new McpCommand(makeContainer()).handle(event)

    expect(spy).toHaveBeenCalledWith(expect.stringContaining('already registers this server'))
    spy.mockRestore()
  })

  it('starts the server with introspection + user tools and the resolved flags', async () => {
    const container = makeContainer({ name: 'cfg', quiet: false, tools: [{ name: 'mine', handler: () => 'ok' }] })
    const event = { getMetadataValue: vi.fn((k: string, fb: unknown) => (k === 'name' ? 'flag-name' : fb)) } as any

    await new McpCommand(container).handle(event)

    expect(container.make).toHaveBeenCalledWith('blueprint')
    const arg = (startMcpDevServer as any).mock.calls[0][0]
    expect(arg.name).toBe('flag-name')
    expect(arg.quiet).toBe(false)
    expect(arg.tools.some((t: any) => t.name === 'stone_routes')).toBe(true)
    expect(arg.tools.some((t: any) => t.name === 'mine')).toBe(true)
  })
})
