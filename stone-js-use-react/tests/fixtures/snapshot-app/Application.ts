import { Routing } from '@stone-js/router'
import { NodeHttp } from '@stone-js/node-http-adapter'
import { LogLevel, StoneApp } from '@stone-js/core'
import { UseReact } from '../../../src/server/decorators/UseReact'

/**
 * An application whose service loads data with `@Snapshot()`, served by a controller.
 *
 * `@UseReact()` provides the runtime and the snapshot, as it does for an application with pages.
 */
@UseReact()
@Routing()
@NodeHttp({ default: true })
@StoneApp({ name: 'SnapshotApp', logger: { level: LogLevel.ERROR } })
export class Application {}
