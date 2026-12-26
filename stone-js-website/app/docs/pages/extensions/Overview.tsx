import { JSX } from 'react'
import { siblings } from '../../nav'
import { HeadContext, IPage, Page, ReactIncomingEvent } from '@stone-js/use-react'
import { ArticleTop, Lead, H2, Callout, Aphorism, PropsTable, SeeAlso, Pager } from '../../components/content'

const PATH = '/docs/extensions'

/**
 * Extensions: overview and catalog.
 */
@Page(PATH, { layout: 'docs' })
export class Overview implements IPage<ReactIncomingEvent> {
  head (): HeadContext {
    return {
      title: 'Extensions overview',
      description: 'Opt-in capabilities that graft onto the kernel through blueprints: validation, auth, resources, OpenAPI, testing, agents, telemetry.'
    }
  }

  render (): JSX.Element {
    return (
      <>
        <ArticleTop eyebrow='Extensions' title='Extensions' />
        <Lead>
          Extensions are the opt-in capabilities that turn a kernel into a product: validation, auth,
          authorization, resources, OpenAPI, testing, agent tooling, telemetry. Each is a package that
          attaches through a blueprint and providers, never by the core reaching out to it.
        </Lead>

        <H2>How an extension attaches</H2>
        <p>
          The pattern is always the same: install the package, add its blueprint (or its decorators)
          to the manifest, and its services and middleware become available. The kernel needs no
          knowledge of any of them; they plug in, it does not plug out.
        </p>
        <Aphorism>The core stays small. Capability arrives as packages that graft on, and never the other way around.</Aphorism>

        <H2>The catalog</H2>
        <PropsTable nameHeader='Extension' rows={[
          { name: '@stone-js/validation', type: 'validation', desc: 'One schema, enforced on the API and the frontend form.' },
          { name: '@stone-js/auth', type: 'authentication', desc: 'Stateless JWT / OAuth, edge-native, no session.' },
          { name: '@stone-js/authz', type: 'authorization', desc: 'Isomorphic RBAC + ABAC: one rule set for API and UI.' },
          { name: '@stone-js/resources', type: 'output shaping', desc: 'Deliberate projections from model to public shape.' },
          { name: '@stone-js/openapi', type: 'contract', desc: 'A public OpenAPI document derived from your schemas.' },
          { name: '@stone-js/testing', type: 'testing', desc: 'Boot the real app in memory; dispatch real events.' },
          { name: '@stone-js/i18n', type: 'i18n', desc: 'Zero-config catalogs, a locale per request, native Intl formatting.' },
          { name: '@stone-js/config-source', type: 'configuration', desc: 'Load and merge config from env, files, AWS and HTTP into the blueprint before boot.' },
          { name: '@stone-js/cloud-file', type: 'storage', desc: 'S3 and S3-compatible storage, with signed upload and download URLs.' },
          { name: '@stone-js/cache', type: 'cache', desc: 'get, set, ttl, tags and remember on a store contract, with memory and Redis drivers.' },
          { name: '@stone-js/rate-limit', type: 'protection', desc: 'Throttle the subject rather than the address, in any context.' },
          { name: '@stone-js/notifications', type: 'messaging', desc: 'One declaration reaches a person wherever they are, delivered out of band.' },
          { name: '@stone-js/queue', type: 'jobs', desc: 'Dispatch and process jobs with delay, retries and backoff.' },
          { name: '@stone-js/realtime', type: 'realtime', desc: 'One Broadcaster API for backend and frontend: channels, presence, fan-out.' },
          { name: '@stone-js/event-bus', type: 'events', desc: 'Emit domain events to local and cloud targets, and route the ones that arrive.' },
          { name: '@stone-js/store', type: 'state', desc: 'A universal store with SSR hydration, independent of the view engine.' },
          { name: '@stone-js/mcp', type: 'agents / web', desc: 'Your routes become tools an AI agent can call, through the chain that already protects them.' },
          { name: '@stone-js/mcp-dev', type: 'agents / dev', desc: 'Serve the framework + your app to a coding agent via `stone mcp`.' },
          { name: '@stone-js/telemetry', type: 'observability', desc: 'Spans and metrics with pluggable exporters.' }
        ]} />

        <Callout kind='note' title='Two kinds of package'>
          Adapters open a new context (where the app runs); extensions add a capability inside it (what
          the app can do). Both attach through blueprints; this section is the capabilities, the
          Adapters section is the contexts.
        </Callout>

        <SeeAlso links={[
          { title: 'Service providers', path: '/docs/di/providers' },
          { title: 'Marketplace', path: '/docs/ecosystem' },
          { title: 'Adapters', path: '/docs/adapters' }
        ]} />
        <Pager {...siblings(PATH)} />
      </>
    )
  }
}
