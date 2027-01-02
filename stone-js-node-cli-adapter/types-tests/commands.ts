import { OutgoingResponse, type IContainer, type IncomingEvent } from '@stone-js/core'
import { defineCommand, type FactoryCommandHandler } from '@stone-js/node-cli-adapter'

/**
 * A factory command, as the documentation writes it: the adapter calls it with its container, and it
 * reads what it needs by name, most often by destructuring.
 *
 * Compiled under `strict`, against the built declarations. The parameter of a factory used to be typed
 * as `IContainer`, which has no `commandOutput` or `tasks`, so a factory that destructured its bindings
 * did not compile. Only an input changed: a factory that took the container whole is a factory still.
 */

interface Output { info: (message: string) => void }
interface TaskService { list: () => string[] }

// Destructured, annotated with the bindings it reads.
const prune = ({ tasks, commandOutput }: { tasks: TaskService, commandOutput: Output }): (event: IncomingEvent) => OutgoingResponse =>
  () => {
    commandOutput.info(`${tasks.list().length} tasks`)
    return OutgoingResponse.create({ statusCode: 0 })
  }
export const annotated = defineCommand(prune, { name: 'tasks:prune', isFactory: true })

// Destructured, in place, and returning an object with a `handle` method rather than a function.
export const inPlace = defineCommand(({ commandOutput }) => ({
  handle: () => { commandOutput.info('checking'); return OutgoingResponse.create({ statusCode: 0 }) }
}), { name: 'tasks:watch', isFactory: true })
export const asType: FactoryCommandHandler = prune

// What compiled before compiles still: a factory that takes the container whole, or nothing at all.
const whole = (container: IContainer): () => OutgoingResponse => () => OutgoingResponse.create({ statusCode: container === undefined ? 1 : 0 })
const none = (): () => OutgoingResponse => () => OutgoingResponse.create({ statusCode: 0 })
export const takesTheContainer = defineCommand(whole, { name: 'whole', isFactory: true })
export const takesNothing = defineCommand(none, { name: 'none', isFactory: true })

// A function handler is still typed with the event, and a class with its class options.
export const functional = defineCommand((event) => OutgoingResponse.create({ statusCode: event.get('code', 0) }), { name: 'functional' })
// @ts-expect-error the parameter of a function handler is the event, which has no `commandOutput`
defineCommand(({ commandOutput }) => commandOutput, { name: 'not-a-factory' })

// What is not a command is still refused.
// @ts-expect-error a command has a name
defineCommand(none, { isFactory: true })
// @ts-expect-error and a string is not a handler
defineCommand('not a handler', { name: 'string', isFactory: true })
