import { JSX } from 'react'
import { Code, CodeTabs } from '../../components/Code'
import { siblings } from '../../nav'
import { HeadContext, IPage, Page, ReactIncomingEvent } from '@stone-js/use-react'
import { ArticleTop, Lead, H2, Callout, PropsTable, SeeAlso, Pager } from '../../components/content'

const PATH = '/docs/essentials/logging'

const LEVEL_DECL = `
import { LogLevel, StoneApp } from '@stone-js/core'

@StoneApp({ name: 'tasks', logger: { level: LogLevel.INFO } })
export class Application {}
`

const LEVEL_IMP = `
import { LogLevel, defineStoneApp } from '@stone-js/core'

export const App = defineStoneApp({ name: 'tasks', logger: { level: LogLevel.INFO } })
`

const BACKEND = `
import { defineLogger } from '@stone-js/core'

export const logger = defineLogger(
  ({ blueprint }) => new JsonLogger({ level: blueprint.get('stone.logger.level', 'info') }),
  { isFactory: true }
)
`

/**
 * Essentials: logging.
 */
@Page(PATH, { layout: 'docs' })
export class Logging implements IPage<ReactIncomingEvent> {
  head (): HeadContext {
    return {
      title: 'Logging',
      description: 'A logger injected like any service, with levels and a pluggable backend, so diagnostics stay uniform and platform-agnostic.'
    }
  }

  render (): JSX.Element {
    return (
      <>
        <ArticleTop eyebrow='Essentials' title='Logging' />
        <Lead>
          Logging is a service, injected and used the same way everywhere. You log against a uniform
          interface with levels; where those logs go, the console, a file, a cloud sink, is a
          configuration and a backend, not something your code decides.
        </Lead>

        <H2>Logging from your code</H2>
        <p>
          Take the logger from the container and call it by level. Pass structured context as a second
          argument; a good backend keeps it queryable.
        </p>
        <Code file='app/Tasks.ts'>{`constructor ({ logger }) { this.logger = logger }

create (event: IncomingHttpEvent) {
  const task = this.tasks.add(event.get('title'))
  this.logger.info('task created', { id: task.id })
  return task
}`}</Code>

        <H2>Levels</H2>
        <p>
          Set the minimum level in the app options, with the <code>LogLevel</code> enum
          (<code>LogLevel.INFO</code> is <code>'info'</code>); anything below it is dropped. The default is
          {' '}<code>error</code>: until you lower it, only errors are written. Use levels with
          intent: <code>debug</code> for development detail, <code>info</code> for notable events,
          <code> warn</code> and <code>error</code> for trouble.
        </p>
        <PropsTable nameHeader='Level' rows={[
          { name: 'trace', type: 'lowest', desc: 'Very fine-grained tracing.' },
          { name: 'debug', type: '', desc: 'Development detail, dropped until you lower the level to it.' },
          { name: 'info', type: '', desc: 'Notable, expected events.' },
          { name: 'warn', type: '', desc: 'Something unexpected that did not stop the request.' },
          { name: 'error', type: 'highest', desc: 'A failure worth attention.' }
        ]} />
        <CodeTabs file='app/Application.ts' decl={LEVEL_DECL} imp={LEVEL_IMP} />

        <H2>A custom backend</H2>
        <p>
          The logger is an interface; the default writes to the console. Provide your own with
          <code> defineLogger</code> to route logs to a structured sink, a file, or an
          observability platform, without changing a single call site.
        </p>
        <Code file='app/logger.ts'>{BACKEND}</Code>
        <p>
          The factory receives <code>{'{ blueprint }'}</code>, not the container: the logger is resolved
          before any container exists, so it reads its settings from the Blueprint.
        </p>

        <Callout kind='note' title='Log facts, not noise'>
          Log domain-meaningful events with structured context, not a running commentary. In
          serverless and edge contexts, where every log line has a cost, this discipline pays off
          directly.
        </Callout>

        <SeeAlso links={[
          { title: 'Error handling', path: '/docs/essentials/errors' },
          { title: 'Configuration', path: '/docs/essentials/configuration' }
        ]} />
        <Pager {...siblings(PATH)} />
      </>
    )
  }
}
