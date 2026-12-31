import { HttpError } from './HttpError'
import { limitRefusalNotice } from '../limits'
import { HTTP_REQUEST_ENTITY_TOO_LARGE } from '../constants'

/**
 * A request body went beyond `stone.http.body.limit`: `413`.
 *
 * It is an `HttpError` and answers as one, with the same status and the same body. It carries the
 * limit that was crossed so that whoever catches it, the adapter that logs the refusal for instance,
 * can tell the application which key to raise without reading the message. It keeps the name
 * `HttpError` on purpose, like `UploadLimitError`: the error handlers are matched by name.
 */
export class BodyLimitError extends HttpError {
  readonly maximum: number

  /**
   * Create a BodyLimitError.
   *
   * @param maximum - The limit, in bytes.
   */
  constructor (maximum: number) {
    super('Body payload exceeds configured limit.', HTTP_REQUEST_ENTITY_TOO_LARGE)

    this.maximum = maximum
  }

  /**
   * The line an application reads in its log when this refusal happens: the limit, the key that
   * holds it and how to raise it. It never goes to the client.
   *
   * @returns The line to log at the `info` level.
   */
  get notice (): string {
    return limitRefusalNotice({
      status: HTTP_REQUEST_ENTITY_TOO_LARGE,
      what: 'the body is too large',
      key: 'stone.http.body.limit',
      limit: this.maximum,
      unit: 'bytes'
    })
  }
}
