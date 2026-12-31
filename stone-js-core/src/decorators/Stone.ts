import { Service } from './Service'

/**
 * Another name for the {@link Service} decorator.
 *
 * Marks a class as a service and binds it to the container, exactly as `@Service` does.
 *
 * @deprecated Use `@Service`, which does the same thing. `Stone` is the name of the framework, and
 * a decorator that shares it says less than the one that says what it does. Removed in 1.0.0.
 *
 * @param options - The configuration options for the service.
 * @returns A function to set the class as a service.
 *
 * @example
 * ```typescript
 * @Service({ alias: 'myService', singleton: true })
 * class MyService {
 *   // Service class logic here.
 * }
 * ```
 */
export const Stone: typeof Service = Service
