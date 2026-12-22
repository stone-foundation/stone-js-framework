import { JSX } from 'react'
import { CodeTabs } from '../../components/Code'
import { siblings } from '../../nav'
import { HeadContext, IPage, Page, ReactIncomingEvent } from '@stone-js/use-react'
import { ArticleTop, Lead, H2, H3, Callout, Aphorism, SeeAlso, Pager } from '../../components/content'

const PATH = '/docs/essentials/events'

const DECL = `
import { Listener } from '@stone-js/core'

@Listener({ event: 'task.created' })
export class NotifyOnCreate {
  constructor ({ mailer }: { mailer: Mailer }) { this.mailer = mailer }

  handle (event: { task: Task }) {
    return this.mailer.send('a task was created', event.task)
  }
}
`

const IMP = `
import { defineEventListener } from '@stone-js/core'

const NotifyOnCreate = ({ mailer }) => (event) =>
  mailer.send('a task was created', event.task)

// A factory listener says so: without isFactory it is called as the listener itself.
// One export per module: the build collects each export, not the contents of an array.
export const notifyOnCreate = defineEventListener(NotifyOnCreate, { event: 'task.created', isFactory: true })
`

const SUBSCRIBER_DECL = `
import { Subscriber, EventEmitter } from '@stone-js/core'

@Subscriber()
export class TaskSubscriber {
  private readonly metrics: Metrics
  constructor ({ metrics }: { metrics: Metrics }) { this.metrics = metrics }

  subscribe (emitter: EventEmitter) {
    emitter.on('task.created', () => this.metrics.inc('tasks.created'))
    emitter.on('task.deleted', () => this.metrics.inc('tasks.deleted'))
  }
}
`

const SUBSCRIBER_IMP = `
import { defineEventSubscriber, EventEmitter } from '@stone-js/core'

// A factory subscriber: it receives the container and returns the function that subscribes.
export const taskSubscriber = defineEventSubscriber(
  ({ metrics }: { metrics: Metrics }) => (emitter: EventEmitter) => {
    emitter.on('task.created', () => metrics.inc('tasks.created'))
    emitter.on('task.deleted', () => metrics.inc('tasks.deleted'))
  },
  { isFactory: true }
)
`

const WILDCARD_DECL = `
import { Subscriber, EventEmitter } from '@stone-js/core'

@Subscriber()
export class AuditTaskEvents {
  private readonly audit: Audit
  constructor ({ audit }: { audit: Audit }) { this.audit = audit }

  subscribe (emitter: EventEmitter) {
    // '*' is the one wildcard: it hears every event, and answers with the name, then the payload.
    emitter.on('*', (name, payload) => {
      if (String(name).startsWith('task.')) this.audit.record(name, payload)   // task.created, task.deleted, ...
    })
  }
}
`

const WILDCARD_IMP = `
import { defineEventSubscriber, EventEmitter } from '@stone-js/core'

export const auditTaskEvents = defineEventSubscriber(
  ({ audit }: { audit: Audit }) => (emitter: EventEmitter) => {
    // '*' is the one wildcard: it hears every event, and answers with the name, then the payload.
    emitter.on('*', (name, payload) => {
      if (String(name).startsWith('task.')) audit.record(name, payload)   // task.created, task.deleted, ...
    })
  },
  { isFactory: true }
)
`

/**
 * Essentials: events & listeners.
 */
@Page(PATH, { layout: 'docs' })
export class Events implements IPage<ReactIncomingEvent> {
  head (): HeadContext {
    return {
      title: 'Events & listeners',
      description: 'Emit domain events and react to them with listeners or subscribers, so side effects stay decoupled from the code that triggers them.'
    }
  }

  render (): JSX.Element {
    return (
      <>
        <ArticleTop eyebrow='Essentials' title='Events & listeners' />
        <Lead>
          Not every consequence belongs in the handler that causes it. Emitting a domain event lets
          the rest of the app react, sending a mail, updating a projection, without the emitter
          knowing or caring who listens. Coupling drops; the code that matters stays readable.
        </Lead>

        <H2>Emitting an event</H2>
        <p>
          The event emitter is injected like any service. Emit a named event with a payload from
          wherever the thing happens.
        </p>
        <CodeTabs
          file='app/Tasks.ts'
          decl={`constructor ({ eventEmitter }) { this.events = eventEmitter }

create (event: IncomingHttpEvent) {
  const task = this.tasks.add(event.get('title'))
  this.events.emit('task.created', { task })   // fire and forget
  return task
}`}
          imp={`const create = ({ tasks, eventEmitter }) => (event) => {
  const task = tasks.add(event.get('title'))
  eventEmitter.emit('task.created', { task })
  return task
}`}
        />
        <Aphorism>The handler states what happened. Listeners decide what to do about it.</Aphorism>

        <H2>Listening</H2>
        <p>
          A listener reacts to one event. Mark a class with <code>@Listener</code> (or register a
          <code> defineEventListener</code>), and it runs whenever that event is emitted, with its
          dependencies injected.
        </p>
        <CodeTabs file='app/NotifyOnCreate.ts' decl={DECL} imp={IMP} />

        <H3>Subscribers</H3>
        <p>
          When one unit handles several related events, a subscriber groups them: mark it with
          <code> @Subscriber</code> (or <code>defineEventSubscriber</code>) and map each event to a
          method, with its dependencies injected once for the whole group.
        </p>
        <CodeTabs file='app/TaskSubscriber.ts' decl={SUBSCRIBER_DECL} imp={SUBSCRIBER_IMP} />

        <H3>Wildcards</H3>
        <p>
          A wildcard catches a whole family of events with one handler, useful for audit logs or
          metrics that should not enumerate every event by hand. The only wildcard is{' '}
          <code>'*'</code>, written exactly so: it hears every event, and its handler receives the
          event name first, then the payload, so it tells the family from the name. A name such as{' '}
          <code>task.*</code> is not a pattern, it is the name of an event nobody emits.
        </p>
        <CodeTabs file='app/AuditTaskEvents.ts' decl={WILDCARD_DECL} imp={WILDCARD_IMP} />
        <p>
          A <code>@Listener</code> on <code>'*'</code> is handed the event name alone. To read the
          payload as well, subscribe on the emitter, as above.
        </p>

        <Callout kind='note' title='Keep listeners idempotent'>
          Listeners run as reactions, sometimes retried, sometimes out of order relative to other
          side effects. Make them safe to run more than once, and keep the source of truth in the
          domain, not in a listener.
        </Callout>

        <SeeAlso links={[
          { title: 'Hooks & lifecycle', path: '/docs/essentials/hooks' },
          { title: 'Service container & DI', path: '/docs/foundations/container' }
        ]} />
        <Pager {...siblings(PATH)} />
      </>
    )
  }
}
