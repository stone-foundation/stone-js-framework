import { EventHandler, Post } from '@stone-js/router'
import { Files, FileRecord } from './Files'
import { BadRequestError, IncomingHttpEvent, JsonHttpResponse } from '@stone-js/http-core'
import { FileSystem, SignedUpload, SignedUrlCapable, supportsSignedUrls } from '@stone-js/filesystem'

const MAX_BYTES = 2 * 1024 ** 3
const ALLOWED_TYPES = ['video/mp4', 'video/webm']

/** The only shape of key this controller hands out: `uploads/` and a UUID, nothing the client picks. */
const UPLOAD_KEY = /^uploads\/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/

/**
 * UploadController
 *
 * The bytes never travel through this API. `/sign` hands the client a short-lived PUT target for one
 * new key, the client uploads straight to the bucket, and `/complete` asks the bucket what arrived
 * before it records anything. Nothing is remembered between the two calls: the object in the bucket
 * is the state.
 */
@EventHandler('/uploads')
export class UploadController {
  private readonly fileSystem: FileSystem
  private readonly files: Files

  constructor ({ fileSystem, files }: { fileSystem: FileSystem, files: Files }) {
    this.fileSystem = fileSystem // the default disk, bound by @CloudFile
    this.files = files // your metadata store
  }

  // 1. The client announces its file and gets a signed target for one new key.
  @Post('/sign')
  async sign (event: IncomingHttpEvent): Promise<SignedUpload & { key: string }> {
    const { contentType, size } = event.getBody<{ contentType: string, size: number }>({ contentType: '', size: 0 })

    if (!ALLOWED_TYPES.includes(contentType) || !Number.isInteger(size) || size < 1 || size > MAX_BYTES) {
      throw new BadRequestError('Only MP4 or WebM files, up to 2 GB.')
    }

    const key = `uploads/${crypto.randomUUID()}` // chosen by the server, never by the client
    const target = await this.signer().temporaryUploadUrl(key, { contentType, contentLength: size, expiresIn: 300 })
    return { key, ...target }
  }

  // 2. After the direct upload the client reports the key. Trust the bucket, not the client.
  @Post('/complete')
  @JsonHttpResponse(201)
  async complete (event: IncomingHttpEvent): Promise<FileRecord> {
    const { key, title } = event.getBody<{ key: string, title: string }>({ key: '', title: '' })

    if (typeof key !== 'string' || !UPLOAD_KEY.test(key) || !(await this.fileSystem.exists(key))) {
      throw new BadRequestError('No such upload.')
    }

    const { size, mimeType } = await this.fileSystem.stat(key)
    if (size > MAX_BYTES || !ALLOWED_TYPES.includes(mimeType ?? '')) {
      await this.fileSystem.delete(key) // do not keep what you refuse
      throw new BadRequestError('The uploaded file is not acceptable.')
    }

    return await this.files.save({ key, title, size, contentType: mimeType })
  }

  // The local disk cannot sign anything: that is a server misconfiguration (500), not a bad request.
  private signer (): FileSystem & SignedUrlCapable {
    if (!supportsSignedUrls(this.fileSystem)) {
      throw new Error('The default disk cannot sign URLs. Configure an s3, gcs or azure disk.')
    }
    return this.fileSystem
  }
}
