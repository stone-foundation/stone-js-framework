import { defineBuilderConfig } from '@stone-js/cli'

/**
 * Stone build configuration.
 */
export default defineBuilderConfig({
  rollup: {
    bundle: {
      // `ws` and `ioredis` are loaded lazily, by the WebSocket adapter and the realtime module.
      // Inside the server bundle, `ws` is evaluated after the entry has already started the adapter,
      // so the server dies at boot with "WebSocketServer is not a constructor". Left external, both
      // are resolved from node_modules at run time (`ws` is a dependency of this project, `ioredis`
      // only matters if you switch the driver to redis and install it).
      external: ['ws', 'ioredis']
    }
  }
})
