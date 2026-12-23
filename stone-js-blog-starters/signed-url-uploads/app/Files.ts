import { Service } from '@stone-js/core'

/** What your API keeps about an upload: a pointer to the object, never the bytes. */
export interface FileRecord {
  key: string
  title: string
  size: number
  contentType?: string
}

/**
 * Files
 *
 * A stand-in for your database. It keeps nothing between two calls: a Stone.js service lives for one
 * event, so anything that must survive belongs in a store. Replace `save` with an insert.
 */
@Service({ alias: 'files' })
export class Files {
  async save (record: FileRecord): Promise<FileRecord> {
    // insert one row: the pointer, never the bytes
    return record
  }
}
