import { JSX } from 'react'
import { Code } from '../../components/Code'
import { siblings } from '../../nav'
import { StoneLink } from '@stone-js/use-react'
import { HeadContext, IPage, Page, ReactIncomingEvent } from '@stone-js/use-react'
import { ArticleTop, Lead, H2, H3, Callout, Principle, Aphorism, PropsTable, SeeAlso, Pager } from '../../components/content'

const PATH = '/docs/blueprint/build'

/**
 * Blueprint & build: the build process, codegen and targets.
 */
@Page(PATH, { layout: 'docs' })
export class BuildProcess implements IPage<ReactIncomingEvent> {
  head (): HeadContext {
    return {
      title: 'The build & targets',
      description: 'How the CLI turns your source into a running app: module discovery, codegen into .stone, and the target you build for.'
    }
  }

  render (): JSX.Element {
    return (
      <>
        <ArticleTop eyebrow='Blueprint & build' title='The build & targets' />
        <Lead>
          Between your source and a running application sits the CLI. It discovers your modules, builds
          the Blueprint, generates the entry for the chosen target, and bundles it. You configure the
          little that varies in one file; the rest is derived.
        </Lead>

        <H2>What a build does</H2>
        <p>
          On <code>stone build</code> the CLI scans <code>app/</code>, letting your decorators and
          <code> define*</code> modules register onto the Blueprint, generates the target entry into
          <code> .stone/</code>, and produces the output in <code>dist/</code>. There is no registry to
          maintain: add a decorated file and it is in; delete it and it is gone.
        </p>
        <Code file='terminal' lang='bash'>{`stone dev            # dev server with hot reload
stone build          # production build (rendering deduced from adapters)
stone build --ssg    # same, pre-rendered to static HTML
stone preview        # serve the production build`}</Code>

        <H2>A target is registered, not hardcoded</H2>
        <p>
          The CLI knows how to run commands. It does not know what a React application is, nor a
          native one. Each is a <em>target</em>, declared on the Blueprint under{' '}
          <code>stone.builder.builders.&lt;name&gt;</code> by the package that is qualified to answer:
          how views become an application is the renderer's business, and it carries its own build to
          prove it.
        </p>
        <PropsTable nameHeader='Target' rows={[
          { name: 'server', type: '@stone-js/cli', desc: 'A backend service, bundled with Rollup. The CLI\'s own, declared through the same public key as every other, so a first-party target has no back door.' },
          { name: 'react', type: '@stone-js/use-react', desc: 'CSR, SSR and SSG, bundled with Vite. Auto-discovered from the renderer, so installing it is all a React project does.' },
          { name: 'native', type: '@stone-js/use-react-native', desc: 'Collects your modules, then hands the bundling to Expo and Metro.' }
        ]} />
        <p>
          The consequence is worth stating plainly: <strong>a project that renders nothing installs no
          bundler.</strong> A backend service does not carry Vite, and a native application does not
          carry either. And adding a renderer to the ecosystem does not mean editing the CLI, which is
          what <StoneLink to='/docs/extending/cli-plugins'>a build plugin</StoneLink> is for.
        </p>
        <Aphorism>
          The tool that runs commands does not get to know what a view is.
        </Aphorism>

        <H2>Zero-config by default</H2>
        <p>
          There is nothing you must configure. The rendering strategy is deduced from the adapters you
          stacked, and the routes to pre-render are derived from the pages your app already declares.
          <code> stone.config.mjs</code> exists only for when you want to pin something.
        </p>
        <Code file='stone.config.mjs' lang='js'>{`import { defineBuilderConfig } from '@stone-js/cli'

// Zero-config: rendering is deduced from adapters, SSG is a build flag
// (stone build --ssg), and pre-rendered routes come from your own pages.
export default defineBuilderConfig({})`}</Code>
        <Principle
          principle={
            <p>
              A framework that already knows your adapters and your routes should not make you restate
              them. Defaults are deduced from what the app declares; configuration is a choice, never a
              tax.
            </p>
          }
          incarnation={
            <p>
              Rendering follows the adapters: a browser adapter alone is a SPA; a backend adapter alone
              is SOR (server-only rendering); both give SSR, and <code>--ssg</code> pre-renders that
              same SSR at build time. The pre-render set is collected from your scanned page routes, so
              adding a page adds a static file, with nothing to keep in sync.
            </p>
          }
        />

        <H3>Pinning it, if you want to</H3>
        <p>
          Every option stays reachable. Pin the rendering mode, add extra static paths (e.g. expanded
          parameterized routes), or tune the bundlers, all optional. The options are the keys of the
          object you pass to <code>defineBuilderConfig</code>, written flat: a key nested under a
          <code> builder</code> property is not read, and the build carries on as if you had set nothing.
        </p>
        <Code file='stone.config.mjs' lang='js'>{`import { defineBuilderConfig } from '@stone-js/cli'

export default defineBuilderConfig({
  target: 'react',                           // 'server' | 'react' | 'native' | yours (usually deduced)
  rendering: 'ssg',                          // pin instead of using the --ssg flag
  ssg: { routes: ['/posts/hello-world'] }    // ADDED to the auto-derived routes
})`}</Code>
        <p>
          The extra route is for a path no declaration can produce: here the page
          is <code>/posts/:slug</code>, a dynamic segment, and the build cannot guess which posts exist.
          A path you list has to render, or the build stops and writes nothing.
        </p>

        <H3>Config reference</H3>
        <p>
          The names below are the ones you write in <code>stone.config.mjs</code>. On the Blueprint each
          one lives under <code>stone.builder.*</code>, so <code>lazy</code> is
          <code> stone.builder.lazy</code>; the{' '}
          <StoneLink to='/docs/reference/config'>configuration reference</StoneLink> lists them by that
          name.
        </p>
        <PropsTable nameHeader='Setting' rows={[
          { name: 'target', type: 'string', desc: 'Which registered target builds this application: server, react, native, or one a package of yours registered. Usually deduced from what the app enabled.' },
          { name: 'rendering', type: "'csr' | 'ssr' | 'ssg'", desc: 'Pin the rendering mode. Deduced from adapters when omitted.' },
          { name: 'ssg.routes', type: 'string[]', desc: 'Extra static paths, ADDED to the routes auto-derived from your pages.' },
          { name: 'ssg.params', type: 'Record<string, string[]>', desc: 'The values a dynamic segment can take, so a parameterized path expands instead of being skipped.' },
          { name: 'lazy', type: 'boolean', default: 'true', desc: 'Per-route code splitting: views are cut into chunks that load on demand, and the scanned routes feed SSG. On unless you turn it off, router or not. Turning it off is what a single-file application needs, since lazy views require the application itself to live in a .ts file.' },
          { name: 'imperative', type: 'boolean', desc: 'Tell the build the application is written with define* modules rather than decorators. Deduced when omitted: the build looks for @StoneApp in your sources.' },
          { name: 'dotenv', type: 'object', desc: <>How .env files are loaded: <code>options</code> (parsing) and <code>public</code> (the files the browser receives). See <a href='#public-variables-for-the-browser'>Public variables for the browser</a>.</> },
          { name: 'input', type: '{ all, app, views, mainCSS }', desc: 'Module-discovery globs and the auto-linked entry stylesheet.' },
          { name: 'browser.excludedModules', type: 'string[]', desc: 'Modules to keep out of the browser build (server-only code).' },
          { name: 'public', type: 'string', default: "'public'", desc: 'A directory copied verbatim to the build root.' },
          { name: 'output', type: 'string', default: "'server.mjs'", desc: 'The file name of the server bundle in dist/. stone preview runs it.' },
          { name: 'vite / rollup', type: 'passthrough', desc: 'Escape hatches to the underlying Vite (frontend) and Rollup (service) configs.' }
        ]} />
        <p>
          Two escape hatches matter when you outgrow the defaults: <code>vite</code> and
          <code> rollup</code> pass options straight to the bundlers, and
          <code> browser.excludedModules</code> keeps server-only code (a database driver, a
          secret) out of the client bundle.
        </p>

        <H2>Public variables for the browser</H2>
        <p>
          A browser has no process environment, so the build gives it one. Put the variables a page
          may read in <code>.env.public</code>. The build turns them into a script that runs before
          your application and fills <code>window.process.env</code>:
        </p>
        <Code file='.env.public' lang='bash'>{`APP_NAME=Tasks
API_URL=https://api.example.org
APP_TITLE="L'équipe de nuit"
BANNER="first line
second line"
WIN_PATH='C:\\temp\\new'
SERVER_URL=\${API_URL}/v1`}</Code>
        <div className='table-wrap'>
          <table>
            <thead><tr><th>File</th><th>What the build writes</th></tr></thead>
            <tbody>
              <tr><td>.env.public</td><td>The default environment: <code>environments.js</code>, the script the page loads (and the same content as <code>environments.default.js</code>).</td></tr>
              <tr><td>.env.public.&lt;name&gt;</td><td>One more environment, <code>environments.&lt;name&gt;.js</code>, written next to the default and not loaded by the page. Any file with that shape counts, <code>.env.public.example</code> included.</td></tr>
            </tbody>
          </table>
        </div>
        <p>
          A build writes them to <code>dist/env/</code> and links <code>/env/environments.js</code> from
          <code> index.html</code>; <code>stone dev</code> serves the default one as
          <code> /environments.js</code>. With named files only and no <code>.env.public</code>, no script
          is linked. A server-rendered build links it from every document it renders, ahead of your
          application&apos;s own script, and serves it with the rest of its client output
          (<code>index.html</code>, <code>assets/</code>, <code>env/</code>) from wherever it is
          started, and answers 404 for the project&apos;s own files.
        </p>
        <p>
          Every value reaches the page exactly as written: an apostrophe, a line break or a backslash
          in a value does not break the generated file. A <code>$&#123;NAME&#125;</code> inside a value
          is expanded, because <code>dotenv.options.expand</code> is on by default. To see what the
          browser will read, run the generated file the way a page does. Run it from the project
          root; <code>@stone-js/config</code> and <code>@stone-js/env</code> have to resolve from there.
        </p>
        <Code file='public-env.mjs' lang='js'>{`import vm from 'node:vm'
import { mkdtempSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { Config } from '@stone-js/config'
import { builder, generatePublicEnvironmentsFile } from '@stone-js/cli'

const out = mkdtempSync(join(tmpdir(), 'public-env-'))
generatePublicEnvironmentsFile(Config.create({ stone: { builder } }), out)

// What the browser does: run the generated file on a page that has a window.
const window = {}
vm.runInNewContext(readFileSync(join(out, 'environments.js'), 'utf-8'), { window })
console.log(window.process.env)

// And how the application reads it there.
globalThis.window = window
const { getString } = await import('@stone-js/env')
console.log(getString('APP_TITLE'), getString('SERVER_URL'))`}</Code>
        <Code lang='bash'>{`{
  APP_NAME: 'Tasks',
  API_URL: 'https://api.example.org',
  APP_TITLE: "L'équipe de nuit",
  BANNER: 'first line\\nsecond line',
  WIN_PATH: 'C:\\\\temp\\\\new',
  SERVER_URL: 'https://api.example.org/v1'
}
L'équipe de nuit https://api.example.org/v1`}</Code>
        <p>
          To name the files yourself, set <code>dotenv.public</code>: a map from an environment name to
          <code> {'{ path, default?, override? }'}</code>. Once it is set it replaces the discovery by file
          name, so only those files are read, and the entry marked <code>default: true</code> becomes
          <code> environments.js</code>. <code>dotenv.options</code> is merged over the defaults
          (<code>expand: true</code>, <code>override: false</code>).
        </p>
        <Code file='stone.config.mjs' lang='js'>{`import { defineBuilderConfig } from '@stone-js/cli'

export default defineBuilderConfig({
  dotenv: {
    options: { expand: false },
    public: { web: { path: '.env.web', default: true } }
  }
})`}</Code>
        <Callout kind='important' title='Public means public'>
          Everything in a public file is readable by anyone who loads the page: the script is an
          ordinary static file, and a visitor can open it. Put there what the browser needs to know,
          such as an API address or a feature flag, and never a secret. A key, a password or a token
          belongs on the server, in <code>.env</code>.
        </Callout>

        <H2>The .stone directory</H2>
        <p>
          <code>.stone/</code> is generated: the entry that wires your discovered modules for the
          chosen target, plus intermediate artifacts. It is derived output, regenerated on every
          build. Never edit it or commit it; deleting it is safe.
        </p>

        <Callout kind='note' title='One source tree, every target'>
          The same <code>app/</code> builds to a Node service, an edge function, a static site or an
          agent runtime. Only the manifest (adapters) and a line of config change: "your app exists
          in every runtime, until you run it" made mechanical.
        </Callout>

        <SeeAlso links={[
          { title: 'Meta-modules & define*', path: '/docs/blueprint/meta-modules' },
          { title: 'CLI reference', path: '/docs/reference/cli' },
          { title: 'Configuration reference', path: '/docs/reference/config' }
        ]} />
        <Pager {...siblings(PATH)} />
      </>
    )
  }
}
