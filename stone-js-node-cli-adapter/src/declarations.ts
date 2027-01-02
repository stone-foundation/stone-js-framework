import {
  Promiseable,
  IncomingEvent,
  AdapterContext,
  OutgoingResponse,
  RawResponseOptions,
  IAdapterEventBuilder,
  IncomingEventOptions
} from '@stone-js/core'
import { Argv } from 'yargs'
import { CommandOptions } from './decorators/Command'
import { RawResponseWrapper } from './RawResponseWrapper'

/**
 * Represents a generic raw response as a number.
 */
export type RawResponse = number

/**
 * Represents the CommandBuilder as yargs.
 */
export type CommandBuilder = Argv<{}>

/**
 * Represents the Node Console execution context as yargs.
 */
export type NodeConsoleExecutionContext = CommandBuilder

/**
 * Represents the response builder for the Node cli Adapter.
 */
export type NodeConsoleAdapterResponseBuilder = IAdapterEventBuilder<RawResponseOptions, RawResponseWrapper>

/**
 * Represents CommandHandlerClass.
 */
export type CommandHandlerClass<
  W extends IncomingEvent = IncomingEvent,
  X = unknown
> = new (...args: any[]) => ICommandHandler<W, X>

/**
 * Represents the CommandHandler function for the Node Console Adapter.
 */
export interface ICommandHandler<
  W extends IncomingEvent = IncomingEvent,
  X = unknown
> {
  handle: FunctionalCommandHandler<W, X>
  match?: (event: W) => boolean
}

/**
 * Represents FactoryCommandHandler.
 *
 * The adapter calls the factory with its container, and a factory reads what it needs by name, most
 * often by destructuring: `({ commandOutput }) => (event) => ...`. The names are the aliases the
 * application registered, which no type of the adapter can list, so the parameter is `any`: any
 * function that takes the container, or one binding of it, is a factory. A parameter typed as the
 * container refused every factory that destructures, because `IContainer` has no `commandOutput`
 * member.
 */
export type FactoryCommandHandler<
  W extends IncomingEvent = IncomingEvent,
  X = unknown
> = (container: any) => ICommandHandler<W, X> | FunctionalCommandHandler<W, X>

/**
 * Represents FunctionalCommandHandler.
 */
export type FunctionalCommandHandler<
  W extends IncomingEvent = IncomingEvent,
  X = unknown
> = (incomingEvent: W) => Promiseable<X>

/**
 * Represents CommandHandlerType.
 */
export type CommandHandlerType<
  W extends IncomingEvent = IncomingEvent,
  X = unknown
> = CommandHandlerClass<W, X> | FactoryCommandHandler<W, X> | FunctionalCommandHandler<W, X>

/**
 * Represents MetaCommandHandler.
 */
export interface MetaCommandHandler<
  W extends IncomingEvent = IncomingEvent,
  X = unknown
> {
  isClass?: boolean
  isFactory?: boolean
  options: CommandOptions
  module: CommandHandlerType<W, X>
}

/**
 * Represents a generic Node Console event as a key-value pair.
 */
export interface NodeConsoleEvent {
  [x: string]: unknown
  _script: string
  _extra: Array<string | number>
}

/**
 * Represents the context for the Node Console Adapter.
 *
 * This interface extends `AdapterContext` and includes additional properties
 * specific to generic Node Console events.
 */
export interface NodeConsoleAdapterContext extends AdapterContext<
NodeConsoleEvent,
RawResponse,
NodeConsoleExecutionContext,
IncomingEvent,
IncomingEventOptions,
OutgoingResponse
> {
  /**
   * The raw response associated with the current context.
   */
  rawResponse: RawResponse
}
