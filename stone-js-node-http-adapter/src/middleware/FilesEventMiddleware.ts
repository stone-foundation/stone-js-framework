import { IncomingMessage } from 'node:http'
import { resolveMethodOverride } from '../method-override'
import { IBlueprint, ILogger, NextMiddleware, type MetaMiddleware } from '@stone-js/core'
import { isMultipart, getFilesUploads, limitRefusalNotice, UploadLimitError, UploadLimitName } from '@stone-js/http-core'
import { NodeHttpAdapterError } from '../errors/NodeHttpAdapterError'
import { NodeHttpAdapterContext, NodeHttpAdapterResponseBuilder } from '../declarations'

/**
 * What each upload limit refuses, in words, and whether it bounds a size or a count.
 */
const UPLOAD_LIMITS: Record<UploadLimitName, { what: string, unit: 'count' | 'bytes' }> = {
  fileSize: { what: 'a file is too large', unit: 'bytes' },
  fieldSize: { what: 'a form field is too large', unit: 'bytes' },
  files: { what: 'it carries too many files', unit: 'count' },
  fields: { what: 'it carries too many form fields', unit: 'count' },
  parts: { what: 'it carries too many parts, files and form fields together', unit: 'count' }
}

/**
 * Class representing a FilesEventMiddleware.
 *
 * A request that goes beyond an upload limit is answered `413`, and the application is told why in the log,
 * at the `info` level: which key holds the limit, how to raise it and where the documentation is.
 *
 * @author Mr. Stone <evensstone@gmail.com>
 */
export class FilesEventMiddleware {
  /**
   * The logger the refusals by an upload limit are explained to.
   */
  private readonly logger: ILogger

  /**
   * The blueprint for resolving configuration and dependencies.
   */
  private readonly blueprint: IBlueprint

  /**
   * Create a FilesEventMiddleware.
   *
   * @param options - The blueprint and the logger.
   */
  constructor ({ blueprint, logger }: { blueprint: IBlueprint, logger: ILogger }) {
    this.logger = logger
    this.blueprint = blueprint
  }

  /**
   * Handles the incoming event, processes it, and invokes the next middleware in the pipeline.
   *
   * @param context - The adapter context containing the raw event, execution context, and other data.
   * @param next - The next middleware to be invoked in the pipeline.
   * @returns A promise that resolves to the destination type after processing.
   *
   * @throws {NodeHttpAdapterError} If required components such as the rawEvent or IncomingEventBuilder are not provided.
   */
  async handle (context: NodeHttpAdapterContext, next: NextMiddleware<NodeHttpAdapterContext, NodeHttpAdapterResponseBuilder>): Promise<NodeHttpAdapterResponseBuilder> {
    if (context.rawEvent === undefined || context.incomingEventBuilder?.add === undefined) {
      throw new NodeHttpAdapterError('The context is missing required components.')
    }

    if (isMultipart(context.rawEvent)) {
      const options = this.blueprint.get<Record<string, any>>('stone.http.files.upload', {})
      const response = await this.getUploads(context.rawEvent, options)

      context
        .incomingEventBuilder
        .add('files', response.files)
        .add('body', response.fields)

      // In fullstack forms, the method is spoofed; only honour a safe, gated override.
      const method = resolveMethodOverride(this.blueprint, context.rawEvent, response.fields.$method$)
      if (method !== undefined) { context.incomingEventBuilder.add('method', method) }
    }

    return await next(context)
  }

  /**
   * Parse the uploads of a request, and explain a refusal by one of their limits.
   *
   * The error is rethrown untouched: the client is answered exactly as it was before the log line existed.
   *
   * @param message - The incoming HTTP message.
   * @param options - The options of the upload parser, `stone.http.files.upload`.
   * @returns The files and the fields of the request.
   * @throws {UploadLimitError} `413` when the request goes beyond an upload limit.
   */
  private async getUploads (message: IncomingMessage, options: Record<string, any>): ReturnType<typeof getFilesUploads> {
    try {
      return await getFilesUploads(message, options)
    } catch (error: unknown) {
      if (error instanceof UploadLimitError) { this.explain(error) }
      throw error
    }
  }

  /**
   * Tell the application, in the log, which upload limit just refused a request.
   *
   * @param error - The refusal, which names the limit and holds its value.
   */
  private explain ({ limit: name, maximum }: UploadLimitError): void {
    this.logger.info(limitRefusalNotice({
      status: 413,
      limit: maximum,
      ...UPLOAD_LIMITS[name],
      key: `stone.http.files.upload.limits.${name}`
    }))
  }
}

/**
 * Meta Middleware for processing files uploads.
 */
export const MetaFilesEventMiddleware: MetaMiddleware<any, any> = { module: FilesEventMiddleware, isClass: true }
