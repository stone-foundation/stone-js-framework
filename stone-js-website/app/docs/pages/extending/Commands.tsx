import { JSX } from 'react'
import { Code, CodeTabs } from '../../components/Code'
import { siblings } from '../../nav'
import { HeadContext, IPage, Page, ReactIncomingEvent } from '@stone-js/use-react'
import { ArticleTop, Lead, H2, H3, Callout, PropsTable, SeeAlso, Pager } from '../../components/content'

const PATH = '/docs/extending/commands'

const DECL = `
import { readFileSync } from 'node:fs'
import { IncomingEvent, OutgoingResponse } from '@stone-js/core'
import { Command, CommandOutput } from '@stone-js/node-cli-adapter'

@Command({
  name: 'tasks:import',
  alias: 'import',
  args: ['<file>', '[--dry-run]'],
  desc: 'Import tasks from a text file, one title per line.'
})
export class ImportCommand {
  private readonly commandOutput: CommandOutput

  constructor ({ commandOutput }: { commandOutput: CommandOutput }) {
    this.commandOutput = commandOutput
  }

  handle (event: IncomingEvent): OutgoingResponse {
    const file = event.get<string>('file', '')           // positional <file>
    const dryRun = event.get<boolean>('dry-run', false)  // flag
    const titles = readFileSync(file, 'utf-8').split('\\n').filter(Boolean)

    this.commandOutput.info(dryRun ? \`Would import \${titles.length} tasks\` : \`Imported \${titles.length} tasks\`)

    // The status code of the response is the exit status of the process.
    return OutgoingResponse.create({ statusCode: titles.length > 0 ? 0 : 2 })
  }
}
`

const IMP = `
import { readFileSync } from 'node:fs'
import { OutgoingResponse } from '@stone-js/core'
import { defineCommand } from '@stone-js/node-cli-adapter'

const ImportCommand = ({ commandOutput }) => ({
  handle: (event) => {
    const dryRun = event.get('dry-run', false)
    const titles = readFileSync(event.get('file', ''), 'utf-8').split('\\n').filter(Boolean)

    commandOutput.info(dryRun ? \`Would import \${titles.length} tasks\` : \`Imported \${titles.length} tasks\`)

    // The status code of the response is the exit status of the process.
    return OutgoingResponse.create({ statusCode: titles.length > 0 ? 0 : 2 })
  }
})

// One export per command: an array of commands is not collected.
export const importCommand = defineCommand(ImportCommand, {
  name: 'tasks:import',
  alias: 'import',
  args: ['<file>', '[--dry-run]'],
  desc: 'Import tasks from a text file, one title per line.',
  isFactory: true
})
`

const STOP_DECL = `
import { Command, CommandOutput } from '@stone-js/node-cli-adapter'

@Command({ name: 'tasks:watch', desc: 'Keep checking for new files until stopped.' })
export class WatchCommand {
  private readonly commandOutput: CommandOutput

  constructor ({ commandOutput }: { commandOutput: CommandOutput }) {
    this.commandOutput = commandOutput
  }

  handle (): Promise<void> {
    return new Promise((resolve) => {
      const timer = setInterval(() => this.commandOutput.info('Checking for new files'), 1000)

      // Ctrl+C sends SIGINT, a supervisor or kill sends SIGTERM: stop on both.
      const stop = (): void => {
        clearInterval(timer)
        this.commandOutput.info('Stopped')
        resolve()
      }

      process.once('SIGINT', stop)
      process.once('SIGTERM', stop)
    })
  }
}
`

const STOP_IMP = `
import { defineCommand } from '@stone-js/node-cli-adapter'

const WatchCommand = ({ commandOutput }) => ({
  handle: () => new Promise((resolve) => {
    const timer = setInterval(() => commandOutput.info('Checking for new files'), 1000)

    // Ctrl+C sends SIGINT, a supervisor or kill sends SIGTERM: stop on both.
    const stop = () => {
      clearInterval(timer)
      commandOutput.info('Stopped')
      resolve()
    }

    process.once('SIGINT', stop)
    process.once('SIGTERM', stop)
  })
})

export const watchCommand = defineCommand(WatchCommand, {
  name: 'tasks:watch',
  desc: 'Keep checking for new files until stopped.',
  isFactory: true
})
`

/**
 * Extending: create CLI commands (in depth).
 */
@Page(PATH, { layout: 'docs' })
export class Commands implements IPage<ReactIncomingEvent> {
  head (): HeadContext {
    return {
      title: 'Create CLI commands',
      description: 'Author command-line tools on your domain: declare arguments and flags, read parsed input, and return output, all through the same handler contract.'
    }
  }

  render (): JSX.Element {
    return (
      <>
        <ArticleTop eyebrow='Extending' title='Create CLI commands' />
        <Lead>
          A command is a handler for a command-line cause. With the Node CLI adapter enabled, you
          declare commands with <code>@Command</code> (or <code>defineCommand</code>), read parsed
          arguments and flags off the event, and return output. The domain and its services are the
          same ones your HTTP routes use.
        </Lead>

        <H2>Enable the adapter</H2>
        <p>
          Commands need <code>@stone-js/node-cli-adapter</code>. Add <code>@NodeConsole()</code> (or the
          blueprint) to the manifest; the adapter page covers setup. This page is the command author's
          deep reference.
        </p>

        <H2>Declaring a command</H2>
        <CodeTabs file='app/commands/Import.ts' decl={DECL} imp={IMP} />

        <H3>Arguments and flags</H3>
        <p>
          Declare inputs in <code>args</code>; the adapter parses them and puts them on the event, read
          with <code>event.get()</code> like any intention. The conventions:
        </p>
        <PropsTable nameHeader='Syntax' rows={[
          { name: '<file>', type: 'required positional', desc: 'A required argument; the command errors without it.' },
          { name: '[file]', type: 'optional positional', desc: 'An optional argument.' },
          { name: '[--dry-run]', type: 'boolean flag', desc: 'A flag, read as a boolean.' },
          { name: '[--limit=<n>]', type: 'valued flag', desc: 'A flag that carries a value. --limit=5 arrives as the number 5.' }
        ]} />

        <H3>Command options</H3>
        <PropsTable rows={[
          { name: 'name', type: 'string', required: true, desc: 'The command name, e.g. "tasks:import".' },
          { name: 'alias', type: 'string | string[]', desc: 'Alternative name(s).' },
          { name: 'args', type: 'string | string[]', desc: 'Declared arguments and flags.' },
          { name: 'desc', type: 'string', desc: 'Shown in help output, next to the command. The key is desc, not description: a description is ignored.' }
        ]} />

        <H2>Output and exit status</H2>
        <p>
          A command prints through the <code>commandOutput</code> service, which the container hands to
          its constructor: <code>info</code>, <code>warn</code>, <code>error</code>, <code>succeed</code>,{' '}
          <code>show</code>, <code>table</code> and the rest of <code>CommandOutput</code>. What
          <code> handle</code> returns is not printed. It decides how the process ends:
        </p>
        <PropsTable nameHeader='Handler' rows={[
          { name: 'returns, whatever it returns', type: 'exit 0', desc: 'The command succeeded. A returned string is not printed.' },
          { name: 'returns an OutgoingResponse with a statusCode', type: 'exit n', desc: 'The status code is the exit status. In the example, an empty file gives 2.' },
          { name: 'throws', type: 'exit 1', desc: 'The error is printed, with its message, and the process ends with 1.' },
          { name: 'a required argument is missing', type: 'exit 1', desc: 'The usage of the command is printed, with "Not enough non-option arguments".' },
          { name: 'no command matches', type: 'exit 127', desc: 'The list of commands is printed. 127 is the status a shell reports for a command it does not find.' }
        ]} />
        <p>
          The same statuses reach you through <code>stone tasks:import</code>, which runs your
          command and ends with the status it ended with. The{' '}
          <a href='/docs/reference/cli#exit-status'>exit status of the CLI itself</a> is a separate
          question, covered in the CLI reference.
        </p>
        <Code file='terminal' lang='bash'>{`stone tasks:import seed.txt --dry-run    # ℹ Would import 2 tasks      (exit 0)
stone import seed.txt                    # the alias                   (exit 0)
stone tasks:import empty.txt             # a status of 2 from the handler
stone tasks:import                       # the usage, "Not enough non-option arguments" (exit 1)`}</Code>

        <H2>When someone stops a command</H2>
        <p>
          <code>stone tasks:import</code> builds your application when its sources changed, then runs
          your command in a child process that shares the terminal. A signal (Ctrl+C, or
          <code> kill</code> from a script or a supervisor) is answered by <code>stone</code>, the
          parent, and what it does is measured, not assumed:
        </p>
        <PropsTable nameHeader='Signal sent to stone' rows={[
          { name: 'SIGINT (Ctrl+C)', type: 'exit 130', desc: 'The CLI leaves at once with 130, and asks your command to stop with SIGTERM.' },
          { name: 'SIGTERM', type: 'exit 143', desc: 'The CLI leaves at once with 143, and asks your command to stop with SIGTERM.' }
        ]} />
        <p>
          The CLI does not wait for your command to finish. A command that cleans up when it is asked
          to stop does so after the shell already has its prompt back, and its output arrives after
          that. A command with no handler of its own is simply ended by the signal. In a terminal,
          Ctrl+C is sent to the whole foreground group, so your command receives <code>SIGINT</code>{' '}
          itself, at the same moment: a command that listens for <code>SIGTERM</code> only is ended by
          that <code>SIGINT</code> before it can clean up. Listen for both.
        </p>
        <CodeTabs file='app/commands/Watch.ts' decl={STOP_DECL} imp={STOP_IMP} />
        <p>
          <code>stone dev</code>, <code>stone preview</code>, <code>stone test --watch</code> and
          <code> stone typings --watch</code> behave differently, because they are the CLI&apos;s own
          long-running commands: they stop what they started, wait until it is gone and end with
          <code> 0</code>. The table is in the{' '}
          <a href='/docs/reference/cli#exit-status'>CLI reference</a>.
        </p>

        <Callout kind='note' title='Commands share everything'>
          A command handler is an event handler: same container, same services, same validation and
          error handling. A "tasks:import" command and a "POST /tasks" route can call the very same
          service method. One domain, many causes.
        </Callout>

        <SeeAlso links={[
          { title: 'Node CLI adapter', path: '/docs/adapters/node-cli' },
          { title: 'Event handlers', path: '/docs/essentials/event-handlers' },
          { title: 'CLI reference', path: '/docs/reference/cli' }
        ]} />
        <Pager {...siblings(PATH)} />
      </>
    )
  }
}
