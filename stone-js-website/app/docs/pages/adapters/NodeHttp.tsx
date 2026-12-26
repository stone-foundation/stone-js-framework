import { JSX } from 'react'
import { Code, CodeTabs } from '../../components/Code'
import { siblings } from '../../nav'
import { HeadContext, IPage, Page, ReactIncomingEvent } from '@stone-js/use-react'
import { ArticleTop, Lead, H2, H3, Callout, PropsTable, SeeAlso, Pager } from '../../components/content'

const PATH = '/docs/adapters/node-http'

const DECL = `
import { StoneApp } from '@stone-js/core'
import { Routing } from '@stone-js/router'
import { NodeHttp } from '@stone-js/node-http-adapter'

@NodeHttp({ default: true })   // serve HTTP on Node
@Routing()
@StoneApp({ name: 'tasks' })
export class Application {}
`

const IMP = `
import { defineStoneApp } from '@stone-js/core'
import { routerBlueprint } from '@stone-js/router'
import { nodeHttpAdapterBlueprint } from '@stone-js/node-http-adapter'

export const App = defineStoneApp(
  { name: 'tasks' },
  [routerBlueprint, nodeHttpAdapterBlueprint]
)
`

const ROOT_DECL = `
import { getString } from '@stone-js/env'
import { Configuration, IBlueprint } from '@stone-js/core'

@Configuration()
export class StaticFilesConfiguration {
  configure (blueprint: IBlueprint): void {
    blueprint.set('stone.http.files.rootDir', getString('STATIC_DIR', '/srv/public'))
  }
}
`

const ROOT_IMP = `
import { getString } from '@stone-js/env'
import { defineConfig } from '@stone-js/core'

export const StaticFilesConfiguration = defineConfig((blueprint) => {
  blueprint.set('stone.http.files.rootDir', getString('STATIC_DIR', '/srv/public'))
})
`

const LIMIT_DECL = `
import { Configuration, IBlueprint } from '@stone-js/core'

@Configuration()
export class BodyLimitConfiguration {
  configure (blueprint: IBlueprint): void {
    blueprint.set('stone.http.body.limit', '1mb')
  }
}
`

const LIMIT_IMP = `
import { defineConfig, IBlueprint } from '@stone-js/core'

export const BodyLimitConfiguration = defineConfig((blueprint: IBlueprint) => {
  blueprint.set('stone.http.body.limit', '1mb')
})
`

/**
 * Adapters: Node HTTP.
 */
@Page(PATH, { layout: 'docs' })
export class NodeHttp implements IPage<ReactIncomingEvent> {
  head (): HeadContext {
    return {
      title: 'Node HTTP adapter',
      description: 'Serve your domain as a production HTTP server on Node: install, enable, configure, and run.'
    }
  }

  render (): JSX.Element {
    return (
      <>
        <ArticleTop eyebrow='Adapters' title='Node HTTP' />
        <Lead>
          <code>@stone-js/node-http-adapter</code> serves your domain over HTTP on a Node process. It
          is the adapter most projects start with, and the one behind <code>stone dev</code> for
          backend apps.
        </Lead>

        <H2>Install</H2>
        <Code file='terminal' lang='bash'>{`npm i @stone-js/node-http-adapter`}</Code>

        <H2>Enable it</H2>
        <p>
          Add the decorator (or the blueprint) to the manifest. <code>default: true</code> marks it as
          the adapter to run when several are stacked and none is selected another way.
        </p>
        <CodeTabs file='app/Application.ts' decl={DECL} imp={IMP} />
        <Code file='terminal' lang='bash'>{`npm run dev                 # local server, hot reload
curl localhost:8080/tasks   # your routes, served`}</Code>

        <H2>Configuration</H2>
        <PropsTable rows={[
          { name: 'default', type: 'boolean', default: 'false', desc: 'Run this adapter by default when several are stacked.' },
          { name: 'url', type: 'string', default: 'http://localhost:8080', desc: 'Where the server listens. Left at the default, HOST and PORT from the environment are honoured.' },
          { name: 'isSsl', type: 'boolean', default: 'false', desc: <>Serve over HTTPS: the server is made with <code>https.createServer</code>, from the <code>key</code> and <code>cert</code> you put in <code>server</code>. An <code>https://</code> URL alone does not turn it on.</> },
          { name: 'server', type: 'object', default: '{}', desc: <>Options for Node&apos;s <code>http.createServer</code> (or <code>https.createServer</code>), and the knobs that harden the server: <code>maxHeadersCount</code> (100), <code>headersTimeout</code> (60000), <code>requestTimeout</code> (300000), <code>keepAliveTimeout</code> (5000) and <code>maxRequestsPerSocket</code> (no limit). The size of a request body is not one of them, see below.</> },
          { name: 'serverMiddleware', type: 'Array<(req, res, next) => void>', default: '[]', desc: <>Connect-style middleware that runs on the raw Node request and response, before Stone.js sees the request. It can answer by itself, a health check for instance, and the request then never reaches your routes.</> },
          { name: 'printUrls', type: 'boolean', desc: <>Print the local URL when the server starts, and the network one when the server is bound to every interface. Left unset, the adapter prints nothing. The entry that <code>stone build</code> generates turns it on (<code>node dist/server.mjs</code> prints the addresses), and <code>stone dev</code> turns it on for the first launch of a session only, not for the restarts that follow an edit.</> },
          { name: 'shutdownGracePeriod', type: 'number', default: '10000', desc: 'How long requests in flight have to finish on SIGINT/SIGTERM before the process exits anyway.' }
        ]} />
        <p>
          These are the options of <code>@NodeHttp()</code>, and the keys{' '}
          <code>stone.adapter.url</code>, <code>stone.adapter.server</code> and so on once the adapter
          is selected.
        </p>
        <Callout kind='note' title='A graceful shutdown that actually ends'>
          On <code>SIGINT</code> or <code>SIGTERM</code> the server stops accepting, runs your
          <code> onStop</code> hooks, and closes idle keep-alive connections at once, because a socket
          sitting idle has no request to wait for and would otherwise hold the process open forever.
          Requests in flight get the grace period, then the process exits regardless. That upper bound
          is what makes a rolling restart predictable: your orchestrator never has to hard-kill a
          container that promised to leave.
        </Callout>
        <p>
          It builds on <code>@stone-js/http-core</code>, so the request and response model, cookies,
          headers and file uploads are the runtime-agnostic ones documented in Essentials.
        </p>

        <H3>Request body size</H3>
        <p>
          The body of a request is read up to <code>stone.http.body.limit</code>, <code>100kb</code>{' '}
          unless you change it. A larger body is answered <code>413 Payload Too Large</code> before
          your handler runs. Set the key in a configuration step.
        </p>
        <CodeTabs file='app/BodyLimitConfiguration.ts' decl={LIMIT_DECL} imp={LIMIT_IMP} />

        <H2>Where it listens</H2>
        <p>
          Three rules, in this order. A <code>url</code> you declared always wins, because an
          application that pinned one said what it meant. Left at the default, <code>HOST</code> and{' '}
          <code>PORT</code> from the environment are honoured, which is how Cloud Run, Heroku, Render,
          Fly, App Runner and Railway tell a process where to listen. And when the port comes from the
          environment without a <code>HOST</code>, the server binds <strong>every interface</strong>{' '}
          rather than loopback.
        </p>
        <Callout kind='note' title='Why the port implies the interface'>
          A platform that assigns the port is going to reach the process from outside its container,
          and loopback answers nobody there. Locally, where nothing assigns a port, the default stays
          loopback: <code>stone dev</code> does not put a development server on your network without
          being asked, and the startup banner prints the network address only when that address can
          actually answer.
        </Callout>

        <H2>Static files</H2>
        <p>
          The adapter does not serve files itself. Files are served by <code>StaticFileMiddleware</code>,
          from <code>@stone-js/http-core</code>: it answers a request with the file at that path under
          one directory, and passes every other request on. A React SSR build registers it for you, so
          the client bundle, the stylesheet, <code>index.html</code> and what you put in
          {' '}<code>public/</code> are answered by the server itself. An application without a React
          SSR build serves no file until it registers that middleware.
        </p>
        <PropsTable nameHeader='Key' rows={[
          { name: 'stone.http.files.rootDir', type: 'string', default: 'the build directory', desc: 'The one directory files are served from. In an SSR build, the directory of the generated server entry, which is the build output (dist/).' }
        ]} />
        <p>
          The generated entry sets that key from <code>import.meta.url</code> when the server starts, so
          it follows <code>dist/</code> wherever it is. Start the server from the project root, from
          {' '}<code>dist/</code> or from any other directory, or copy <code>dist/</code> into an image
          or onto another machine: the same files are served. The project around it is not: its
          {' '}<code>package.json</code>, your sources and a <code>.env</code> answer 404.
        </p>
        <p>
          Set the key yourself only when the files live somewhere else, a volume that holds the client
          build for instance. What you set wins over the build's value, and it replaces it: the server
          then serves that directory and no other, so that directory has to hold the client files too.
        </p>
        <CodeTabs file='app/StaticFilesConfiguration.ts' decl={ROOT_DECL} imp={ROOT_IMP} />
        <Callout kind='important' title='Outside a React SSR build, name the directory'>
          If you register <code>StaticFileMiddleware</code> (<code>MetaStaticFileMiddleware</code>)
          yourself and set no <code>stone.http.files.rootDir</code>, it falls back on the
          process's working directory: started from the project root, it serves the project,
          {' '}<code>package.json</code> included. That default belongs to <code>@stone-js/http-core</code>;
          the SSR build avoids it by setting the key, so in any other application set it explicitly.
        </Callout>

        <H2>Deploy</H2>
        <p>
          Build and run the Node output behind your process manager or container. Because the domain is
          untouched by this adapter, the same code can later move to the edge or a Lambda by swapping
          the adapter, not the app.
        </p>
        <Code file='terminal' lang='bash'>{`npm run build      # produces the Node server
node dist/server.mjs`}</Code>
        <p>
          <code>dist/</code> is the whole deployable. Start it from the project root, from
          {' '}<code>dist/</code> or from any other directory, or copy it to another machine: it needs
          neither your sources nor a <code>node_modules</code> beside it, because the build bundles your
          dependencies into it.
        </p>
        <p>
          A minimal production container: multi-stage, and the runtime stage carries only
          {' '}<code>dist/</code>.
        </p>
        <Code file='Dockerfile' lang='docker'>{`# --- build stage ---
FROM node:22-slim AS build
WORKDIR /app
COPY package*.json ./
RUN npm ci
COPY . .
RUN npm run build                       # -> dist/server.mjs

# --- runtime stage ---
FROM node:22-slim
WORKDIR /app
ENV NODE_ENV=production
# Tells the server which port to listen on, and with it to bind every interface rather than
# loopback, which nothing outside the container can reach. A platform that injects its own PORT
# overrides this one.
ENV PORT=8080
COPY --from=build /app/dist ./dist
EXPOSE 8080
CMD ["node", "dist/server.mjs"]`}</Code>
        <Callout kind='note' title='The one exception: peer and optional dependencies'>
          What you list under <code>dependencies</code> is bundled. What your own
          {' '}<code>package.json</code> lists under <code>peerDependencies</code> or
          {' '}<code>optionalDependencies</code> is left out of a Node server build, and the server then
          stops at start with <code>Cannot find package</code> until it is installed. If your
          application declares either, add an install step for them to the runtime stage.
        </Callout>

        <Callout kind='note' title='Stack it with the CLI'>
          Add <code>@NodeConsole()</code> alongside and the same domain answers CLI commands too, from
          one build. See the Node CLI adapter.
        </Callout>

        <SeeAlso links={[
          { title: 'Backend context', path: '/docs/contexts/backend' },
          { title: 'Assets', path: '/docs/frontend/assets' },
          { title: 'Node CLI', path: '/docs/adapters/node-cli' },
          { title: 'Incoming event', path: '/docs/essentials/incoming-event' }
        ]} />
        <Pager {...siblings(PATH)} />
      </>
    )
  }
}
