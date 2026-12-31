// @vitest-environment node
import { describe, expect, it } from 'vitest'
import { startDevProject } from './dev-project'

/**
 * A project that is started and stopped at once must leave nothing behind that rejects later.
 *
 * Vite bundles the dependencies of a dev server in the background. Stopping the server while that run
 * is under way made it reject, after the test was over, with `Cannot read properties of undefined
 * (reading 'imports')`: Vitest reports such a rejection as an unhandled error of the whole run, so a
 * suite that never requested a page (and stopped before the bundling ended) turned `test:cvg` red,
 * with every test passing. Each round below stopped the server before the bundling was done.
 */
describe('a dev project stopped as soon as it started', () => {
  it('stops, round after round, without a rejection arriving afterwards', async () => {
    const rejections: unknown[] = []
    const watch = (reason: unknown): void => { rejections.push(reason) }
    process.on('unhandledRejection', watch)

    try {
      for (let round = 0; round < 6; round++) {
        const dev = await startDevProject({
          'app/Application.ts': "import { Excluded } from '@stone-js/http-core'\nexport const application = Excluded\n"
        })
        await dev.stop()
      }

      // A rejection of the bundling arrives a few turns of the event loop after the server is closed.
      await new Promise((resolve) => setTimeout(resolve, 500))
    } finally {
      process.off('unhandledRejection', watch)
    }

    expect(rejections).toEqual([])
  }, 120_000)
})
