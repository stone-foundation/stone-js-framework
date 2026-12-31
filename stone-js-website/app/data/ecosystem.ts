import type { EcosystemTier } from '../contracts/data/ecosystem'

/**
 * The ecosystem: which modules exist, how they are grouped, and where each one is documented.
 * Facts only. What a module does, and what a tier is for, is copy: it lives in the `ecosystem` catalog,
 * keyed by the ids below. A module's package name is always `@stone-js/<id>`.
 */

export const ECOSYSTEM: EcosystemTier[] = [
  {
    id: 'primitives',
    modules: [
      { id: 'pipeline' },
      { id: 'service-container' },
      { id: 'config' }
    ]
  },
  {
    id: 'kernel',
    modules: [
      { id: 'core' }
    ]
  },
  {
    id: 'layers',
    modules: [
      { id: 'http-core' },
      { id: 'router', href: '/docs/routing' },
      { id: 'env' },
      { id: 'filesystem' },
      { id: 'browser-core' }
    ]
  },
  {
    id: 'adapters',
    modules: [
      { id: 'node-http-adapter', href: '/docs/adapters/node-http' },
      { id: 'node-cli-adapter', href: '/docs/adapters/node-cli' },
      { id: 'node-ws-adapter', href: '/docs/adapters/node-ws' },
      { id: 'aws-lambda-adapter', href: '/docs/adapters/aws-lambda' },
      { id: 'aws-apigw-ws-adapter', href: '/docs/adapters/aws-apigw-ws' },
      { id: 'gcp-cloud-functions-adapter', href: '/docs/adapters/gcp-cloud-functions' },
      { id: 'azure-functions-adapter', href: '/docs/adapters/azure-functions' },
      { id: 'alibaba-fc-adapter', href: '/docs/adapters/alibaba-fc' },
      { id: 'tencent-scf-adapter', href: '/docs/adapters/tencent-scf' },
      { id: 'fetch-adapter', href: '/docs/adapters/fetch' },
      { id: 'edge-adapter', href: '/docs/adapters/fetch' },
      { id: 'browser-adapter', href: '/docs/adapters/browser' },
      { id: 'react-native-adapter', href: '/docs/adapters/mobile' }
    ]
  },
  {
    id: 'frontend',
    modules: [
      { id: 'use-react' },
      { id: 'use-view' },
      { id: 'use-react-native', href: '/docs/frontend/native' }
    ]
  },
  {
    id: 'extensions',
    modules: [
      { id: 'validation', href: '/docs/extensions/validation' },
      { id: 'auth', href: '/docs/extensions/auth' },
      { id: 'authz', href: '/docs/extensions/authorization' },
      { id: 'resources', href: '/docs/extensions/resources' },
      { id: 'i18n', href: '/docs/extensions/i18n' },
      { id: 'cloud-file', href: '/docs/extensions/cloud-file' },
      { id: 'cache', href: '/docs/extensions/cache' },
      { id: 'rate-limit', href: '/docs/extensions/rate-limit' },
      { id: 'notifications', href: '/docs/extensions/notifications' },
      { id: 'queue', href: '/docs/extensions/queue' },
      { id: 'realtime', href: '/docs/extensions/realtime' },
      { id: 'event-bus', href: '/docs/extensions/event-bus' },
      { id: 'config-source', href: '/docs/extensions/config-source' },
      { id: 'openapi', href: '/docs/extensions/openapi' },
      { id: 'store', href: '/docs/extensions/store' },
      { id: 'testing', href: '/docs/extensions/testing' },
      { id: 'mcp', href: '/docs/extensions/mcp-server' },
      { id: 'mcp-dev', href: '/docs/extensions/mcp' },
      { id: 'telemetry', href: '/docs/extensions/telemetry' }
    ]
  },
  {
    id: 'tooling',
    modules: [
      { id: 'cli' },
      { id: 'create' },
      { id: 'starters', href: '/starters' }
    ]
  }
]
