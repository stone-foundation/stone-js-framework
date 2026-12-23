import { JSX } from 'react'
import { Code } from '../../docs/components/Code'
import { Diagram } from '../components/Diagram'
import { ArticleLayout, articleHead } from '../ArticleLayout'
import { HeadContext, IPage, Page, ReactIncomingEvent, StoneLink } from '@stone-js/use-react'

const SLUG = 'stateless-auth-at-the-edge'

/**
 * Blog: Stateless auth at the edge (@stone-js/auth recipe).
 */
@Page(`/blog/${SLUG}`, { layout: 'site' })
export class StatelessAuthAtTheEdge implements IPage<ReactIncomingEvent> {
  head (): HeadContext {
    return articleHead(SLUG)
  }

  render (): JSX.Element {
    return (
      <ArticleLayout slug={SLUG}>
        <p className='doc-lead'>
          Authentication asks one question: who is calling. A session answers it by remembering the
          caller on the server, which ties your app to wherever that memory lives. A signed token
          answers it from the request itself: the boundary checks the signature, the handler receives
          the caller, and nothing is stored in between.
        </p>

        <h2>Why sessions break at the edge</h2>
        <p>
          A session store is shared mutable state: a table, a Redis, a sticky server. It assumes a
          long-lived process, somewhere to keep the session and a way to find it again. A serverless
          function that lives for one request and an edge runtime spread over many regions break that
          assumption. Either the session store becomes a network dependency of every request, or the
          session goes away with the process.
        </p>
        <p>
          Stone.js adds a rule of its own: it keeps no state between events, because the container is
          rebuilt for each one (see <StoneLink to='/docs/foundations/ephemeral-context'>the ephemeral
          context</StoneLink>). There is no process-level place for a session to live, and for
          identity that costs nothing: the client already holds the one thing that has to persist,
          the token.
        </p>

        <h2>Verify at the boundary, carry identity as context</h2>
        <p>
          The client sends a signed JWT in the <code>Authorization: Bearer</code> header of every
          request: a token you minted yourself, or an access token from an OAuth or OIDC provider
          that issues JWTs. The auth module&apos;s kernel middleware verifies it before routing, and the
          verified principal travels with the event. There is no session to look up, so the same code
          runs wherever a request can arrive.
        </p>

        <Diagram
          caption='The token is verified once, at the boundary; the principal rides the event inward. No session store, so the same guard runs on Node, Lambda, fetch-based edge runtimes and agent tool calls.'
          nodes={[
            { label: 'Client', sub: 'Bearer token', kind: 'client' },
            { label: 'Boundary', sub: 'verify the signature', kind: 'context' },
            { label: 'Handler', sub: 'event.getUser()', kind: 'domain' },
            { label: 'Response', sub: 'no session touched', kind: 'store' }
          ]}
        />

        <h2>Turn it on</h2>
        <p>
          <code>@Auth()</code> registers the authentication service and the kernel middleware. A small
          configuration class says how tokens are signed and what they must claim. The adapter
          decorator is the only line that names where the app runs.
        </p>
        <Code file='app/Application.ts'>{`import { Auth } from '@stone-js/auth'
import { Routing } from '@stone-js/router'
import { NodeHttp } from '@stone-js/node-http-adapter'
import { StoneApp, LogLevel } from '@stone-js/core'

@Auth()                        // verifies the Bearer token of every request that carries one
@Routing()
@NodeHttp({ default: true })   // swap this line to change where the app runs
@StoneApp({ name: 'StatelessAuth', logger: { level: LogLevel.INFO } })
export class Application {}`}</Code>
        <Code file='app/configurations/AuthConfiguration.ts'>{`import { getString } from '@stone-js/env'
import { Configuration, IBlueprint, IConfiguration } from '@stone-js/core'

@Configuration()
export class AuthConfiguration implements IConfiguration {
  configure (blueprint: IBlueprint): void {
    blueprint
      .set('stone.auth.secret', getString('JWT_SECRET'))   // throws when unset: no secret, no boot
      .set('stone.auth.issuer', 'https://issuer.example')  // reject tokens from any other issuer
      .set('stone.auth.audience', 'tasks-api')             // reject tokens meant for another API
      .set('stone.auth.algorithms', ['HS256'])             // accept only this algorithm
  }
}`}</Code>
        <p>
          There is no default secret, on purpose: a default would be a published key that lets anyone
          forge a token. With <code>JWT_SECRET</code> unset the app does not boot, it stops with{' '}
          <code>EnvError: Value for JWT_SECRET is required.</code> Use a long random value, for
          example <code>export JWT_SECRET=$(openssl rand -hex 32)</code>. When another service issues the
          tokens, replace <code>secret</code> with <code>publicKey</code> (a PEM) or{' '}
          <code>jwksUri</code> and set <code>issuer</code>, <code>audience</code> and{' '}
          <code>algorithms</code> to what that service puts in its tokens.
        </p>
        <p>
          The app only verifies. It never issues a token, and it has no login endpoint: an endpoint that
          signs a token for whoever asks would be a way to forge one. Tokens come from the service that
          knows who the caller is. To try the example locally, this script stands in for that service,
          with the same secret, issuer and audience (run it with the same <code>JWT_SECRET</code>
          exported: <code>npm run token</code>):
        </p>
        <Code file='scripts/mint.mjs'>{`import { Authenticator } from '@stone-js/auth'

const secret = process.env.JWT_SECRET

if (secret === undefined || secret === '') {
  console.error('JWT_SECRET is not set. Export the secret the app verifies with.')
  process.exit(1)
}

const [subject = 'ana', scope = 'tasks:read tasks:write'] = process.argv.slice(2)

const issuer = Authenticator.create({ secret, issuer: 'https://issuer.example', audience: 'tasks-api' })

console.log(await issuer.sign({ sub: subject, scope }))   // valid for one hour`}</Code>

        <h2>Guards are middleware</h2>
        <p>
          <code>@stone-js/auth</code> exposes guards as route middleware. <code>requireAuth()</code>
          {' '}rejects anonymous calls with a <code>401</code>; <code>requireScopes(...)</code> additionally
          demands OAuth scopes, rejecting a missing one with a <code>403</code>. The verified principal
          is then on the event.
        </p>
        <Code file='app/TaskController.ts'>{`import { EventHandler, Get, Post } from '@stone-js/router'
import { IncomingHttpEvent, JsonHttpResponse } from '@stone-js/http-core'
import { JwtClaims, requireAuth, requireScopes } from '@stone-js/auth'

@EventHandler('/tasks')
export class TaskController {
  @Get('/', { middleware: [requireAuth()] })                  // 401 when anonymous
  list (event: IncomingHttpEvent): { owner: string | undefined, tasks: unknown[] } {
    const user = event.getUser<JwtClaims>()                   // the verified principal
    return { owner: user.sub, tasks: [] }                     // read your own store here
  }

  @Post('/', { middleware: [requireScopes('tasks:write')] })  // 401 anonymous, 403 without the scope
  @JsonHttpResponse(201)
  create (event: IncomingHttpEvent): { created: string, by: string | undefined } {
    const user = event.getUser<JwtClaims>()
    const { title = 'untitled' } = event.getBody<{ title?: string }>({})
    return { created: title, by: user.sub }                   // write to your own store here
  }
}`}</Code>
        <p>
          Start the app (<code>npm run dev</code>, on port 8080 or <code>PORT</code>), then mint two
          tokens and call it:
        </p>
        <Code file='terminal' lang='bash'>{`TOKEN=$(npm run --silent token)                        # ana, scopes tasks:read tasks:write, valid for one hour
READ_ONLY=$(npm run --silent token -- bob tasks:read)  # npm run token -- <subject> "<scopes>"

curl -i localhost:8080/tasks                                   # 401  no token
curl -i localhost:8080/tasks -H "authorization: Bearer $TOKEN" # 200  valid token
curl -i localhost:8080/tasks -H "authorization: Bearer nope"   # 401  invalid token
curl -i -X POST localhost:8080/tasks -H "authorization: Bearer $READ_ONLY" \\
     -H 'content-type: application/json' -d '{"title":"Ship it"}'   # 403  no tasks:write
curl -i -X POST localhost:8080/tasks -H "authorization: Bearer $TOKEN" \\
     -H 'content-type: application/json' -d '{"title":"Ship it"}'   # 201  {"created":"Ship it","by":"ana"}`}</Code>
        <p>
          The same requirement can be declared on the route instead of wired as middleware:
          {' '}<code>{"@Get('/', { auth: true })"}</code> or <code>{"@Post('/', { auth: 'tasks:write' })"}</code>.
          It behaves the same, and because it is data on the route rather than a function in a list,
          {' '}<StoneLink to='/docs/extensions/openapi'>OpenAPI</StoneLink> can publish the endpoint as
          protected. One difference to know: the option is read by a middleware that
          {' '}<code>@Auth()</code> registers, so in an app that does not enable it the option is
          silently ignored and the route answers everyone. <code>requireAuth()</code> and
          {' '}<code>requireScopes()</code> fail closed there, with a <code>401</code>. The starter uses
          the option on <code>GET /me</code>, which answers the verified principal:
        </p>
        <Code file='app/ProfileController.ts'>{`import { JwtClaims } from '@stone-js/auth'
import { EventHandler, Get } from '@stone-js/router'
import { IncomingHttpEvent } from '@stone-js/http-core'

@EventHandler('/me')
export class ProfileController {
  @Get('/', { auth: true })
  me (event: IncomingHttpEvent): JwtClaims {
    return event.getUser<JwtClaims>()   // the claims of the token, never event.get('user')
  }
}`}</Code>

        <h2>Read the caller with getUser</h2>
        <p>
          The principal is read with <code>event.getUser()</code>, and only with that. Do not reach for
          {' '}<code>event.get(&apos;user&apos;)</code>. <code>get(key)</code> is a lookup over request
          data: route parameters, then the body, then the query string, then event metadata. The caller
          controls the first three, so a request to <code>/tasks?user=admin</code> makes
          {' '}<code>event.get(&apos;user&apos;)</code> answer <code>admin</code>. The verified principal is not
          stored under that key; it comes from a resolver, and <code>getUser()</code> reads it.
        </p>
        <p>
          The claims describe the token, not your user. To map one to the other, give
          {' '}<code>resolveUser</code> a function. It may be async, it runs on every request that carries
          a valid token, and what it returns is what <code>getUser()</code> answers, so from then on
          read it as your own type: <code>event.getUser&lt;User&gt;()</code>. If it returns nothing the
          call is still authenticated, so throw an <code>AuthenticationError</code> to reject an
          unknown account with a <code>401</code>.
        </p>
        <Code file='app/Application.ts'>{`import { Auth, AuthenticationError, JwtClaims } from '@stone-js/auth'

@Auth({
  resolveUser: async (claims: JwtClaims) => {
    const user = await findBySubject(claims.sub)   // your own store
    if (user === undefined) throw new AuthenticationError('Unknown account')
    return user
  }
})
// ...the rest of the Application is unchanged`}</Code>

        <h2>What the boundary verifies</h2>
        <p>
          When a request carries a Bearer token, the kernel middleware verifies it before routing, on
          guarded and unguarded routes alike. These are the checks, and the option that turns each on:
        </p>
        <ul>
          <li><strong>Signature</strong>, against the key you configured: a shared <code>secret</code>, a PEM <code>publicKey</code> or a remote <code>jwksUri</code>. When <code>jwksUri</code> is set it is the one used.</li>
          <li><strong>Expiry and not-before</strong>, when the token has an <code>exp</code> or <code>nbf</code> claim. <code>clockTolerance</code> allows for clock skew.</li>
          <li><strong>Issuer and audience</strong>, when you set <code>issuer</code> or <code>audience</code>.</li>
          <li><strong>Algorithm</strong>, when you set <code>algorithms</code>.</li>
        </ul>
        <p>
          A token that fails any of these answers <code>401</code>. A token with no key configured to
          check it against answers <code>500</code>: a misconfigured app fails closed, it never lets
          the request pass as anonymous.
        </p>

        <h2>What this does not do</h2>
        <ul>
          <li><strong>No token means anonymous, not rejected.</strong> A request without a token reaches any route that has no guard. The module has no switch that rejects anonymous calls everywhere, so put a guard or an <code>auth</code> option on every route that needs one.</li>
          <li><strong>A check you did not configure is not made.</strong> Without <code>issuer</code> and <code>audience</code>, a validly signed token is accepted whatever it names. With a secret and no <code>algorithms</code>, an HS512 token signed with that secret is accepted as well as HS256.</li>
          <li><strong>A token with no <code>exp</code> never expires.</strong> Expiry is checked only when the claim exists, so make your issuer always set it. <code>sign()</code> does, one hour by default.</li>
          <li><strong>There is no revocation.</strong> A verified token is valid until it expires, because nothing is stored that could say otherwise. Keep lifetimes short, and let <code>resolveUser</code>, which runs on every request, throw for an account that must stop at once.</li>
          <li><strong>A <code>jwksUri</code> costs a fetch per request.</strong> The framework keeps no state between events, so the provider&apos;s key set is fetched again for each request. A <code>secret</code> or a PEM <code>publicKey</code> verifies with no network call; choose by how often your provider rotates keys.</li>
          <li><strong>Scopes come from the <code>scope</code> claim only</strong>, as a space-separated string or an array. A provider that puts permissions in another claim will not match <code>requireScopes</code>.</li>
          <li><strong>One credential, over HTTP.</strong> It reads a Bearer JWT from the <code>Authorization</code> header. It does not read cookies or API keys, introspect opaque tokens, or provide a login or refresh endpoint. A CLI command is not covered either: the CLI adapter does not run kernel middleware.</li>
        </ul>

        <h2>Where the same guard runs</h2>
        <p>
          Neither the controller nor <code>@Auth()</code> names a platform, and each of these gives the
          guard the same HTTP event. Only the adapter changes:
        </p>
        <ul>
          <li><strong>Node.</strong> <code>@NodeHttp</code>, as above.</li>
          <li><strong>AWS Lambda.</strong> <code>@AwsLambdaHttp</code>, for API Gateway HTTP API payloads.</li>
          <li><strong>Edge and fetch runtimes.</strong> <code>@Fetch</code>, or an entry from <code>@stone-js/edge-adapter</code> (below).</li>
          <li><strong>Agents.</strong> <code>@stone-js/mcp</code>: a tool call is a real request to the route, carrying the caller&apos;s headers, so the same guard answers it.</li>
        </ul>
        <Code file='worker.ts'>{`import { serveCloudflare } from '@stone-js/edge-adapter'
import { Application } from './app/Application'
import { TaskController } from './app/TaskController'
import { AuthConfiguration } from './app/configurations/AuthConfiguration'

// serveVercel, serveNetlify, serveBun, serveDeno and serveFetch take the same options.
export default serveCloudflare({ modules: [Application, AuthConfiguration, TaskController] })`}</Code>
        <p>
          A route becomes an agent tool when it says so, and it keeps its <code>auth</code>: an
          anonymous or under-scoped agent gets a tool error it can read, not a crash.
        </p>
        <Code file='app/TaskController.ts'>{`@Get('/', { auth: true, mcp: 'list-tasks' })
list (event: IncomingHttpEvent) { /* ... */ }`}</Code>
        <p>
          Run end to end: Node on a real server, Lambda through its adapter with an API Gateway
          payload, the Fetch handler with real <code>Request</code> and <code>Response</code> objects,
          and an MCP tool call. Not run: a deployed Cloudflare Worker, Deno or Bun process. For those,
          the claim rests on the Fetch adapter being built on the Web <code>Request</code> and
          {' '}<code>Response</code>, and on <code>jose</code>, which does the verification, shipping a
          Web Crypto build for Workers, Deno and Bun.
        </p>

        <h2>Why it matters</h2>
        <ul>
          <li><strong>Nothing to operate.</strong> No session table, no sticky sessions, no cache to scale. With a secret or a public key, verification is a local computation.</li>
          <li><strong>One guard, one accessor.</strong> The same <code>requireAuth()</code> protects the route whether a browser, a Lambda event or an agent called it, and the handler reads the caller one way.</li>
          <li><strong>Identity enters once.</strong> It is verified at the boundary and carried as context, so nothing deeper in the code re-derives it.</li>
        </ul>

        <p>
          The takeaway: enable <code>@Auth()</code>, configure the key together with the issuer, the
          audience and the algorithm, guard every route that needs a caller, and read the caller with
          {' '}<code>getUser()</code>. The full API is in
          {' '}<StoneLink to='/docs/extensions/auth'>Auth</StoneLink>; edge entries are in
          {' '}<StoneLink to='/docs/adapters/fetch'>the Fetch adapter</StoneLink>, and agent tools in
          {' '}<StoneLink to='/docs/extensions/mcp-server'>the MCP server</StoneLink>.
        </p>
        <p>
          Authentication tells you who is calling; what they may do is
          {' '}<StoneLink to='/docs/extensions/authorization'>Authorization</StoneLink> (CASL, RBAC and
          ABAC). It denies everything until you give it a <code>resolveAbility</code>, and its
          {' '}<code>authorize()</code> guard answers <code>403</code> even to an anonymous caller, so put
          {' '}<code>requireAuth()</code> first when you want a <code>401</code>.
        </p>
      </ArticleLayout>
    )
  }
}
