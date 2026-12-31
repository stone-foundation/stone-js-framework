import { cpSync, existsSync, mkdirSync, readdirSync, writeFileSync } from 'node:fs'
import { dirname, join, relative } from 'node:path'

/**
 * Every file under a directory, relative to it.
 *
 * @param {string} root - The directory.
 * @param {(relativePath: string) => boolean} [skip] - Paths to leave out.
 * @returns {string[]} The relative paths of the files.
 */
export function listFiles (root, skip = () => false) {
  if (!existsSync(root)) return []
  const files = []
  const walk = (directory) => {
    for (const entry of readdirSync(directory, { withFileTypes: true })) {
      const path = join(directory, entry.name)
      const rel = relative(root, path)
      if (skip(rel)) continue
      if (entry.isDirectory()) walk(path)
      else files.push(rel)
    }
  }
  walk(root)
  return files.sort()
}

/**
 * Copy the files of a directory over a project.
 *
 * @param {string} from - The directory holding the files.
 * @param {string} to - The project.
 * @param {(relativePath: string) => boolean} [skip] - Paths to leave out.
 * @returns {string[]} The relative paths that were written.
 */
export function overlay (from, to, skip = () => false) {
  const files = listFiles(from, skip)
  for (const file of files) {
    mkdirSync(dirname(join(to, file)), { recursive: true })
    cpSync(join(from, file), join(to, file))
  }
  return files
}

/**
 * Write a file in a directory, creating the directory if needed.
 *
 * @param {string} dir - The directory.
 * @param {string} name - The file name.
 * @param {string} content - The content.
 * @returns {string} The path.
 */
export function writeNote (dir, name, content) {
  mkdirSync(dir, { recursive: true })
  const file = join(dir, name)
  writeFileSync(file, content)
  return file
}
