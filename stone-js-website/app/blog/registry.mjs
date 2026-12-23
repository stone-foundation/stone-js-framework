/**
 * Blog article registry: metadata only, plain ESM so it is the single source of
 * truth shared by the TSX pages AND the RSS build script (scripts/build-feed.mjs).
 * Article bodies live in app/blog/content/<slug>.tsx.
 *
 * i18n-ready: every entry carries a `locale` (only 'en' for now). When
 * @stone-js/i18n ships, locale-prefixed slugs/routes can be layered on without a
 * data-model change.
 */

/**
 * @typedef {Object} Article
 * @property {string} slug
 * @property {string} title
 * @property {string} date        ISO date (YYYY-MM-DD)
 * @property {string} author
 * @property {string} excerpt      one/two sentences, for cards + RSS + OG
 * @property {string[]} tags
 * @property {string} [ogImage]    absolute-from-root path to the social card
 * @property {string|null} [starter]  a starters-registry id shipped with this recipe
 * @property {string} locale
 * @property {boolean} [draft]     hidden from listing/feed when true
 */

/** @type {Article[]} */
export const ARTICLES = [
  {
    slug: 'spec-driven-development',
    title: 'Spec-driven development: make what the agent writes easy to verify',
    date: '2026-12-23',
    author: 'Evens Pierre',
    excerpt: 'Vibe coding is fine for a throwaway and fragile for software that must last. Write the intent first as something checkable, a spec with criteria and a schema, and let the real kernel verify what an agent writes. One feature carried through the whole loop, and an honest list of what exists and what is planned.',
    tags: ['spec-driven', 'agents', 'testing', 'ai'],
    starter: null,
    locale: 'en'
  },
  {
    slug: 'stateless-auth-at-the-edge',
    title: 'Stateless auth at the edge',
    date: '2026-07-22',
    author: 'Evens Pierre',
    excerpt: 'Verify a signed token at the boundary instead of holding a session, and the same route guard runs on Node, AWS Lambda, fetch-based edge runtimes and MCP agent tools, with no session store.',
    tags: ['auth', 'edge', 'security'],
    ogImage: '/og/stateless-auth-at-the-edge.jpg',
    starter: 'stateless-auth',
    locale: 'en'
  },
  {
    slug: 'one-domain-three-runtimes',
    title: 'One domain, three runtimes',
    date: '2026-07-21',
    author: 'Evens Pierre',
    excerpt: 'One controller, unchanged, running as a Node server, an AWS Lambda function and an edge fetch handler. Not three apps: three runtimes.',
    tags: ['architecture', 'adapters', 'cloud-native'],
    ogImage: '/og/one-domain-three-runtimes.jpg',
    starter: null,
    locale: 'en'
  },
  {
    slug: 'introducing-stone-js',
    title: 'Introducing Stone.js',
    date: '2026-07-20',
    author: 'Evens Pierre',
    excerpt: 'An application is an act, not an object. Write the domain once; the context applies to it at run time. This is the Continuum, and this is Stone.js.',
    tags: ['architecture', 'continuum'],
    ogImage: '/og/introducing-stone-js.jpg',
    starter: null,
    locale: 'en'
  },
  {
    slug: 'isomorphic-validation',
    title: 'One schema, validated on the backend and the form',
    date: '2026-07-19',
    author: 'Evens Pierre',
    excerpt: 'Validation duplicated between the API and the UI always drifts. Write the shape once, enforce it on the route with a 422, and validate the same schema in the form.',
    tags: ['validation', 'dx'],
    ogImage: '/og/isomorphic-validation.jpg',
    starter: 'isomorphic-validation',
    locale: 'en'
  },
  {
    slug: 'openapi-from-your-schemas',
    title: 'A public API contract, generated from the schemas you already write',
    date: '2026-07-18',
    author: 'Evens Pierre',
    excerpt: 'A hand-written OpenAPI spec drifts the day after you write it. Let the routes you already declare, with their validation schemas and resources, publish the contract, and serve it with Swagger UI.',
    tags: ['openapi', 'api'],
    ogImage: '/og/openapi-from-your-schemas.jpg',
    starter: 'openapi-contract',
    locale: 'en'
  },
  {
    slug: 'agent-superpowers',
    title: 'Give your coding agent Stone.js superpowers',
    date: '2026-07-22',
    author: 'Evens Pierre',
    excerpt: 'One command, `stone mcp`, gives your coding agent the framework’s knowledge, a read-only snapshot of your app and your own tools. A second module, `@stone-js/mcp`, turns your routes into tools an agent can call.',
    tags: ['agents', 'mcp', 'ai'],
    ogImage: '/og/agent-superpowers.jpg',
    starter: 'agent-superpowers',
    locale: 'en'
  },
  {
    slug: 'multi-tenant-subdomains',
    title: 'Multi-tenancy with subdomain routing',
    date: '2026-07-16',
    author: 'Evens Pierre',
    excerpt: 'Tenant-per-subdomain without header-parsing in every handler. Read the host once, in a guard: turn it into a tenant, refuse unknown hosts, and let handlers read the result. Proven with different hosts in a test.',
    tags: ['routing', 'saas', 'multi-tenancy'],
    ogImage: '/og/multi-tenant-subdomains.jpg',
    starter: 'multi-tenant',
    locale: 'en'
  },
  {
    slug: 'signed-url-file-uploads',
    title: 'Direct-to-cloud file uploads with signed URLs',
    date: '2026-07-15',
    author: 'Evens Pierre',
    excerpt: 'Upload large files without proxying the bytes through your API. Sign a short-lived URL, let the client upload straight to storage, then check the object and save only the pointer.',
    tags: ['architecture', 'storage', 'cloud-native'],
    ogImage: '/og/signed-url-file-uploads.jpg',
    starter: 'signed-url-uploads',
    locale: 'en'
  },
  {
    slug: 'real-time-features',
    title: 'Real-time features: live updates and presence',
    date: '2026-07-14',
    author: 'Evens Pierre',
    excerpt: 'A chat room with live updates and presence: who holds the connection, how an open socket fits the per-event model, where presence really lives, and what today\'s WebSocket adapters do not do yet.',
    tags: ['realtime', 'cloud-native'],
    ogImage: '/og/real-time-features.jpg',
    starter: 'realtime-chat',
    locale: 'en'
  }
]

/** Published (non-draft) articles for the given locale, newest first. */
export function publishedArticles (locale = 'en') {
  return ARTICLES
    .filter((a) => a.draft !== true && a.locale === locale)
    .sort((a, b) => (a.date < b.date ? 1 : -1))
}

/** Look up one article's metadata by slug. */
export function articleBySlug (slug) {
  return ARTICLES.find((a) => a.slug === slug)
}
