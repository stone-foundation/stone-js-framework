import { PostToConnectionCommand } from '@aws-sdk/client-apigatewaymanagementapi'
import { Provider, StoneApp, stoneApp, type IncomingEvent } from '@stone-js/core'
import {
  OnConnect,
  OnDisconnect,
  OnEvent,
  OnMessage,
  Realtime,
  RealtimeGateway,
  RealtimeManager,
  connectionOf,
  type Connection
} from '@stone-js/realtime'
import { AwsApiGatewayWs } from '../../src/decorators/AwsApiGatewayWs'
import { DynamoDbConnectionStore } from '../../src/drivers/DynamoDbConnectionStore'
import { ApiGatewayManagementClient } from '../../src/ApiGatewayManagementClient'
import { AwsApiGatewayWsBroadcaster } from '../../src/AwsApiGatewayWsBroadcaster'
import { type AwsApiGatewayWsEvent, type AwsApiGatewayWsHandlerFunction, type DynamoDocumentClient } from '../../src/declarations'

/** The method decorators are typed with the legacy signature; they are applied here the way the language does. */
type MethodDecoration = (target: Function, context: ClassMethodDecoratorContext) => void
const onConnect = OnConnect() as unknown as MethodDecoration
const onDisconnect = OnDisconnect() as unknown as MethodDecoration
const onFrame = OnMessage() as unknown as MethodDecoration
const onMessage = OnEvent('room:1', 'message') as unknown as MethodDecoration

const DOMAIN = 'abc123.execute-api.us-east-1.amazonaws.com'
const ENDPOINT = `https://${DOMAIN}/prod`

/**
 * The DynamoDB table every Lambda container shares, as the AWS SDK's document client sees it: items
 * keyed by `pk` and `sk`, read back by `pk`. It is the one thing that survives between invocations,
 * which is the point: it stands for the network, so the real store runs on top of it.
 */
class Table implements DynamoDocumentClient {
  readonly items = new Map<string, Record<string, unknown>>()

  async put ({ Item }: Record<string, any>): Promise<void> { this.items.set(`${String(Item.pk)}|${String(Item.sk)}`, Item) }

  async delete ({ Key }: Record<string, any>): Promise<void> { this.items.delete(`${String(Key.pk)}|${String(Key.sk)}`) }

  async query ({ ExpressionAttributeValues }: Record<string, any>): Promise<{ Items: Array<Record<string, unknown>> }> {
    return { Items: [...this.items.values()].filter((item) => item.pk === ExpressionAttributeValues[':pk']) }
  }

  /** The connection ids filed on a channel. */
  membersOf (channel: string): string[] {
    return [...this.items.values()].filter((item) => item.pk === `CHAN#${channel}`).map((item) => String(item.sk).slice('CONN#'.length)).sort()
  }

  /** The connection ids the table knows, whether or not they joined a channel. */
  connections (): string[] {
    return [...this.items.values()].filter((item) => item.sk === 'META').map((item) => String(item.pk).slice('CONN#'.length)).sort()
  }
}

/** What reached the API Gateway Management API: the one place a message to a socket can be observed. */
interface Posted { endpoint: string, connectionId: string, data: string }

let table: Table
let posted: Posted[]
let seen: Array<{ key: string, connection: Connection | undefined }>

/** The Management API client of the AWS SDK, answering for an endpoint: it takes the real `PostToConnectionCommand`. */
const managementApi = (endpoint: string): { send: (command: PostToConnectionCommand) => Promise<void> } => ({
  send: async (command) => { posted.push({ endpoint, connectionId: command.input.ConnectionId as string, data: String(command.input.Data) }) }
})

/**
 * The provider the README tells an application to write: it registers the serverless broadcaster, over
 * the shared table, as the realtime default. It runs every time the kernel initializes, like any provider.
 */
@Provider()
class AwsApiGatewayWsRealtimeProvider {
  register (): void {
    RealtimeManager.getInstance()
      ?.register('apigw-ws', AwsApiGatewayWsBroadcaster.create({
        store: DynamoDbConnectionStore.create({ client: table }),
        management: (endpoint) => ApiGatewayManagementClient.create({ endpoint, client: managementApi(endpoint) })
      }))
      .setDefaultConnection('apigw-ws')
  }
}

/**
 * A gateway that answers a message by broadcasting it to the room. It asks the manager for the
 * broadcaster when it answers, not when it is built: the key-router builds a gateway while the providers
 * register, before the provider above has made `apigw-ws` the default.
 */
@RealtimeGateway()
class Chat {
  private readonly manager: RealtimeManager

  constructor ({ realtimeManager }: { realtimeManager: RealtimeManager }) {
    this.manager = realtimeManager
  }

  @onConnect
  welcome (_payload: unknown, event: IncomingEvent): void {
    seen.push({ key: 'connect', connection: connectionOf(event) })
  }

  @onDisconnect
  left (_payload: unknown, event: IncomingEvent): void {
    seen.push({ key: 'disconnect', connection: connectionOf(event) })
  }

  @onFrame
  frame (_payload: unknown, event: IncomingEvent): void {
    seen.push({ key: 'message', connection: connectionOf(event) })
  }

  @onMessage
  async say (payload: unknown): Promise<void> {
    await this.manager.connection().to('room:1').emit('message', payload)
  }
}

@AwsApiGatewayWs({ current: true })
@Realtime({ driver: 'memory' })
@StoneApp({ name: 'chat' })
class Application {}

// The same application, with a realtime driver that does not exist.
@AwsApiGatewayWs({ current: true })
@Realtime({ driver: 'nowhere' as unknown as 'memory' })
@StoneApp({ name: 'broken' })
class BrokenApplication {}

/** An event as API Gateway delivers it to the Lambda function of a WebSocket API. */
function gatewayEvent (connectionId: string, eventType: 'CONNECT' | 'DISCONNECT' | 'MESSAGE', body?: unknown): AwsApiGatewayWsEvent {
  return {
    requestContext: {
      connectionId,
      eventType,
      routeKey: eventType === 'CONNECT' ? '$connect' : eventType === 'DISCONNECT' ? '$disconnect' : '$default',
      domainName: DOMAIN,
      stage: 'prod'
    },
    ...(body !== undefined ? { body: JSON.stringify(body) } : {})
  }
}

/**
 * What the table holds for a connection that other containers took in: its `$connect`, and one
 * subscription, written by the real store the way the adapter writes them.
 */
async function connectedElsewhere (connectionId: string, channel: string): Promise<void> {
  const store = DynamoDbConnectionStore.create({ client: table })
  await store.add({ id: connectionId })
  await store.subscribe(connectionId, channel)
}

/**
 * A Lambda container that has just started: the application is built and its handler returned, and no
 * event has been through it yet. What a container holds in memory is gone, so the process-wide realtime
 * manager is cleared too; the table is not, it is a database.
 */
async function coldContainer (): Promise<AwsApiGatewayWsHandlerFunction> {
  RealtimeManager.setInstance(undefined)
  const handler = await stoneApp({ modules: [Application, Chat, AwsApiGatewayWsRealtimeProvider] }).run<AwsApiGatewayWsHandlerFunction>()
  expect(RealtimeManager.getInstance()).toBeUndefined()
  return handler
}

/**
 * The adapter, run through real API Gateway WebSocket events: the real application, the real realtime
 * module and key-router, the real DynamoDB store and the real Management API client. Only the network
 * is replaced, by a table and a recorder of what is posted to sockets.
 *
 * A Lambda container takes one event at a time, and the events of one connection are spread over
 * whichever containers are free: the `$connect` on one, the subscription on another that has just been
 * started, the `$disconnect` on a third. So what matters is what the first event of a container does,
 * and every test below starts on a container that has never handled one.
 */
describe('the API Gateway WebSocket adapter, on a container that has just started', () => {
  beforeEach(() => {
    table = new Table()
    posted = []
    seen = []
  })

  afterEach(() => { RealtimeManager.setInstance(undefined) })

  it('records the connection of the very first $connect it handles', async () => {
    const handler = await coldContainer()

    expect(await handler(gatewayEvent('c1', 'CONNECT'), {})).toEqual({ statusCode: 200 })

    expect(table.connections()).toEqual(['c1'])
    expect(seen).toEqual([{ key: 'connect', connection: { id: 'c1' } }])
  })

  it('records the connections of the first $connect and of the ones that follow it on the same container', async () => {
    const handler = await coldContainer()

    await handler(gatewayEvent('c1', 'CONNECT'), {})
    await handler(gatewayEvent('c2', 'CONNECT'), {})

    expect(table.connections()).toEqual(['c1', 'c2'])
  })

  it('files a subscription that is the first event of its container', async () => {
    const handler = await coldContainer()

    await handler(gatewayEvent('c1', 'MESSAGE', { type: 'subscribe', channel: 'room:1' }), {})

    expect(table.membersOf('room:1')).toEqual(['c1'])
  })

  it('drops a subscription whose cancellation is the first event of its container', async () => {
    await connectedElsewhere('c1', 'room:1')
    const handler = await coldContainer()

    await handler(gatewayEvent('c1', 'MESSAGE', { type: 'unsubscribe', channel: 'room:1' }), {})

    expect(table.membersOf('room:1')).toEqual([])
  })

  it('forgets a connection, and the channels it had joined, when its $disconnect is the first event of its container', async () => {
    await connectedElsewhere('c1', 'room:1')
    expect(table.connections()).toEqual(['c1'])
    expect(table.membersOf('room:1')).toEqual(['c1'])
    const handler = await coldContainer()

    await handler(gatewayEvent('c1', 'DISCONNECT'), {})

    expect(table.connections()).toEqual([])
    expect(table.membersOf('room:1')).toEqual([])
    expect(seen.at(-1)).toEqual({ key: 'disconnect', connection: { id: 'c1' } })
  })

  it('runs a frame through the gateway under both of its keys, on one initialization', async () => {
    await connectedElsewhere('c1', 'room:1')
    const handler = await coldContainer()
    const initializations = vi.spyOn(AwsApiGatewayWsRealtimeProvider.prototype, 'register')

    await handler(gatewayEvent('c2', 'MESSAGE', { channel: 'room:1', event: 'message', payload: 1 }), {})

    // The frame as a whole (`message`), and the event it names on its channel (`event:room:1:message`),
    // which is the one that makes the gateway broadcast.
    expect(seen).toEqual([{ key: 'message', connection: { id: 'c2' } }])
    expect(posted.map((entry) => entry.connectionId)).toEqual(['c1'])
    expect(initializations).toHaveBeenCalledTimes(1)
    initializations.mockRestore()
  })

  it('reaches a connection with a broadcast, whichever containers took its $connect and its subscription', async () => {
    await (await coldContainer())(gatewayEvent('c1', 'CONNECT'), {})
    await (await coldContainer())(gatewayEvent('c1', 'MESSAGE', { type: 'subscribe', channel: 'room:1' }), {})

    // A third container takes the message that makes the gateway broadcast.
    await (await coldContainer())(gatewayEvent('c2', 'MESSAGE', { channel: 'room:1', event: 'message', payload: { text: 'hi' } }), {})

    expect(posted).toEqual([{
      endpoint: ENDPOINT,
      connectionId: 'c1',
      data: JSON.stringify({ channel: 'room:1', event: 'message', payload: { text: 'hi' } })
    }])
  })

  it('stops reaching a connection once its $disconnect has been handled, on whichever container', async () => {
    await (await coldContainer())(gatewayEvent('c1', 'CONNECT'), {})
    await (await coldContainer())(gatewayEvent('c1', 'MESSAGE', { type: 'subscribe', channel: 'room:1' }), {})
    await (await coldContainer())(gatewayEvent('c2', 'MESSAGE', { channel: 'room:1', event: 'message', payload: 1 }), {})
    expect(posted.map((entry) => entry.connectionId)).toEqual(['c1'])

    await (await coldContainer())(gatewayEvent('c1', 'DISCONNECT'), {})
    await (await coldContainer())(gatewayEvent('c2', 'MESSAGE', { channel: 'room:1', event: 'message', payload: 2 }), {})

    expect(table.connections()).toEqual([])
    expect(posted.map((entry) => entry.connectionId)).toEqual(['c1'])
  })
})

/**
 * A container that has been kept warm answers the same way: the broadcast a gateway makes goes out
 * through the endpoint of the event that made it, whatever the container handled before.
 */
describe('the API Gateway WebSocket adapter, on a container that has handled other events', () => {
  beforeEach(() => {
    table = new Table()
    posted = []
    seen = []
  })

  afterEach(() => { RealtimeManager.setInstance(undefined) })

  it('broadcasts to the connections of a channel through the endpoint of the event being handled', async () => {
    const handler = await coldContainer()
    await handler(gatewayEvent('c1', 'CONNECT'), {})
    await handler(gatewayEvent('c1', 'MESSAGE', { type: 'subscribe', channel: 'room:1' }), {})

    await handler(gatewayEvent('c2', 'MESSAGE', { channel: 'room:1', event: 'message', payload: 1 }), {})

    expect(posted.map((entry) => [entry.endpoint, entry.connectionId])).toEqual([[ENDPOINT, 'c1']])
  })

  it('follows the endpoint when the same container is invoked for another stage', async () => {
    const handler = await coldContainer()
    await handler(gatewayEvent('c1', 'MESSAGE', { type: 'subscribe', channel: 'room:1' }), {})

    await handler(gatewayEvent('c2', 'MESSAGE', { channel: 'room:1', event: 'message', payload: 1 }), {})
    const staging = gatewayEvent('c2', 'MESSAGE', { channel: 'room:1', event: 'message', payload: 2 })
    staging.requestContext.stage = 'staging'
    await handler(staging, {})

    expect(posted.map((entry) => entry.endpoint)).toEqual([ENDPOINT, `https://${DOMAIN}/staging`])
  })
})

/**
 * An application that cannot initialize is not an application that handles events quietly: the
 * invocation fails, where API Gateway and the function's error metrics can see it.
 */
describe('the API Gateway WebSocket adapter, for an application that cannot initialize', () => {
  beforeEach(() => {
    table = new Table()
    posted = []
    seen = []
  })

  afterEach(() => { RealtimeManager.setInstance(undefined) })

  it('fails the invocation and records nothing, instead of acknowledging the event', async () => {
    RealtimeManager.setInstance(undefined)
    const handler = await stoneApp({ modules: [BrokenApplication, Chat] }).run<AwsApiGatewayWsHandlerFunction>()

    await expect(handler(gatewayEvent('c1', 'CONNECT'), {})).rejects.toThrow('Unknown realtime driver "nowhere"')

    expect(table.connections()).toEqual([])
    expect(seen).toEqual([])
  })
})
