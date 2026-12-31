import { McpDevError } from '../errors/McpDevError'
import { dirname, isAbsolute, relative, resolve, sep } from 'node:path'
import { existsSync, lstatSync, mkdirSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs'

/**
 * The project folder, and the only place `--init` reads or writes.
 *
 * Every path goes through it, relative to the root. A path is refused when it leaves the root, either
 * by its own spelling (`../`) or by a symlink on its way: a `.claude` that is a link to another
 * folder must not make the command write there, so the closest part that exists is resolved on disk
 * and has to stay inside the real root.
 */
export class Sandbox {
  private readonly root: string
  private readonly realRoot: string

  /**
   * @param root - The project root.
   */
  constructor (root: string) {
    this.root = resolve(root)
    this.realRoot = realpathSync(this.root)
  }

  /**
   * The absolute path of a project path, when it stays inside the project.
   *
   * @param path - A path relative to the root.
   * @returns The absolute path.
   * @throws {McpDevError} If the path leaves the project, by spelling or through a symlink.
   */
  resolve (path: string): string {
    const absolute = resolve(this.root, path)
    const lexical = relative(this.root, absolute)
    if (lexical === '..' || lexical.startsWith(`..${sep}`) || isAbsolute(lexical)) { throw this.outside(path) }

    let probe = absolute
    while (lstatSync(probe, { throwIfNoEntry: false }) === undefined) { probe = dirname(probe) }

    let real: string
    try { real = realpathSync(probe) } catch { throw this.outside(path) }
    const inside = relative(this.realRoot, real)
    if (inside === '..' || inside.startsWith(`..${sep}`) || isAbsolute(inside)) { throw this.outside(path) }

    return absolute
  }

  /** The real file behind a project path, which two paths that are the same file through a link share. */
  real (path: string): string {
    const absolute = this.resolve(path)
    return existsSync(absolute) ? realpathSync(absolute) : absolute
  }

  /** `'dir'`, `'file'`, `'other'` (a socket, a dangling link, ...), or `'none'`. */
  kind (path: string): 'dir' | 'file' | 'other' | 'none' {
    const absolute = this.resolve(path)
    if (!existsSync(absolute)) { return 'none' }
    const stat = lstatSync(realpathSync(absolute))
    if (stat.isDirectory()) { return 'dir' }
    return stat.isFile() ? 'file' : 'other'
  }

  /** The text of a file, or `undefined` when it does not exist. */
  readText (path: string): string | undefined {
    const absolute = this.resolve(path)
    return existsSync(absolute) ? readFileSync(absolute, 'utf-8') : undefined
  }

  /** The bytes of a file, or `undefined` when it does not exist. */
  readBytes (path: string): Buffer | undefined {
    const absolute = this.resolve(path)
    return existsSync(absolute) ? readFileSync(absolute) : undefined
  }

  /** Write a file, creating the folders it needs. */
  write (path: string, content: string | Buffer): void {
    const absolute = this.resolve(path)
    mkdirSync(dirname(absolute), { recursive: true })
    writeFileSync(absolute, content)
  }

  /** Remove one file. */
  remove (path: string): void {
    rmSync(this.resolve(path))
  }

  private outside (path: string): McpDevError {
    return new McpDevError(`${path} is outside the project (a folder on its path is a symlink that leaves it).`)
  }
}
