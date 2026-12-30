import { NotFoundError } from '@stone-js/http-core'

/**
 * The directory that uploaded files are moved to, and the only one the avatar route serves from.
 */
export const UPLOADS_DIRECTORY = 'public/uploads'

/**
 * The path of an uploaded file, from the name that is stored for it.
 *
 * The avatar route serves `public/uploads/<avatar>`, so the stored name must be a plain file name:
 * no separator of either kind, and neither `.` nor `..`. Anything else is refused as if the file did
 * not exist, whoever wrote the value (a database filled by older code can hold any string).
 *
 * @param name - The stored file name, if any
 * @returns The path of the file inside the uploads directory
 * @throws NotFoundError when there is no name, or it is not a plain file name
 */
export function uploadedFilePath (name: unknown): string {
  if (typeof name !== 'string' || name === '.' || name === '..' || !/^[^/\\\0]+$/.test(name)) {
    throw new NotFoundError('There is no such file')
  }

  return `${UPLOADS_DIRECTORY}/${name}`
}
