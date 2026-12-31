import { codeBlocks, runSnippet, type SnippetModules } from './readmeSnippets'

/** What the snippets import: this package is read from its sources, the others from their builds. */
const modules: SnippetModules = {
  zod: async () => await import('zod'),
  '@stone-js/resources': async () => ({
    ...await import('../../src/defineResource'),
    ...await import('../../src/helpers')
  })
}

/** What a model carries beyond what the resource publishes: an internal field the contract never mentions. */
const task = { id: 1, title: 'Ship it', createdAt: '2026-12-22', passwordHash: 'not-for-anyone' }

/**
 * The "Usage" snippet, run as written: it is read from the README itself, compiled the way the build
 * compiles it, and the resource it defines projects a real model. The README and the test cannot drift
 * apart, because the test has no copy of the snippet.
 */
describe('README: Usage', () => {
  it('shows the resource, and how it is used', () => {
    expect(codeBlocks('Usage')).toHaveLength(2)
  })

  it('the resource it defines projects a model: what the schema describes leaves, nothing else does', async () => {
    const { TaskResource } = await runSnippet(codeBlocks('Usage')[0], modules)

    expect(await TaskResource.item(task)).toEqual({ id: 1, title: 'Ship it', createdAt: '2026-12-22' })
  })

  it('the resource it defines narrows to the sparse fieldset the caller asked for', async () => {
    const { TaskResource } = await runSnippet(codeBlocks('Usage')[0], modules)

    expect(await TaskResource.item(task, { fields: ['id', 'title'] })).toEqual({ id: 1, title: 'Ship it' })
  })

  it('a collection and an envelope are projected the same way', async () => {
    const { TaskResource } = await runSnippet(codeBlocks('Usage')[0], modules)

    expect(await TaskResource.collection([task])).toEqual([{ id: 1, title: 'Ship it', createdAt: '2026-12-22' }])
    expect(await TaskResource.response([task], {}, { total: 1 })).toEqual({ data: [{ id: 1, title: 'Ship it', createdAt: '2026-12-22' }], meta: { total: 1 } })
  })

  it('every call the second snippet shows runs against the real resource', async () => {
    const { TaskResource } = await runSnippet(codeBlocks('Usage')[0], modules)

    await runSnippet(codeBlocks('Usage')[1], modules, { TaskResource, task, tasks: [task] })
  })
})
