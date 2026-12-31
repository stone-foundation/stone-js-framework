import { join, relative, sep } from 'node:path'
import contentDisposition from 'content-disposition'
import { File } from '@stone-js/filesystem'
import { IncomingHttpEvent } from '../IncomingHttpEvent'
import { BinaryFileResponse } from '../BinaryFileResponse'
import { OutgoingHttpResponse } from '../OutgoingHttpResponse'
import { ForbiddenError } from '../errors/ForbiddenError'
import { IBlueprint, ILogger, NextMiddleware, type MetaMiddleware } from '@stone-js/core'

/**
 * What a request for a static file is answered with.
 */
interface StaticTarget {
  /** The file whose bytes are sent. */
  file: File
  /** The file the request named. It is `file` itself unless `file` is a compressed copy of it. */
  requested: File
  /** The `Content-Encoding` of `file` when it is a compressed copy of `requested`. */
  encoding?: string
}

/**
 * Kernel Middleware for serving static files from a directory.
 * If a static file is found, it serves the file; otherwise, the request is passed to the next middleware.
 */
export class StaticFileMiddleware {
  private readonly logger: ILogger
  private readonly rootDir: string
  private readonly blueprint: IBlueprint

  /**
   * Create a new StaticFileMiddleware instance.
   *
   * @param container - The service container to inject dependencies.
   */
  constructor ({ blueprint, logger }: { blueprint: IBlueprint, logger: ILogger }) {
    this.logger = logger
    this.blueprint = blueprint
    this.rootDir = blueprint.get('stone.http.files.rootDir', process.cwd())
  }

  /**
   * Handle incoming HTTP events and serve static files if applicable.
   *
   * @param event - The incoming HTTP event.
   * @param next - The next middleware in the pipeline.
   * @returns The outgoing HTTP response.
   * @throws {ForbiddenError|InternalServerError} If access to the file is forbidden.
   */
  async handle (event: IncomingHttpEvent, next: NextMiddleware<IncomingHttpEvent, OutgoingHttpResponse>): Promise<OutgoingHttpResponse> {
    if (this.asksForDotfile(event)) {
      if (this.blueprint.get<string>('stone.http.files.download.dotfiles', 'ignore') === 'deny') {
        throw new ForbiddenError(`Access to "${event.pathname}" is forbidden.`)
      }

      return await next(event)
    }

    try {
      const target = this.makeFile(event)

      if (target.file.exists() && !target.file.isDir()) {
        this.logger.info(`Serving file: ${target.file.getPath()}`)
        return this.serveFile(target)
      }
    } catch (error: any) {
      // Ignore errors and pass the request to the next middleware
      this.logger.error(`Error handling file request: ${String(error.message)}`, { event })
    }

    const response = await next(event)

    response.isNotFound() && this.logger.info(`No static file found for path: ${event.pathname}`)

    return response
  }

  /**
   * Whether the request asks for a dotfile, and the application did not allow it.
   *
   * A part of the path of the request that starts with a dot (`/.env`, `/.git/config`, `/a/.hidden`)
   * is the part a client chose, and it is not served by default: the request goes on as a request for
   * a file that is not there, which is what `dotfiles: 'ignore'` means for `send`. The application
   * says otherwise with the `dotfiles` option of `stone.http.files.download` (`'allow'`, `'deny'` for
   * a 403, `'ignore'`), the key that already carried it. Only the path below `rootDir` is read, the
   * way `send` reads a path below its `root`: the dot in `/srv/.app/dist` is where the application was
   * put, not something a request asked for.
   *
   * @param event - The incoming HTTP event.
   * @returns `true` when the request names a dotfile and the application did not allow it.
   */
  private asksForDotfile (event: IncomingHttpEvent): boolean {
    if (this.blueprint.get<string>('stone.http.files.download.dotfiles', 'ignore') === 'allow') {
      return false
    }

    return relative(this.rootDir, join(this.rootDir, event.pathname))
      .split(sep)
      .some((part) => part.length > 1 && part.startsWith('.') && part !== '..')
  }

  /**
   * Serve a static file.
   *
   * A file asked for by its own name is served as what it is: `autoEncoding` labels a `.br`, `.brotli`
   * or `.gzip` file as encoded, as it always did, and an archive such as `archive.gz` stays an archive.
   *
   * A compressed copy that was picked for a request which named another file is a different thing:
   * it is that file, encoded. It is sent with the `Content-Encoding` the configuration gives for its
   * extension, with the type and the name of the file that was asked for rather than those of the
   * copy (`app.js.gz` answers `/app.js` as `text/javascript`, not as `application/gzip`), and with
   * `Vary: Accept-Encoding`, because the same URL is answered with different bytes to clients that
   * accept different encodings.
   *
   * @param target - What the request is answered with.
   * @returns The response.
   */
  private serveFile ({ file, requested, encoding }: StaticTarget): BinaryFileResponse {
    const response = BinaryFileResponse.file({ file, autoEtag: true, autoLastModified: true, autoEncoding: encoding === undefined })

    if (encoding === undefined) {
      return response
    }

    return response
      .setHeader('Content-Encoding', encoding)
      .setHeader('Content-Type', requested.getMimeType() ?? 'application/octet-stream')
      .setHeader('Content-Disposition', contentDisposition(requested.getPath(), { type: 'inline' }))
      .addVary('Accept-Encoding')
  }

  /**
   * Determine the file to serve, prioritizing compressed versions if supported by the client.
   *
   * `stone.http.files.defaultCompressionEncoding` maps the extension of a compressed copy to the
   * encoding it is served under: the copy is looked for (`app.js` -> `app.js.gz`) when the client's
   * `Accept-Encoding` names that encoding, in the order of the key, and that encoding is the
   * `Content-Encoding` of the answer.
   *
   * @param event - The incoming HTTP event.
   * @returns The file to serve, and what it is a copy of when it is a compressed one.
   */
  private makeFile (event: IncomingHttpEvent): StaticTarget {
    const filePath = join(this.rootDir, event.pathname)
    const file = File.create(filePath, false)
    const encodings = this.blueprint.get<Record<string, string>>(
      'stone.http.files.defaultCompressionEncoding',
      { '.br': 'br', '.brotli': 'br', '.gzip': 'gzip', '.gz': 'gzip' }
    )

    // Ensure the file is within the root directory
    if (!file.isPathPrefix(this.rootDir)) {
      const none = File.create('', false)
      return { file: none, requested: none }
    }

    // Check for pre-compressed versions of the file
    for (const [extension, encoding] of Object.entries(encodings)) {
      if (event.getHeader('accept-encoding', '').includes(encoding)) {
        const compressedFile = File.create(`${filePath}${extension}`, false)
        if (compressedFile.exists()) { return { file: compressedFile, requested: file, encoding } }
      }
    }

    // Default to the uncompressed file
    return { file, requested: file }
  }
}

/**
 * Meta Middleware for serving static files from a directory.
 */
export const MetaStaticFileMiddleware: MetaMiddleware = { module: StaticFileMiddleware, isClass: true, global: true }
