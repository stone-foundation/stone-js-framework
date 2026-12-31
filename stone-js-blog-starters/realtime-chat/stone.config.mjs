import { defineBuilderConfig } from '@stone-js/cli'

/**
 * Stone build configuration.
 *
 * Nothing to set: `stone build` bundles `ws` (loaded lazily by the WebSocket adapter) and `ioredis`
 * (if you switch the driver to redis and install it) and evaluates them before the application
 * starts, so the bundle runs as it is. Older releases died at boot with "WebSocketServer is not a
 * constructor" unless `rollup.bundle.external` listed both.
 */
export default defineBuilderConfig({})
