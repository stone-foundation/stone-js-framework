import { ASSISTANT_IDS } from './targets'
import { AssistantId } from './declarations'
import { McpDevError } from '../errors/McpDevError'

/** What `stone mcp --init` was asked to install. */
export interface InitRequest {
  targets: AssistantId[]
  dryRun: boolean
  force: boolean
}

/** The slice of an event this reads, so it can be tested without a kernel. */
export interface FlagSource {
  metadata?: Record<string, unknown>
  getMetadataValue: <T>(key: string, fallback: T) => T
}

/** Every option `stone mcp` declares, as the parsed arguments spell them. */
const KNOWN_OPTIONS = new Set(['init', 'name', 'quiet', 'all', 'dry-run', 'dryRun', 'force', 'help', 'version', ...ASSISTANT_IDS])

const flags = (names: string[]): string => names.map((name) => `--${name}`).join(', ')

const ASSISTANT_FLAGS = flags([...ASSISTANT_IDS, 'all'])

/** yargs spells `--dry-run` twice, as `dry-run` and as `dryRun`: the camel-cased twin is the same flag. */
const kebab = (key: string): string => key.replace(/[A-Z]/g, (letter) => `-${letter.toLowerCase()}`)

/**
 * The options the user typed that `stone mcp` does not declare.
 *
 * The CLI adapter adds three keys of its own next to what yargs parsed (`_task`, `_script`, `_extra`),
 * and they are not the user's: anything starting with an underscore belongs to the adapter.
 */
function unknownOptions (metadata: Record<string, unknown>): string[] {
  return Object.keys(metadata).filter((key) => !key.startsWith('_') && !KNOWN_OPTIONS.has(key) && !(kebab(key) in metadata && kebab(key) !== key))
}

/** The switches and assistant flags that were given, which is what the checks below reason about. */
interface GivenFlags {
  named: AssistantId[]
  all: boolean
  dryRun: boolean
  force: boolean
}

/** `--dry-run` and `--force`, whichever were given, in that order. */
const switchesOf = ({ dryRun, force }: GivenFlags): string[] => [...(dryRun ? ['dry-run'] : []), ...(force ? ['force'] : [])]

/** Without `--init`, an option of the install means nothing: say so rather than ignore it. */
function refuseStrayFlags (given: GivenFlags): void {
  const stray = [...given.named, ...(given.all ? ['all'] : []), ...switchesOf(given)]
  if (stray.length === 0) { return }

  throw new McpDevError(`${flags(stray)} only ${stray.length > 1 ? 'apply' : 'applies'} together with --init.`)
}

/** An option that `stone mcp` does not declare is a typo, not something to ignore. */
function refuseUnknownOptions (event: FlagSource): void {
  const unknown = unknownOptions(event.metadata ?? {})
  if (unknown.length === 0) { return }

  throw new McpDevError(`Unknown option ${flags(unknown)} for stone mcp --init. Name an assistant with ${ASSISTANT_FLAGS}, and add --dry-run or --force if you want.`)
}

/**
 * `stone mcp --init claude`: a word where a flag belongs. Registering `.mcp.json` alone would look
 * like success while the skills and the context file the person asked for were never written.
 */
function refuseStrayWords (event: FlagSource): void {
  const words = event.getMetadataValue<unknown[]>('_extra', []).map(String)
  if (words.length === 0) { return }

  throw new McpDevError(`Unexpected argument${words.length > 1 ? 's' : ''} ${words.join(', ')}. Name an assistant with ${ASSISTANT_FLAGS}, and add --dry-run or --force if you want.`)
}

/** `--dry-run` and `--force` change an install, and with no assistant named there is none to change. */
function refuseSwitchesWithoutAssistant (given: GivenFlags): void {
  const switches = switchesOf(given)
  if (switches.length === 0) { return }

  throw new McpDevError(`${flags(switches)} ${switches.length > 1 ? 'apply' : 'applies'} to an assistant install: name an assistant with ${ASSISTANT_FLAGS}.`)
}

/**
 * Read what `stone mcp --init` was asked to install, and refuse combinations that mean nothing.
 *
 * Without an assistant flag the answer is `undefined`: the command registers the server in
 * `.mcp.json` exactly as it always did. An option that only makes sense with `--init`, a typo, or
 * `--all` next to a named assistant is an error that says so, rather than something silently ignored.
 *
 * @param event - The incoming event.
 * @returns The request, or `undefined` when no assistant was named.
 * @throws {McpDevError} If the options contradict each other or are not known.
 */
export function readInitRequest (event: FlagSource): InitRequest | undefined {
  const on = (name: string): boolean => event.getMetadataValue<boolean>(name, false)
  const named = ASSISTANT_IDS.filter(on)
  const dryRun = on('dry-run') || on('dryRun')
  const force = on('force')
  const all = on('all')
  const given = { named, all, dryRun, force }

  if (!on('init')) {
    refuseStrayFlags(given)
    return undefined
  }

  refuseUnknownOptions(event)
  refuseStrayWords(event)

  if (all && named.length > 0) { throw new McpDevError(`--all already installs for every assistant: remove ${flags(named)}.`) }
  if (!all && named.length === 0) {
    refuseSwitchesWithoutAssistant(given)
    return undefined
  }

  return { targets: all ? [...ASSISTANT_IDS] : named, dryRun, force }
}
