import { sanitize } from './introspection'
import { IBlueprint } from '@stone-js/core'
import { dirname, join } from 'node:path'
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'

/** Where a running application leaves its resolved configuration for the MCP server to read. */
export const APP_CONTEXT_FILE: string = join('.stone', 'app-context.json')

/**
 * What a running application publishes about itself.
 */
export interface AppContext {
  /** The platform the application actually booted as. */
  platform?: string
  /** The environment it booted in: what `stone.env` resolved to. */
  env?: string
  /**
   * The `NODE_ENV` of the process that ran it, when it had one.
   *
   * Not the same question as `env`: Stone.js resolves `stone.env` itself, and nothing derives it from
   * `NODE_ENV`, so the two can disagree (a development server reporting `production`). Each is published
   * under its own name so that neither is read as the other.
   */
  nodeEnv?: string
  /** Its name. */
  name?: string
  /** The resolved `stone` configuration, with secret-looking values redacted. */
  stone: Record<string, unknown>
  /**
   * Everything that was cut or replaced to publish it, and why. Absent when nothing was.
   *
   * A published value is never cut silently: the value in that place is a marker, and the cut is listed
   * here with its path, so a reader knows the file is not the whole configuration.
   */
  truncated?: Array<{
    /** Where, as a dotted path. */
    path: string
    /** Why: too deep, too many values, a value that refers to itself, or a string that was too long. */
    reason: 'depth' | 'size' | 'circular' | 'string'
    /** What was kept, or what it refers to. */
    detail: string
  }>
}

/** How many cuts the file lists before it says how many more there were. */
const MAX_REPORTED_CUTS = 100

/**
 * A duck-typed reader over a published context, shaped like the blueprint the tools already read.
 *
 * The introspection tools ask questions by dotted key, so a plain object answering `get` is all they
 * need: the same tools then work against a file or against a live blueprint, and neither knows which.
 */
export interface ContextReader {
  get: <T>(key: string, fallback?: T) => T
}

/**
 * Describe an application's resolved configuration as a snapshot: the value
 * {@link publishAppContext} writes, and what `stone check` reads.
 *
 * Sanitized the same way wherever it is taken, so a snapshot read from the file and one taken from a
 * blueprint in this process answer every question identically.
 *
 * @param blueprint - The application's blueprint.
 * @returns The snapshot.
 */
export function describeApp (blueprint: IBlueprint): AppContext {
  const cuts: NonNullable<AppContext['truncated']> = []

  return {
    platform: blueprint.get<string>('stone.adapter.platform'),
    env: blueprint.get<string>('stone.env'),
    nodeEnv: process.env.NODE_ENV,
    name: blueprint.get<string>('stone.name'),
    // Each top-level key has its own budget of values: an oversized entry cannot starve the routes.
    stone: sanitize(blueprint.get<Record<string, unknown>>('stone', {}), {
      path: 'stone',
      budgetPerEntry: true,
      truncated: cuts
    }) as Record<string, unknown>,
    ...(cuts.length > 0
      ? {
          truncated: cuts.length > MAX_REPORTED_CUTS
            ? [...cuts.slice(0, MAX_REPORTED_CUTS), { path: '(more)', reason: 'size', detail: `${String(cuts.length - MAX_REPORTED_CUTS)} more cuts not listed` }]
            : cuts
        }
      : {})
  }
}

/**
 * Publish an application's resolved configuration.
 *
 * This is what makes `stone mcp` describe the application a developer is actually running. The MCP
 * server is a console command: booting the app itself gives it the *console* platform, so its
 * adapters, its response type and every platform-conditional contribution belong to a different
 * application than the one under `stone dev`. The running app knows the truth, so the running app
 * says it.
 *
 * A file rather than an endpoint, deliberately. The Blueprint is the Setup dimension: assembled once
 * before the first event and then read, so publishing it once at boot is not a snapshot of something
 * moving: it *is* the value. A file also needs no port to discover, no dev-only route in someone's
 * application, no token to protect, and it works for a CLI or an edge context that has no HTTP
 * surface at all. What genuinely moves at run time (a `live` configuration, metrics) is a different
 * question, and belongs to a different tool.
 *
 * @param blueprint - The running application's blueprint.
 * @param cwd - The project root.
 * @returns The file it wrote.
 */
export function publishAppContext (blueprint: IBlueprint, cwd: string = process.cwd()): string {
  const path = join(cwd, APP_CONTEXT_FILE)

  mkdirSync(dirname(path), { recursive: true })
  writeFileSync(path, JSON.stringify(describeApp(blueprint), null, 2), 'utf-8')

  return path
}

/**
 * Read what a running application published, if it published anything.
 *
 * @param cwd - The project root.
 * @returns The context, or `undefined` when no application has run.
 */
export function readAppContext (cwd: string = process.cwd()): AppContext | undefined {
  const path = join(cwd, APP_CONTEXT_FILE)

  if (!existsSync(path)) { return undefined }

  try {
    return JSON.parse(readFileSync(path, 'utf-8')) as AppContext
  } catch {
    // A half-written or hand-edited file is not worth failing the whole MCP server for: the tools
    // fall back to what the console boot knows, and say so.
    return undefined
  }
}

/**
 * A reader over a published context, answering the same dotted keys a blueprint answers.
 *
 * @param context - The published context.
 * @returns The reader.
 */
export function contextReader (context: AppContext): ContextReader {
  return {
    get: <T>(key: string, fallback?: T): T => {
      const value = key.split('.').reduce<unknown>(
        (current, segment) => (typeof current === 'object' && current !== null)
          ? (current as Record<string, unknown>)[segment]
          : undefined,
        { stone: context.stone }
      )

      return (value ?? fallback) as T
    }
  }
}
