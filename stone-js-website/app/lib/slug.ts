/** Turns a term into a stable anchor: lower case, words joined by dashes. */
export function slug (text: string): string {
  return text
    .toLowerCase()
    .replace(/[×→⟷·ψ]/g, ' ')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/(^-|-$)/g, '')
}
