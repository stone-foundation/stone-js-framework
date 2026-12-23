/**
 * The starters registry: the single source of truth for the /starters catalogue
 * AND the ready repos the blog recipes install. First-party starters are listed
 * here; third parties add their own via a PR that appends an entry with
 * `official: false`. Everything on the site is rendered from this data.
 */

export type StarterTarget = 'backend' | 'frontend' | 'edge' | 'full'
export type StarterParadigm = 'decorators' | 'define*' | 'both'

export interface Starter {
  /** Stable id, also the `--starter <id>` value. */
  id: string
  title: string
  /** First-party (Stone Foundation) vs third-party. */
  official: boolean
  target: StarterTarget
  paradigm: StarterParadigm
  /** Short problem tag, e.g. "starter", "file-upload", "realtime". */
  problem: string
  /** The scaffold command (copied from the card). */
  command: string
  /** Source repository. */
  repo: string
  author: string
  authorUrl?: string
  /** One line, shown collapsed on the card (expands on click). */
  description: string
  /** Deeper description shown in the "About" modal. */
  about: string
  /** The blog recipe that ships this starter, if any. */
  blogSlug?: string
}

const GH = 'https://github.com/stone-foundation'
const BLOG_PACK = '@stone-js/blog-starters'
// `--` forwards the flags to the `stone` sub-command; without it npm would swallow them.
// `--starter <id>` names one starter; `--starters <link>` adds the package that declares it. The
// official pack is the built-in default, so first-party starters need the id alone.
const cmd = (id: string): string => `npm create @stone-js@latest my-app -- --starter ${id}`
const blogCmd = (id: string): string => `npm create @stone-js@latest my-app -- --starters ${BLOG_PACK} --starter ${id}`

const TIERS = {
  basic: 'the minimal skeleton: routing over HTTP, wired and ready to run, nothing to remove.',
  standard: 'a real starting point: routing, middleware and config in the idiomatic layout.',
  full: 'the fullest scaffold: adds the filesystem, environment config and a CLI console alongside the HTTP server, with the testing setup in place.'
} as const

/** Generate the first-party matrix: tier x kind x paradigm. */
function official (): Starter[] {
  const kinds = [
    { kind: 'react', target: 'frontend' as StarterTarget, label: 'React', what: 'a React app (SSR/SSG)' },
    { kind: 'service', target: 'backend' as StarterTarget, label: 'Service', what: 'a backend service' }
  ]
  const paras = [
    { key: 'declarative', paradigm: 'decorators' as StarterParadigm, label: 'Decorators' },
    { key: 'imperative', paradigm: 'define*' as StarterParadigm, label: 'define*' }
  ]
  const out: Starter[] = []
  for (const tier of ['basic', 'standard', 'full'] as const) {
    for (const k of kinds) {
      for (const p of paras) {
        const id = `${tier}-${k.kind}-${p.key}`
        out.push({
          id,
          title: `${tier[0].toUpperCase()}${tier.slice(1)} ${k.label} · ${p.label}`,
          official: true,
          target: k.target,
          paradigm: p.paradigm,
          problem: 'starter',
          command: cmd(id),
          repo: `${GH}/stone-js-framework/tree/main/stone-js-starters/${id}`,
          author: 'Stone Foundation',
          authorUrl: GH,
          description: `Stone.js ${tier} starter for ${k.what}, ${p.label} paradigm.`,
          about: `The ${tier} ${k.label} starter (${p.label} API): ${TIERS[tier]} Build once and deploy the same domain to Node, serverless, the edge or the browser.`
        })
      }
    }
  }
  return out
}

export const STARTERS: Starter[] = [
  {
    id: 'continuum-showcase',
    title: 'Continuum Showcase',
    official: true,
    target: 'full',
    paradigm: 'both',
    problem: 'showcase',
    command: cmd('continuum-showcase'),
    repo: `${GH}/stone-js-framework/tree/main/stone-js-starters/continuum-showcase`,
    author: 'Stone Foundation',
    authorUrl: GH,
    description: 'A React app that exercises the head, Open Graph and structured-data APIs.',
    about: 'A small test bed for the frontend features of the 1.0 line: the fluent head API (createHead), title templates, Open Graph with structured images, the Twitter card, JSON-LD, canonical and robots, and a head driven by the data a page loads (a blog post page). The logo is imported through the @img alias. It is a way to see those APIs work, not a tour of every runtime.'
  },
  {
    id: 'realtime-chat',
    title: 'Realtime chat',
    official: true,
    target: 'backend',
    paradigm: 'decorators',
    problem: 'realtime',
    command: blogCmd('realtime-chat'),
    repo: `${GH}/stone-js-framework/tree/main/stone-js-blog-starters/realtime-chat`,
    author: 'Stone Foundation',
    authorUrl: GH,
    description: 'A chat room over WebSockets: channels, presence and broadcast, tested with real sockets.',
    about: 'The realtime recipe as a runnable app. @NodeWs runs a ws server inside the Node process and turns each socket event into an event for the kernel, @Realtime gives the app a broadcaster and a connection store, and a ChatGateway with @OnSubscribe, @OnEvent and @OnDisconnect is the whole chat. Nothing is kept in the gateway between two frames: presence is a read of the connection store, and the driver you choose (memory here) decides where that lives. A small terminal client, scripts/chat.mjs, lets you try the room. One process holds the sockets, so the memory driver does not span several servers. An opt-in blog starter: add the pack with -- --starters @stone-js/blog-starters (the card shows the full command).',
    blogSlug: 'real-time-features'
  },
  {
    id: 'multi-tenant',
    title: 'Multi-tenant (subdomain routing)',
    official: true,
    target: 'backend',
    paradigm: 'decorators',
    problem: 'multi-tenant',
    command: blogCmd('multi-tenant'),
    repo: `${GH}/stone-js-framework/tree/main/stone-js-blog-starters/multi-tenant`,
    author: 'Stone Foundation',
    authorUrl: GH,
    description: 'Resolve the tenant from the subdomain once, in a guard, and scope the request to it.',
    about: 'acme.example.com and globex.example.com run the same handler and answer with different data. A guard reads the host once, stores the tenant on the event and lets the request through; an unknown host answers 404 before any handler runs, and nothing in the query string, the body or a header can pick the tenant. Behind a load balancer, you list its address range with TRUSTED_PROXY_IPS. An opt-in blog starter: add the pack with -- --starters @stone-js/blog-starters (the card shows the full command).',
    blogSlug: 'multi-tenant-subdomains'
  },
  {
    id: 'isomorphic-validation',
    title: 'Isomorphic validation',
    official: true,
    target: 'backend',
    paradigm: 'decorators',
    problem: 'validation',
    command: blogCmd('isomorphic-validation'),
    repo: `${GH}/stone-js-framework/tree/main/stone-js-blog-starters/isomorphic-validation`,
    author: 'Stone Foundation',
    authorUrl: GH,
    description: 'One Zod schema, enforced by the API and reused by the form.',
    about: 'The shape of a task is written once, as a Zod value. The route names it, @Post(\'/\', { validation: NewTask }), and the @Validation() module refuses a malformed body with a 422 that lists every issue before your handler runs. The form checks its values with the same schema through the validator service, so a value the form accepts is a value the API accepts. Any Standard Schema library works. An opt-in blog starter: add the pack with -- --starters @stone-js/blog-starters (the card shows the full command).',
    blogSlug: 'isomorphic-validation'
  },
  {
    id: 'stateless-auth',
    title: 'Stateless auth',
    official: true,
    target: 'backend',
    paradigm: 'decorators',
    problem: 'auth',
    command: blogCmd('stateless-auth'),
    repo: `${GH}/stone-js-framework/tree/main/stone-js-blog-starters/stateless-auth`,
    author: 'Stone Foundation',
    authorUrl: GH,
    description: 'Verify a JWT at the boundary and guard routes, with no session store.',
    about: '@Auth() verifies a signed Bearer token before routing and the verified principal rides the event. The route option { auth: true }, requireAuth() (401) and requireScopes() (403) decide who gets in. The key, issuer, audience and algorithms are pinned in a configuration, and there is no default secret: the app does not boot without JWT_SECRET. Tokens are issued elsewhere, and scripts/mint.mjs stands in for the issuer locally. Nothing is stored between requests, so the same code scales without a session table. An opt-in blog starter: add the pack with -- --starters @stone-js/blog-starters (the card shows the full command).',
    blogSlug: 'stateless-auth-at-the-edge'
  },
  {
    id: 'agent-superpowers',
    title: 'Agent superpowers (MCP dev)',
    official: true,
    target: 'backend',
    paradigm: 'decorators',
    problem: 'agents',
    command: blogCmd('agent-superpowers'),
    repo: `${GH}/stone-js-framework/tree/main/stone-js-blog-starters/agent-superpowers`,
    author: 'Stone Foundation',
    authorUrl: GH,
    description: 'A tasks API served to two agents: the one that builds it and the one that uses it.',
    about: 'Shows both MCP modules. @stone-js/mcp-dev is a dev dependency (nothing in app/, nothing in a production build): stone mcp gives your coding agent the framework knowledge and a read-only view of this app, taken from the snapshot the app writes to .stone/app-context.json when it starts. @stone-js/mcp serves the agent that uses your app: @Mcp() on the application and an mcp option on a route make that route a tool. npx stone mcp --init writes .mcp.json. An opt-in blog starter: add the pack with -- --starters @stone-js/blog-starters (the card shows the full command).',
    blogSlug: 'agent-superpowers'
  },
  {
    id: 'openapi-contract',
    title: 'OpenAPI contract from your schemas',
    official: true,
    target: 'backend',
    paradigm: 'decorators',
    problem: 'openapi',
    command: blogCmd('openapi-contract'),
    repo: `${GH}/stone-js-framework/tree/main/stone-js-blog-starters/openapi-contract`,
    author: 'Stone Foundation',
    authorUrl: GH,
    description: 'A public API contract read off the routes and schemas you already declare.',
    about: 'A spec kept beside the code is a second description of the same API. Here the route declares what it accepts and what it answers (a Zod body schema, a TaskResource, the @OpenApi module), and the document is derived when it is requested: GET /openapi.json for tools and agents, GET /docs for a Swagger UI. A copy of the contract is committed as openapi.json, written by npm run openapi, and a test fails when the document the app derives and that file differ. An opt-in blog starter: add the pack with -- --starters @stone-js/blog-starters (the card shows the full command).',
    blogSlug: 'openapi-from-your-schemas'
  },
  {
    id: 'signed-url-uploads',
    title: 'Direct-to-cloud uploads',
    official: true,
    target: 'backend',
    paradigm: 'decorators',
    problem: 'file-upload',
    command: blogCmd('signed-url-uploads'),
    repo: `${GH}/stone-js-framework/tree/main/stone-js-blog-starters/signed-url-uploads`,
    author: 'Stone Foundation',
    authorUrl: GH,
    description: 'Upload straight to the bucket with signed URLs; the bytes never touch your API.',
    about: 'Large files should not travel through your function. POST /uploads/sign checks the announced type and size and answers a short-lived signed PUT target for one key the server makes. The client sends the bytes to the bucket. POST /uploads/complete accepts only a key of that shape, asks the bucket whether the object exists, reads its size and type, and deletes and refuses what is too big or not allowed. Works with S3 and S3-compatible stores; the signature does not bind the content type on S3, which is why /complete checks it. Tested against a local fake S3. An opt-in blog starter: add the pack with -- --starters @stone-js/blog-starters (the card shows the full command).',
    blogSlug: 'signed-url-file-uploads'
  },
  ...official()
]

/** Distinct filter values present in the registry. */
export const TARGETS: StarterTarget[] = ['backend', 'frontend', 'edge', 'full']
export const PARADIGMS: StarterParadigm[] = ['decorators', 'define*', 'both']
