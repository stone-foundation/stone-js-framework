import { defineBuilderConfig } from '@stone-js/cli'

/**
 * Pin the rendering strategy to static site generation and list the routes to pre-render.
 * The pages' own routes are derived from the views; `routes` names what the views do not declare, and
 * a parameterized route (`/posts/:slug`) is expanded from `ssg.params`.
 */
export default defineBuilderConfig({
  rendering: 'ssg',
  ssg: {
    routes: ['/', '/about']
  }
})
