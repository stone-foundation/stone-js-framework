import { defineBuilderConfig } from '@stone-js/cli'

/**
 * Pin the rendering strategy to server-side rendering (SSR + client hydration). The controller of
 * the same application is served by the same server.
 */
export default defineBuilderConfig({
  rendering: 'ssr'
})
