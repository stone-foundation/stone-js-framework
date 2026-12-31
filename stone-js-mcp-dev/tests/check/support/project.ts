import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'

/** The directories made by {@link makeProject}, removed by {@link removeProjects}. */
const made: string[] = []

/**
 * Write a small project to a real temporary directory.
 *
 * @param files - The files to write, by relative path. An object is written as JSON.
 * @returns The project root.
 */
export function makeProject (files: Record<string, string | Record<string, unknown>>): string {
  const root = mkdtempSync(join(tmpdir(), 'stone-check-'))
  made.push(root)

  for (const [path, content] of Object.entries(files)) {
    mkdirSync(dirname(join(root, path)), { recursive: true })
    writeFileSync(join(root, path), typeof content === 'string' ? content : JSON.stringify(content, null, 2))
  }

  return root
}

/** Remove every project made so far. */
export function removeProjects (): void {
  for (const root of made.splice(0)) { rmSync(root, { recursive: true, force: true }) }
}
