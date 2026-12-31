import { StoneApp } from '@stone-js/core'
import { KeyRouting } from '@stone-js/router'
import { socketEventKey } from './compat'
import { Realtime } from '@stone-js/realtime'
import { NodeWs } from '@stone-js/node-ws-adapter'

/**
 * Application
 *
 * The realtime chat entry point.
 *
 * @NodeWs()      runs a `ws` server on ws://localhost:8080 and turns every socket event into a kernel event.
 * @KeyRouting()  routes those events to the gateway by key (see ./compat for why it names an extractor).
 * @Realtime()    the broadcaster, and the connection store that knows who is subscribed to what.
 * @StoneApp()    enables the Stone application, it is required.
 *
 * The adapter is mandatory and there is only one: a gateway app is not an HTTP app, and adding
 * `@NodeHttp` here makes the app refuse to start. The chat logic lives in ./ChatGateway.
 */
@NodeWs()
@KeyRouting({ extractor: socketEventKey })
@Realtime({ driver: 'memory' })
@StoneApp()
export class Application {}
