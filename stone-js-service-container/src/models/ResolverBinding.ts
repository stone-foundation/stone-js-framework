import { Binding } from './Binding'
import { BindingValue, Resolver } from '../declarations'
import { ContainerError } from '../errors/ContainerError'

/**
 * Class representing a ResolverBinding.
 *
 * This class extends the Binding class, using a resolver function to lazily resolve the value when needed.
 *
 * @template V - The type of value that this binding holds.
 * @author Mr. Stone <evensstone@gmail.com>
 */
export abstract class ResolverBinding<V extends BindingValue> extends Binding<V> {
  /**
   * The resolver function used to provide the binding value.
   *
   * This function will be called when the value is needed, allowing for lazy instantiation
   * and dependency resolution. It should return an instance of type `V`.
   */
  protected readonly resolver: Resolver<V>

  /**
   * What this binding builds, as a person reads it: the class name, or the key it is bound under.
   *
   * It is what lets a failure say which service could not be built, instead of only which key it
   * asked for. A binding made without one fails the way it always did.
   */
  protected readonly label?: string

  /**
   * Create a new instance of ResolverBinding.
   *
   * @param resolver - The resolver function to provide the binding value.
   * @param label - What the binding builds, named in the error when it cannot be built.
   * @throws ContainerError if the resolver is not a function.
   */
  constructor (resolver: Resolver<V>, label?: string) {
    super()
    if (typeof resolver !== 'function') {
      throw new ContainerError(ContainerError.RESOLVER_TYPE, resolver)
    }
    this.resolver = resolver
    this.label = label
  }

  /**
   * Wrap what a resolver threw, keeping it as the cause and naming what was being built.
   *
   * @param error - Whatever the resolver threw.
   * @returns The error to throw.
   */
  protected cannotResolve (error: unknown): ContainerError {
    return new ContainerError(
      ContainerError.CANNOT_RESOLVE_TYPE,
      error instanceof Error ? error.message : String(error),
      { cause: error, consumer: this.label }
    )
  }
}
