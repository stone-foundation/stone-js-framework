/**
 * A small in-memory stand-in for an `ioredis` client, for the commands the cache store sends.
 *
 * It is a stand-in for the server, not for the store: it keeps real keys, expires nothing, and
 * answers `SCAN ... MATCH` with the real glob rules of Redis (`*`, `?`, `[...]` and the backslash
 * escape). That is what lets a test observe what a command left behind, instead of asserting which
 * calls were made.
 */
export class FakeRedis {
  /** Every key in the database, whoever wrote it. */
  readonly strings = new Map<string, string>()
  readonly sets = new Map<string, Set<string>>()

  /** @returns Every key in the database, strings and sets alike. */
  keys (): string[] {
    return [...this.strings.keys(), ...this.sets.keys()].sort()
  }

  /** Write a key as another application would, outside the cache store. */
  seed (key: string, value: string): void {
    this.strings.set(key, value)
  }

  async get (key: string): Promise<string | null> {
    return this.strings.get(key) ?? null
  }

  async set (key: string, value: string, ...flags: Array<string | number>): Promise<'OK' | null> {
    if (flags.includes('NX') && this.strings.has(key)) { return null }
    this.strings.set(key, value)
    return 'OK'
  }

  async exists (key: string): Promise<number> {
    return this.strings.has(key) || this.sets.has(key) ? 1 : 0
  }

  async del (...keys: string[]): Promise<number> {
    let removed = 0
    for (const key of keys) {
      if (this.strings.delete(key)) { removed += 1 }
      if (this.sets.delete(key)) { removed += 1 }
    }
    return removed
  }

  async sadd (key: string, member: string): Promise<number> {
    const set = this.sets.get(key) ?? new Set<string>()
    set.add(member)
    this.sets.set(key, set)
    return 1
  }

  async smembers (key: string): Promise<string[]> {
    return [...(this.sets.get(key) ?? [])]
  }

  async incrby (key: string, amount: number): Promise<number> {
    const next = Number(this.strings.get(key) ?? 0) + amount
    this.strings.set(key, String(next))
    return next
  }

  async decrby (key: string, amount: number): Promise<number> {
    return await this.incrby(key, -amount)
  }

  /** One page of a full scan: everything matching, in a single reply, cursor back at zero. */
  async scan (_cursor: string, _match: 'MATCH', pattern: string): Promise<[string, string[]]> {
    const matcher = globToRegExp(pattern)
    return ['0', this.keys().filter((key) => matcher.test(key))]
  }
}

/** The Redis glob dialect as a regular expression: `*`, `?`, `[abc]`, `[^abc]`, and `\` to escape. */
function globToRegExp (pattern: string): RegExp {
  let source = ''
  for (let i = 0; i < pattern.length; i++) {
    const char = pattern[i]
    if (char === '\\') { source += escapeRegExp(pattern[++i] ?? ''); continue }
    if (char === '*') { source += '[\\s\\S]*'; continue }
    if (char === '?') { source += '[\\s\\S]'; continue }
    if (char === '[') {
      const end = pattern.indexOf(']', i + 1)
      if (end === -1) { source += '\\['; continue }
      const body = pattern.slice(i + 1, end).replace(/^\^/, '^').replace(/\\/g, '\\\\')
      source += `[${body}]`
      i = end
      continue
    }
    source += escapeRegExp(char)
  }
  return new RegExp(`^${source}$`)
}

function escapeRegExp (text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}
