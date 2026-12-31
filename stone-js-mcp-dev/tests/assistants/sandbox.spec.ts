import { join } from 'node:path'
import { Sandbox } from '../../src/assistants/sandbox'
import { McpDevError } from '../../src/errors/McpDevError'
import { cleanup, makeTemp } from './support'
import { mkdirSync, symlinkSync, writeFileSync } from 'node:fs'

afterEach(cleanup)

describe('Sandbox', () => {
  it('resolves paths inside the project, whether or not they exist yet', () => {
    const root = makeTemp()
    const sandbox = new Sandbox(root)

    expect(sandbox.resolve('a/b/c.md')).toBe(join(root, 'a/b/c.md'))
    expect(sandbox.resolve('.')).toBe(root)
  })

  it.each(['../outside.md', 'a/../../outside.md', '/etc/passwd', '..'])('refuses %s, which leaves the project by its spelling', (path) => {
    expect(() => new Sandbox(makeTemp()).resolve(path)).toThrow(McpDevError)
  })

  it('accepts a name that merely starts with two dots', () => {
    const root = makeTemp()

    expect(new Sandbox(root).resolve('..hidden/file')).toBe(join(root, '..hidden/file'))
  })

  it('refuses a path through a link that leaves the project, and a link to nowhere', () => {
    const root = makeTemp()
    const outside = makeTemp()
    symlinkSync(outside, join(root, 'escape'))
    symlinkSync(join(outside, 'missing'), join(root, 'dangling'))
    const sandbox = new Sandbox(root)

    expect(() => sandbox.resolve('escape/file.md')).toThrow('is outside the project')
    expect(() => sandbox.resolve('dangling')).toThrow('is outside the project')
  })

  it('reads and writes inside the project, makes the folders it needs and removes what it is told to', () => {
    const root = makeTemp()
    const sandbox = new Sandbox(root)

    sandbox.write('a/b.txt', 'text')
    sandbox.write('a/c.bin', Buffer.from([1, 2, 3]))

    expect(sandbox.readText('a/b.txt')).toBe('text')
    expect(sandbox.readBytes('a/c.bin')).toEqual(Buffer.from([1, 2, 3]))
    expect(sandbox.readText('a/none.txt')).toBeUndefined()
    expect(sandbox.readBytes('a/none.bin')).toBeUndefined()
    expect(sandbox.kind('a')).toBe('dir')
    expect(sandbox.kind('a/b.txt')).toBe('file')
    expect(sandbox.kind('a/none')).toBe('none')

    sandbox.remove('a/b.txt')
    expect(sandbox.readText('a/b.txt')).toBeUndefined()
  })

  it('names the real file behind a link, and the path itself when nothing is there yet', () => {
    const root = makeTemp()
    mkdirSync(join(root, 'real'))
    writeFileSync(join(root, 'real/file.md'), '')
    symlinkSync(join(root, 'real/file.md'), join(root, 'alias.md'))
    const sandbox = new Sandbox(root)

    expect(sandbox.real('alias.md')).toBe(sandbox.real('real/file.md'))
    expect(sandbox.real('new.md')).toBe(join(root, 'new.md'))
  })
})
