import { awsLambdaAdapterBlueprint } from '../../src/options/AwsLambdaAdapterBlueprint'
import { defineStoneApp, stoneApp, type IncomingEvent, type LoggerResolver } from '@stone-js/core'

/**
 * A real SQS event, as Lambda delivers it to a function wired to a queue (recorded by hand from the
 * AWS documentation sample: one record, `eventSource: aws:sqs`).
 */
const sqsEvent = {
  Records: [{
    messageId: '059f36b4-87a3-44ab-83d2-661975830a7d',
    receiptHandle: 'AQEBwJnKyrHigUMZj6rYigCgxlaS3SLy0a',
    body: '{"order":"A-1"}',
    attributes: {
      ApproximateReceiveCount: '1',
      SentTimestamp: '1545082649183',
      SenderId: 'AIDAIENQZJOLO23YVJ4VO',
      ApproximateFirstReceiveTimestamp: '1545082649185'
    },
    messageAttributes: {},
    md5OfBody: 'e4e68fb7bd0e697a0ae8f1bb342846b3',
    eventSource: 'aws:sqs',
    eventSourceARN: 'arn:aws:sqs:us-east-2:123456789012:my-queue',
    awsRegion: 'us-east-2'
  }]
}

/** The logger the app is given: silent, so a failing run prints the verdict and not a stack trace. */
const silentLogger: LoggerResolver = () => ({ error: () => {}, warn: () => {}, info: () => {}, debug: () => {}, trace: () => {} }) as any

describe('a non-HTTP Lambda handler that throws (API-26)', () => {
  it('rejects the invocation, so that SQS retries the message instead of deleting it', async () => {
    // The real app: a real handler, declared as the README declares it, on the real adapter and kernel.
    const app = defineStoneApp(
      async (_event: IncomingEvent) => { throw new Error('the order could not be saved') },
      { name: 'queue-consumer', logger: { resolver: silentLogger } },
      [awsLambdaAdapterBlueprint]
    )

    // What the Lambda runtime does: it calls the exported handler and treats a rejection as a failed
    // invocation (retry, dead-letter queue), and anything else as a success.
    const lambdaHandler: any = await stoneApp({ modules: [app] }).run()
    const outcome = await lambdaHandler(sqsEvent, {}).then(
      (response: unknown) => ({ settled: 'resolved', response }),
      (error: Error) => ({ settled: 'rejected', error })
    )

    expect(
      outcome,
      `the invocation RESOLVED with ${JSON.stringify((outcome as any).response)}: the platform sees a success, so no retry and no dead-letter queue`
    ).toMatchObject({ settled: 'rejected', error: { message: 'the order could not be saved' } })
  })
})
