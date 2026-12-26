import { awsLambdaAdapterBlueprint } from '../../src/options/AwsLambdaAdapterBlueprint'
import { defineStoneApp, stoneApp, type IncomingEvent } from '@stone-js/core'

/**
 * A real SQS batch, as Lambda delivers it to a function wired to a queue with partial batch
 * responses enabled (recorded by hand from the AWS documentation sample, three records).
 */
const sqsBatch = {
  Records: ['059f36b4-87a3-44ab-83d2-661975830a7d', '2e1424d4-f796-459a-8184-9c92662be6da', '8d2a1f06-4b0c-4a43-8f0e-2c9d9b1e5a77'].map(
    (messageId, index) => ({
      messageId,
      receiptHandle: `AQEBwJnKyrHigUMZj6rYigCgxlaS3SLy0a-${index}`,
      body: JSON.stringify({ order: `A-${index + 1}` }),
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
    })
  )
}

describe('the value a non-HTTP Lambda handler returns (API-27)', () => {
  it('is what the Lambda runtime receives, so that a partial batch failure reaches SQS', async () => {
    // The real app: a consumer that processes each record and reports the one it could not handle.
    const app = defineStoneApp(
      async (event: IncomingEvent) => {
        const records = event.get<Array<{ messageId: string, body: string }>>('Records', [])
        const failed = records.filter((record) => (JSON.parse(record.body) as { order: string }).order === 'A-2')

        return { batchItemFailures: failed.map((record) => ({ itemIdentifier: record.messageId })) }
      },
      { name: 'queue-consumer' },
      [awsLambdaAdapterBlueprint]
    )

    // What the Lambda runtime does: it calls the exported handler and reads the resolved value.
    const lambdaHandler: any = await stoneApp({ modules: [app] }).run()
    const response = await lambdaHandler(sqsBatch, {})

    expect(
      response,
      `the handler returned a batchItemFailures list but the Lambda response was ${JSON.stringify(response)}: the failed record never reaches the runtime`
    ).toEqual({ batchItemFailures: [{ itemIdentifier: '2e1424d4-f796-459a-8184-9c92662be6da' }] })
  })
})
