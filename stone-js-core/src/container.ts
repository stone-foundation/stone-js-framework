/**
 * The container that built an instance.
 *
 * A method decorator has no constructor to take the container from, and a module-level "current
 * container" would be shared by every event running at the same moment. Ask the instance instead:
 * `containerOf(this)` is the container of the event the service was built for, or `undefined` when
 * the instance was not built by `autoBinding` (which is what registers every service).
 *
 * @example
 * ```typescript
 * import { containerOf } from '@stone-js/core'
 *
 * const logger = containerOf(this)?.make('logger')
 * ```
 */
export { containerOf } from '@stone-js/service-container'
