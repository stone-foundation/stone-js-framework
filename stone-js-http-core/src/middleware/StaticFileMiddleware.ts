import { join, relative, resolve, sep } from 'node:path'
import contentDisposition from 'content-disposition'
import { File } from '@stone-js/filesystem'
import { IncomingHttpEvent } from '../IncomingHttpEvent'
import { BinaryFileResponse } from '../BinaryFileResponse'
import { OutgoingHttpResponse } from '../OutgoingHttpResponse'
import { ForbiddenError } from '../errors/ForbiddenError'
import { IBlueprint, ILogger, NextMiddleware, type MetaMiddleware } from '@stone-js/core'

/**
 * A path as it is compared: absolute, with `/` as its separator on every platform.
 *
 * @param path - Any path.
 * @returns The path to compare.
 */
const normalize = (path: string): string => resolve(path).replaceAll('\\', '/')

/**
 * A path or pattern as a case-insensitive regular expression over normalized paths.
 *
 * `*` stands for any run of characters inside one path segment, `**` for any run across segments,
 * and everything else is literal. Case does not matter because the file systems this runs on
 * (macOS, Windows) answer to `/SERVER.MJS` for `server.mjs`: a rule that was case-sensitive would be
 * one capital letter away from not applying.
 *
 * @param pattern - An absolute path, with or without `*` and `**`.
 * @returns The expression a path normalized by `normalize` is matched with.
 */
const toMatcher = (pattern: string): RegExp => {
  const source = normalize(pattern)
    .split('**')
    .map((part) => part.split('*').map((text) => text.replace(/[.+^${}()|[\]\\?]/g, String.raw`\$&`)).join('[^/]*'))
    .join('.*')

  return new RegExp(`^${source}$`, 'i')
}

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
 *
 * Two kinds of file are never served from that directory: the ones `stone.http.files.ignore` names
 * (paths or patterns, relative to the root unless absolute), and dotfiles (`.env`, `.git/`, anything
 * below the root with a segment that starts with a dot) unless `stone.http.files.download.dotfiles`
 * is `'allow'`, the same option the response uses to stream a file. Both answer as a file that does
 * not exist, except that `dotfiles: 'deny'` answers 403.
 */
export class StaticFileMiddleware {
  private readonly logger: ILogger
  private readonly rootDir: string
  private readonly ignored: RegExp[]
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
    this.ignored = blueprint
      .get<string[]>('stone.http.files.ignore', [])
      .map((pattern) => toMatcher(resolve(this.rootDir, pattern)))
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
    // A path that names no file on any system (a `%` that is not an escape, a null byte) is not a file.
    const decodedPath = this.requestedPath(event)

    if (decodedPath === undefined) {
      return await next(event)
    }

    if (this.asksForDotfile(decodedPath)) {
      if (this.dotfiles() === 'deny') {
        throw new ForbiddenError(`Access to "${event.pathname}" is forbidden.`)
      }

      return await next(event)
    }

    try {
      const target = this.makeFile(event, decodedPath)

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
   * The path a request asks for, as the name of a file: what the client wrote, decoded once.
   *
   * A browser writes `/my file.txt` as `/my%20file.txt` and `/café.txt` as `/caf%C3%A9.txt`, and the files
   * are called `my file.txt` and `café.txt`. Joined to the root as it was written, the path named files
   * that do not exist and those were never served. It is decoded once, here, before anything reads it:
   * the rule on dotfiles and the check that the file stays under the root both look at the name a
   * file system would, so `%2e%2e%2f` is `../` and `%2eenv` is `.env` for them too. Decoding once means
   * `%252e` is the name `%2e`, not a dot.
   *
   * @param event - The incoming HTTP event.
   * @returns The decoded path, or `undefined` when it cannot be a file name: an escape that is not one, or a null byte.
   */
  private requestedPath (event: IncomingHttpEvent): string | undefined {
    const path = event.decodedPathname

    return path === undefined || path.includes('\0') ? undefined : path
  }

  /**
   * What the application decided for dotfiles: `'ignore'` (the default), `'allow'` or `'deny'`.
   *
   * It is the `dotfiles` option of `stone.http.files.download`, read off that object the way the
   * response reads its own download options.
   *
   * @returns The policy for dotfiles.
   */
  private dotfiles (): string {
    const { dotfiles = 'ignore' } = this.blueprint.get<{ dotfiles?: string }>('stone.http.files.download', {})

    return dotfiles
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
   * @param decodedPath - The path the request asks for, decoded (`requestedPath`).
   * @returns `true` when the request names a dotfile and the application did not allow it.
   */
  private asksForDotfile (decodedPath: string): boolean {
    if (this.dotfiles() === 'allow') {
      return false
    }

    return relative(this.rootDir, join(this.rootDir, decodedPath))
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
   * Whether a file under the root is one `stone.http.files.ignore` names, so this middleware never serves it.
   *
   * It is decided on the path the request resolved to, not on the one it was written with, so
   * `/./server.mjs`, `/assets/../server.mjs` and `/SERVER.MJS` are the same file as `/server.mjs`.
   *
   * @param filePath - The path of the file the request resolved to.
   * @returns True for a file that is ignored.
   */
  private isIgnored (filePath: string): boolean {
    const target = normalize(filePath)

    return this.ignored.some((matcher) => matcher.test(target))
  }

  /**
   * Determine the file to serve, prioritizing compressed versions if supported by the client.
   *
   * `stone.http.files.defaultCompressionEncoding` maps the extension of a compressed copy to the
   * encoding it is served under: the copy is looked for (`app.js` -> `app.js.gz`) when the client's
   * `Accept-Encoding` names that encoding, in the order of the key, and that encoding is the
   * `Content-Encoding` of the answer.
   *
   * A file the application ignores is not served, and neither is its compressed copy.
   *
   * @param event - The incoming HTTP event.
   * @param decodedPath - The path the request asks for, decoded (`requestedPath`).
   * @returns The file to serve, and what it is a copy of when it is a compressed one.
   */
  private makeFile (event: IncomingHttpEvent, decodedPath: string): StaticTarget {
    const filePath = join(this.rootDir, decodedPath)
    const file = File.create(filePath, false)
    const encodings = this.blueprint.get<Record<string, string>>(
      'stone.http.files.defaultCompressionEncoding',
      { '.br': 'br', '.brotli': 'br', '.gzip': 'gzip', '.gz': 'gzip' }
    )

    // Ensure the file is within the root directory, and is one that is meant to be served
    if (!file.isPathPrefix(this.rootDir) || this.isIgnored(filePath)) {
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
