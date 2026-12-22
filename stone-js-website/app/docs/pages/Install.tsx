import { JSX } from 'react'
import { Code, CodeGroup } from '../components/Code'
import { siblings } from '../nav'
import { HeadContext, IPage, Page, ReactIncomingEvent, StoneLink } from '@stone-js/use-react'
import { ArticleTop, Lead, H2, H3, Callout, PropsTable, Pager } from '../components/content'

const PATH = '/docs/start/install'

const MODULE_GROUPS = [
  { group: 'Core', modules: 'router, env, config-source, filesystem' },
  { group: 'Frontend', modules: 'use-react, use-view, browser-adapter' },
  { group: 'Mobile', modules: 'use-react-native, react-native-adapter' },
  { group: 'Domain and API', modules: 'validation, resources, openapi, mcp, auth, authz, rate-limit, i18n, store' },
  { group: 'Infrastructure', modules: 'cache, queue, event-bus, realtime, notifications, cloud-file, telemetry' },
  { group: 'Node runtimes', modules: 'node-http-adapter, node-cli-adapter, node-ws-adapter' },
  { group: 'Edge and Web-standard', modules: 'fetch-adapter, edge-adapter' },
  { group: 'AWS', modules: 'aws-lambda-http-adapter, aws-lambda-adapter, aws-apigw-ws-adapter' },
  { group: 'Azure', modules: 'azure-functions-http-adapter, azure-functions-adapter' },
  { group: 'GCP', modules: 'gcp-cloud-functions-http-adapter, gcp-cloud-functions-adapter' },
  { group: 'Tencent', modules: 'tencent-scf-http-adapter, tencent-scf-adapter' },
  { group: 'Alibaba', modules: 'alibaba-fc-http-adapter, alibaba-fc-adapter' }
]

/**
 * Start here: install and scaffold.
 */
@Page(PATH, { layout: 'docs' })
export class Install implements IPage<ReactIncomingEvent> {
  head (): HeadContext {
    return {
      title: 'Install & create',
      description: 'Scaffold a Stone.js application in one command, then run it locally.'
    }
  }

  render (): JSX.Element {
    return (
      <>
        <ArticleTop eyebrow='Start here' title='Install & create' />
        <Lead>
          One command scaffolds a working application: a domain, a context to run it locally, and
          the build tooling wired up. You will write logic within minutes, and choose where it
          deploys later.
        </Lead>

        <H2>Requirements</H2>
        <p>
          Node.js 20.11 or newer, which is what <code>@stone-js/cli</code> declares in
          its <code>engines</code>, and a package manager. Stone.js is ESM-only and ships modern
          JavaScript and TypeScript. Nothing else is required to start; adapters are added per context, not upfront.
        </p>
        <Code lang='bash' file='terminal'>{`node -v   # v20.11 or newer`}</Code>
        <p>
          Managing several Node versions? <a href='https://github.com/nvm-sh/nvm' target='_blank' rel='noopener noreferrer'>nvm</a> makes
          switching painless.
        </p>

        <H2>Create a project</H2>
        <p>
          One command scaffolds a working app with your package manager of choice. It is interactive
          by default; the tabs below use each manager's <code>create</code> command.
        </p>
        <CodeGroup files={[
          { name: 'npm', lang: 'bash', code: 'npm create @stone-js@latest my-app\ncd my-app && npm run dev' },
          { name: 'pnpm', lang: 'bash', code: 'pnpm create @stone-js@latest my-app\ncd my-app && pnpm dev' },
          { name: 'yarn', lang: 'bash', code: 'yarn create @stone-js my-app\ncd my-app && yarn dev' }
        ]} />
        <p>
          The scaffolder asks what you are building, one question at a time, and writes nothing until
          you confirm the summary. Every answer is a feature it adds to a working app; none of them
          locks the domain to a platform.
        </p>
        <PropsTable nameHeader='Question' rows={[
          { name: 'Project name', type: 'text', desc: 'The directory it creates. If it already exists, you are asked whether to remove what is in it.' },
          { name: 'Static type checker', type: 'TypeScript | None', desc: 'None gives you a JavaScript project: the .ts files under app/ become .js, with the types stripped and the decorators kept.' },
          { name: 'Starter template', type: 'one of the starters', desc: 'Skipped when you pass --starter. The starters come from the official pack, or from the links you pass with --starters.' },
          { name: 'Package manager', type: 'npm | Yarn | pnpm', desc: 'The one that installs what you pick below.' },
          { name: 'Stone modules', type: 'any number', desc: 'Packages to install as dependencies. Selecting none is a valid answer. The list is below.' },
          { name: 'Testing framework', type: 'None | Vitest', desc: 'Vitest is installed as a development dependency. None removes the test scripts and the runner config.' },
          { name: 'Initialize Git repository', type: 'yes | no', desc: 'Runs git init and makes a first commit.' }
        ]} />
        <p>
          Pressing Ctrl+C at a prompt, or answering no to the final confirmation, ends with
          {' '}<code>Operation cancelled. Nothing was created.</code> and the status <code>0</code>: choosing not to
          proceed is a complete answer, not a failure.
        </p>

        <H3>The modules it offers</H3>
        <p>
          Every module a new application can opt into is in the list, so you do not have to know a
          package exists to pick it. Anything you skip, you install later with your package manager;
          each module&apos;s page says how to enable it.
        </p>
        <div className='table-wrap'>
          <table>
            <thead><tr><th>Group</th><th>Packages, all under the <code>@stone-js</code> scope</th></tr></thead>
            <tbody>
              {MODULE_GROUPS.map((g) => <tr key={g.group}><td>{g.group}</td><td>{g.modules}</td></tr>)}
            </tbody>
          </table>
        </div>
        <p>
          <code>@stone-js/testing</code> is not in the list on purpose. It is a development tool, every
          starter already carries it as a development dependency, and a module picked here is installed
          as a runtime dependency. The same goes for the CLI itself and for the building blocks that
          come with a module or an adapter.
        </p>

        <p>Three shortcuts, passed after <code>--</code> with npm:</p>
        <PropsTable nameHeader='Shortcut' rows={[
          { name: '-- -y', type: 'flag', desc: 'Skip the prompts and accept the defaults: the basic service starter, TypeScript, npm, Vitest, no extra module and a Git repository (yarn/pnpm: -y). Name the project as the first argument, or it is called stone-project.' },
          { name: '-- --starter <id>', type: 'flag', desc: 'Scaffold this starter and skip the starter question, e.g. basic-react-declarative. An id that matches no starter fails and lists the ones that exist.' },
          { name: '-- --force', type: 'flag', desc: 'Remove the target directory, if it exists, without asking. The scaffold always starts from an empty directory, so scaffolding into the current directory with . needs it too, and deletes what the directory holds.' }
        ]} />

        <H2>Run it</H2>
        <Code lang='bash' file='terminal'>{`npm run dev      # local dev server, hot reload
npm run build    # production build for your target
npm run preview  # serve the production build`}</Code>
        <p>
          <code>build</code> emits a single, self-contained artifact in <code>dist/</code>, no
          <code> node_modules</code> to ship, ready to drop onto any JavaScript runtime. Where it goes
          is the deploy step, which the next page is about.
        </p>

        <H3>Project shape</H3>
        <Code file='my-app/' lang='text'>{`app/            your domain: handlers, services, pages
  Application.ts  the app manifest (adapters live here)
assets/         styles and static files
stone.config.mjs  build and rendering config`}</Code>

        <Callout kind='note' title='Decorators, the modern way'>
          Stone.js runs TC39 stage-3 decorators with Symbol.metadata, compiled with the 2023-11
          proposal. The scaffold also sets <code>experimentalDecorators: true</code> in
          <code> tsconfig.json</code>. That flag only tells the type checker which decorator shape to
          expect: without it TypeScript rejects method decorators such as <code>@Get</code>
          (<code>TS1241</code>). It does not change what runs. Keep what the scaffold wrote; if you
          wire a project by hand, <StoneLink to='/docs/start/troubleshooting'>Troubleshooting</StoneLink> has
          the details, including the one runner setting that must differ.
        </Callout>

        <Callout kind='future' title='You have not chosen a runtime'>
          Notice what did not happen: you never picked "a server project" or "an edge project".
          You made an application. Which context it collapses into is a decision you still hold,
          and can change without touching the domain.
        </Callout>

        <Pager {...siblings(PATH)} />
      </>
    )
  }
}
