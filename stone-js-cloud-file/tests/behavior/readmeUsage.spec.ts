import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { Config } from '@stone-js/config'
import { Container } from '@stone-js/service-container'
import { LocalFileSystem, type StorageManager } from '@stone-js/filesystem'
import { CloudFileServiceProvider } from '../../src/CloudFileServiceProvider'
import { codeBlocks, runSnippet, type SnippetModules } from './readmeSnippets'

/** What the snippets import: this package is read from its sources, the others from their builds. */
const modules: SnippetModules = {
  '@stone-js/core': async () => await import('@stone-js/core'),
  '@stone-js/cloud-file': async () => await import('../../src/options/CloudFileBlueprint')
}

/**
 * The snippet that injects the default disk, run as written: it is read from the README itself,
 * compiled the way the build compiles it, and resolved by the real container, which hands a class that
 * asks for `cloudFile` the disk the real provider bound. The default `local` disk is rooted in a
 * temporary directory, the only change the test makes, so that it writes nowhere else.
 */
describe('README: the injected disk', () => {
  const root = mkdtempSync(join(tmpdir(), 'stone-cloud-file-readme-'))

  afterAll(() => { rmSync(root, { recursive: true, force: true }) })

  it('a service that asks for `cloudFile` saves a file on the default disk', async () => {
    const snippet = codeBlocks('Usage').find((block) => block.includes('class UploadService')) as string
    const { UploadService } = await runSnippet(snippet, modules)

    const container = Container.create()
    container.instance('blueprint', Config.create({ stone: { cloudFile: {} } }))
    new CloudFileServiceProvider(container as any).register()
    container.make<StorageManager>('cloudFileManager').registerFactory('local', () => LocalFileSystem.create({ root }))

    await container.resolve<any>(UploadService).save('avatars/1.txt', 'bytes')

    expect(readFileSync(join(root, 'avatars/1.txt'), 'utf-8')).toBe('bytes')
  })
})
