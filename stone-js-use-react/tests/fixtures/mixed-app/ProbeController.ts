import { EventHandler, Get, Post } from '@stone-js/router'
import { HttpError, NotFoundError, notFoundHttpResponse, serverErrorHttpResponse } from '@stone-js/http-core'

/** An error that declares the status it means, as an error from a library or a domain often does. */
class DeclaredStatusError extends Error {
  constructor (message: string, readonly statusCode: number) {
    super(message)
  }
}

/** Ways an API route can fail, each one a different path to an error response. */
@EventHandler('/probe')
export class ProbeController {
  /** An error nothing handles: the application's default error handling answers. */
  @Get('/boom')
  boom (): never {
    throw new Error('secret internal detail')
  }

  /** The same, reached by a request that sends a body. */
  @Post('/boom-on-post')
  boomOnPost (): never {
    throw new Error('secret internal detail')
  }

  /** The everyday way to say "no such thing". */
  @Get('/missing')
  missing (): never {
    throw new NotFoundError('There is no task 42.')
  }

  /** An error that carries its own status. */
  @Get('/teapot')
  teapot (): never {
    throw new HttpError('short and stout', 418)
  }

  /** A client error that declares its status and has a message meant for the client. */
  @Get('/conflict')
  conflict (): never {
    throw new DeclaredStatusError('That title is already taken.', 409)
  }

  /** A server error that declares its status, with a message that names an internal host. */
  @Get('/unavailable')
  unavailable (): never {
    throw new DeclaredStatusError('connect ECONNREFUSED db-primary.internal:5432', 503)
  }

  /** A response the controller built itself, with its own JSON body and status. */
  @Get('/gone')
  gone (): unknown {
    return notFoundHttpResponse({ error: 'This task is gone.', code: 'task_gone' })
  }

  /** A response the controller built itself that already says what it varies on (CORS does this). */
  @Get('/varied')
  varied (): unknown {
    return serverErrorHttpResponse({ error: 'The queue is down.' }, { Vary: 'Origin' })
  }

  /** The same, for a response that already varies on the very header the answer depends on. */
  @Get('/varied-on-accept')
  variedOnAccept (): unknown {
    return serverErrorHttpResponse({ error: 'The queue is down.' }, { Vary: 'accept' })
  }

  /** Same, for a server error the controller chose to report. */
  @Get('/queue')
  queue (): unknown {
    return serverErrorHttpResponse({ error: 'The queue is down.', code: 'queue_down' })
  }
}
