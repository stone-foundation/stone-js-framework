import { IBlueprint, ILogger, NextMiddleware, type MetaMiddleware } from '@stone-js/core'
import { IncomingHttpEvent, OutgoingHttpResponse, StaticFileMiddleware } from '@stone-js/http-core'

/**
 * Serves the files a built SSR application ships (its client bundle, its stylesheet, its images)
 * from the one directory the build says they are in, and from nowhere else.
 *
 * `StaticFileMiddleware` answers to `stone.http.files.rootDir` and, when nothing is configured,
 * falls back to `process.cwd()`. For a server that is a deployment accident rather than a default:
 * the working directory is wherever the process manager, the container or the shell happened to
 * start it, so the same build answered `/assets/<bundle>.js` with a 404 from the project root and
 * with the file from `dist/`, and from the project root it also served `/package.json`, the
 * application sources and the server bundle itself.
 *
 * The build now says where the files are. The generated server entry sets `stone.http.files.rootDir`
 * (unless the application did) to the directory the entry itself lives in, which is `dist/` and
 * stays `dist/` wherever that directory is copied to. This middleware is what makes that value
 * mandatory: with none configured, it serves nothing and passes the request on, instead of reading
 * the working directory. An application that points `stone.http.files.rootDir` at a directory of
 * its own keeps working exactly as before.
 */
export class SSRStaticFileMiddleware {
  private readonly files?: StaticFileMiddleware

  /**
   * Create a new SSRStaticFileMiddleware instance.
   *
   * @param container - The service container to inject dependencies.
   */
  constructor ({ blueprint, logger }: { blueprint: IBlueprint, logger: ILogger }) {
    const rootDir = blueprint.get<string | undefined>('stone.http.files.rootDir')

    this.files = typeof rootDir === 'string' && rootDir !== ''
      ? new StaticFileMiddleware({ blueprint, logger })
      : undefined
  }

  /**
   * Serve the requested file when a static root is configured, otherwise pass the request on.
   *
   * @param event - The incoming HTTP event.
   * @param next - The next middleware in the pipeline.
   * @returns The outgoing HTTP response.
   */
  async handle (event: IncomingHttpEvent, next: NextMiddleware<IncomingHttpEvent, OutgoingHttpResponse>): Promise<OutgoingHttpResponse> {
    return this.files === undefined ? await next(event) : await this.files.handle(event, next)
  }
}

/**
 * Meta Middleware for serving the static files of a built SSR application.
 */
export const MetaSSRStaticFileMiddleware: MetaMiddleware = { module: SSRStaticFileMiddleware, isClass: true, global: true }
