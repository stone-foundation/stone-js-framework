import { join, relative, resolve } from 'node:path'
import { File } from '@stone-js/filesystem'
import { IncomingHttpEvent } from '../IncomingHttpEvent'
import { BinaryFileResponse } from '../BinaryFileResponse'
import { OutgoingHttpResponse } from '../OutgoingHttpResponse'
import { IBlueprint, ILogger, NextMiddleware, type MetaMiddleware } from '@stone-js/core'

/**
 * A path as it is compared: absolute, with `/` as its separator on every platform.
 *
 * @param path - Any path.
 * @returns The path to compare.
 */
const normalize = (path: string): string => resolve(path).split('\\').join('/')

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
    .map((part) => part.split('*').map((text) => text.replace(/[.+^${}()|[\]\\?]/g, '\\$&')).join('[^/]*'))
    .join('.*')

  return new RegExp(`^${source}$`, 'i')
}

/**
 * Kernel Middleware for serving static files from a directory.
 * If a static file is found, it serves the file; otherwise, the request is passed to the next middleware.
 *
 * Two kinds of file are never served from that directory: the ones `stone.http.files.ignore` names
 * (paths or patterns, relative to the root unless absolute), and dotfiles (`.env`, `.git/`, anything
 * with a segment that starts with a dot) unless `stone.http.files.download.dotfiles` is `'allow'`,
 * the same option the response uses to stream a file. Both answer as a file that does not exist.
 */
export class StaticFileMiddleware {
  private readonly logger: ILogger
  private readonly rootDir: string
  private readonly ignored: RegExp[]
  private readonly blueprint: IBlueprint
  private readonly dotfilesAllowed: boolean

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
    this.dotfilesAllowed = blueprint.get<Record<string, unknown>>('stone.http.files.download', {}).dotfiles === 'allow'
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
    try {
      const file = this.makeFile(event)

      if (file.exists() && !file.isDir()) {
        this.logger.info(`Serving file: ${file.getPath()}`)
        return this.serveFile(file)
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
   * Serve a static file.
   */
  private serveFile (file: File): BinaryFileResponse {
    return BinaryFileResponse.file({ file, autoEtag: true, autoLastModified: true, autoEncoding: true })
  }

  /**
   * Whether a file under the root is one this middleware never serves.
   *
   * It is decided on the path the request resolved to, not on the one it was written with, so
   * `/./server.mjs`, `/assets/../server.mjs` and `/SERVER.MJS` are the same file as `/server.mjs`.
   *
   * @param filePath - The path of the file the request resolved to.
   * @returns True for a file that is ignored, or that is a dotfile and dotfiles are not allowed.
   */
  private isWithheld (filePath: string): boolean {
    const target = normalize(filePath)

    return this.ignored.some((matcher) => matcher.test(target)) ||
      (!this.dotfilesAllowed && relative(this.rootDir, filePath).split(/[\\/]/).some((segment) => segment.startsWith('.')))
  }

  /**
   * Determine the file to serve, prioritizing compressed versions if supported by the client.
   *
   * @param event - The incoming HTTP event.
   * @returns The file to serve.
   */
  private makeFile (event: IncomingHttpEvent): File {
    const filePath = join(this.rootDir, event.pathname)
    const file = File.create(filePath, false)
    const encoding = this.blueprint.get<Record<string, string>>(
      'stone.http.files.defaultCompressionEncoding',
      { '.br': 'br', '.brotli': 'br', '.gzip': 'gzip', '.gz': 'gz' }
    )

    // Ensure the file is within the root directory, and is one that is meant to be served
    if (!file.isPathPrefix(this.rootDir) || this.isWithheld(filePath)) {
      return File.create('', false)
    }

    // Check for pre-compressed versions of the file
    for (const [ext, value] of Object.entries(encoding)) {
      if (event.getHeader('accept-encoding', '').includes(value)) {
        const compressedFile = File.create(`${filePath}${ext}`, false)
        if (compressedFile.exists()) { return compressedFile }
      }
    }

    // Default to the uncompressed file
    return file
  }
}

/**
 * Meta Middleware for serving static files from a directory.
 */
export const MetaStaticFileMiddleware: MetaMiddleware = { module: StaticFileMiddleware, isClass: true, global: true }
