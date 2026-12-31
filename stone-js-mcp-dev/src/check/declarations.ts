import type { AppContext } from '../appContext'

/** How much a finding matters. Only `error` fails the check, and `warning` too under `--strict`. */
export type Severity = 'error' | 'warning' | 'info'

/**
 * One thing `stone check` found, written to be acted on by a person or by an assistant.
 *
 * Every field is a sentence or a path, never a template to fill in, so that a program can print it,
 * match on it or hand it to a model as it is.
 */
export interface Finding {
  /** A stable identifier (`STONE_CHECK_...`). It never changes meaning, so a tool may match on it. */
  code: string
  /** How much it matters. */
  severity: Severity
  /** What is wrong, in one or two sentences. */
  message: string
  /** What to do about it: ONE sentence naming the exact thing to add or change. */
  fix: string
  /** The documentation page that explains it, as a path on the docs site (`/docs/...`). */
  docs: string
  /** Where it is: a dotted blueprint key, a file, a package, or a route. */
  where: string
}

/**
 * What stopped an application from being assembled, as an error carries it.
 *
 * Plain data, so it crosses the process boundary between the build and the check: a stable `code`
 * when the framework gave one, the docs pointer and the place it names in `metadata`.
 */
export interface BootFailure {
  /** The error's class name. */
  name: string
  /** The error's message. */
  message: string
  /** The error's stable code, when it has one. */
  code?: string
  /** What the error says about itself: `docs` and `where` for the errors this package recognises. */
  metadata?: Record<string, unknown>
}

/**
 * What a blueprint-only boot of the application left behind.
 *
 * `context` is the resolved configuration, taken the moment the blueprint was prepared, which is
 * before anything could start. `complete` says whether that moment was reached: an application whose
 * build stopped halfway has a blueprint that is missing what the rest of the build would have added,
 * so a rule that looks for something absent must not trust it.
 */
export interface CheckSnapshot {
  /** The resolved configuration, when the build got far enough to have one. */
  context?: AppContext
  /** Whether the blueprint was fully prepared. */
  complete: boolean
  /** What stopped it, when something did. */
  failure?: BootFailure
}

/** The parts of a `package.json` that the rules read. */
export interface PackageFacts {
  /** The `dependencies`, `devDependencies` and `peerDependencies`, by package name. */
  dependencies: Record<string, string>
  /** The `scripts`, by name. */
  scripts: Record<string, string>
}

/** What a project's `tsconfig.json` says about decorators, once its `extends` chain is followed. */
export interface TsconfigFacts {
  /** The file read. */
  path: string
  /**
   * The value of `compilerOptions.experimentalDecorators`, or `undefined` when no file in the chain
   * sets it. Only meaningful when `determined` is true.
   */
  experimentalDecorators?: boolean
  /** False when part of the `extends` chain could not be read, so the absence of the flag proves nothing. */
  determined: boolean
}

/** A Vitest (or Vite) config file at the project root, and whether it deals with decorators. */
export interface TestConfigFacts {
  /** The file, relative to the project root. */
  path: string
  /** Whether it sets the transformer's decorator semantics (`decoratorSemantics`, or `tsconfigRaw`). */
  handlesDecorators: boolean
}

/**
 * What the rules need to know about the project's files, read once.
 *
 * Plain data on purpose: the checker is a pure function of a snapshot and a project, so a test (or
 * another tool) builds one by hand or reads a real directory with `readProject`, and gets the same
 * answers either way.
 */
export interface CheckProject {
  /** The project root. */
  root: string
  /** The `package.json`, when there is one. */
  packageJson?: PackageFacts
  /** The `tsconfig.json`, when there is one. */
  tsconfig?: TsconfigFacts
  /** The source files (relative paths) that use decorator syntax. */
  decoratedFiles: string[]
  /** The source files (relative paths) that import `reflect-metadata`. */
  reflectMetadataFiles: string[]
  /** The Vitest and Vite config files at the project root. */
  testConfigs: TestConfigFacts[]
}

/** One rule: a pure function from what was found to what is wrong. */
export type CheckRule = (snapshot: CheckSnapshot, project: CheckProject) => Finding[]

/** The version of the JSON document `stone check --json` prints, and of `check.schema.json`. */
export const CHECK_SCHEMA_VERSION = 1 as const

/** The document `stone check --json` prints on stdout, and nothing else. */
export interface CheckReport {
  /** The version of this document's shape. */
  schemaVersion: typeof CHECK_SCHEMA_VERSION
  /** Whether the check ran to the end. False when it could not (exit code 2), and `error` says why. */
  ran: boolean
  /** Whether the application passed: it ran, and it has no error (and no warning under `strict`). */
  ok: boolean
  /** Whether warnings were counted as errors. */
  strict: boolean
  /** How many findings of each severity. */
  summary: { errors: number, warnings: number, infos: number }
  /** The application that was checked, when its configuration could be read. */
  app?: { name?: string, platform?: string, env?: string }
  /**
   * True when the application could not be assembled, so the rules that need the whole blueprint
   * were skipped. The error that stopped it is among the findings.
   */
  partial?: boolean
  /** Everything found, errors first. */
  findings: Finding[]
  /** Why the check could not run, when it did not. */
  error?: { code: string, message: string, fix: string }
}
