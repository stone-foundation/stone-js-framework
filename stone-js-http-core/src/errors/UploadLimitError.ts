import { HttpError } from './HttpError'
import { HTTP_REQUEST_ENTITY_TOO_LARGE } from '../constants'

/**
 * The limits of an upload, `stone.http.files.upload.limits`, that a request can go beyond: the largest
 * file, the largest form field, and the most files, fields and parts in one request.
 */
export type UploadLimitName = 'fileSize' | 'fieldSize' | 'files' | 'fields' | 'parts'

/**
 * An upload went beyond one of its limits: `413`.
 *
 * It is an `HttpError` and answers as one, with the same status and the same body. It adds which limit
 * was crossed and what the limit is, so that whoever catches it, the adapter that logs the refusal for
 * instance, can tell the application which key to raise without reading the message.
 *
 * It keeps the name `HttpError` on purpose: the default error handler and the ones an application registers
 * are matched by name, and a refusal that changed name would stop reaching the handler that answered it.
 */
export class UploadLimitError extends HttpError {
  readonly limit: UploadLimitName
  readonly maximum: number

  /**
   * Create an UploadLimitError.
   *
   * @param message - What went beyond the limit.
   * @param limit - The upload limit that was crossed.
   * @param maximum - The value of that limit, in bytes for a size and as a count otherwise.
   */
  constructor (message: string, limit: UploadLimitName, maximum: number) {
    super(message, HTTP_REQUEST_ENTITY_TOO_LARGE)

    this.limit = limit
    this.maximum = maximum
  }
}
