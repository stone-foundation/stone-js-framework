import { IncomingHttpEvent } from '@stone-js/http-core'
import { ErrorHandler, IErrorHandler } from '@stone-js/core'
import { InvalidTaskTitleError } from './TaskService'

/**
 * InvalidTaskTitleHandler
 *
 * Over HTTP, a refused title is a `422` that says why. An agent calling the `create-task` tool does
 * not go through this handler: because the error declares `statusCode = 422`, it receives the error's
 * message as a failed tool result and can correct itself.
 */
@ErrorHandler({ error: ['InvalidTaskTitleError'] })
export class InvalidTaskTitleHandler implements IErrorHandler<IncomingHttpEvent> {
  handle (error: InvalidTaskTitleError): unknown {
    return { statusCode: error.statusCode, content: { error: error.message } }
  }
}
