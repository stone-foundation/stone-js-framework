import { JSX } from 'react'
import { Code } from '../../components/Code'
import { siblings } from '../../nav'
import { HeadContext, IPage, Page, ReactIncomingEvent } from '@stone-js/use-react'
import { ArticleTop, Lead, H2, H3, Callout, Pager } from '../../components/content'

const PATH = '/docs/reference/cli'

const COMMANDS = [
  { cmd: 'stone serve [target]', alias: 'dev', desc: <>Start the development server with hot reload. Name a target when the project stacks several, e.g. <code>stone dev native</code>. The application runs with <code>stone.env</code> set to <code>development</code> unless it sets its own value.</> },
  { cmd: 'stone build [target]', alias: 'prod', desc: 'Produce the production build. The target is deduced from what the app enabled, or named as a positional argument.' },
  { cmd: 'stone preview [file]', alias: 'p', desc: 'Serve the production build locally: the bundle that stone build wrote to dist/, or the file you name.' },
  { cmd: 'stone export [module]', alias: 'e', desc: <>Write a copy of a file the build generates into your project root, so you can edit it. <code>app</code> is the entry (<code>server.mjs</code> for a service; <code>client.ts</code>, <code>server.ts</code> and <code>index.html</code> for a React application), <code>console</code> the console entry, <code>rollup</code> the Rollup config of a service. The next build reads your copy instead of generating its own.</> },
  { cmd: 'stone test [filters..]', alias: 't', desc: 'Run the test suite (Vitest), configured from stone.config.mjs. Filters keep only the test files whose names match.' },
  { cmd: 'stone list', alias: 'ls', desc: 'List the commands your application defines, with their arguments.' },
  { cmd: 'stone init [project-name]', alias: 'i', desc: <>Scaffold a new project, in a new directory, from a starter. This is what <code>npm create @stone-js</code> runs.</> },
  { cmd: 'stone typings', alias: 'ty', desc: <>Type-check the project with <code>tsc --noEmit</code> (add <code>--watch</code>). A JavaScript project has nothing to check, and the command ends without doing anything.</> },
  { cmd: 'stone cache-clear', alias: 'cc', desc: <>Empty the <code>.stone/</code> directory, the generated entries and the build cache. The next build regenerates it. It is <code>cache-clear</code> with a hyphen: <code>stone cache clear</code> is not a command.</> },
  { cmd: 'stone <custom>', alias: '·', desc: 'Run a handler exposed as a CLI command (node-cli-adapter).' }
]

const FLAGS = [
  { flag: '--ssg', on: 'build', desc: 'Force static generation, regardless of the configured rendering mode.' },
  { flag: '--rendering, -r', on: 'serve, build', desc: 'Pick the rendering mode for this run: csr or ssr on serve, and ssg as well on build.' },
  { flag: '--lazy, -l', on: 'build', desc: <>Load pages, error pages and layouts on demand, one chunk per view. This is the default, so the flag you will reach for is <code>--no-lazy</code>, which builds one eager bundle for this run. See <a href='/docs/reference/config'>the configuration reference</a>.</> },
  { flag: '--imperative, -i', on: 'serve, build', desc: 'Treat the application as written with define* modules instead of decorators. Deduced from the sources when omitted.' },
  { flag: '--language, --lang', on: 'serve, build', desc: 'Language of the project: javascript or typescript. Deduced from the files under app/ when omitted.' },
  { flag: '--target, -t', on: 'preview', desc: 'Which built target to preview: server or react.' },
  { flag: '--platform', on: 'serve, build (native)', desc: 'Which platform to bundle for: ios or android. Omit it and Expo decides.' },
  { flag: '--watch, -w', on: 'test', desc: 'Re-run tests when files change.' },
  { flag: '--coverage, -c', on: 'test', desc: 'Collect coverage for the run.' },
  { flag: '--starter', on: 'init', desc: 'Scaffold this starter id, e.g. basic-react-declarative. Skips the starter question.' },
  { flag: '--starters, -s', on: 'init', desc: <>Comma-separated packages that declare starters (npm, git or local), e.g. <code>@stone-js/blog-starters</code>. They replace the built-in official pack, <code>@stone-js/starters</code>, for this run: name it too to keep its starters.</> },
  { flag: '--yes, -y / --force, -f', on: 'init', desc: 'Accept the defaults and skip the prompts / remove the target directory without asking.' },
  { flag: '--watch, -w', on: 'typings', desc: 'Keep checking, and report again on every change.' }
]

const EXIT_CODES = [
  { status: '0', means: 'Normal end. The command did what it was asked, or a server or a watch it was running was stopped with Ctrl+C or SIGTERM.' },
  { status: '1', means: 'Failure. A build or a test run failed, a configuration could not be loaded, a command threw.' },
  { status: '128 + n', means: 'A signal n ended a command that is not meant to be stopped, or a server was killed under it. 130 is SIGINT, 143 is SIGTERM, 137 is SIGKILL: the numbers a shell reports for a process a signal killed.' }
]

const EXIT_CASES = [
  { cmd: 'stone build', case: 'completes', status: '0' },
  { cmd: 'stone build', case: 'a bundler error, e.g. a syntax error in a source file, in a service or in a React application', status: '1, within a second, with the error printed once' },
  { cmd: 'stone build', case: 'SIGINT or SIGTERM arrives during the build', status: '130 or 143' },
  { cmd: 'stone test', case: 'a test fails', status: '1, with “Tests failed (exit code 1)”' },
  { cmd: 'stone test', case: 'SIGINT or SIGTERM arrives during a one-off run', status: '130 or 143' },
  { cmd: 'stone test --watch', case: 'SIGINT or SIGTERM', status: '0, the runner is stopped first' },
  { cmd: 'stone typings --watch', case: 'SIGINT or SIGTERM', status: '0, the checker is stopped first' },
  { cmd: 'stone dev', case: 'the first build fails (a backend project)', status: '1, no server is launched' },
  { cmd: 'stone dev', case: 'Ctrl+C or SIGTERM', status: '0, the server it launched is stopped first, nothing is left running' },
  { cmd: 'stone dev', case: 'a backend server is killed by SIGKILL', status: 'the CLI keeps running: “Server was killed by SIGKILL. Waiting for changes to restart…”' },
  { cmd: 'stone dev', case: 'a self-hosted server (React with Vite) is killed by SIGKILL', status: '137, with “The dev server was killed by SIGKILL.”' },
  { cmd: 'stone preview', case: 'Ctrl+C or SIGTERM', status: '0, the server is stopped first' },
  { cmd: 'any command', case: 'stone.config.mjs or stone.config.js exists and cannot be loaded', status: '1, with “Cannot load ./stone.config.mjs: the reason”' },
  { cmd: 'stone build', case: 'rollup.config.mjs or rollup.config.js exists and cannot be loaded', status: '1, with “Cannot load rollup.config.mjs: the reason”' },
  { cmd: 'stone <custom>', case: 'your command returns a response with a status code, or throws', status: 'that status code; 1 when it throws' },
  { cmd: 'stone <custom>', case: 'SIGINT or SIGTERM arrives while your command runs', status: <>130 or 143, at once: the CLI does not wait for your command to finish stopping, see <a href='/docs/extending/commands#when-someone-stops-a-command'>Create CLI commands</a></> }
]

/**
 * Reference: the CLI.
 */
@Page(PATH, { layout: 'docs' })
export class Cli implements IPage<ReactIncomingEvent> {
  head (): HeadContext {
    return {
      title: 'CLI reference',
      description: 'The stone command line: dev, build, preview, export, and your own handlers as commands.'
    }
  }

  render (): JSX.Element {
    return (
      <>
        <ArticleTop eyebrow='Reference' title='CLI reference' />
        <Lead>
          One command line drives every project type. It reads the same Blueprint your app does, so
          the commands available reflect the adapters you stacked, not a fixed list.
        </Lead>

        <H2>Commands</H2>
        <div className='table-wrap'>
          <table>
            <thead><tr><th>Command</th><th>Alias</th><th>What it does</th></tr></thead>
            <tbody>
              {COMMANDS.map((c) => <tr key={c.cmd}><td>{c.cmd}</td><td><code>{c.alias}</code></td><td>{c.desc}</td></tr>)}
            </tbody>
          </table>
        </div>
        <p>
          Names and aliases are interchangeable: <code>stone dev</code> is <code>stone serve</code>,
          <code> stone prod</code> is <code>stone build</code>. The list is not fixed. It grows with the
          adapters you stack, because each command is itself a handler the CLI adapter resolves from the
          Blueprint.
        </p>

        <H2>Flags</H2>
        <div className='table-wrap'>
          <table>
            <thead><tr><th>Flag</th><th>On</th><th>What it does</th></tr></thead>
            <tbody>
              {FLAGS.map((f) => <tr key={f.flag}><td><code>{f.flag}</code></td><td>{f.on}</td><td>{f.desc}</td></tr>)}
            </tbody>
          </table>
        </div>
        <p>
          A flag is a shortcut over the Blueprint: <code>--ssg</code> is the same decision as
          <code> stone.builder.rendering = 'ssg'</code>, taken for one run instead of written into config.
        </p>

        <H2>Exit status</H2>
        <p>
          A deploy script under <code>set -e</code>, a CI job and <code>npm run</code> all read the
          status the CLI ends with, so it means the same thing for every command:
        </p>
        <div className='table-wrap'>
          <table>
            <thead><tr><th>Status</th><th>Meaning</th></tr></thead>
            <tbody>
              {EXIT_CODES.map((c) => <tr key={c.status}><td><code>{c.status}</code></td><td>{c.means}</td></tr>)}
            </tbody>
          </table>
        </div>
        <p>
          What a signal means depends on the command, and the command is the one that knows. A build
          that is interrupted did not finish, so it is not a success: it ends with 130 or 143, never
          with <code>0</code>. A development server, a preview and a watch are made to be stopped, so
          stopping them is what they were asked to do: they stop what they launched, wait until it is
          gone (force it with <code>SIGKILL</code> after five seconds if it ignores the request), and end
          with <code>0</code>. A second Ctrl+C while they stop is ignored. <code>stone preview</code> runs
          your build through the same supervisor as <code>stone dev</code>, so it stops the same way.
        </p>
        <div className='table-wrap'>
          <table>
            <thead><tr><th>Command</th><th>What happens</th><th>Status</th></tr></thead>
            <tbody>
              {EXIT_CASES.map((c) => <tr key={c.cmd + c.case}><td><code>{c.cmd}</code></td><td>{c.case}</td><td>{c.status}</td></tr>)}
            </tbody>
          </table>
        </div>
        <Code file='terminal' lang='bash'>{`stone build &
pid=$!
kill -TERM $pid     # a CI timeout, a supervisor, kill
wait $pid; echo $?  # 143: an interrupted build is not a success`}</Code>
        <H3>When the configuration is broken</H3>
        <p>
          Every command reads <code>stone.config.mjs</code> (or <code>stone.config.js</code>) before it
          does anything. No file is fine: the defaults apply. A file that is there and cannot be
          loaded, because of a syntax error, an exception while it runs or an import it cannot
          resolve, stops the command with <code>Cannot load ./stone.config.mjs</code> and the reason,
          and the status is <code>1</code>. The defaults never run in its place. The same goes for
          <code> rollup.config.mjs</code>, which replaces the default Rollup configuration of a service
          build. A first-party plugin (<code>@stone-js/*</code>) whose module fails to load is the one
          exception: it is skipped without a word, because a plugin is an extra and a broken
          dependency must not stop your build. See{' '}
          <a href='/docs/extending/cli-plugins'>Participate in the build</a>.
        </p>

        <H2>Typical flow</H2>
        <Code file='terminal' lang='bash'>{`npm create @stone-js@latest my-app   # scaffold
cd my-app
npm run dev                          # stone dev
npm run build                        # stone build
npm run preview                      # stone preview`}</Code>

        <H2>The codegen directory</H2>
        <p>
          The CLI generates a <code>.stone/</code> directory during a build: the entry that
          discovers your modules, and the wiring for the chosen target. It is derived output, safe
          to delete, and regenerated on the next build. Do not edit it or commit it.
        </p>

        <Callout kind='note' title='Handlers as commands'>
          With <code>@stone-js/node-cli-adapter</code> stacked, a handler is invokable as a
          command. The same domain that answers HTTP answers <code>stone tasks:list</code>, because
          a command is just another cause the adapter normalises into an intention.
        </Callout>

        <Pager {...siblings(PATH)} />
      </>
    )
  }
}
