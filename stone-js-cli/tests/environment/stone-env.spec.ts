import { APP_DECLARATION, Project, createProject, envOfBuild, envOfDev } from './project'

/**
 * `stone.env` follows the command that is running.
 *
 * Every test here builds a real project with the real CLI and reads the value from an application
 * that actually ran: a real `stone dev` process, or a real `dist/server.mjs` produced by
 * `stone build`. Nothing about the CLI, the entry it generates or the framework is mocked, because
 * the defect lived in how they fit together: each one was correct on its own.
 */

/**
 * An application configuration that pins the environment, written in the imperative paradigm.
 *
 * It is the snippet the Environment page of the documentation teaches, minus the type annotations,
 * so what the page promises is what these tests run.
 *
 * @param env - The `Environment` member to pin.
 */
const pinned = (env: 'Production' | 'Development'): string => [
  "import { defineConfig, Environment } from '@stone-js/core'",
  '',
  'export const Pin = defineConfig((blueprint) => {',
  `  blueprint.set('stone.env', Environment.${env})`,
  '})',
  ''
].join('\n')

/** The same, written in the declarative paradigm. */
const pinnedWithDecorator = (env: 'Production' | 'Development'): string => [
  "import { Configuration, Environment } from '@stone-js/core'",
  '',
  '@Configuration()',
  'export class Pin {',
  '  configure (blueprint) {',
  `    blueprint.set('stone.env', Environment.${env})`,
  '  }',
  '}',
  ''
].join('\n')

describe('stone.env follows the command', () => {
  let project: Project

  afterEach(() => { project?.dispose() })

  describe('under `stone dev`', () => {
    it('is development', async () => {
      project = createProject({ 'app/App.mjs': APP_DECLARATION })

      expect(await envOfDev(project)).toBe('development')
    }, 90_000)

    it('is development when the command is typed as its alias', async () => {
      project = createProject({ 'app/App.mjs': APP_DECLARATION })

      expect(await envOfDev(project, 'serve')).toBe('development')
    }, 90_000)
  })

  describe('in a production build', () => {
    it('is production', () => {
      project = createProject({ 'app/App.mjs': APP_DECLARATION })

      expect(envOfBuild(project)).toBe('production')
    }, 90_000)
  })

  describe('a value the application sets itself', () => {
    it('stays production under `stone dev`, set by a configuration', async () => {
      project = createProject({ 'app/App.mjs': APP_DECLARATION, 'app/Pin.mjs': pinned('Production') })

      expect(await envOfDev(project)).toBe('production')
    }, 90_000)

    it('stays production under `stone dev`, set by a decorated configuration', async () => {
      project = createProject({ 'app/App.mjs': APP_DECLARATION, 'app/Pin.mjs': pinnedWithDecorator('Production') })

      expect(await envOfDev(project)).toBe('production')
    }, 90_000)

    it('stays development in a production build, set by a configuration', () => {
      project = createProject({ 'app/App.mjs': APP_DECLARATION, 'app/Pin.mjs': pinned('Development') })

      expect(envOfBuild(project)).toBe('development')
    }, 90_000)

    it('stays development in a production build, set by a decorated configuration', () => {
      project = createProject({ 'app/App.mjs': APP_DECLARATION, 'app/Pin.mjs': pinnedWithDecorator('Development') })

      expect(envOfBuild(project)).toBe('development')
    }, 90_000)

    it('stays test under `stone dev`, declared on the application itself', async () => {
      project = createProject({
        'app/App.mjs': APP_DECLARATION.replace("{ name: 'probe' }", "{ name: 'probe', env: 'test' }")
      })

      expect(await envOfDev(project)).toBe('test')
    }, 90_000)

    it('cannot tell production declared on the application from the default, so `stone dev` replaces it', async () => {
      // The documented limit. `defineStoneApp` and `@StoneApp` merge the framework defaults with what the
      // application passes, and the result is one object: by the time anything can look, an explicit
      // `production` and the default `production` are the same value. A configuration can tell, which is
      // why that is what the documentation sends an application to when it wants to pin the environment.
      project = createProject({
        'app/App.mjs': APP_DECLARATION.replace("{ name: 'probe' }", "{ name: 'probe', env: 'production' }")
      })

      expect(await envOfDev(project)).toBe('development')
    }, 90_000)
  })

  describe('the order in which the build contributes to the blueprint', () => {
    it('runs a raw statement a plugin injects after the application\'s own configurations', () => {
      // Measured, not assumed: this is why the CLI cannot set the environment with a raw statement.
      // The statement lands in the entry's `.configure(...)`, which is itself a configuration at the
      // application's priority and the last one declared, so it overrides what the application chose.
      // The environment has to be contributed at the lowest configuration priority instead.
      project = createProject({
        'app/App.mjs': APP_DECLARATION,
        'app/Pin.mjs': pinned('Production'),
        'stone.config.mjs': [
          'export default {',
          "  plugins: [{ name: 'raw', onPrepare: (context) => { context.addBlueprint(\"blueprint.set('stone.env', 'development')\") } }]",
          '}',
          ''
        ].join('\n')
      })

      expect(envOfBuild(project)).toBe('development')
    }, 90_000)
  })
})
