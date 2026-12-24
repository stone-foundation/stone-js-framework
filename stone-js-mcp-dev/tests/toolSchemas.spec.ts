import { Client } from '@modelcontextprotocol/sdk/client/index.js'
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js'
import { McpDevError } from '../src/errors/McpDevError'
import { buildMcpServer } from '../src/McpDevServer'

/**
 * A tool declared in `stone.config.mjs` is plain data: nobody there imports a schema library to
 * describe an argument, so the natural `inputSchema` is a JSON Schema. These tests start the server the
 * way `stone mcp` does and speak the protocol to it, because the failure was the server not starting.
 */
const connect = async (tools: any[]): Promise<Client> => {
  const server = buildMcpServer({ tools, quiet: true }, () => {})
  const client = new Client({ name: 'test', version: '0' })
  const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair()

  await Promise.all([server.connect(serverTransport), client.connect(clientTransport)])

  return client
}

const textOf = (result: any): string => result.content.map((part: any) => part.text).join('')

const lookup = {
  name: 'lookup',
  description: 'Look something up.',
  inputSchema: {
    type: 'object',
    properties: {
      query: { type: 'string', description: 'What to look up' },
      limit: { type: 'integer', minimum: 1 }
    },
    required: ['query'],
    additionalProperties: false
  },
  handler: (args: Record<string, unknown>) => ({ got: args })
}

describe('a tool declared with a JSON Schema', () => {
  it('lets the server start, and announces the arguments with their descriptions', async () => {
    const client = await connect([lookup])

    const advertised: any = (await client.listTools()).tools.find((tool) => tool.name === 'lookup')?.inputSchema

    expect(advertised.properties.query).toMatchObject({ type: 'string', description: 'What to look up' })
    expect(advertised.properties.limit).toMatchObject({ type: 'integer', minimum: 1 })
    expect(advertised.required).toEqual(['query'])

    await client.close()
  })

  it('hands the handler the arguments the client sent', async () => {
    const client = await connect([lookup])

    const result = await client.callTool({ name: 'lookup', arguments: { query: 'blueprint', limit: 3 } })

    expect(JSON.parse(textOf(result))).toEqual({ got: { query: 'blueprint', limit: 3 } })

    await client.close()
  })

  it('refuses arguments the schema does not allow, before the handler runs', async () => {
    const calls: unknown[] = []
    const client = await connect([{ ...lookup, handler: (args: unknown) => { calls.push(args); return 'ran' } }])

    const missing: any = await client.callTool({ name: 'lookup', arguments: { limit: 3 } })
    const unknown: any = await client.callTool({ name: 'lookup', arguments: { query: 'x', other: true } })

    expect(missing.isError).toBe(true)
    expect(unknown.isError).toBe(true)
    expect(calls).toEqual([])

    await client.close()
  })

  it('reads a schema that names its properties without declaring a type', async () => {
    const client = await connect([{ ...lookup, inputSchema: { properties: { query: { type: 'string' } }, required: ['query'] } }])

    const advertised: any = (await client.listTools()).tools.find((tool) => tool.name === 'lookup')?.inputSchema

    expect(advertised.required).toEqual(['query'])

    await client.close()
  })

  it('names the tool when its schema cannot be read, instead of dying with the connection', () => {
    const unreadable = { ...lookup, inputSchema: { type: 'object', properties: { a: { $ref: '#/$defs/missing' } } } }

    expect(() => buildMcpServer({ tools: [unreadable], quiet: true }, () => {})).toThrow(McpDevError)
    expect(() => buildMcpServer({ tools: [unreadable], quiet: true }, () => {})).toThrow(/"lookup"/)
  })

  it('names the tool when its schema is neither a Zod shape nor a JSON Schema', () => {
    const nonsense = { ...lookup, inputSchema: { query: 'a string' } }

    expect(() => buildMcpServer({ tools: [nonsense], quiet: true }, () => {})).toThrow(McpDevError)
    expect(() => buildMcpServer({ tools: [nonsense], quiet: true }, () => {})).toThrow(/"lookup".*inputSchema/)
  })
})
