import { AWS_LAMBDA_PLATFORM } from '../../src/constants'
import { invoke, recordingLogger } from './support'
import { awsLambdaAdapterBlueprint } from '../../src/options/AwsLambdaAdapterBlueprint'
import { defineConfig, defineHookListener, defineStoneApp, type IBlueprint, type IncomingEvent } from '@stone-js/core'

const rawEvent = { Records: [{ messageId: '059f36b4-87a3-44ab-83d2-661975830a7d', body: '{"order":"A-1"}', eventSource: 'aws:sqs' }] }

/** An app whose handler fails with `failure`, on the real adapter and kernel. */
const failingApp = (failure: unknown, errors: string[] = [], blueprints: any[] = []): any => defineStoneApp(
  async (_event: IncomingEvent) => { throw failure },
  { name: 'queue-consumer', logger: { resolver: recordingLogger(errors) } },
  [awsLambdaAdapterBlueprint, ...blueprints]
)

/** An app whose handler never fails but whose `onInit` hook does, so the failure comes before the handler runs. */
const coldStartFailingApp = (errors: string[] = []): any => defineStoneApp(
  async (_event: IncomingEvent) => ({ batchItemFailures: [] }),
  { name: 'queue-consumer', logger: { resolver: recordingLogger(errors) } },
  [awsLambdaAdapterBlueprint, defineHookListener(() => { throw new Error('cold start failed') }, { name: 'onInit' })] as any[]
)

/** The documented imperative opt-out: the option is set on the current adapter once the blueprint is built. */
const optOut = defineConfig({
  afterConfigure (blueprint: IBlueprint) {
    if (blueprint.is('stone.adapter.platform', AWS_LAMBDA_PLATFORM)) {
      blueprint.set('stone.adapter.rethrowOnError', false)
    }
  }
})

describe('a Lambda handler that throws', () => {
  it('rejects with the very error the handler threw, so the platform can retry or dead-letter', async () => {
    const failure = new Error('the order could not be saved')

    const outcome = await invoke(rawEvent, failingApp(failure))

    expect(outcome.settled).toBe('rejected')
    expect((outcome as { error: unknown }).error).toBe(failure)
  })

  it('logs the error, and the kernel terminates before the invocation fails', async () => {
    const order: string[] = []
    const errors: string[] = []
    const app = failingApp(new Error('the order could not be saved'), errors, [
      defineHookListener(() => { order.push('terminated') }, { name: 'onTerminate' })
    ])

    const outcome = await invoke(rawEvent, app)
    order.push(outcome.settled)

    expect(errors).toEqual(['the order could not be saved'])
    expect(order).toEqual(['terminated', 'rejected'])
  })

  it('does not hand a response to the runtime alongside the failure', async () => {
    const outcome = await invoke(rawEvent, failingApp(new Error('boom')))

    expect(outcome).not.toHaveProperty('response')
  })

  it('rejects when the failure comes before the handler runs, such as a hook that throws at init', async () => {
    const errors: string[] = []

    const outcome = await invoke(rawEvent, coldStartFailingApp(errors))

    expect(outcome).toMatchObject({ settled: 'rejected', error: { message: 'cold start failed' } })
    expect(errors).toEqual(['cold start failed'])
  })
})

describe('a Lambda app that opts out of rethrowing (stone.adapter.rethrowOnError = false)', () => {
  it('resolves with the error handler response when the handler throws, and still logs the error', async () => {
    const errors: string[] = []

    const outcome = await invoke(rawEvent, failingApp(new Error('the order could not be saved'), errors), optOut)

    expect(outcome).toEqual({ settled: 'resolved', response: { statusCode: 500 } })
    expect(errors).toEqual(['the order could not be saved'])
  })

  it('resolves too when the failure comes before the handler runs', async () => {
    const outcome = await invoke(rawEvent, coldStartFailingApp(), optOut)

    expect(outcome).toEqual({ settled: 'resolved', response: { statusCode: 500 } })
  })

  it('is not affected on invocations that succeed', async () => {
    const app = defineStoneApp(
      async (_event: IncomingEvent) => ({ batchItemFailures: [] }),
      { name: 'queue-consumer' },
      [awsLambdaAdapterBlueprint]
    )

    expect(await invoke(rawEvent, app, optOut)).toEqual({ settled: 'resolved', response: { batchItemFailures: [] } })
  })
})
