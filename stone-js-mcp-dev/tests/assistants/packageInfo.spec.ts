import { join } from 'node:path'
import { McpDevError } from '../../src/errors/McpDevError'
import { findPackageRoot, packageSkillsDir, packageVersion } from '../../src/assistants/packageInfo'
import { cleanup, makeTemp, PACKAGE_ROOT, PACKAGE_SKILLS, PACKAGE_VERSION, writeFiles } from './support'

afterEach(cleanup)

describe('the installed package', () => {
  it('is found from the module itself, and says its version and where its skills are', () => {
    expect(findPackageRoot()).toBe(PACKAGE_ROOT.replace(/\/$/, ''))
    expect(packageVersion()).toBe(PACKAGE_VERSION)
    expect(packageSkillsDir()).toBe(PACKAGE_SKILLS)
  })

  it('is found from a bundle in dist/ as well, skipping a package.json of another package on the way', () => {
    const root = makeTemp()
    writeFiles(root, { 'package.json': JSON.stringify({ name: '@stone-js/mcp-dev', version: '9.9.9' }), 'dist/package.json': JSON.stringify({ name: 'not-us' }), 'dist/index.js': '' })

    expect(findPackageRoot(join(root, 'dist/index.js'))).toBe(root)
    expect(packageVersion(root)).toBe('9.9.9')
  })

  it('fails with a clear error when it is not inside its package', () => {
    expect(() => findPackageRoot(join(makeTemp(), 'nowhere/file.js'))).toThrow(McpDevError)
  })
})
