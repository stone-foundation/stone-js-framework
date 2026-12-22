import { GCP_CLOUD_FUNCTIONS_PLATFORM } from '../../src/constants'
import { invoke, recordingLogger } from './support'
import { gcpCloudFunctionsAdapterBlueprint } from '../../src/options/GcpCloudFunctionsAdapterBlueprint'
import { defineConfig, defineHookListener, defineStoneApp, type IBlueprint, type IncomingEvent } from '@stone-js/core'

/** The CloudEvent a Pub/Sub trigger delivers to a 2nd-gen function. */
const rawEvent = { specversion: '1.0', id: '1234567890', type: 'google.cloud.pubsub.topic.v1.messagePublished', source: '//pubsub.googleapis.com/projects/my-project/topics/orders', time: '2026-12-21T10:00:00Z', data: { message: { data: 'eyJvcmRlciI6IkEtMSJ9', messageId: '1234567890' }, subscription: 'projects/my-project/subscriptions/orders-sub' } }
const executionContext = undefined

/** An app whose handler fails with `failure`, on the real adapter and kernel. */
const failingApp = (failure: unknown, errors: string[] = [], blueprints: any[] = []): any => defineStoneApp(
  async (_event: IncomingEvent) => { throw failure },
  { name: 'worker', logger: { resolver: recordingLogger(errors) } },
  [gcpCloudFunctionsAdapterBlueprint, ...blueprints]
)

/** An app whose handler never fails but whose `onInit` hook does, so the failure comes before the handler runs. */
const coldStartFailingApp = (errors: string[] = []): any => defineStoneApp(
  async (_event: IncomingEvent) => ({ done: true }),
  { name: 'worker', logger: { resolver: recordingLogger(errors) } },
  [gcpCloudFunctionsAdapterBlueprint, defineHookListener(() => { throw new Error('cold start failed') }, { name: 'onInit' })] as any[]
)

/** The documented imperative opt-out: the option is set on the current adapter once the blueprint is built. */
const optOut = defineConfig({
  afterConfigure (blueprint: IBlueprint) {
    if (blueprint.is('stone.adapter.platform', GCP_CLOUD_FUNCTIONS_PLATFORM)) {
      blueprint.set('stone.adapter.rethrowOnError', false)
    }
  }
})

describe('a GCP Cloud Functions handler that throws', () => {
  it('rejects the invocation, so that the platform applies its retry policy instead of acknowledging the event', async () => {
    const failure = new Error('the order could not be saved')

    const outcome = await invoke(rawEvent, executionContext, failingApp(failure))

    expect(
      outcome,
      `the invocation RESOLVED with ${JSON.stringify((outcome as any).response)}: the platform sees a success, so nothing is retried`
    ).toMatchObject({ settled: 'rejected' })
    expect((outcome as { error: unknown }).error).toBe(failure)
  })

  it('logs the error, and the kernel terminates before the invocation fails', async () => {
    const order: string[] = []
    const errors: string[] = []
    const app = failingApp(new Error('the order could not be saved'), errors, [
      defineHookListener(() => { order.push('terminated') }, { name: 'onTerminate' })
    ])

    const outcome = await invoke(rawEvent, executionContext, app)
    order.push(outcome.settled)

    expect(errors).toEqual(['the order could not be saved'])
    expect(order).toEqual(['terminated', 'rejected'])
  })

  it('does not hand a response to the platform alongside the failure', async () => {
    const outcome = await invoke(rawEvent, executionContext, failingApp(new Error('boom')))

    expect(outcome).not.toHaveProperty('response')
  })

  it('rejects when the failure comes before the handler runs, such as a hook that throws at init', async () => {
    const errors: string[] = []

    const outcome = await invoke(rawEvent, executionContext, coldStartFailingApp(errors))

    expect(outcome).toMatchObject({ settled: 'rejected', error: { message: 'cold start failed' } })
    expect(errors).toEqual(['cold start failed'])
  })
})

describe('a GCP Cloud Functions app that opts out of rethrowing (stone.adapter.rethrowOnError = false)', () => {
  it('resolves with the error handler response when the handler throws, and still logs the error', async () => {
    const errors: string[] = []

    const outcome = await invoke(rawEvent, executionContext, failingApp(new Error('the order could not be saved'), errors), optOut)

    expect(outcome).toEqual({ settled: 'resolved', response: { statusCode: 500 } })
    expect(errors).toEqual(['the order could not be saved'])
  })

  it('resolves too when the failure comes before the handler runs', async () => {
    const outcome = await invoke(rawEvent, executionContext, coldStartFailingApp(), optOut)

    expect(outcome).toEqual({ settled: 'resolved', response: { statusCode: 500 } })
  })

  it('is not affected on invocations that succeed', async () => {
    const app = defineStoneApp(
      async (_event: IncomingEvent) => ({ done: true }),
      { name: 'worker' },
      [gcpCloudFunctionsAdapterBlueprint]
    )

    const outcome = await invoke(rawEvent, executionContext, app, optOut)

    expect(outcome).toEqual({ settled: 'resolved', response: {} })
  })
})
