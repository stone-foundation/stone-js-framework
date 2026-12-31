/**
 * Slash-trimming helpers.
 *
 * These replace `String#replace(/\/+$/, '')` style trims. A trailing `\/+$` regex is
 * unanchored at the start, so on a long run of slashes the engine retries from every
 * position (super-linear / quadratic backtracking, Sonar S8786). Character scanning from
 * the ends is O(n) and has no backtracking.
 */

import type { TemporaryUploadUrlOptions } from '@stone-js/filesystem'
import { CloudFileError } from './errors/CloudFileError'

const SLASH = 47 // '/'

/**
 * Remove every trailing `/` from a string.
 *
 * @param value - The input string.
 * @returns The string without trailing slashes.
 */
export function trimTrailingSlashes (value: string): string {
  let end = value.length
  while (end > 0 && value.codePointAt(end - 1) === SLASH) { end-- }
  return value.slice(0, end)
}

/**
 * Remove every leading and trailing `/` from a string.
 *
 * @param value - The input string.
 * @returns The string without leading or trailing slashes.
 */
export function trimSlashes (value: string): string {
  let start = 0
  let end = value.length
  while (start < end && value.codePointAt(start) === SLASH) { start++ }
  while (end > start && value.codePointAt(end - 1) === SLASH) { end-- }
  return value.slice(start, end)
}

/**
 * What a signed upload will carry: the type and the size the application declared.
 *
 * A URL signed with neither is an open door, so no driver signs one. The check is the same for all
 * of them, so that code written for one storage keeps its guarantees on another, whatever the
 * provider can then bind into the signature.
 *
 * @param options - The options handed to `temporaryUploadUrl()`.
 * @returns The declared content type and length.
 * @throws {CloudFileError} When the content type is not a non-empty string or the length is not a whole,
 * non-negative number.
 */
export function declaredUpload (options?: TemporaryUploadUrlOptions): { contentType: string, contentLength: number } {
  const { contentType, contentLength } = options ?? {}

  if (typeof contentType !== 'string' || contentType === '' || !Number.isSafeInteger(contentLength) || (contentLength as number) < 0) {
    throw new CloudFileError(
      'A signed upload has to say what it will accept: without the contentType and the contentLength it carries, ' +
      'the URL lets whoever holds it upload anything of any size until it expires. ' +
      `Got contentType ${JSON.stringify(contentType)}, contentLength ${String(contentLength)}. ` +
      "Declare both: temporaryUploadUrl(path, { contentType: 'image/png', contentLength: file.size })."
    )
  }

  return { contentType, contentLength: contentLength as number }
}
