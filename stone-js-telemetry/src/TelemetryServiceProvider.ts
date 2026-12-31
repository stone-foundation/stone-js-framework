import { TelemetryManager } from './TelemetryManager'
import { TelemetryOptions } from './declarations'
import { IBlueprint, IContainer, IServiceProvider, Promiseable } from '@stone-js/core'

/**
 * Registers the {@link TelemetryManager} service (singleton) in the container from `stone.telemetry`
 * config, aliased as `telemetry`/`Telemetry` so middleware and user code can resolve it.
 */
export class TelemetryServiceProvider implements IServiceProvider {
  /**
   * @param container - The service container.
   */
  constructor (private readonly container: IContainer) {}

  /**
   * Register the telemetry service.
   *
   * The service name stamped on every record is `stone.telemetry.serviceName`, and the name of the
   * application (`stone.name`) when the application did not set one: the same service is not given
   * two names, one in `/version` and another on its records.
   */
  register (): Promiseable<void> {
    const blueprint = this.container.make<IBlueprint>('blueprint')
    const config = blueprint.get<TelemetryOptions>('stone.telemetry', {})
    const options: TelemetryOptions = { ...config, serviceName: config.serviceName ?? blueprint.get<string>('stone.name', 'Stone.js') }

    this.container
      .singletonIf(TelemetryManager, () => TelemetryManager.create(options))
      .alias(TelemetryManager, ['telemetry', 'Telemetry'])
  }
}
