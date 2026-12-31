import { StoneApp } from '@stone-js/core'
import { Realtime } from '@stone-js/realtime'
import { NodeWs } from '@stone-js/node-ws-adapter'

/**
 * Application
 *
 * The realtime chat entry point.
 *
 * @NodeWs()      runs a `ws` server on ws://localhost:8080 and turns every socket event into a kernel event.
 * @Realtime()    the broadcaster, and the connection store that knows who is subscribed to what.
 * @StoneApp()    enables the Stone application, it is required.
 *
 * The adapter is mandatory, and a process runs one: this one is a socket server. `@RealtimeGateway`
 * on ./ChatGateway is what routes the socket events to the chat logic by key, nothing else to declare.
 */
@NodeWs()
@Realtime({ driver: 'memory' })
@StoneApp()
export class Application {}
