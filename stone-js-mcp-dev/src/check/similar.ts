/** What a cell of the table holds before it is worked out: the edits that turn a prefix into nothing, or nothing into a prefix. */
function seed (i: number, j: number): number {
  if (i === 0) { return j }
  return j === 0 ? i : 0
}

/**
 * How many single-character edits turn one word into the other: an insertion, a deletion, a
 * substitution, or two neighbouring letters swapped (a typo, not two mistakes).
 *
 * @param a - One word.
 * @param b - The other.
 * @returns The distance.
 */
export function editDistance (a: string, b: string): number {
  const rows = Array.from({ length: a.length + 1 }, (_, i) => Array.from({ length: b.length + 1 }, (_, j) => seed(i, j)))

  for (let i = 1; i <= a.length; i++) {
    for (let j = 1; j <= b.length; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1
      rows[i][j] = Math.min(rows[i - 1][j] + 1, rows[i][j - 1] + 1, rows[i - 1][j - 1] + cost)

      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) {
        rows[i][j] = Math.min(rows[i][j], rows[i - 2][j - 2] + 1)
      }
    }
  }

  return rows[a.length][b.length]
}

/** The endings that turn one word into a relative of it (`validate`, `validated`, `validation`). */
const ENDINGS = ['ions', 'ion', 'ing', 'ed', 'es', 's', 'e']

/** A word without its ending, so that `validate` and `validation` are the same stem. */
function stem (word: string): string {
  const ending = ENDINGS.find((suffix) => word.endsWith(suffix) && word.length - suffix.length >= 4)
  return ending === undefined ? word : word.slice(0, -ending.length)
}

/**
 * Whether a word is probably a misspelling of another that exists.
 *
 * Deliberately narrow. A key nobody has heard of is usually a legitimate one this check does not
 * know (a library's, the application's own), so a word counts as a misspelling only when it differs
 * from a known word by case alone, by a slip the length of the word allows, or as a relative of it
 * (`validate` for `validation`). A short word allows a missing or an extra letter and nothing else:
 * `ip` for `id`, or `game` for `name`, is a different word and not a slip.
 */
function looksLike (word: string, known: string): boolean {
  const a = word.toLowerCase()
  const b = known.toLowerCase()

  if (a === b) { return true }

  const distance = editDistance(a, b)

  if (b.length <= 4) { return a.length >= 3 && distance === 1 && a.length !== b.length }
  if (distance <= (b.length <= 6 ? 1 : 2)) { return true }

  return a.length >= 5 && stem(a) === stem(b)
}

/**
 * The known word a word is most likely a misspelling of.
 *
 * @param word - What was written.
 * @param candidates - Every word that is valid in that place.
 * @returns The word it probably meant, or `undefined` when it is not close to any (or is valid itself).
 */
export function didYouMean (word: string, candidates: readonly string[]): string | undefined {
  if (candidates.includes(word)) { return undefined }

  return candidates
    .filter((candidate) => looksLike(word, candidate))
    .sort((x, y) => editDistance(word.toLowerCase(), x.toLowerCase()) - editDistance(word.toLowerCase(), y.toLowerCase()))[0]
}
