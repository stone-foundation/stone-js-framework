import { JSX } from 'react'
import { Code, CodeTabs } from '../../components/Code'
import { siblings } from '../../nav'
import { HeadContext, IPage, Page, ReactIncomingEvent } from '@stone-js/use-react'
import { ArticleTop, Lead, H2, H3, Callout, Principle, PropsTable, SeeAlso, Pager } from '../../components/content'

const PATH = '/docs/extensions/auth'

const DECL = `
import { EventHandler, Get, Post } from '@stone-js/router'
import { requireAuth, requireScopes } from '@stone-js/auth'

@EventHandler('/tasks')
export class TaskController {
  @Get('/', { middleware: [requireAuth()] })              // must be authenticated
  list () { return this.tasks.list() }

  @Post('/', { middleware: [requireScopes('tasks:write')] })  // must hold the scope
  create (event) { return this.tasks.add(event.get('title')) }
}
`

const IMP = `
import { defineEventHandler, defineRoutes } from '@stone-js/router'
import { requireAuth, requireScopes } from '@stone-js/auth'

export const routes = defineRoutes([
  [defineEventHandler(TaskController, 'list'),
    { path: '/tasks', method: 'GET', middleware: [requireAuth()] }],
  [defineEventHandler(TaskController, 'create'),
    { path: '/tasks', method: 'POST', middleware: [requireScopes('tasks:write')] }]
])
`

/**
 * Extensions: authentication.
 */
@Page(PATH, { layout: 'docs' })
export class Auth implements IPage<ReactIncomingEvent> {
  head (): HeadContext {
    return {
      title: 'Auth',
      description: 'Stateless authentication on JWT and OAuth, edge-native with no session store. Guard routes with requireAuth and requireScopes.'
    }
  }

  render (): JSX.Element {
    return (
      <>
        <ArticleTop eyebrow='Extensions' title='Auth' />
        <Lead>
          Authentication asks one question: who is calling. <code>@stone-js/auth</code> answers it
          statelessly, verifying a JWT or OAuth token at the boundary, so there is no session store to
          run and the same guard works on Node, on the edge, and in an agent call.
        </Lead>

        <H2>Install</H2>
        <Code file='terminal' lang='bash'>{`npm i @stone-js/auth`}</Code>

        <H2>Enabling it</H2>
        <p>
          Auth is enabled the way every Stone.js module is, with its decorator or with its blueprint.
          Either one registers the service provider and the kernel middleware that verifies the Bearer
          token carried by each request.
        </p>
        <CodeTabs
          file='app/Application.ts'
          decl={`import { Auth } from '@stone-js/auth'
import { StoneApp } from '@stone-js/core'

@Auth()
@StoneApp({ name: 'my-app' })
export class Application {}`}
          imp={`import { defineStoneApp } from '@stone-js/core'
import { authBlueprint } from '@stone-js/auth'

export const Application = defineStoneApp({ name: 'my-app' }, [authBlueprint])`}
        />

        <H2>Configure the signing strategy</H2>
        <p>
          Nothing is verified until you say how tokens are signed. Use a shared HMAC{' '}
          <code>secret</code> for symmetric JWT, or a <code>publicKey</code>/<code>jwksUri</code> to
          verify tokens minted by an external identity provider. Read secrets from the environment,
          never hard-code them.
        </p>
        <CodeTabs
          file='app/configurations/AuthConfiguration.ts'
          decl={`import { getString } from '@stone-js/env'
import { Configuration, IBlueprint, IConfiguration } from '@stone-js/core'

@Configuration()
export class AuthConfiguration implements IConfiguration {
  configure (blueprint: IBlueprint): void {
    blueprint
      .set('stone.auth.secret', getString('JWT_SECRET'))     // HMAC (HS256); or publicKey / jwksUri
      .set('stone.auth.issuer', 'https://your-issuer.example')
      .set('stone.auth.audience', 'your-api')
      .set('stone.auth.expiresIn', '1h')
  }
}`}
          imp={`import { getString } from '@stone-js/env'
import { defineConfig } from '@stone-js/core'

export const AuthConfiguration = defineConfig((blueprint) => {
  blueprint
    .set('stone.auth.secret', getString('JWT_SECRET'))     // HMAC (HS256); or publicKey / jwksUri
    .set('stone.auth.issuer', 'https://your-issuer.example')
    .set('stone.auth.audience', 'your-api')
    .set('stone.auth.expiresIn', '1h')
})`}
        />
        <Callout kind='important' title='Provide one verification strategy'>
          A shared <code>secret</code> (HMAC), an asymmetric <code>publicKey</code> (RS/ES), or a
          remote <code>jwksUri</code>. For third-party OAuth/OIDC, point <code>jwksUri</code> at the
          provider's JWKS endpoint and set <code>issuer</code>/<code>audience</code> to match the
          tokens you accept. If several are set, the first of <code>jwksUri</code>,{' '}
          <code>secret</code> and <code>publicKey</code>, in that order, is the one that verifies.
        </Callout>

        <H3>Signing tokens yourself</H3>
        <p>
          Verifying never needs a private key. <code>privateKey</code> is for an application that
          mints its own tokens: a PKCS8 PEM that <code>sign()</code> signs with, paired with the{' '}
          <code>publicKey</code> that verifies. It is not set by default, and a shared{' '}
          <code>secret</code> signs too, so when both are set the secret is what signs. With neither,
          <code>sign()</code> throws an <code>AuthConfigError</code> saying so.
        </p>
        <CodeTabs
          file='app/Application.ts'
          decl={`import { Auth } from '@stone-js/auth'
import { getString } from '@stone-js/env'
import { StoneApp } from '@stone-js/core'

@Auth({
  algorithm: 'RS256',
  privateKey: getString('JWT_PRIVATE_KEY'),   // signs the tokens this application mints
  publicKey: getString('JWT_PUBLIC_KEY')      // verifies the tokens it receives
})
@StoneApp({ name: 'my-app' })
export class Application {}`}
          imp={`import { getString } from '@stone-js/env'
import { authBlueprint } from '@stone-js/auth'
import { defineConfig, defineStoneApp } from '@stone-js/core'

export const Application = defineStoneApp({ name: 'my-app' }, [authBlueprint])

export const AppConfig = defineConfig((blueprint) => {
  blueprint.set('stone.auth.algorithm', 'RS256')
  blueprint.set('stone.auth.privateKey', getString('JWT_PRIVATE_KEY'))   // signs the tokens this application mints
  blueprint.set('stone.auth.publicKey', getString('JWT_PUBLIC_KEY'))     // verifies the tokens it receives
})`}
        />
        <PropsTable rows={[
          { name: 'secret', type: 'string', desc: 'A shared HMAC secret: verifies, and signs.' },
          { name: 'publicKey', type: 'PEM (SPKI)', desc: 'Verifies tokens signed with the matching private key.' },
          { name: 'privateKey', type: 'PEM (PKCS8)', desc: 'Signs the tokens your application mints. Never used to verify.' },
          { name: 'jwksUri', type: 'string', desc: "The provider's JWKS endpoint: verifies tokens minted by an external identity provider." },
          { name: 'issuer / audience', type: 'string', desc: 'Checked on every token, and stamped on the ones you sign.' },
          { name: 'algorithm', type: 'string', default: "'HS256'", desc: "The signing algorithm. A publicKey verifies as 'RS256' unless you say otherwise." },
          { name: 'algorithms', type: 'string[]', desc: 'The algorithms a token may declare to be accepted.' },
          { name: 'expiresIn', type: 'string | number', default: "'1h'", desc: 'How long a token you sign lives.' },
          { name: 'clockTolerance', type: 'string | number', desc: 'Leeway when checking expiry, for clocks that disagree.' },
          { name: 'resolveUser', type: '(claims) => user', default: 'the claims', desc: 'Turns verified claims into the principal your code reads.' }
        ]} />

        <H2>Identity at the boundary</H2>
        <Principle
          principle={
            <p>
              Identity should be established once, at the edge, and carried as context, not re-derived
              deep in the code. Server-held state ties you to one machine; a token verified at the
              boundary travels wherever the request does.
            </p>
          }
          incarnation={
            <p>
              Guards are middleware. <code>requireAuth()</code> rejects anonymous calls with a
              <code> 401</code>; <code>requireScopes(...)</code> additionally demands OAuth scopes,
              rejecting a missing one with a <code>403</code>. The verified principal is then available
              on the event.
            </p>
          }
        />
        <CodeTabs file='app/Tasks.ts' decl={DECL} imp={IMP} />

        <H2>Guards</H2>
        <PropsTable nameHeader='Guard' rows={[
          { name: 'requireAuth()', type: '() => middleware', desc: 'Require a valid token; 401 when anonymous.' },
          { name: 'requireScopes(...scopes)', type: '(...string) => middleware', desc: 'Require every listed OAuth scope; 401 when anonymous, 403 when a scope is missing.' }
        ]} />

        <p>
          A route can also say what it requires, with <code>auth: true</code> for a signed-in caller
          or <code>auth: 'tasks:write'</code> for a scope, and a handler can say it with{' '}
          <code>@Protect()</code> or <code>@Protect('tasks:write')</code>. The refusals are the same{' '}
          <code>401</code> and <code>403</code>. These declarations are read by a router middleware:
          without a router, they are recorded and nothing else happens, so the handler is reached by
          anyone.
        </p>

        <H3>Reading the principal</H3>
        <CodeTabs
          file='app/Tasks.ts'
          decl={`import { EventHandler, Get } from '@stone-js/router'
import { requireAuth } from '@stone-js/auth'

@EventHandler('/tasks')
export class TaskController {
  @Get('/mine', { middleware: [requireAuth()] })
  mine (event: IncomingHttpEvent) {
    const user = event.getUser()           // the authenticated principal
    return this.tasks.ownedBy(user.id)
  }
}`}
          imp={`import { defineRoutes } from '@stone-js/router'
import { requireAuth } from '@stone-js/auth'

const mine = ({ tasks }) => (event: IncomingHttpEvent) => {
  const user = event.getUser()             // the authenticated principal
  return tasks.ownedBy(user.id)
}

export const routes = defineRoutes([
  [mine, { path: '/tasks/mine', method: 'GET', isFactory: true, middleware: [requireAuth()] }]
])`}
        />

        <H3>Turning a token into your own principal</H3>
        <p>
          Verification produces claims. Which <em>user</em> those claims mean is your application's
          question, so <code>resolveUser</code> answers it: it receives the verified claims and returns
          whatever your code should see, and the same <code>requireAuth</code> /
          {' '}<code>requireScopes</code> guards work on top of it unchanged.
        </p>
        <CodeTabs
          file='app/Application.ts'
          decl={`import { Auth } from '@stone-js/auth'
import { StoneApp } from '@stone-js/core'

@Auth({
  resolveUser: async (claims) => await users.findById(claims.sub)   // awaited: a store lookup
})
@StoneApp({ name: 'my-app' })
export class Application {}`}
          imp={`import { authBlueprint } from '@stone-js/auth'
import { defineConfig, defineStoneApp } from '@stone-js/core'

export const Application = defineStoneApp({ name: 'my-app' }, [authBlueprint])

export const AppConfig = defineConfig((blueprint) => {
  blueprint.set('stone.auth.resolveUser', async (claims) => await users.findById(claims.sub))   // awaited: a store lookup
})`}
        />
        <p>
          The principal is then read with <code>event.getUser()</code>. Not
          {' '}<code>event.get('user')</code>: it travels through a resolver rather than as metadata, so
          the generic accessor does not reach it.
        </p>
        <Code file='app/TasksController.ts'>{`const user = event.getUser<User>()   // the authenticated principal, or undefined`}</Code>

        <H3>In an agent call</H3>
        <p>
          When a route is exposed as a tool, the agent&apos;s call is made by the caller who made the
          request to the MCP endpoint: its bearer authenticates the route, <code>requireAuth()</code>{' '}
          refuses an anonymous caller, and <code>event.getUser()</code> reads the principal inside the
          tool, exactly as over HTTP. See the MCP server page.
        </p>

        <Callout kind='note' title='Stateless by design'>
          Nothing here touches a session table. The token is verified on each request, which is what
          lets auth run unchanged on serverless and edge runtimes. Configure issuers and keys through
          the auth blueprint / environment.
        </Callout>

        <SeeAlso links={[
          { title: 'Authorization', path: '/docs/extensions/authorization' },
          { title: 'MCP server', path: '/docs/extensions/mcp-server' },
          { title: 'Route middleware', path: '/docs/routing/middleware' },
          { title: 'Cookies', path: '/docs/essentials/cookies' }
        ]} />
        <Pager {...siblings(PATH)} />
      </>
    )
  }
}
