import { TelemetryOptions } from '../declarations'
import { TelemetryManager } from '../TelemetryManager'
import { AdapterHookListenerContext, AppConfig, StoneBlueprint } from '@stone-js/core'
import { TelemetryServiceProvider } from '../TelemetryServiceProvider'
import { TelemetryMiddleware } from '../middleware/TelemetryMiddleware'
import { MetaTelemetryRoutesMiddleware } from '../middleware/TelemetryRoutesMiddleware'

/**
 * Telemetry configuration bucket (`stone.telemetry`).
 */
export interface TelemetryConfig extends TelemetryOptions {}

/**
 * Application config augmented with the telemetry bucket.
 */
export interface TelemetryAppConfig extends Partial<AppConfig> {
  telemetry: TelemetryConfig
}

/**
 * Blueprint for the telemetry module.
 */
export interface TelemetryBlueprint extends StoneBlueprint {
  stone: TelemetryAppConfig
}

/**
 * How long the shutdown waits for the exporter to flush, in milliseconds.
 *
 * An exporter that cannot reach its collector would otherwise hold the process open: a platform gives a
 * stopping process a few seconds, and what is not out by then is lost anyway.
 */
const FLUSH_TIMEOUT_MS = 2000

/**
 * Ship what the exporter still holds, when the adapter stops.
 *
 * The exporter is the one the application configured, so a manager made from the same options flushes
 * it. It never rejects (a manager swallows a failed flush) and it never waits longer than
 * {@link FLUSH_TIMEOUT_MS}, so it cannot block, or fail, a shutdown.
 *
 * @param context - The hook context, which carries the blueprint.
 */
async function flushTelemetry ({ blueprint }: AdapterHookListenerContext): Promise<void> {
  let timer: ReturnType<typeof setTimeout> | undefined
  const bound = new Promise<void>((resolve) => {
    timer = setTimeout(resolve, FLUSH_TIMEOUT_MS)
    timer.unref?.()
  })

  try {
    await Promise.race([TelemetryManager.create(blueprint.get<TelemetryOptions>('stone.telemetry', {})).flush(), bound])
  } finally {
    clearTimeout(timer)
  }
}

/**
 * Opt-in blueprint: import and register it in your app to enable telemetry.
 *
 * It contributes the telemetry service provider and a kernel middleware that spans every
 * event. Both `stone.providers` and `stone.kernel.middleware` are arrays, so this merges
 * with the rest of the app rather than replacing anything.
 */
export const telemetryBlueprint: TelemetryBlueprint = {
  stone: {
    telemetry: {
      enabled: true,
      serviceName: 'stone-app'
    },
    providers: [
      TelemetryServiceProvider
    ],
    // When the adapter stops (the ones that stop: a server, a command, a screen), what the exporter
    // still holds is shipped. A function-as-a-service platform does not stop an adapter.
    lifecycleHooks: {
      onStop: [flushTelemetry]
    },
    kernel: {
      middleware: [
        { module: TelemetryMiddleware, isClass: true }
      ]
    },
    // The two operational endpoints, published when a router is in play: `/health` answers a verdict
    // to a platform, `/version` answers a fact to a person. Both opt out with `path: false`.
    blueprint: {
      middleware: [
        MetaTelemetryRoutesMiddleware
      ]
    }
  }
}
