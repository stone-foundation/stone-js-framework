import { getBlueprint } from '@stone-js/core'
import { Config } from '@stone-js/config'
import { Container } from '@stone-js/service-container'
import { QueueManager } from '../../src/QueueManager'
import { MemoryQueue } from '../../src/drivers/MemoryQueue'
import { QueueServiceProvider } from '../../src/QueueServiceProvider'
import { codeBlocks, runSnippet, type SnippetModules } from './readmeSnippets'

/** What the snippets import: this package is read from its sources, the others from their builds. */
const modules: SnippetModules = {
  '@stone-js/core': async () => await import('@stone-js/core'),
  '@stone-js/queue': async () => ({
    ...await import('../../src/decorators/JobHandler'),
    ...await import('../../src/decorators/OnJob')
  })
}

/** The mailer is the application's own service, which the README leaves to it. */
const receipts: string[] = []
const mailer = { receipt: async (orderId: string) => { receipts.push(orderId) } }

/** A real container, with what the application binds and the real provider, as the kernel builds it for an event. */
function boot (handlers: unknown[] = []): Container {
  const container = Container.create()
  container.instance('mailer', mailer)
  container.instance('blueprint', Config.create({ stone: { queue: { handlers } } }))
  for (const handler of handlers) { container.autoBinding((handler as { module: any }).module) }
  new QueueServiceProvider(container as any).register()

  return container
}

/** The handlers a decorated class contributes to the blueprint, as `@JobHandler` records them. */
const handlersOf = (module: unknown): unknown[] => (getBlueprint(module as any) as any).stone.queue.handlers

/**
 * The README snippets that use the injected queue, handler and worker, run as written: they are read from
 * the README itself, compiled the way the build compiles them, and resolved by the real container, which
 * hands a class that asks for `queue`, `mailer` or `worker` what the real provider and the application
 * bound. The README and the test cannot drift apart, because the test has no copy of the snippets.
 */
describe('README: the injected queue and worker', () => {
  beforeEach(async () => {
    receipts.length = 0
    await MemoryQueue.create({ name: 'memory' }).clear()
  })

  afterEach(() => {
    vi.useRealTimers()
    QueueManager.setInstance(undefined)
  })

  it('Dispatch jobs: a service that asks for `queue` dispatches a job that becomes ready after its delay', async () => {
    vi.useFakeTimers({ toFake: ['Date'] })
    const [snippet] = codeBlocks('Dispatch jobs')
    const { OrderService } = await runSnippet(snippet, modules)
    const container = boot()

    await container.resolve<any>(OrderService).checkout({ id: 'o1' })
    const queue = container.make<any>('queue')

    expect(await queue.size()).toBe(0)
    vi.setSystemTime(Date.now() + 6000)
    expect(await queue.size()).toBe(1)
  })

  it('Handle jobs: a handler that asks for `mailer` receives the dispatched payload', async () => {
    const [snippet] = codeBlocks('Handle jobs')
    const { SendReceipt } = await runSnippet(snippet, modules)
    const container = boot(handlersOf(SendReceipt))

    await container.make<any>('queue').dispatch('send-receipt', { orderId: 'o2' })
    await container.make<any>('worker').drain()

    expect(receipts).toEqual(['o2'])
  })

  it('Process jobs: a consumer that asks for `worker` runs the jobs until it is stopped', async () => {
    const [handle] = codeBlocks('Handle jobs')
    const [process] = codeBlocks('Process jobs')
    const { SendReceipt } = await runSnippet(handle, modules)
    const { Consumer } = await runSnippet(process, modules)
    const container = boot(handlersOf(SendReceipt))

    await container.make<any>('queue').dispatch('send-receipt', { orderId: 'o3' })
    const running = container.resolve<any>(Consumer).start()

    await vi.waitFor(() => { expect(receipts).toEqual(['o3']) })
    container.make<any>('worker').stop()
    await running
  })
})
