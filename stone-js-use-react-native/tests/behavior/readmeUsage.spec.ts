// @vitest-environment node
import { IncomingEvent } from '@stone-js/core'
import { Container } from '@stone-js/service-container'
import { codeBlocks, runSnippet, type SnippetModules } from './readmeSnippets'

/** What the snippets import: this package is read from its sources, the others from their builds. */
const modules: SnippetModules = {
  react: async () => await import('react'),
  'react/jsx-runtime': async () => await import('react/jsx-runtime'),
  'react-native': async () => await import('../stubs/react-native'),
  '@stone-js/use-react-native': async () => await import('../../src/core')
}

/**
 * The screen of the "Usage" section, run as written: it is read from the README itself, compiled the way
 * the build compiles it, and resolved by the real container, which hands a screen that asks for `tasks`
 * the service the application bound. The service is the application's own, which the README leaves to it.
 */
describe('README: Usage', () => {
  it('a screen that asks for `tasks` loads its data from the service the application bound', async () => {
    const snippet = codeBlocks('Usage').find((block) => block.includes('class TaskScreen')) as string
    const { TaskScreen } = await runSnippet(snippet, modules)

    const container = Container.create()
    container.instance('tasks', { find: async (id: unknown) => ({ id, title: `Task ${String(id)}` }) })
    const event = IncomingEvent.create({ metadata: { id: 42 }, source: { rawEvent: {}, rawContext: {}, platform: 'test' } as any })

    const data = await container.resolve<any>(TaskScreen).handle(event)

    expect(data).toEqual({ id: 42, title: 'Task 42' })
  })
})
