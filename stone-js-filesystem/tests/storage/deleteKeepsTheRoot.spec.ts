import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { existsSync, mkdtempSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { LocalFileSystem } from '../../src/storage/LocalFileSystem'
import { FilesystemError } from '../../src/errors/FilesystemError'

/**
 * A disk is confined to its root, and the root itself is not something a path can name for removal.
 *
 * `delete('.')`, `delete('')` and `delete('./')` resolve to the root, which the confinement check let
 * through (the root is not "outside" the root), and the disk removed the whole directory with
 * everything in it. A path that came from a request must never be able to do that.
 *
 * Everything runs against the real disk, in a throwaway directory this test creates inside the
 * operating system's temporary folder and removes afterwards. The disk root is a sub-directory of
 * it, next to a file that is not on the disk, so a path that leaves the root has something to hit.
 */

describe('a disk refuses to remove or overwrite its own root', () => {
  let sandbox: string
  let root: string
  let disk: LocalFileSystem

  beforeEach(() => {
    sandbox = mkdtempSync(join(tmpdir(), 'stone-fs-root-'))
    root = join(sandbox, 'disk')
    mkdirSync(join(root, 'docs'), { recursive: true })
    writeFileSync(join(root, 'keep.txt'), 'keep me')
    writeFileSync(join(root, 'docs', 'a.txt'), 'a')
    writeFileSync(join(sandbox, 'neighbour.txt'), 'not on the disk')
    disk = LocalFileSystem.create({ root, name: 'test' })
  })

  afterEach(() => { rmSync(sandbox, { recursive: true, force: true }) })

  it.each(['.', '', './', 'docs/..', 'docs/../.'])('refuses delete(%j), which names the root', async (path) => {
    await expect(disk.delete(path)).rejects.toThrow(FilesystemError)
    await expect(disk.delete(path)).rejects.toThrow(/root/i)

    expect(readFileSync(join(root, 'keep.txt'), 'utf-8')).toBe('keep me')
    expect(readdirSync(root).sort()).toEqual(['docs', 'keep.txt'])
  })

  it.each(['..', '../neighbour.txt', 'docs/../../neighbour.txt'])('refuses delete(%j), which leaves the root', async (path) => {
    await expect(disk.delete(path)).rejects.toThrow(FilesystemError)

    expect(existsSync(join(sandbox, 'neighbour.txt'))).toBe(true)
    expect(existsSync(root)).toBe(true)
  })

  it('refuses to move the root, or to move something onto it', async () => {
    await expect(disk.move('.', 'elsewhere')).rejects.toThrow(FilesystemError)
    await expect(disk.move('keep.txt', '.')).rejects.toThrow(FilesystemError)

    expect(readFileSync(join(root, 'keep.txt'), 'utf-8')).toBe('keep me')
    expect(existsSync(join(root, 'elsewhere'))).toBe(false)
  })

  it('refuses to write to the root, and to copy onto it', async () => {
    await expect(disk.put('', 'x')).rejects.toThrow(FilesystemError)
    await expect(disk.copy('keep.txt', '.')).rejects.toThrow(FilesystemError)

    expect(readdirSync(root).sort()).toEqual(['docs', 'keep.txt'])
  })

  it('still deletes a file and a directory inside the root, and reports a missing one', async () => {
    expect(await disk.delete('keep.txt')).toBe(true)
    expect(await disk.delete('docs')).toBe(true)
    expect(await disk.delete('docs')).toBe(false)
    expect(await disk.delete('./never-there')).toBe(false)

    expect(readdirSync(root)).toEqual([])
    expect(existsSync(root)).toBe(true)
  })

  it('still lets a path that goes down and comes back up stay on the disk', async () => {
    expect(await disk.delete('docs/../keep.txt')).toBe(true)

    expect(existsSync(join(root, 'keep.txt'))).toBe(false)
    expect(existsSync(join(root, 'docs', 'a.txt'))).toBe(true)
  })

  it('still reads and lists the root, which is a place to look at', async () => {
    expect(await disk.exists('.')).toBe(true)
    expect((await disk.stat('.')).isDirectory).toBe(true)
    expect((await disk.files('')).sort()).toEqual(['keep.txt'])
  })
})
