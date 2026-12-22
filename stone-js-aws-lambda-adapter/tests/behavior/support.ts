import { stoneApp, type LoggerResolver } from '@stone-js/core'

/** What the Lambda runtime sees of an invocation: it either resolved with a value or rejected. */
export type Outcome = { settled: 'resolved', response: unknown } | { settled: 'rejected', error: unknown }

/** A logger that records the messages it is given, so a test can tell that an error was logged. */
export const recordingLogger = (errors: string[] = []): LoggerResolver => () => ({
  error: (message: string) => { errors.push(message) },
  warn: () => {},
  info: () => {},
  debug: () => {},
  trace: () => {}
}) as any

/**
 * Does what the Lambda runtime does: runs the app made of `modules`, calls the exported handler
 * with the event and reads what it settles with (a rejection is a failed invocation, anything
 * else a success).
 */
export async function invoke (rawEvent: Record<string, unknown>, ...modules: any[]): Promise<Outcome> {
  const lambdaHandler: any = await stoneApp({ modules }).run()

  const outcome: Outcome = await lambdaHandler(rawEvent, {}).then(
    (response: unknown) => ({ settled: 'resolved', response }),
    (error: unknown) => ({ settled: 'rejected', error })
  )

  return outcome
}
